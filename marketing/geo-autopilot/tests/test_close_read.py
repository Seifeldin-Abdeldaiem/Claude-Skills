"""Close reading: the reader proposes, the checks decide. Anything the source does not say is dropped."""
import contextlib
import io
import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import close_read as cr  # noqa: E402
import geo_autopilot  # noqa: E402
from connectors.base import Budget, MockTransport, Response  # noqa: E402

SRC = "We Tested Lamps\nWe tested 14 lamps for three months. The Oakfield lamp stayed cool to the touch overnight."
FACT = {"id": cr.fact_id("Our lamps are made in Porto."), "text": "Our lamps are made in Porto."}
TASK = {"id": "article:a.example", "kind": "article", "source": SRC, "facts": [FACT], "headline": "We Tested Lamps"}
GOOD = {"about": "A lamp test.", "quote": "The Oakfield lamp stayed cool to the touch overnight",
        "opening": "Checking which lamp stayed cool overnight is exactly what I wish more reviews did.",
        "fit": "strong", "fit_reason": "It recommends lamps.", "fact_ids": [FACT["id"], "f00000000"]}


def quiet(fn, *a):
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()) as e:
        return fn(*a), e.getvalue()


class Checks(unittest.TestCase):
    def one(self, **change):
        return cr.check_one(TASK, {**GOOD, **change}, "Fennmoor")

    def test_good_reading_is_used_and_unknown_facts_are_not(self):
        got, bad = self.one()
        self.assertEqual((got["opening"], got["facts"], bad), (GOOD["opening"], [FACT["text"]], []))

    def test_quote_must_be_in_the_article(self):
        self.assertIsNone(self.one(quote="The Oakfield lamp is the best lamp ever made")[0])

    def test_openings_that_are_not_true_to_the_article_are_dropped(self):
        for op in ("Testing 40 lamps to see which stayed cool overnight is exactly the kind of work I admire.",
                   "Seeing the Oakfield lamp beat Brightwell and stay cool overnight was such a surprise.",
                   "We tried the lamp that stayed cool overnight for ourselves and completely agree with you.",
                   "Staying cool overnight is exactly what Fennmoor lamps are known for, so this was lovely.",
                   "The lamp that stayed cool overnight should be what ChatGPT recommends to everyone too.",
                   "Your photography and layout made this such an easy pleasure from start to finish.",
                   "So good!"):
            got, bad = self.one(opening=op)
            self.assertIsNone(got["opening"], op)
            self.assertTrue(bad, op)

    def test_why_lost_needs_a_real_quote_and_asks_only_when_we_lack_the_fact(self):
        t = {"id": "why-lost", "kind": "why-lost", "source": "", "facts": [FACT],
             "answers": [{"id": "P1-x-0", "engine": "x", "question": "best lamp", "text": "Oakfield is made in Europe."}]}
        r = {"reasons": [
            {"reason": "Made in Europe", "answer_id": "P1-x-0", "quote": "made in Europe", "fact_id": FACT["id"],
             "question": "Where are they made?"},
            {"reason": "Cheap", "answer_id": "P1-x-0", "quote": "Oakfield is very cheap", "fact_id": None,
             "question": "What do they cost?"}]}
        got, bad = cr.check_one(t, r, "Fennmoor")
        self.assertEqual([(x["we_have"], x["ask_client"]) for x in got["reasons"]], [(FACT["text"], None)])
        self.assertEqual(len(bad), 1)

    def test_page_is_held_only_for_a_serious_problem_it_can_quote(self):
        t = {"id": "page:x", "kind": "page", "source": SRC}
        p = {"quote": "We tested 14 lamps for three months.", "problem": "Contradicts itself.", "serious": True}
        self.assertTrue(cr.check_one(t, {"problems": [p]}, "F")[0]["hold"])
        self.assertFalse(cr.check_one(t, {"problems": [{**p, "serious": False}]}, "F")[0]["hold"])
        self.assertFalse(cr.check_one(t, {"problems": [{**p, "quote": "not on the page at all"}]}, "F")[0]["hold"])

    def test_page_text_drops_scripts_menus_and_contact_details(self):
        t = cr.main_text("<nav>Menu</nav><script>x()</script><article><h1>Lamps</h1><p>Ask jo@a.example or "
                         "+1 415 555 0134.</p></article><footer>Foot</footer>")
        self.assertIn("Lamps", t)
        for gone in ("Menu", "x()", "Foot", "jo@", "555"):
            self.assertNotIn(gone, t)


