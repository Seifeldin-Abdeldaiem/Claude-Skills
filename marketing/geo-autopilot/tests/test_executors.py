#!/usr/bin/env python3
"""Offline tests for the Click-2 execution layer (stdlib unittest, no network).

    python3 tests/test_executors.py
    python3 tests/test_executors.py -k rollback

Every test runs against the stateful mock servers in connectors/executors_mock.py, seeded from
the five fictional fixture stores. They prove: dry-run sends no writes; apply verifies and
changes state; rollback restores the mock state byte-for-byte; an injected verify failure
auto-rolls back and exits 1; theme.publish is refused after a failed shopify op; review
actions other than flow.enable are refused; email rules (suppression, reply stop, SPF/DKIM
flag, irreversibility, rate limit); apply needs a matching approval.json; and no credential
reaches audit.jsonl / journal.jsonl / report.json.
"""
from __future__ import annotations

import contextlib
import hashlib
import io
import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
FIX = ROOT / "assets" / "fixtures"
sys.path.insert(0, str(SCRIPTS))

import executor  # noqa: E402
from connectors import executors_mock  # noqa: E402
from connectors.base import MockTransport  # noqa: E402
from connectors.exec_base import Refused  # noqa: E402
from connectors.mocks import fixture_transport  # noqa: E402
from connectors.reviews import ReviewsConnector  # noqa: E402
from connectors.shopify import ShopifyConnector  # noqa: E402

FIXTURES = ["food", "supplement", "apparel", "beauty", "home"]
TMP = Path(tempfile.mkdtemp(prefix="geo-exec-"))
CRED_ENVS = ["SHOPIFY_ADMIN_TOKEN", "GOOGLE_OAUTH_TOKEN", "INDEXNOW_KEY", "BING_WEBMASTER_KEY",
             "KLAVIYO_API_KEY", "GMAIL_OAUTH_TOKEN", "MSFT_OAUTH_TOKEN", "JUDGEME_API_TOKEN"]
RECIPIENT = "editor@review-site.example"


def spec(name: str) -> dict:
    return json.loads((FIX / name / "spec.json").read_text())


