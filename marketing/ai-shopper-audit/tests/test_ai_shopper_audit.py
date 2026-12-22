"""Run: python3 tests/test_ai_shopper_audit.py   (offline; uses a made-up store)"""
import copy
import json
import subprocess
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import build_report as br  # noqa: E402
import find_aha as fa  # noqa: E402
import preflight as pf  # noqa: E402
import probe  # noqa: E402
import store_io as io  # noqa: E402

FIX, FACTS = ROOT / "assets/fixture/brightwell.json", ROOT / "assets/fixture/facts.json"
DAY = "2026-12-22"


def run(script, *a):
    return subprocess.run([sys.executable, str(ROOT / "scripts" / script), *map(str, a)], capture_output=True, text=True, timeout=60)


class Flow(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory()
        self.d = Path(self.t.name)
        self.assertEqual(run("probe.py", "crawl", "https://brightwell.example", "--out", self.d, "--fixture", FIX, "--delay", 0).returncode, 0)
        (self.d / "facts.json").write_text(FACTS.read_text())
        self.assertEqual(run("probe.py", "ask", self.d, "--delay", 0).returncode, 0)

    def tearDown(self):
        self.t.cleanup()

    def aha(self):
        r = run("find_aha.py", self.d, "--today", DAY)
        return r.returncode, io.rj(self.d / "findings.json")

    def write(self, *extra):
        self.assertEqual(run("build_report.py", self.d, "--agency", "Test Agency", *extra).returncode, 0)
        r = run("write_email.py", self.d, "--name", "Ada", "--opener", "I loved your story!", "--sender", "Sam",
                "--agency", "Test Agency", "--website", "t.example", "--address", "1 High St")
        self.assertEqual(r.returncode, 0, r.stderr)

    def review(self):
        f = io.rj(self.d / "findings.json")
        for x in f["findings"]:
            x["needs_review"] = False
        io.jw(self.d / "findings.json", f)

    def failed(self, fixture=None):
        return [c["check"] for c in pf.check(self.d, fixture and str(fixture), 0, io.PROFILE) if not c["ok"]]

    def test_whole_flow_then_ready_only_after_review(self):
        code, f = self.aha()
        self.assertEqual((code, f["hook"]), (0, "agent_silent"))
        self.write()
        self.assertEqual(run("preflight.py", self.d).returncode, 1)
        self.review()
        r = run("preflight.py", self.d)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_report_has_no_fixes_unless_asked(self):
        self.aha()
        self.write()
        self.assertNotIn("The fix", (self.d / "report.html").read_text())
        self.write("--with-fixes")
        self.assertIn("The fix", (self.d / "report.html").read_text())

    def test_store_fixed_it_overnight(self):
        self.aha()
        self.write()
        self.review()
        fx = json.loads(FIX.read_text())
        fx["answers"]["How much protein is in Brightwell oats?"] = "Each pouch has 18g of protein."
        p = self.d / "later.json"
        p.write_text(json.dumps(fx))
        self.assertIn("the store's tool still gives no answer", self.failed(p))
        fx["pages"]["https://brightwell.example/products/cocoa-oats"] = "<p>New page</p>"
        p.write_text(json.dumps(fx))
        self.assertTrue(any(c.startswith("still on the page") for c in self.failed(p)))

    def test_unsafe_lines_and_changed_quote_are_stopped(self):
        self.aha()
        self.write()
        self.review()
        e = self.d / "email.md"
        good = e.read_text()
        for bad in ("ChatGPT can't see your oats.", "You are losing sales.", "We guarantee more traffic.", "Hi [first name],"):
            e.write_text(good + bad)
            self.assertTrue(self.failed(), bad)
        e.write_text(good.replace("doesn’t specify how much", "has no idea how much"))
        self.assertIn("email: quotes the hook word for word", self.failed())

    def test_made_up_quote_is_refused(self):
        f = io.rj(self.d / "facts.json")
        f["facts"][1]["quote"] = "Zero sugar"
        io.jw(self.d / "facts.json", f)
        r = run("probe.py", "ask", self.d, "--delay", 0)
        self.assertEqual(r.returncode, 1)
        self.assertIn("quote not found", r.stderr)

    def test_one_right_answer_means_no_silent_hook(self):
        ev = io.rj(self.d / "evidence.json")
        ev["answers"][2].update(a="Yes, 18g.", status="answered")
        self.assertEqual(fa.agent_answers(ev, io.rj(self.d / "facts.json")), [])

    def test_wrong_answer_beats_a_missing_one(self):
        f, fx = io.rj(self.d / "facts.json"), json.loads(FIX.read_text())
        for q in f["facts"][0]["ask"]:
            fx["answers"][q] = "Each pouch has 10g of protein."
        f["facts"][0]["truth"] = ["18g", "18 g"]
        f["findings"] = [{"title": "Found by hand", "wrong": "x", "why": "y", "score": 60}]
        p = self.d / "wrong.json"
        p.write_text(json.dumps(fx))
        ev = io.rj(self.d / "evidence.json")
        ev["fixture"] = str(p)
        io.jw(self.d / "evidence.json", ev)
        io.jw(self.d / "facts.json", f)
        self.assertEqual(run("probe.py", "ask", self.d, "--delay", 0).returncode, 0)
        _, out = self.aha()
        self.assertEqual(out["hook"], "agent_wrong")
        self.assertIn("Found by hand", [x["title"] for x in out["findings"]])
        self.write()
        self.assertIn("Wrong answer", (self.d / "report.html").read_text())
        self.review()
        self.assertEqual(self.failed(str(p)), [])
        for short, ok in (("10g of protein", True), ("10g of protein, sorry", False)):
            fd = io.rj(self.d / "findings.json")
            fd["findings"][0]["hook"].update(short=short, mark="10g")
            io.jw(self.d / "findings.json", fd)
            self.write()
            self.assertIn("<mark>10g</mark>", (self.d / "report.html").read_text())
            self.assertEqual(self.failed(str(p)), [] if ok else ["email: quotes the hook word for word"])
        fx["answers"][f["facts"][0]["ask"][0]] = "Each pouch has 18g of protein."
        p.write_text(json.dumps(fx))
        self.assertIn("the store's tool still gets it wrong", self.failed(str(p)))

    def test_product_questions_name_the_product(self):
        ev = {"products": [{"id": "77", "handle": "oats"}]}
        page = {"url": "https://x.example/products/oats"}
        self.assertEqual(probe.product_for(ev, page), "77")
        self.assertEqual(probe.product_for(ev, {"url": "https://x.example/"}), "")
        self.assertEqual(probe.product_for(ev, {"url": "https://x.example/", "product": "oats"}), "77")
        sent = []
        s = io.Store("https://x.example")
        s.call = lambda tool, args: sent.append(args) or {"answer": {"plain": "18g"}}
        s.ask("How much?", "77")
        self.assertEqual(sent[0]["ask"]["ids"], ["gid://shopify/Product/77"])

    def test_no_hook_for_a_store_in_good_shape(self):
        ev, f = io.rj(self.d / "evidence.json"), io.rj(self.d / "facts.json")
        for a in ev["answers"]:
            a["status"] = "answered"
        for p in ev["products"]:
            p["description"], p["tags"], p["variants"] = "18g of protein.", [], p["variants"][:1]
        f["searches"][0]["included"] = True
        io.jw(self.d / "evidence.json", ev)
        io.jw(self.d / "facts.json", f)
        code, out = self.aha()
        self.assertEqual((code, out["hook"]), (3, None))
        self.assertNotEqual(run("build_report.py", self.d, "--agency", "x").returncode, 0)

    def test_other_hooks_make_a_report_and_email(self):
        ev, f0 = io.rj(self.d / "evidence.json"), io.rj(self.d / "facts.json")
        ev["answers"] = []
        io.jw(self.d / "evidence.json", ev)
        for want, change in (("not_found", {}), ("thin_description", {"searches": []})):
            io.jw(self.d / "facts.json", {**copy.deepcopy(f0), **change})
            self.assertEqual(self.aha()[1]["hook"], want)
            self.write()
            self.assertNotIn("AI tool", (self.d / "email.md").read_text())
            self.review()
            self.assertEqual(self.failed(), [], want)


class Rules(unittest.TestCase):
    def test_never_touches_a_cart(self):
        s = io.Store("https://brightwell.example", str(FIX))
        for tool in ("create_cart", "update_cart", "create_checkout", "complete_checkout", "get_order"):
            with self.assertRaises(PermissionError):
                s.call(tool, {})

    def test_outage_is_not_silence(self):
        self.assertTrue(io.busy("This question can't be answered right now."))
        self.assertFalse(io.busy("The 12-pack is unavailable at the moment; the 6-pack is $24."))
        self.assertFalse(io.busy("The store does not specify that at this time."))

    def test_report_colours_are_the_brands_own_family(self):
        brown = ".hero{background:#2b221b}.btn{background:#e4c6a0;color:#683a18}.header{background:#e4c6a0}.card{background:#e4c6a0}"
        app = ".jdgm-x{background:#1db954}.shipping-discount{background:#dee6ff}.sale{color:#ff0000}.payment{background:#334fb4}" * 9
        g = probe.palette(brown + app)
        self.assertEqual((g["dark"], g["accent"], g["strong"], g["sure"]), ("#2b221b", "#e4c6a0", "#683a18", True))
        for k in ("paper", "soft", "accent", "dark"):
            self.assertLess(abs(probe.hsv(g[k])[0] - probe.hsv("#e4c6a0")[0]), 20 / 360, k)
        g = probe.palette(".play{color:#1db954}" * 30, "#4c6958")            # the store names its colour: that wins
        self.assertEqual((g["dark"], g["sure"]), ("#4c6958", True))
        self.assertLess(probe.sat(g["accent"]), .5)

    def test_unclear_or_missing_brand_colour(self):
        self.assertFalse(probe.palette(".btn{background:#4ea3ff}.header{background:#4ea3ff}.cta{background:#4ea3ff}.a-btn{background:#f67280}.b-btn{background:#f67280}.c-btn{background:#f67280}")["sure"])
        g = probe.palette("body{color:#000;background:#fff}")
        self.assertEqual((g["accent"], g["sure"]), ("#d9d9d9", True))

    def test_silent(self):
        for a in ("The store’s available information doesn’t specify the sugar.", "The store does not mention allergens.",
                  "There is no information about testing.", "I could not find the calories."):
            self.assertTrue(io.silent(a), a)
        for a in ("Each pouch has 18g of protein.", "Yes, they are gluten free.", "It does not contain nuts."):
            self.assertFalse(io.silent(a), a)
        self.assertFalse(io.silent("Each has 18g. It does not specify the source.", "18g"))

    def test_pack_sizes(self):
        self.assertEqual([fa.units(x) for x in ("10-Pack", "20 Cocoa + 10 Berry", "12 count", "Large", "Size 10", "500g")],
                         [10, 30, 12, None, None, None])

    def test_leftover_date_needs_to_have_passed(self):
        ev = {"pages": [{"url": "u", "title": "Home", "text": "Order by 12/13"}]}
        self.assertTrue(fa.leftovers(ev, date(2026, 12, 22)))
        self.assertFalse(fa.leftovers(ev, date(2026, 12, 1)))

    def test_text_is_readable_on_any_brand_colour(self):
        for bg in ("#ffffff", "#ffee00", "#777777", "#ff5500", "#00aa88", "#101010"):
            for fg in ("#ffffff", "#ffc94d", "#808080", "#12241a"):
                self.assertGreaterEqual(br.ratio(br.readable(fg, bg), bg), 4.5, (fg, bg))

    def test_page_text_is_escaped(self):
        self.assertIn("&lt;script&gt;", br.table({"head": ["a"], "rows": [["<script>"]]}))

    def test_packs_are_complete(self):
        for name, p in io.rj(probe.PACKS).items():
            hero = [f for f in p["facts"] if f.get("hero")]
            self.assertEqual(len(hero), 1, name)
            self.assertGreaterEqual(len(hero[0]["ask"]), 3, name)


if __name__ == "__main__":
    unittest.main()