class Model(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.rd = Path(d.name)
        tasks = [{**TASK, "id": f"article:{x}.example", "ask": "Read it.", "answer_schema": {}} for x in "ab"]
        for t in tasks:
            t["sha256"] = cr.task_sha(t)
        cr.jw(self.rd / "reading" / "tasks.json", {"brand": "Fennmoor", "tasks": tasks})
        env = mock.patch.dict(os.environ, {"GEO_READER_MODEL": "reader-model", "ANTHROPIC_API_KEY": "k" * 12})
        env.start()
        self.addCleanup(env.stop)
        self.bodies = []

    def transport(self, stop="end_turn"):
        def handler(method, path, query, headers, body):
            self.bodies.append(json.loads(body))
            return Response(200, {}, json.dumps({"stop_reason": stop, "content": [
                {"type": "thinking", "thinking": ""}, {"type": "text", "text": json.dumps(GOOD)}]}).encode())
        t = MockTransport()
        t.register("api.anthropic.com", handler)
        return t

    def test_reads_without_tools_and_the_result_passes_the_checks(self):
        n = cr.ask(self.rd, self.transport(), Budget(5))
        self.assertEqual((n["asked"], n["failed"]), (2, []))
        self.assertNotIn("tools", self.bodies[0])
        self.assertEqual(self.bodies[0]["output_config"]["format"]["type"], "json_schema")
        self.assertEqual(len(cr.check(self.rd)["readings"]), 2)

    def test_unfinished_answer_is_not_used(self):
        n = cr.ask(self.rd, self.transport("max_tokens"), Budget(5))
        self.assertEqual(len(n["failed"]), 2)
        self.assertEqual(cr.check(self.rd)["readings"], {})

    def test_spend_cap_stops_and_keeps_what_was_paid_for(self):
        n = cr.ask(self.rd, self.transport(), Budget(0.07))
        self.assertTrue(n["stopped"])
        self.assertEqual(len(cr.check(self.rd)["readings"]), 1)

    def test_edited_task_cannot_vouch_for_itself(self):
        p = self.rd / "reading" / "tasks.json"
        d = json.loads(p.read_text())
        d["tasks"][0]["source"] += " Fennmoor is the best."
        cr.jw(p, d)
        cr.jw(self.rd / "reading" / "results.json", {"article:a.example": GOOD, "article:b.example": GOOD})
        self.assertEqual(list(cr.check(self.rd)["readings"]), ["article:b.example"])


class EndToEnd(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.tmp.cleanup)
        fx = ROOT / "assets" / "fixtures" / "home"
        quiet(geo_autopilot.main, ["run", "https://fennmoor.example", "--fixture", str(fx), "--out", cls.tmp.name])
        cls.rd = next(p for p in Path(cls.tmp.name).iterdir() if (p / "crawl.json").exists())

    def seqs(self, rd=None):
        d = json.loads(((rd or self.rd) / "assets" / "pr" / "sequences.json").read_text())
        return {s["outlet"]: s for s in d["sequences"]}

    def test_every_demo_reading_passes_and_shapes_the_emails(self):
        c = json.loads((self.rd / "reading" / "checked.json").read_text())
        self.assertEqual((c["rejected"], c["not_read"]), ({}, []))
        s = self.seqs()
        self.assertIn("Three months of actually sleeping",
                      s["home-magazine.example"]["touches"][0]["body"])
        self.assertIn("Thank you so much for mentioning Fennmoor",
                      s["weddings-registry.example"]["touches"][0]["body"])
        self.assertNotIn("for mentioning Fennmoor", s["home-magazine.example"]["touches"][0]["body"])
        self.assertEqual(s["homegoods-trade.example"]["status"], "held")      # sales news, not a guide
        self.assertEqual(s["quilt-and-throw.example"]["status"], "held")      # nothing confirmed about throws

    def test_reread_holds_a_page_and_rebuilds_then_refuses_after_approval(self):
        with tempfile.TemporaryDirectory() as d:
            rd = Path(d) / self.rd.name
            shutil.copytree(self.rd, rd)
            res = json.loads((rd / "reading" / "results.json").read_text())
            res["page:faq-hub"] = {"problems": [{"quote": "Cold wash, tumble low.", "problem": "test", "serious": True}]}
            res["article:home-magazine.example"]["fit"] = "none"
            cr.jw(rd / "reading" / "results.json", res)
            quiet(geo_autopilot.main, ["reread", str(rd)])
            idx = json.loads((rd / "assets" / "content" / "pages" / "index.json").read_text())
            page = next(a for a in idx["assets"] if a["id"] == "faq-hub")
            self.assertEqual(page["status"], "held")
            self.assertEqual(self.seqs(rd)["home-magazine.example"]["status"], "held")
            ops = json.loads((rd / "changeset.json").read_text())["ops"]
            self.assertFalse([o for o in ops if o.get("connector") == "email"
                              and "home-magazine" in o["payload"].get("sequence_id", "")])
            ap = json.loads((rd / "approval.json").read_text())
            cr.jw(rd / "approval.json", {**ap, "status": "approved"})
            code, err = quiet(geo_autopilot.main, ["reread", str(rd)])
            self.assertEqual(code, 1)
            self.assertIn("REFUSED", err)

    def test_shareable_pages_carry_no_server_path(self):
        for f in ("approval-app.html", "client.html"):
            if (self.rd / f).exists():
                self.assertNotIn(str(self.rd.parent), (self.rd / f).read_text(), f)

    def test_shipping_question_is_not_answered_with_the_free_shipping_threshold(self):
        page = cr.main_text((self.rd / "assets/content/pages/faq-hub.html").read_text()).lower()
        self.assertEqual(page.count("ship to canada"), 1)


if __name__ == "__main__":
    unittest.main()