def changeset(name: str, *, fault_op: str | None = None, extra: list | None = None) -> dict:
    s = spec(name)
    p = s["products"][0]
    host = s["host"]
    sku = next(v["sku"] for v in p["variants"] if v.get("sku"))
    schema = ('<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product",'
              '"name":{{ product.title | json }},"brand":{"@type":"Brand","name":{{ shop.name | json }}}}</script>')
    ops = [
        {"op_id": "op-001", "connector": "shopify", "action": "theme.create_unpublished", "task_id": "T1",
         "target": {}, "payload": {"name": "GEO draft"}, "verify": {"type": "graphql_read"}},
        {"op_id": "op-002", "connector": "shopify", "action": "theme.put_file", "task_id": "T1",
         "target": {"theme": "$draft"},
         "payload": {"key": "templates/robots.txt.liquid",
                     "value": "User-agent: *\nDisallow: /cart\n\nUser-agent: OAI-SearchBot\nAllow: /\n"
                              f"\nSitemap: https://{host}/sitemap.xml\n"},
         "verify": {"type": "recrawl", "url": "/robots.txt", "expect": "OAI-SearchBot"}},
        {"op_id": "op-003", "connector": "shopify", "action": "theme.put_file", "task_id": "T2",
         "target": {"theme": "$draft"}, "payload": {"key": "snippets/geo-product-schema.liquid", "value": schema},
         "verify": {"type": "graphql_read"}},
        {"op_id": "op-004", "connector": "shopify", "action": "theme.put_file", "task_id": "T2",
         "target": {"theme": "$draft"},
         "payload": {"key": "layout/theme.liquid", "render_line": "{% render 'geo-product-schema' %}"},
         "verify": {"type": "recrawl", "url": f"/products/{p['handle']}", "jsonld_type": "Product"}},
        {"op_id": "op-005", "connector": "shopify", "action": "product.update", "task_id": "T3",
         "payload": {"handle": p["handle"], "seo": {"title": f"{p['title']} | {s['brand']}",
                                                    "description": "A clear, factual summary."}},
         "verify": {"type": "graphql_read"}},
        {"op_id": "op-006", "connector": "shopify", "action": "page.upsert", "task_id": "T4",
         "payload": {"handle": "geo-faq", "title": "Frequently asked questions",
                     "body_html": "<h2>Where do you ship?</h2><p>All 50 US states.</p>"},
         "verify": {"type": "recrawl", "url": "/pages/geo-faq", "expect": "Where do you ship?"}},
        {"op_id": "op-007", "connector": "shopify", "action": "redirect.create", "task_id": "T5",
         "payload": {"path": "/pages/old-faq", "target": "/pages/geo-faq"}, "verify": {"type": "graphql_read"}},
        {"op_id": "op-008", "connector": "merchant", "action": "product.upsert", "task_id": "T6",
         "payload": {"offerId": sku, "attributes": {"title": p["title"], "link": f"https://{host}/products/"
                                                    f"{p['handle']}", "availability": "in_stock",
                                                    "brand": s["brand"]}},
         "verify": {"type": "read_back"}},
        {"op_id": "op-009", "connector": "indexnow", "action": "ping", "task_id": "T7",
         "payload": {"urls": [f"https://{host}/pages/geo-faq"]}, "verify": {"type": "status_ok"}},
        {"op_id": "op-010", "connector": "ga4", "action": "channel_group.create", "task_id": "T8",
         "payload": {"display_name": "AI Assistants",
                     "regex": "(chatgpt\\.com|perplexity\\.ai|gemini\\.google\\.com|copilot\\.microsoft\\.com)"},
         "verify": {"type": "read_back"}},
        {"op_id": "op-011", "connector": "reviews", "action": "flow.enable", "task_id": "T9",
         "payload": {"provider": "klaviyo", "flow_id": "RvwReq01"}, "verify": {"type": "read_back"}},
        {"op_id": "op-012", "connector": "email", "action": "send", "task_id": "T10",
         "payload": {"to": RECIPIENT, "subject": f"Data for your {p['product_type']} roundup",
                     "body": "Hi - we published lab-tested facts you may find useful.", "sequence_id": "pr-1",
                     "touch": 1, "from_name": "Store team", "reply_to": "press@store.example"},
         "verify": {"type": "status_ok"}},
        {"op_id": "op-013", "connector": "email", "action": "send", "task_id": "T10",
         "payload": {"to": RECIPIENT, "subject": "Re: data for your roundup", "body": "A short follow-up.",
                     "sequence_id": "pr-1", "touch": 2, "from_name": "Store team",
                     "reply_to": "press@store.example"},
         "verify": {"type": "status_ok"}},
    ]
    ops += extra or []
    if fault_op:
        for o in ops:
            if o["op_id"] == fault_op:
                o["_mock_fault"] = True
    return {"run": f"{name}-test", "store_url": f"https://{host}", "ops": ops}


def make_run(name: str, cs: dict, approve: bool = True) -> Path:
    rd = TMP / f"{name}-{len(list(TMP.iterdir()))}"
    rd.mkdir(parents=True)
    (rd / "plan.json").write_text(json.dumps({"tasks": [{"id": "T1"}]}))
    plan_sha = hashlib.sha256((rd / "plan.json").read_bytes()).hexdigest()
    (rd / "approval.json").write_text(json.dumps({"status": "approved" if approve else "pending",
                                                  "plan_sha256": plan_sha}))
    (rd / "changeset.json").write_text(json.dumps(cs))
    (rd / "suppression.json").write_text("[]")
    return rd


def run_cli(args: list[str], transport) -> tuple[int, str, str]:
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = executor.main(args, transport=transport)
    return code, out.getvalue(), err.getvalue()


class Env:
    """Set env vars for one test and restore them afterwards."""

    def __init__(self, **kv):
        self.kv, self.old = kv, {}

    def __enter__(self):
        for k, v in self.kv.items():
            self.old[k] = os.environ.get(k)
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    def __exit__(self, *a):
        for k, v in self.old.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v


VERIFIED = Env(SENDER_DOMAIN_VERIFIED="1", GEO_MOCK_FAIL=None)


