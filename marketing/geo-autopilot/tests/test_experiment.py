"""The proof engine: matched pairs, a fixed draw, and a test that does not claim what it cannot show."""
import json
import random
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import experiment as ex  # noqa: E402

BATCH = [f"oak-side-table-{c}" for c in "abcdefghijklmnopqrstuvwxy"]          # 25 planned
REST = [f"walnut-floor-lamp-{c}" for c in "abcdefghijklmnopqrstuvwxyz"]       # 26 waiting


def put(rd, rel, obj):
    p = rd / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(obj))


def month(root, n, effect, prev=None, seed=0):
    """A 51-product store's month: draw, seal, 'ship', then measure with noise plus ``effect`` on shipped items."""
    rd = root / f"m{n}"
    put(rd, "plan.json", {"tasks": [], "content_assets": []})
    put(rd, "prompts.json", {"prompts": []})
    if prev:
        put(rd, "carryover.json", {"previous_run_dir": str(prev), "shipped": {}})
    value = {h: 10 + i % 5 for i, h in enumerate(BATCH + REST)}
    batch = ex.draw_catalog(rd, [f"{h}-{n}" for h in BATCH], [f"{h}-{n}" for h in REST], [],
                            {f"{h}-{n}" for h in BATCH + REST}, value={f"{h}-{n}": v for h, v in value.items()})
    rng = random.Random(seed * 100 + n)
    reg = json.loads((rd / "experiment.json").read_text())
    ships = {p["ships"] for d in reg["draws"] for p in d["pairs"]}
    base, end = {}, {}
    for p in ex.probe_prompts(rd):
        h = p["id"].split(":")[1]
        b = rng.uniform(5, 40)
        base[p["id"]] = {"visibility_score": b}
        end[p["id"]] = {"visibility_score": b + 6 + rng.gauss(0, 12) + (effect if h in ships else 0)}
    put(rd, "measurement/visibility-baseline.json", {"per_prompt": {"x": {"visibility_score": 1}}})
    put(rd, "measurement/visibility.json", {"per_prompt": {"x": {"visibility_score": 9}}})
    put(rd, "measurement/probes-baseline.json", {"per_prompt": base})
    put(rd, "measurement/probes.json", {"per_prompt": end})
    return rd, batch


