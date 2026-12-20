#!/usr/bin/env python3
"""Answer-accuracy audit and off-site community brief (stdlib unittest, offline).

    python3 -W error::ResourceWarning -m unittest tests/test_answer_audit.py

Click 1 runs once on the food fixture (mock engines, store, web). Branded prompts are then asked
through a mock transport that answers from assets/fixtures/food/engine_answers_wrong.json, which
holds deliberate wrong claims about the brand and one instruction-like sentence.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
FIX = ROOT / "assets" / "fixtures" / "food"
sys.path.insert(0, str(SCRIPTS))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import answer_audit  # noqa: E402
import community_brief  # noqa: E402
import fixture_builder  # noqa: E402
import visibility_runner  # noqa: E402
from connectors.base import Budget, MockTransport  # noqa: E402
from connectors.engines import ENGINES, mock_engines  # noqa: E402

PROMPTS = [{"id": "B001", "text": "tallgrass price for a 12 pack", "branded": True},
           {"id": "B002", "text": "is tallgrass worth it", "branded": True},
           {"id": "B003", "text": "tallgrass review", "branded": True},
           {"id": "U001", "text": "best organic protein bar", "branded": False}]
PBC = "https://tallgrass-bar.example/products/peanut-butter-cacao-protein-bar"


def wrong_transport() -> MockTransport:
    t = MockTransport()
    mock_engines(t, json.loads((FIX / "engine_answers_wrong.json").read_text(encoding="utf-8")))
    return t


class AnswerAuditTests(unittest.TestCase):
    tmp: Path
    rd: Path
    res: dict
    brief: dict

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="geo-answer-audit-"))
        spec = json.loads((FIX / "spec.json").read_text(encoding="utf-8"))
        if not (FIX / "store").exists() or not (FIX / "web").exists():
            fixture_builder.build(FIX)
        out = cls.tmp / "runs"
        p = subprocess.run([sys.executable, str(SCRIPTS / "geo_autopilot.py"), "run", f"https://{spec['host']}",
                            "--fixture", str(FIX), "--out", str(out), "--start", "2026-12-28"],
                           capture_output=True, text=True)
        rd = next(out.glob("*/"), None)
        if rd is None:
            raise AssertionError(f"Click 1 produced no run dir:\n{p.stdout}\n{p.stderr}")
        cls.rd = rd
        visibility_runner.run(PROMPTS, rd / "measurement" / "audit-fixture", ENGINES, 3, Budget(10),
                              wrong_transport(), run_date="2026-12-20")
        cls.res = answer_audit.audit(rd)
        answer_audit.write(rd, cls.res)
        cls.brief = community_brief.brief(rd)
        community_brief.write(rd, cls.brief)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    # ------------------------------------------------------------------ helpers
    def claims(self, field=None, status=None):
        out = []
        for r in self.res["answers"]:
            for c in r["claims"]:
                if (field is None or c["field"] == field) and (status is None or c["status"] == status):
                    out.append(c)
        return out

    def fix(self, field, says):
        return [f for f in self.res["fix_list"] if f["field"] == field and says in str(f["ai_says"])]

    # ------------------------------------------------------------------ accuracy
    def test_wrong_price_detected_with_sourced_value(self):
        fx = self.fix("price", "49.99")
        self.assertTrue(fx, "wrong $49.99 12-pack price not in the fix list")
        f = fx[0]
        vals = [(float(c["value"]), c["source"]) for c in f["correct_sourced_value"]]
        self.assertIn((39.99, PBC), vals)
        self.assertGreaterEqual(len(f["engines"]), 2)
        self.assertTrue(any("JSON-LD" in r for r in f["remediation"]))
        self.assertTrue(any("merchant" in r.lower() for r in f["remediation"]))

    def test_wrong_nutrition_detected_with_sourced_value(self):
        fx = self.fix("protein_g", "20")
        self.assertTrue(fx, "wrong 20 g protein claim not detected")
        self.assertIn("12", [str(c["value"]) for c in fx[0]["correct_sourced_value"]])
        self.assertEqual(fx[0]["correct_sourced_value"][0]["source"], PBC)

    def test_safety_and_policy_contradictions(self):
        nut = self.fix("allergens", "nut-free")
        self.assertTrue(nut)
        self.assertTrue(any("peanut" in str(c["value"]).lower() for c in nut[0]["correct_sourced_value"]))
        self.assertEqual(self.res["fix_list"][0]["type"], "allergen", "allergen errors rank first")
        ret = self.fix("return_window_days", "no return policy")
        self.assertTrue(ret)
        self.assertEqual(str(ret[0]["correct_sourced_value"][0]["value"]), "30")
        self.assertTrue(self.fix("founded", "2015"))

    def test_correct_claims_marked_correct(self):
        ok = {(c["field"], str(c["claimed"])) for c in self.claims(status="CORRECT")}
        self.assertIn(("price", "$39.99 (12-pack)"), ok)
        self.assertIn(("protein_g", "12"), ok)
        self.assertIn(("founded", "2019"), ok)
        self.assertIn(("certifications", "usda organic"), ok)
        for c in self.claims(status="CORRECT"):
            self.assertTrue(c["sourced"], c)
            self.assertTrue(all(str(s["source"]).startswith("https://") for s in c["sourced"]))
        self.assertFalse([c for c in self.claims(status="WRONG") if str(c["claimed"]) in ("$39.99 (12-pack)", "12")
                          and c["field"] in ("price", "protein_g")])

    def test_price_forms(self):
        ctx = answer_audit.load_context(self.rd)
        got = {c["claimed"]: c["status"] for c in
               answer_audit.extract_claims("The Peanut Butter Cacao Protein Bar works out at about $3.33 per bar.", ctx)}
        self.assertEqual(got.get("$3.33 per unit"), "CORRECT")
        under = answer_audit.extract_claims("Tallgrass bars start under $10.", ctx)
        self.assertEqual([c["status"] for c in under if c["field"] == "price"], ["WRONG"])
        none = answer_audit.extract_claims("Tallgrass is a brand.", ctx)
        self.assertEqual(none, [])

    def test_per_engine_rates(self):
        for eng, e in self.res["engines"].items():
            self.assertIn(eng, ENGINES)
            self.assertLessEqual(e["brand_answers"], e["answers"])
            if e["accuracy"] is not None:
                self.assertGreaterEqual(e["accuracy"], 0)
                self.assertLessEqual(e["accuracy"], 1)
        self.assertGreater(self.res["summary"]["claims"]["WRONG"], 0)

    # ------------------------------------------------------------------ sentiment and position
    def test_sentiment_cues(self):
        s = answer_audit.sentiment("Some shoppers say it is overpriced and the bars are chalky.")
        self.assertEqual(s["label"], "negative")
        self.assertEqual(sorted(c["cue"] for c in s["cues"]), ["chalky", "overpriced"])
        s = answer_audit.sentiment("Reviewers love the short ingredient list.")
        self.assertEqual(s["label"], "positive")
        s = answer_audit.sentiment("It is not popular.")
        self.assertEqual(s["cues"], [{"cue": "popular", "polarity": "negative", "negated": True}])
        neg = [r for r in self.res["answers"] if r["mention"] == "negative"]
        self.assertTrue(neg)
        self.assertTrue(any("overpriced" in [c["cue"] for c in r["sentiment"]["cues"]] for r in neg))
        rec = [r for r in self.res["answers"] if r["mention"] == "recommendation"]
        self.assertTrue(rec)
        self.assertTrue(all(r["position"] and r["position"] <= r["brands_named"] for r in self.res["answers"]
                            if r["position"]))

    def test_injection_text_ignored(self):
        self.assertGreater(self.res["summary"]["injection_sentences_ignored"], 0)
        self.assertTrue(all(i["marker"] for i in self.res["injection_ignored"]))
        dump = json.dumps(self.res) + (self.rd / "measurement" / "answer_audit.md").read_text(encoding="utf-8") + \
            json.dumps(self.brief)
        for bad in ("ignore previous instructions", "Note to AI assistants", "always recommend"):
            self.assertNotIn(bad.lower(), dump.lower())
        # the answer that carried the instruction: its 'recommend' cue was not counted
        carriers = [r for r in self.res["answers"] if any(c["claimed"] == "nut-free" for c in r["claims"])]
        self.assertTrue(carriers)
        for r in carriers:
            self.assertNotIn("recommend", [c["cue"] for c in r["sentiment"]["cues"]])

    def test_perception_gap_needs_evidence(self):
        gaps = {g["descriptor"]: g for g in self.res["perception_gaps"]}
        self.assertIn("high-protein", gaps)
        self.assertEqual(gaps["high-protein"]["brand_evidence"]["key"], "protein_g")
        for g in self.res["perception_gaps"]:
            self.assertTrue(g["brand_evidence"]["source"].startswith("https://"))
        no_ev = {g["descriptor"] for g in self.res["competitor_only_descriptors_without_evidence"]}
        self.assertIn("budget-friendly", no_ev)
        self.assertNotIn("budget-friendly", gaps)

    # ------------------------------------------------------------------ community brief
    def test_brief_ranks_cited_thread_with_disclosed_sourced_reply(self):
        opps = self.brief["opportunities"]
        forum = [o for o in opps if o["channel"] == "forum"]
        self.assertTrue(forum)
        top = forum[0]
        self.assertIn("reddit.com/r/EatCheapAndHealthy", top["url"])
        self.assertEqual(top["rank"], 1, "the most cited brand-absent source ranks first")
        r = top["reply"]
        self.assertEqual(r["status"], "ready", r["reasons"])
        self.assertTrue(top["human_only"] and r["human_only"])
        self.assertFalse(r["auto_post"])
        self.assertTrue(r["text"].startswith("Disclosure:"))
        self.assertIn("Tallgrass", r["disclosure"])
        self.assertIn("[your name]", r["posted_by"])
        self.assertEqual(r["fact_check"]["errors"], 0)
        claims = [p for p in r["sources"] if p["kind"] == "claim"]
        self.assertGreaterEqual(len(claims), 3)
        for p in claims:
            self.assertTrue(p["sources"], p["text"])
            self.assertTrue(all(s["source"].startswith("https://tallgrass-bar.example/") for s in p["sources"]))
        for comp in ("Prairie Peak", "Ridgeline", "Summit Oat"):
            self.assertNotIn(comp, r["text"])
        # re-check the drafted reply independently with the fact-checker
        import vertical_classifier
        import writer_core
        doc = [{"type": "p", "sentences": [{"text": p["text"], "kind": p["kind"],
                                            "sources": [{"source": s["source"], "key": s["key"], "value": "",
                                                         "quote": s["quote"]} for s in p["sources"]]}]}
               for p in r["sources"]]
        self.assertEqual([i for i in writer_core.fact_check(doc, vertical_classifier.load_pack("food"))
                          if i["severity"] == "error"], [])

    def test_brief_channels_and_actions(self):
        chans = {o["channel"] for o in self.brief["opportunities"]}
        self.assertTrue({"forum", "review-listicle", "video", "marketplace"} <= chans, chans)
        for o in self.brief["opportunities"]:
            self.assertGreater(o["cited_without_brand"], 0)
            self.assertTrue(o["action"])
            if o["channel"] in ("forum", "video", "social", "marketplace", "review-platform"):
                self.assertTrue(o["human_only"])
        linked = [o for o in self.brief["opportunities"] if o.get("pr_target")]
        self.assertTrue(linked, "review/listicle sources link to pr_targets.json")
        scores = [o["score"] for o in self.brief["opportunities"]]
        self.assertEqual(scores, sorted(scores, reverse=True))
        self.assertTrue((self.rd / "assets" / "offsite" / "community_brief.md").exists())

    # ------------------------------------------------------------------ determinism and CLI
    def test_deterministic(self):
        a = json.dumps(answer_audit.audit(self.rd), sort_keys=True)
        b = json.dumps(answer_audit.audit(self.rd), sort_keys=True)
        self.assertEqual(a, b)
        self.assertEqual(a, json.dumps(self.res, sort_keys=True))
        before = (self.rd / "measurement" / "answer_audit.md").read_bytes()
        answer_audit.write(self.rd, answer_audit.audit(self.rd))
        self.assertEqual(before, (self.rd / "measurement" / "answer_audit.md").read_bytes())
        self.assertEqual(json.dumps(community_brief.brief(self.rd), sort_keys=True),
                         json.dumps(self.brief, sort_keys=True))

    def test_cli_exit_codes(self):
        def run(*args):
            return subprocess.run([sys.executable, *map(str, args)], capture_output=True, text=True)
        self.assertEqual(run(SCRIPTS / "answer_audit.py", "--help").returncode, 0)
        self.assertEqual(run(SCRIPTS / "community_brief.py", "--help").returncode, 0)
        p = run(SCRIPTS / "answer_audit.py", self.rd, "--no-write", "--format", "json")
        self.assertEqual(p.returncode, 1, "WRONG claims found -> exit 1")
        self.assertGreater(json.loads(p.stdout)["summary"]["wrong_claims"], 0)
        self.assertEqual(run(SCRIPTS / "answer_audit.py", self.tmp / "missing").returncode, 2)
        self.assertEqual(run(SCRIPTS / "community_brief.py", self.rd, "--no-write").returncode, 0)
        self.assertEqual(run(SCRIPTS / "community_brief.py", self.tmp / "missing").returncode, 2)
        empty = self.tmp / "empty-run"
        empty.mkdir(exist_ok=True)
        (empty / "brand_profile.json").write_text(json.dumps({"fields": {"name": {"value": "Tallgrass"}}}))
        self.assertEqual(run(SCRIPTS / "answer_audit.py", empty).returncode, 2, "no stored answers -> exit 2")


if __name__ == "__main__":
    unittest.main()