class TestDryRun(unittest.TestCase):
    def test_dry_run_sends_nothing_and_prints_emails(self):
        t = fixture_transport(FIX / "food")
        before = executors_mock.state_snapshot(t)
        rd = make_run("food", changeset("food"))
        code, out, _ = run_cli([str(rd)], t)
        self.assertEqual(code, 0, out)
        self.assertEqual(t.log, [], "dry-run must not send any request")
        self.assertEqual(executors_mock.state_snapshot(t), before)
        self.assertIn(f"To: {RECIPIENT}", out)
        self.assertIn("List-Unsubscribe", out)
        self.assertIn("unsubscribe", out.lower())
        rep = json.loads((rd / "execution" / "dry-run.json").read_text())
        self.assertEqual(rep["summary"].get("planned"), 13)
        self.assertGreaterEqual(len(rep["planned_requests"]), 13)
        self.assertFalse((rd / "execution" / "report.json").exists())


class TestApplyRollback(unittest.TestCase):
    def _apply_and_rollback(self, name: str):
        t = fixture_transport(FIX / name)
        before = executors_mock.state_snapshot(t)
        rd = make_run(name, changeset(name))
        with VERIFIED:
            code, out, err = run_cli([str(rd), "--apply"], t)
        self.assertEqual(code, 0, out + err)
        rep = json.loads((rd / "execution" / "report.json").read_text())
        statuses = {r["op_id"]: r["status"] for r in rep["ops"]}
        self.assertTrue(all(s == "verified" for s in statuses.values()), statuses)
        after = executors_mock.state_snapshot(t)
        self.assertNotEqual(after, before)
        st = t.exec_state["shop"]
        draft = [th for th in st["themes"].values() if th["name"] == "GEO draft"]
        self.assertEqual(len(draft), 1)
        self.assertIn("templates/robots.txt.liquid", draft[0]["files"])
        main = next(th for th in st["themes"].values() if th["role"] == "MAIN")
        self.assertNotIn("templates/robots.txt.liquid", main["files"], "live theme must be untouched")
        self.assertEqual(t.exec_state["reviews"]["klaviyo_flows"]["RvwReq01"]["status"], "live")
        self.assertEqual(len(executors_mock.events(t)["outbox"]), 2)
        self.assertEqual(sorted(rep["irreversible_ops"]), ["op-009", "op-012", "op-013"])
        for f in ("audit.jsonl", "journal.jsonl", "report.json"):
            self.assertTrue((rd / "execution" / f).exists(), f)
        code, out, _ = run_cli([str(rd), "--rollback", "--format", "json"], t)
        self.assertEqual(code, 0, out)
        res = json.loads(out)
        self.assertEqual(sorted(res["irreversible"]), ["op-009", "op-012", "op-013"])
        self.assertEqual(executors_mock.state_snapshot(t), before, f"{name}: rollback not byte-identical")
        return rd

    def test_food(self):
        self._apply_and_rollback("food")

    def test_supplement(self):
        self._apply_and_rollback("supplement")

    def test_apparel(self):
        self._apply_and_rollback("apparel")

    def test_beauty(self):
        self._apply_and_rollback("beauty")

    def test_home(self):
        self._apply_and_rollback("home")

    def test_publish_then_rollback(self):
        t = fixture_transport(FIX / "food")
        before = executors_mock.state_snapshot(t)
        pub = {"op_id": "op-020", "connector": "shopify", "action": "theme.publish", "target": {"theme": "$draft"},
               "verify": {"type": "recrawl", "url": "/robots.txt", "expect": "OAI-SearchBot"}}
        cs = changeset("food")
        cs["ops"] = [o for o in cs["ops"] if o["connector"] == "shopify"] + [pub]
        rd = make_run("food", cs)
        with VERIFIED:
            code, out, _ = run_cli([str(rd), "--apply"], t)
        self.assertEqual(code, 0, out)
        main = next(th for th in t.exec_state["shop"]["themes"].values() if th["role"] == "MAIN")
        self.assertEqual(main["name"], "GEO draft")
        code, out, _ = run_cli([str(rd), "--rollback"], t)
        self.assertEqual(code, 0, out)
        self.assertEqual(executors_mock.state_snapshot(t), before)


