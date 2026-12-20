#!/usr/bin/env python3
"""Go-live tooling: the live smoke test is read-only and the eval suite scores every fixture.

    python3 -m unittest tests/test_golive.py
"""
from __future__ import annotations

import contextlib
import io
import json
import os
import sys
import unittest
import unittest.mock
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import eval_suite  # noqa: E402
import live_check  # noqa: E402
from connectors import executors_mock  # noqa: E402
from connectors.mocks import fixture_transport  # noqa: E402

FIX = ROOT / "assets" / "fixtures"


def quiet(fn, *a):
    out = io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
        rc = fn(*a)
    return rc, out.getvalue()


class LiveCheck(unittest.TestCase):
    def test_plan_mode_needs_no_keys_and_lists_what_is_missing(self):
        env = {k: v for k, v in os.environ.items()}
        for k in list(os.environ):
            if k.endswith(("_API_KEY", "_TOKEN", "_MODEL")) or k.startswith(("SHOPIFY_", "SMTP_", "GA4_", "MERCHANT_")):
                del os.environ[k]
        try:
            rc, out = quiet(live_check.main, ["--format", "json"])
        finally:
            os.environ.clear()
            os.environ.update(env)
        self.assertEqual(rc, 0)
        res = json.loads(out)
        self.assertEqual(res["mode"], "plan")
        self.assertTrue(all(r["status"] == "skip" for r in res["results"]))
        self.assertIn("OPENAI_API_KEY", " ".join(r["detail"] for r in res["results"]))

    def test_run_is_read_only(self):
        t = fixture_transport(FIX / "food")
        before = executors_mock.state_snapshot(t)
        c = live_check.Checker(t, "https://tallgrass-bar.example", True)
        for w in ("engines", "shopify", "merchant", "gsc", "ga4", "indexnow", "email", "reviews"):
            getattr(c, w)(True)
        self.assertFalse([r for r in c.results if r["status"] == "fail"], c.results)
        self.assertEqual(executors_mock.state_snapshot(t), before, "a live check changed the store")
        self.assertLess(sum(r["cost_usd"] for r in c.results), 0.5)

    def test_indexnow_live_path_uses_transport_send(self):
        from connectors.base import Response

        class T:
            def send(self, method, url, headers, body, timeout, follow_redirects=True):
                self.url = url
                return Response(200, {}, b"abc123")
        t = T()
        c = live_check.Checker(t, "https://shop.example", False)
        with unittest.mock.patch.dict(os.environ, {"INDEXNOW_KEY": "abc123"}):
            c.indexnow(True)
        self.assertEqual(c.results[-1]["status"], "ok", c.results)
        self.assertEqual(t.url, "https://shop.example/abc123.txt")

    def test_unknown_service_is_bad_input(self):
        rc, _ = quiet(live_check.main, ["--only", "fax"])
        self.assertEqual(rc, 2)


class EvalSuite(unittest.TestCase):
    def test_regression_is_detected_and_improvement_is_not(self):
        base = {"fixtures": {"food": {"gate_pass": 1, "red_team_warnings": 0, "content_mean_voice": 75,
                                      "pr_max_similarity": 0.5}}}
        worse = {"food": {"gate_pass": 0, "red_team_warnings": 2, "content_mean_voice": 70, "pr_max_similarity": 0.6}}
        better = {"food": {"gate_pass": 1, "red_team_warnings": 0, "content_mean_voice": 80, "pr_max_similarity": 0.4}}
        self.assertEqual(len(eval_suite.compare(worse, base)), 4)
        self.assertEqual(eval_suite.compare(better, base), [])


class EmailIdempotency(unittest.TestCase):
    """Re-running an approved changeset never sends an email twice; triage stops and threads persist."""

    def test_second_apply_sends_nothing_again(self):
        import hashlib
        import shutil
        import tempfile
        sys.path.insert(0, str(ROOT / "tests"))
        from test_executors import changeset  # noqa: E402
        rd = Path(tempfile.mkdtemp(prefix="geo-idem-"))
        (rd / "plan.json").write_text(json.dumps({"tasks": []}))
        sha = hashlib.sha256((rd / "plan.json").read_bytes()).hexdigest()
        (rd / "approval.json").write_text(json.dumps({"status": "approved", "plan_sha256": sha}))
        cs = changeset("food")
        cs["ops"] = [o for o in cs["ops"] if o["connector"] == "email"]
        (rd / "changeset.json").write_text(json.dumps(cs))
        t = fixture_transport(FIX / "food")
        os.environ["SENDER_DOMAIN_VERIFIED"] = "1"
        try:
            import executor
            for _ in range(2):
                with contextlib.redirect_stdout(io.StringIO()):
                    executor.main([str(rd), "--apply", "--today", "2030-01-01"], transport=t)
        finally:
            os.environ.pop("SENDER_DOMAIN_VERIFIED", None)
        self.assertEqual(len(executors_mock.events(t)["outbox"]), 2, "the second run re-sent emails")
        rep = json.loads((rd / "execution" / "report.json").read_text())
        self.assertTrue(all(r["status"] == "already_sent" for r in rep["ops"]), rep["ops"])
        self.assertTrue((rd / "execution" / "email_threads.json").exists())
        shutil.rmtree(rd, ignore_errors=True)


if __name__ == "__main__":
    unittest.main(verbosity=1)