class Design(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def test_client_gets_the_same_amount_of_work(self):
        rd, batch = month(self.root, 1, 0)
        self.assertEqual(len(batch), 25)
        self.assertEqual(len(set(batch)), 25)
        pairs = json.loads((rd / "experiment.json").read_text())["draws"][0]["pairs"]
        self.assertEqual(len(pairs), ex.MAX_PRODUCT_PAIRS)
        for p in pairs:
            self.assertIn(p["ships"], batch)
            self.assertNotIn(p["waits"], batch)

    def test_draw_is_repeatable_and_fair(self):
        pairs = lambda n: [{"kind": "catalog", "planned": f"a{n}-{i}", "backlog": f"b{n}-{i}", "questions": {}}  # noqa: E731
                           for i in range(8)]
        self.assertEqual(ex.draw("r", pairs(1)), ex.draw("r", pairs(1)))
        flips = [p["ships"] == p["backlog"] for n in range(300) for p in ex.draw(f"r{n}", pairs(n))["pairs"]]
        self.assertAlmostEqual(sum(flips) / len(flips), 0.5, delta=0.04)

    def test_pairs_share_no_question_with_other_shipping_work(self):
        qs = {"a": ["1", "2", "3"], "b": ["3", "4", "5"], "c": ["4", "5", "6"], "d": ["8", "9"]}
        got = ex.pair_up("content", ["a", "b"], ["c", "d"], qs, {})
        for p in got:
            mine = [set(q) for q in p["questions"].values()]
            self.assertFalse(mine[0] & mine[1])
            other = {"a": "b", "b": "a"}[p["planned"]]
            for q in mine:
                self.assertFalse(q & set(qs[other]))
        self.assertEqual([(p["planned"], p["backlog"]) for p in got], [("a", "d")])

    def test_unready_products_never_enter_the_draw(self):
        rd = self.root / "r"
        batch = ex.draw_catalog(rd, ["oak-table", "pine-table"], ["ash-table"], [], {"oak-table"})
        self.assertEqual(batch, ["oak-table", "pine-table"])
        self.assertFalse((rd / "experiment.json").exists())

    def test_waves_pair_inside_a_small_batch(self):
        rd = self.root / "w"
        items = ["oak-table", "pine-table", "ash-table", "elm-table"]
        batch = ex.draw_catalog(rd, items, [], [], set(items), waves=True, value=dict.fromkeys(items, 1.0))
        self.assertEqual(len(batch), 2)

    def test_probe_questions_come_from_the_slug_and_are_unbranded(self):
        q = ex.probes_for("fennmoor-linen-quilt", "Fennmoor")
        self.assertEqual(len(q), 3)
        self.assertTrue(all("linen quilt" in t and "fennmoor" not in t for t in q.values()))
        self.assertEqual(ex.probes_for("quilt"), {})


class Verdicts(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def run_months(self, effect, n=3, seed=0):
        prev, docs = None, []
        root = self.root / f"e{effect}-{seed}"
        for i in range(1, n + 1):
            prev, _ = month(root, i, effect, prev, seed)
            docs.append(ex.analyse(prev))
        return docs

    def test_real_lift_is_proven_in_month_three(self):
        docs = self.run_months(15, 4)
        self.assertEqual([d["verdict"]["status"] for d in docs], ["collecting", "collecting", "proven", "collecting"])
        self.assertEqual(docs[2]["verdict"]["pairs"], 24)
        lo, hi = docs[2]["verdict"]["interval"]
        self.assertTrue(lo <= 15 <= hi, (lo, hi))
        self.assertIn("Our work caused the lift", ex.headline(docs[2]["verdict"]))
        self.assertIn("Month 3 reading", ex.headline(docs[3]["verdict"]))   # stands until the next one

    def test_no_effect_is_not_sold_as_one(self):
        # everything rises 6 points on its own; a before/after report would claim it
        said = [self.run_months(0, 3, s)[-1]["verdict"]["status"] for s in range(40)]
        self.assertLessEqual(said.count("proven"), 2)

    def test_permutation_test_is_exact(self):
        self.assertEqual(ex.p_value([1, 1, 1, 1, 1]), 2 / 32)
        self.assertEqual(ex.p_value([1, -1]), 1.0)

    def test_error_budget_never_exceeds_five_percent(self):
        self.assertLess(sum(ex.alpha_at(i) for i in range(1, 50)), ex.ERROR_BUDGET + 1e-12)

    def test_editing_the_draw_voids_the_test(self):
        rd, _ = month(self.root, 1, 0)
        reg = json.loads((rd / "experiment.json").read_text())
        p = reg["draws"][0]["pairs"][0]
        p["ships"], p["waits"] = p["waits"], p["ships"]
        put(rd, "experiment.json", reg)
        with self.assertRaises(ValueError):
            ex.analyse(rd)

    def test_seal_catches_a_redone_draw(self):
        rd, _ = month(self.root, 1, 0)
        put(rd, "approval.json", {"experiment_sha256": "0" * 64})
        with self.assertRaises(ValueError):
            ex.analyse(rd)

    def test_pooling_needs_consent(self):
        a = self.run_months(15, 3, 1)
        runs = [self.root / "e15-1" / "m3"]
        self.assertEqual(ex.pool(runs)["clients"], 0)
        put(runs[0], "research.json", {"learning": {"pool_across_clients": True}})
        got = ex.pool(runs)
        self.assertEqual((got["clients"], got["kinds"]["catalog"]["pairs"]), (1, a[-1]["verdict"]["pairs"]))


if __name__ == "__main__":
    unittest.main()