class TestFailures(unittest.TestCase):
    def test_injected_verify_failure_rolls_back(self):
        for name in FIXTURES:
            with self.subTest(fixture=name):
                t = fixture_transport(FIX / name)
                before = executors_mock.state_snapshot(t)
                cs = changeset(name, fault_op="op-005")
                cs["ops"] = [o for o in cs["ops"] if o["connector"] == "shopify"]
                rd = make_run(name, cs)
                with VERIFIED:
                    code, out, _ = run_cli([str(rd), "--apply"], t)
                self.assertEqual(code, 1, out)
                rep = json.loads((rd / "execution" / "report.json").read_text())
                st = {r["op_id"]: r["status"] for r in rep["ops"]}
                self.assertEqual(st["op-005"], "verify_failed")
                self.assertEqual(st["op-006"], "refused")
                self.assertTrue(rep["rolled_back"])
                self.assertEqual(executors_mock.state_snapshot(t), before)

    def test_env_fault_injection(self):
        t = fixture_transport(FIX / "beauty")
        before = executors_mock.state_snapshot(t)
        cs = changeset("beauty")
        cs["ops"] = [o for o in cs["ops"] if o["connector"] in ("shopify", "ga4")]
        rd = make_run("beauty", cs)
        with Env(SENDER_DOMAIN_VERIFIED="1", GEO_MOCK_FAIL="channel_group.create"):
            code, out, _ = run_cli([str(rd), "--apply"], t)
        self.assertEqual(code, 1, out)
        rep = json.loads((rd / "execution" / "report.json").read_text())
        st = {r["op_id"]: r["status"] for r in rep["ops"]}
        self.assertEqual(st["op-010"], "verify_failed")
        self.assertEqual(st["op-005"], "verified")
        self.assertEqual(t.exec_state["ga4"]["channelGroups"], {})
        run_cli([str(rd), "--rollback"], t)
        self.assertEqual(executors_mock.state_snapshot(t), before)

    def test_publish_refused_after_failed_op(self):
        t = fixture_transport(FIX / "food")
        exec_dir = TMP / "publish-refused"
        c = ShopifyConnector(mode="apply", transport=t, audit_dir=exec_dir, ctx={"store_url": "https://x"})
        c.apply_op({"op_id": "a", "action": "theme.create_unpublished", "payload": {}})
        c.mark("a", "theme.create_unpublished", True)
        with self.assertRaises(Exception):
            c.apply_op({"op_id": "b", "action": "product.update",
                        "payload": {"handle": "no-such-product", "title": "x"}})
        with self.assertRaises(Refused):
            c.apply_op({"op_id": "c", "action": "theme.publish", "target": {"theme": "$draft"}})
        main = next(th for th in t.exec_state["shop"]["themes"].values() if th["role"] == "MAIN")
        self.assertEqual(main["name"], "Dawn")

    def test_publish_skipped_in_executor_after_failure(self):
        t = fixture_transport(FIX / "home")
        before = executors_mock.state_snapshot(t)
        cs = changeset("home", fault_op="op-003")
        cs["ops"] = [o for o in cs["ops"] if o["connector"] == "shopify"] + [
            {"op_id": "op-020", "connector": "shopify", "action": "theme.publish", "target": {"theme": "$draft"}}]
        rd = make_run("home", cs)
        with VERIFIED:
            code, out, _ = run_cli([str(rd), "--apply"], t)
        self.assertEqual(code, 1)
        rep = json.loads((rd / "execution" / "report.json").read_text())
        self.assertEqual({r["op_id"]: r["status"] for r in rep["ops"]}["op-020"], "refused")
        self.assertEqual(executors_mock.state_snapshot(t), before)

    def test_review_actions_other_than_flow_enable_refused(self):
        t = fixture_transport(FIX / "supplement")
        c = ReviewsConnector(mode="apply", transport=t)
        for action in ("review.create", "review.edit", "review.import", "reviews.buy", "flow.create"):
            with self.assertRaises(Refused):
                c.apply_op({"op_id": "x", "action": action, "payload": {"provider": "judgeme"}})
        with self.assertRaises(Refused):
            c.apply_op({"op_id": "y", "action": "flow.enable",
                        "payload": {"provider": "klaviyo", "flow_id": "RvwReq01", "min_rating": 4}})
        with self.assertRaises(Refused):  # not a review-request flow
            c.apply_op({"op_id": "z", "action": "flow.enable", "payload": {"provider": "klaviyo", "flow_id": "Welc01"}})
        cs = {"run": "r", "ops": [{"op_id": "op-1", "connector": "reviews", "action": "review.create",
                                   "payload": {"provider": "judgeme", "rating": 5}}]}
        rd = make_run("supplement", cs)
        with VERIFIED:
            code, out, _ = run_cli([str(rd), "--apply"], t)
        self.assertEqual(code, 1)
        self.assertIn("refused", out)

    def test_judgeme_is_a_manual_step(self):
        # Judge.me documents no store-wide review-request switch: no HTTP call, a click path instead
        t = fixture_transport(FIX / "apparel")
        before = executors_mock.state_snapshot(t)
        rd = make_run("apparel", {"run": "r", "ops": [
            {"op_id": "op-1", "connector": "reviews", "action": "flow.enable", "payload": {"provider": "judge.me"},
             "verify": {"type": "read_back"}}]})
        n = len(t.log)
        with VERIFIED:
            self.assertEqual(run_cli([str(rd), "--apply"], t)[0], 0)
        self.assertFalse([e for e in t.log[n:] if "judge.me" in e["url"]])
        rep = json.loads((rd / "execution" / "report.json").read_text())
        self.assertEqual(rep["ops"][0]["status"], "manual")
        self.assertIn("Judge.me", rep["ops"][0]["instructions"])
        self.assertEqual(executors_mock.state_snapshot(t), before)


class TestEmail(unittest.TestCase):
    def _email_cs(self, name="food"):
        cs = changeset(name)
        cs["ops"] = [o for o in cs["ops"] if o["connector"] == "email"]
        return cs

    def test_suppression_honoured(self):
        t = fixture_transport(FIX / "food")
        rd = make_run("food", self._email_cs())
        (rd / "suppression.json").write_text(json.dumps({"addresses": [RECIPIENT.upper()]}))
        with VERIFIED:
            code, out, _ = run_cli([str(rd), "--apply"], t)
        self.assertEqual(code, 0, out)
        self.assertEqual(executors_mock.events(t)["outbox"], [])
        rep = json.loads((rd / "execution" / "report.json").read_text())
        self.assertEqual({r["status"] for r in rep["ops"]}, {"suppressed"})

    def test_sequence_stops_after_reply(self):
        t = fixture_transport(FIX / "food")
        executors_mock.add_reply(t, RECIPIENT, "Thanks, I'll take a look next week.")
        rd = make_run("food", self._email_cs())
        with VERIFIED:
            code, out, _ = run_cli([str(rd), "--apply"], t)
        self.assertEqual(code, 0, out)
        self.assertEqual(len(executors_mock.events(t)["outbox"]), 1)
        rep = json.loads((rd / "execution" / "report.json").read_text())
        st = {r["op_id"]: r["status"] for r in rep["ops"]}
        self.assertEqual(st, {"op-012": "verified", "op-013": "sequence_stopped"})

    def test_opt_out_reply_adds_to_suppression(self):
        t = fixture_transport(FIX / "home")
        executors_mock.add_reply(t, RECIPIENT, "Please unsubscribe me.")
        rd = make_run("home", self._email_cs("home"))
        with VERIFIED:
            run_cli([str(rd), "--apply"], t)
        self.assertIn(RECIPIENT, json.loads((rd / "suppression.json").read_text()))
        rep = json.loads((rd / "execution" / "report.json").read_text())
        self.assertEqual(rep["ops"][1]["status"], "sequence_stopped")
        self.assertIn("opted out", rep["ops"][1]["note"])

    def test_refused_without_sender_domain_verified(self):
        t = fixture_transport(FIX / "food")
        rd = make_run("food", self._email_cs())
        with Env(SENDER_DOMAIN_VERIFIED=None, GEO_MOCK_FAIL=None):
            code, out, _ = run_cli([str(rd), "--apply"], t)
            self.assertEqual(code, 1)
            self.assertEqual(executors_mock.events(t)["outbox"], [])
            self.assertIn("SPF/DKIM", out)
            code, out, _ = run_cli([str(rd)], t)  # dry-run still allowed
            self.assertEqual(code, 0, out)

    def test_irreversible_reported_and_message_shape(self):
        t = fixture_transport(FIX / "food")
        rd = make_run("food", self._email_cs())
        with VERIFIED:
            code, out, _ = run_cli([str(rd), "--apply"], t)
        self.assertEqual(code, 0)
        self.assertIn("Irreversible", out)
        box = executors_mock.events(t)["outbox"]
        self.assertTrue(all(m["list_unsubscribe"].startswith("<mailto:") for m in box))
        self.assertTrue(all("unsubscribe" in m["body"].lower() for m in box))
        self.assertEqual(box[0]["threadId"], box[1]["threadId"], "touch 2 stays in the same thread")
        code, out, _ = run_cli([str(rd), "--rollback", "--format", "json"], t)
        self.assertEqual(sorted(json.loads(out)["irreversible"]), ["op-012", "op-013"])

    def test_rate_limit_exit_3(self):
        t = fixture_transport(FIX / "food")
        rd = make_run("food", self._email_cs())
        with VERIFIED:
            code, out, _ = run_cli([str(rd), "--apply", "--email-rate", "1"], t)
        self.assertEqual(code, 3, out)
        self.assertEqual(len(executors_mock.events(t)["outbox"]), 1)


class TestContract(unittest.TestCase):
    def test_apply_refused_without_matching_approval(self):
        t = fixture_transport(FIX / "food")
        before = executors_mock.state_snapshot(t)
        rd = make_run("food", changeset("food"), approve=False)
        with VERIFIED:
            self.assertEqual(run_cli([str(rd), "--apply"], t)[0], 1)
        rd2 = make_run("food", changeset("food"))
        (rd2 / "plan.json").write_text(json.dumps({"tasks": [{"id": "T1"}, {"id": "sneaky"}]}))
        with VERIFIED:
            code, _, err = run_cli([str(rd2), "--apply"], t)
        self.assertEqual(code, 1)
        self.assertIn("plan_sha256", err)
        rd3 = make_run("food", changeset("food"))
        (rd3 / "approval.json").unlink()
        with VERIFIED:
            self.assertEqual(run_cli([str(rd3), "--apply"], t)[0], 1)
        self.assertEqual(t.log, [])
        self.assertEqual(executors_mock.state_snapshot(t), before)

    def test_bad_input_exit_2(self):
        t = MockTransport()
        rd = make_run("food", {"ops": [{"op_id": "x", "connector": "ftp", "action": "put"}]})
        self.assertEqual(run_cli([str(rd)], t)[0], 2)
        (rd / "changeset.json").write_text("{not json")
        self.assertEqual(run_cli([str(rd)], t)[0], 2)
        self.assertEqual(run_cli([str(TMP / "missing-dir")], t)[0], 2)

    def test_only_filter(self):
        t = fixture_transport(FIX / "food")
        rd = make_run("food", changeset("food"))
        with VERIFIED:
            code, _, _ = run_cli([str(rd), "--apply", "--only", "merchant"], t)
        self.assertEqual(code, 0)
        rep = json.loads((rd / "execution" / "report.json").read_text())
        self.assertEqual(rep["summary"], {"skipped": 12, "verified": 1})

    def test_credentials_never_logged(self):
        t = fixture_transport(FIX / "supplement")
        rd = make_run("supplement", changeset("supplement", extra=[
            {"op_id": "op-030", "connector": "bing", "action": "url.submit",
             "payload": {"site": "https://quillmoor.example", "urls": ["https://quillmoor.example/"]}},
            {"op_id": "op-031", "connector": "gsc", "action": "sitemap.submit",
             "payload": {"site": "https://quillmoor.example/", "feedpath": "https://quillmoor.example/sitemap.xml"},
             "verify": {"type": "read_back"}}]))
        with VERIFIED:
            code, out, _ = run_cli([str(rd), "--apply"], t)
        self.assertEqual(code, 0, out)
        run_cli([str(rd), "--rollback"], t)
        secrets = [f"mock-{e.lower()}" for e in CRED_ENVS]
        for f in sorted((rd / "execution").iterdir()):
            text = f.read_text()
            for s in secrets:
                self.assertNotIn(s, text, f"{s} leaked into {f.name}")
        audit = (rd / "execution" / "audit.jsonl").read_text()
        self.assertIn("REDACTED", audit)
        self.assertTrue(executors_mock.events(t)["bing"])

    def test_help(self):
        import subprocess
        for script in ("executor.py", "connectors/shopify.py", "connectors/merchant.py",
                       "connectors/search_console.py", "connectors/ga4.py", "connectors/reviews.py",
                       "connectors/email_out.py", "connectors/executors_mock.py"):
            p = subprocess.run([sys.executable, str(SCRIPTS / script), "--help"], capture_output=True, text=True)
            self.assertEqual(p.returncode, 0, f"{script}: {p.stderr}")


def tearDownModule():
    shutil.rmtree(TMP, ignore_errors=True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
