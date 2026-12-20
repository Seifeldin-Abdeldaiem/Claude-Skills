#!/usr/bin/env python3
"""Wire-format conformance tests for the corrections in references/api-verification-2026-12.md.

    python3 -m unittest tests.test_api_conformance

Each class covers one checklist item: the request shape each connector sends, the response shape
its parser reads (served by the provider-shaped mocks), and the policy that goes with it. Offline:
the only socket opened is a local http.server for the no-redirect transport test.
"""
from __future__ import annotations

import contextlib
import csv
import hashlib
import http.server
import io
import json
import os
import shutil
import sys
import tempfile
import threading
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
FIX = ROOT / "assets" / "fixtures"
sys.path.insert(0, str(SCRIPTS))
sys.path.insert(0, str(SCRIPTS / "ops"))

import agent_ready  # noqa: E402
import ai_feeds  # noqa: E402
import asset_builder  # noqa: E402
import catalog_optimizer  # noqa: E402
import changeset_builder  # noqa: E402
import client_view  # noqa: E402
import crawler_logs as cl  # noqa: E402
import executor  # noqa: E402
import geo_auditor  # noqa: E402
import geo_crawler  # noqa: E402
import live_check  # noqa: E402
import agency  # noqa: E402
import client_config  # noqa: E402
import envspec  # noqa: E402
from connectors import executors_mock  # noqa: E402
from connectors import engines as eng  # noqa: E402
from connectors import merchant, reviews, shopify  # noqa: E402
from connectors.base import Connector, HttpTransport, MockTransport  # noqa: E402
from connectors.engines import EngineClient, mock_engines  # noqa: E402
from connectors.mocks import fixture_transport  # noqa: E402

STORE = FIX / "home" / "store"
ANSWERS = {"rules": [{"id": "default", "variants": [
    {"text": "Fennmoor linen sheets are a good pick for hot sleepers.",
     "citations": ["https://fennmoor.example/products/linen-sheet-set", "https://www.wirecutter.example/linen"]}]}]}


class Env:
    def __init__(self, **kv):
        self.kv, self.old = kv, {}

    def __enter__(self):
        for k, v in self.kv.items():
            self.old[k] = os.environ.get(k)
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        return self

    def __exit__(self, *a):
        for k, v in self.old.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v


def engines_transport() -> MockTransport:
    t = MockTransport()
    mock_engines(t, ANSWERS)
    return t


def capture(t: MockTransport, host: str) -> list[dict]:
    """Wrap a registered handler to record each request (path, headers, json body)."""
    seen: list[dict] = []
    inner = t.handlers[host]

    def h(method, path, q, headers, body):
        seen.append({"method": method, "path": path, "headers": headers,
                     "body": json.loads(body) if body else None})
        return inner(method, path, q, headers, body)
    t.register(host, h)
    return seen


# =========================================================================== 1. Perplexity
class TestPerplexityAgentAPI(unittest.TestCase):
    def test_request_shape(self):
        t = engines_transport()
        seen = capture(t, "api.perplexity.ai")
        rec = EngineClient("perplexity", transport=t, models={"perplexity": "perplexity/sonar"}).ask("best linen sheets")
        self.assertEqual(rec["status"], "ok")
        req = seen[0]
        self.assertEqual(req["path"], "/v1/agent")
        self.assertEqual(req["body"]["model"], "perplexity/sonar")
        self.assertEqual(req["body"]["input"], "best linen sheets")
        self.assertIn({"type": "web_search"}, req["body"]["tools"])
        self.assertNotIn("messages", req["body"])

    def test_typed_output_parsed(self):
        rec = EngineClient("perplexity", transport=engines_transport()).ask("best linen sheets")
        urls = [c["url"] for c in rec["citations"]]
        self.assertEqual(urls, ANSWERS["rules"][0]["variants"][0]["citations"])
        self.assertEqual(len(rec["searched"]), 2)
        self.assertTrue(rec["text"].startswith("Fennmoor"))
        self.assertFalse(any(c["title"].isdigit() for c in rec["citations"]))

    def test_bare_sonar_id_is_rejected_by_agent_api(self):
        rec = EngineClient("perplexity", transport=engines_transport(), models={"perplexity": "sonar"}).ask("q")
        self.assertTrue(rec["status"].startswith("error: HTTP 400"), rec["status"])

    def test_parser_defensive_layouts(self):
        raw = {"output": [
            {"type": "search_results", "search_results": [{"url": "https://a.example/x", "title": "A"}]},
            {"type": "message", "content": [{"type": "output_text", "text": "Answer.", "annotations": []}]}]}
        rec = eng.parse_perplexity(raw)
        self.assertEqual(rec["citations"], [{"url": "https://a.example/x", "title": "A"}])  # sources stand in
        legacy = {"choices": [{"message": {"content": "Old"}}], "citations": ["https://b.example/"],
                  "usage": {"prompt_tokens": 1, "completion_tokens": 2}}
        self.assertEqual(eng.parse_perplexity(legacy)["citations"][0]["url"], "https://b.example/")

    def test_model_env_documented(self):
        self.assertIn("perplexity/sonar", envspec.BY_NAME["GEO_PERPLEXITY_MODEL"].purpose)


# =========================================================================== 2. Gemini redirects
class TestGeminiRedirects(unittest.TestCase):
    def test_mock_emits_redirects_and_client_resolves_them(self):
        t = engines_transport()
        seen = capture(t, "generativelanguage.googleapis.com")
        c = EngineClient("gemini", transport=t)
        rec = c.ask("best linen sheets")
        raw_uris = [ch["web"]["uri"] for ch in
                    rec["raw"]["candidates"][0]["groundingMetadata"]["groundingChunks"]]
        self.assertTrue(all(u.startswith(f"https://{eng.GEMINI_REDIRECT_HOST}/") for u in raw_uris))
        self.assertEqual([x["url"] for x in rec["citations"]], ANSWERS["rules"][0]["variants"][0]["citations"])
        self.assertTrue(all(x["resolved"] for x in rec["citations"]))
        self.assertFalse(any(eng.GEMINI_REDIRECT_HOST in x["url"] for x in rec["citations"]))
        self.assertTrue(seen)

    def test_per_run_cache(self):
        t = engines_transport()
        c = EngineClient("gemini", transport=t)
        c.ask("best linen sheets")
        n = sum(1 for e in t.log if eng.GEMINI_REDIRECT_HOST in e["url"])
        c._resolve_gemini([{"url": u, "title": ""} for u in list(c._redirects)])
        self.assertEqual(sum(1 for e in t.log if eng.GEMINI_REDIRECT_HOST in e["url"]), n)

    def test_unresolvable_falls_back_to_title_domain(self):
        t = engines_transport()
        t.register(eng.GEMINI_REDIRECT_HOST, lambda *a: (404, {"error": "expired"}))
        c = EngineClient("gemini", transport=t)
        rec = c.ask("best linen sheets")
        self.assertEqual([x["url"] for x in rec["citations"]],
                         ["https://fennmoor.example/", "https://www.wirecutter.example/"])
        self.assertTrue(all(x["resolved"] is False for x in rec["citations"]))
        # no usable title: the citation is dropped, never counted as the redirect host
        out = c._resolve_gemini([{"url": f"https://{eng.GEMINI_REDIRECT_HOST}/grounding-api-redirect/zz",
                                  "title": "Some Page Title"}])
        self.assertEqual(out, [])

    def test_http_transport_no_redirect_option(self):
        class H(http.server.BaseHTTPRequestHandler):
            def do_GET(self):  # noqa: N802
                if self.path == "/r":
                    self.send_response(302)
                    self.send_header("Location", f"http://127.0.0.1:{self.server.server_port}/target")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                else:
                    body = b"target page"
                    self.send_response(200)
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)

            def log_message(self, *a):
                pass

        srv = http.server.HTTPServer(("127.0.0.1", 0), H)
        th = threading.Thread(target=srv.serve_forever, daemon=True)
        th.start()
        try:
            base = f"http://127.0.0.1:{srv.server_port}"
            with Env(NO_PROXY="127.0.0.1", no_proxy="127.0.0.1"):
                tr = HttpTransport()
                followed = tr.send("GET", base + "/r", {}, None, 5)
                stopped = tr.send("GET", base + "/r", {}, None, 5, follow_redirects=False)
                via = Connector(transport=tr).call("GET", base + "/r", follow_redirects=False)
        finally:
            srv.shutdown()
            srv.server_close()
            th.join(5)
        self.assertEqual((followed.status, followed.body), (200, b"target page"))  # default unchanged
        self.assertEqual(stopped.status, 302)
        self.assertEqual(stopped.header("location"), base + "/target")
        self.assertEqual(via.status, 302)

    def test_preflight_host_listed(self):
        self.assertIn(eng.GEMINI_REDIRECT_HOST, envspec.HOSTS["gemini"])


# =========================================================================== 3. Grok
class TestGrok(unittest.TestCase):
    def test_registered_everywhere(self):
        self.assertIn("grok", eng.ENGINES)
        self.assertEqual(eng.EST_COST["grok"], 0.04)
        self.assertEqual(eng.MODEL_ENV["grok"], "GEO_XAI_MODEL")
        self.assertEqual(live_check.ENGINE_KEYS["grok"], ["XAI_API_KEY"])
        self.assertEqual(envspec.ENGINE_VARS["grok"], ("XAI_API_KEY", "GEO_XAI_MODEL"))
        for v in ("XAI_API_KEY", "GEO_XAI_MODEL", "GEO_XAI_X_SEARCH"):
            self.assertIn(v, envspec.BY_NAME)
            self.assertRegex((ROOT / "deploy" / "geo.env.example").read_text(), rf"(?m)^{v}=$")
        self.assertIn("grok", client_config.ENGINES)
        self.assertIn("grok", agency.ALL_ENGINES)
        scale = next(t for t in agency.DEFAULT["tiers"] if t["id"] == "scale")
        self.assertIn("grok", scale["engines"])
        self.assertEqual(client_view.ENGINES["grok"], "Grok")
        self.assertIn("api.x.ai", envspec.HOSTS["grok"])

    def test_request_shape_and_x_search_flag(self):
        t = engines_transport()
        seen = capture(t, "api.x.ai")
        with Env(GEO_XAI_X_SEARCH=None):
            EngineClient("grok", transport=t).ask("best linen sheets")
        with Env(GEO_XAI_X_SEARCH="1"):
            EngineClient("grok", transport=t).ask("best linen sheets")
        self.assertEqual(seen[0]["path"], "/v1/responses")
        self.assertEqual(seen[0]["body"]["tools"], [{"type": "web_search"}])
        self.assertEqual(seen[1]["body"]["tools"], [{"type": "web_search"}, {"type": "x_search"}])
        self.assertTrue(seen[0]["headers"]["authorization"].startswith("Bearer "))

    def test_only_in_text_annotations_count(self):
        rec = EngineClient("grok", transport=engines_transport()).ask("best linen sheets")
        urls = [c["url"] for c in rec["citations"]]
        self.assertEqual(urls, ANSWERS["rules"][0]["variants"][0]["citations"])
        self.assertNotIn("https://x.com/i/status/1", urls)
        self.assertIn("https://x.com/i/status/1", [c["url"] for c in rec["searched"]])
        self.assertTrue(all(c["title"] == "" for c in rec["citations"]))  # numeric labels are not titles

    def test_parse_grok_offsets(self):
        raw = {"output": [{"type": "message", "content": [{"type": "output_text", "text": "abc", "annotations": [
            {"type": "url_citation", "url": "https://in.example/", "start_index": 0, "end_index": 3},
            {"type": "url_citation", "url": "https://out.example/", "start_index": 10, "end_index": 12},
            {"type": "url_citation", "url": "https://none.example/"}]}]}],
            "citations": ["https://top.example/"]}
        rec = eng.parse_grok(raw)
        self.assertEqual([c["url"] for c in rec["citations"]], ["https://in.example/"])
        self.assertEqual({c["url"] for c in rec["searched"]},
                         {"https://out.example/", "https://none.example/", "https://top.example/"})


# =========================================================================== 4. Anthropic
class TestAnthropic(unittest.TestCase):
    def test_pause_turn_is_continued_and_bounded(self):
        t = engines_transport()
        calls: list[dict] = []

        def h(method, path, q, headers, body):
            b = json.loads(body)
            calls.append(b)
            n = len(calls)
            return 200, {"type": "message", "stop_reason": "pause_turn" if n < 10 else "end_turn",
                         "content": [{"type": "text", "text": f"part{n} ",
                                      "citations": [{"url": f"https://s{n}.example/", "title": ""}]}],
                         "usage": {"input_tokens": 1, "output_tokens": 1}}
        t.register("api.anthropic.com", h)
        rec = EngineClient("claude", transport=t).ask("best linen sheets")
        self.assertEqual(len(calls), 1 + eng.ANTHROPIC_MAX_CONTINUATIONS)
        self.assertEqual(calls[1]["messages"][0], {"role": "user", "content": "best linen sheets"})
        self.assertEqual(calls[1]["messages"][1]["role"], "assistant")
        self.assertEqual(rec["text"], "part1 part2 part3 ")
        self.assertEqual(len(rec["citations"]), 3)
        self.assertEqual(rec["status"], "paused")  # still paused after the bounded continuations
        self.assertEqual(rec["usage"]["continuations"], 2)

    def test_pause_then_end(self):
        t = engines_transport()
        n = {"i": 0}

        def h(method, path, q, headers, body):
            n["i"] += 1
            return 200, {"stop_reason": "pause_turn" if n["i"] == 1 else "end_turn",
                         "content": [{"type": "text", "text": "x"}], "usage": {}}
        t.register("api.anthropic.com", h)
        rec = EngineClient("claude", transport=t).ask("q")
        self.assertEqual((rec["status"], n["i"]), ("ok", 2))

    def test_fallbacks_only_where_supported(self):
        t = engines_transport()
        seen = capture(t, "api.anthropic.com")
        with Env(GEO_ANTHROPIC_FALLBACKS=None):
            ok = EngineClient("claude", transport=t, models={"claude": "claude-haiku-5-5"}).ask("q")
            EngineClient("claude", transport=t, models={"claude": "claude-sonnet-5-5"}).ask("q")
        self.assertEqual(ok["status"], "ok")
        self.assertNotIn("fallbacks", seen[0]["body"])
        self.assertNotIn("anthropic-beta", seen[0]["headers"])
        self.assertEqual(seen[1]["body"]["fallbacks"], "default")
        self.assertIn("server-side-fallback", seen[1]["headers"]["anthropic-beta"])
        with Env(GEO_ANTHROPIC_FALLBACKS="0"):
            EngineClient("claude", transport=t, models={"claude": "claude-sonnet-5-5"}).ask("q")
        self.assertNotIn("fallbacks", seen[2]["body"])
        with Env(GEO_ANTHROPIC_FALLBACKS="1"):  # forced on for Haiku: the mock refuses, as the API would
            rec = EngineClient("claude", transport=t, models={"claude": "claude-haiku-5-5"}).ask("q")
        self.assertTrue(rec["status"].startswith("error: HTTP 400"))


# =========================================================================== 5. AI feeds
def feed_run(tmp: Path, research: dict | None) -> Path:
    rd = tmp / "run"
    rd.mkdir(parents=True)
    crawl = geo_crawler.crawl("https://fennmoor.example", geo_crawler.DirFetcher(STORE), 40)
    (rd / "crawl.json").write_text(json.dumps(crawl), encoding="utf-8")
    res = catalog_optimizer.optimize(crawl, [], "Fennmoor", 25, "home")
    catalog_optimizer.write_outputs(res, rd / "assets" / "catalog", crawl["url"], "Fennmoor", [], 25)
    if research is not None:
        (rd / "research.json").write_text(json.dumps(research), encoding="utf-8")
    return rd


class TestOpenAIFeed(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="geo-conf-feed-"))

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def build(self, research):
        rd = feed_run(self.tmp, research)
        crawl = json.loads((rd / "crawl.json").read_text())
        feed = ai_feeds.build_feed(rd, crawl)
        ai_feeds.write_feed(feed, rd / "assets" / "feeds")
        return rd, crawl, feed

    def test_field_names_and_required(self):
        self.assertEqual(ai_feeds.FIELD_MAP["id"], "item_id")
        self.assertEqual(ai_feeds.FIELD_MAP["link"], "url")
        self.assertIn("is_eligible_search", ai_feeds.FIELD_MAP.values())
        self.assertIn("is_eligible_checkout", ai_feeds.FIELD_MAP.values())
        for k in ("brand", "seller_name", "target_countries", "store_country"):
            self.assertIn(k, ai_feeds.REQUIRED)
        self.assertEqual(ai_feeds.AVAILABILITY, {"in_stock", "out_of_stock", "pre_order", "backorder", "unknown"})
        self.assertEqual(ai_feeds.norm_availability("preorder"), "pre_order")
        self.assertEqual(ai_feeds.norm_availability("Pre-Order"), "pre_order")

    def test_rows_written_with_client_confirmed_seller(self):
        rd, _, feed = self.build({"locales": ["en-US", "en-GB"],
                                  "brand_answers": {"seller_name": {"value": "Fennmoor Home"}, "store_country": "us"}})
        self.assertTrue(feed["items"])
        with open(rd / "assets" / "feeds" / "openai_product_feed.jsonl", encoding="utf-8") as fh:
            row = json.loads(fh.readline())
        for k in ("item_id", "url", "is_eligible_search", "is_eligible_checkout", "seller_name",
                  "target_countries", "store_country", "brand"):
            self.assertIn(k, row)
        for old in ("id", "link", "enable_search", "enable_checkout"):
            self.assertNotIn(old, row)
        self.assertEqual(row["is_eligible_checkout"], "false")
        self.assertEqual(row["target_countries"], ["US", "GB"])
        self.assertEqual(row["store_country"], "US")
        self.assertIn(row["availability"], ai_feeds.AVAILABILITY)
        with open(rd / "assets" / "feeds" / "openai_product_feed.csv", newline="", encoding="utf-8") as fh:
            self.assertEqual(next(csv.DictReader(fh))["target_countries"], "US,GB")

    def test_unknown_seller_is_a_client_question_not_a_guess(self):
        rd, crawl, feed = self.build({"locales": ["en-US"]})
        self.assertEqual(feed["items"], [])
        reasons = " ".join(r for e in feed["excluded"] for r in e["reasons"])
        self.assertIn("missing seller_name (client question", reasons)
        self.assertIn("missing store_country (client question", reasons)
        rep = ai_feeds.readiness(crawl, feed)
        st = {r["id"]: r for p in rep["programs"].values() for r in p["requirements"]}
        self.assertEqual(st["CG-seller"]["status"], "human")
        self.assertEqual(st["CG-country"]["status"], "human")
        self.assertNotIn("fennmoor", json.dumps(feed["seller"]).lower())

    def test_preorder_rows_accepted_and_ucp_wording(self):
        rd = feed_run(self.tmp, {"locales": ["en-US"], "brand_answers": {"seller_name": "Fennmoor Home",
                                                                         "store_country": "US"}})
        path = rd / "assets" / "catalog" / "merchant_feed.csv"
        with open(path, newline="", encoding="utf-8") as fh:
            rows = list(csv.DictReader(fh))
            cols = list(rows[0].keys())
        rows[0]["availability"] = "preorder"
        rows[1]["brand"] = ""
        with open(path, "w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=cols)
            w.writeheader()
            w.writerows(rows)
        crawl = json.loads((rd / "crawl.json").read_text())
        feed = ai_feeds.build_feed(rd, crawl)
        by_id = {i["id"]: i for i in feed["items"]}
        self.assertEqual(by_id[rows[0]["id"]]["availability"], "pre_order")
        ex = {e["id"]: " ".join(e["reasons"]) for e in feed["excluded"]}
        self.assertIn("missing brand", ex[rows[1]["id"]])
        rep = ai_feeds.readiness(crawl, feed)
        st = {r["id"]: r for p in rep["programs"].values() for r in p["requirements"]}
        self.assertIn("checkout_eligibility", st["GU-native-commerce"]["requirement"])
        crawl["platform"] = "custom"
        act = {r["id"]: r for p in ai_feeds.readiness(crawl, feed)["programs"].values()
               for r in p["requirements"]}["GU-native-commerce"]["action"]
        self.assertIn("supplemental data source", act)
        self.assertNotIn("LIVE-VERIFY", act)
        self.assertIn("SFTP", st["CG-apply"]["action"])


# =========================================================================== 6. Shopify
class TestShopifyVersion(unittest.TestCase):
    def test_default_version_and_exemption_note(self):
        self.assertEqual(shopify.DEFAULT_API_VERSION, "2026-10")
        self.assertIn("theme-modification exemption", shopify.__doc__)


# =========================================================================== 7. Reviews
class TestReviews(unittest.TestCase):
    def test_manual_providers_make_no_request(self):
        for prov, host in (("judgeme", "judge.me"), ("okendo", "api.okendo.io"), ("yotpo", "api.yotpo.com")):
            t = fixture_transport(FIX / "apparel")
            c = reviews.ReviewsConnector(mode="apply", transport=t)
            res = c.apply_op({"op_id": "x", "action": "flow.enable", "payload": {"provider": prov}})
            self.assertEqual(res["status"], "manual", prov)
            self.assertIn(" > ", res["instructions"])
            self.assertFalse([e for e in t.log if host in e["url"]], prov)
            ok, detail = c.verify_op({"op_id": "x", "verify": {"type": "read_back"},
                                      "payload": {"provider": prov}})
            self.assertTrue(ok)
            self.assertIn("manual", detail)
        self.assertIn("manual", executor.NOT_SENT)

    def test_klaviyo_revision_sent(self):
        self.assertEqual(reviews.KLAVIYO_REVISION, "2026-10-15")
        t = fixture_transport(FIX / "apparel")
        seen = capture(t, "a.klaviyo.com")
        c = reviews.ReviewsConnector(mode="apply", transport=t)
        c.apply_op({"op_id": "k", "action": "flow.enable", "payload": {"provider": "klaviyo", "flow_id": "RvwReq01"}})
        self.assertTrue(seen)
        self.assertTrue(all(s["headers"]["revision"] == "2026-10-15" for s in seen))
        self.assertEqual(t.exec_state["reviews"]["klaviyo_flows"]["RvwReq01"]["status"], "live")

    def test_changeset_lists_manual_provider_as_human_step(self):
        for research, want_op in (({"analytics": {"review_provider": "okendo", "review_flow_id": "seq1"}}, False),
                                  ({"analytics": {"review_provider": "klaviyo", "review_flow_id": "R1"}}, True)):
            b = changeset_builder.Builder.__new__(changeset_builder.Builder)
            b.ops, b.changes, b.human, b.research = [], [], [], research
            b.measurement()
            rv = [o for o in b.ops if o["connector"] == "reviews"]
            self.assertEqual(bool(rv), want_op)
            if not want_op:
                step = next(h for h in b.human if "review requests" in h["what"])
                self.assertIn("Okendo", step["what"])
                self.assertIn(" > ", step["why"])


# =========================================================================== 8. Email threading
class TestEmailThreading(unittest.TestCase):
    def test_follow_up_headers_and_subject(self):
        t = fixture_transport(FIX / "food")
        tmp = Path(tempfile.mkdtemp(prefix="geo-conf-mail-"))
        try:
            rd = tmp / "run"
            rd.mkdir()
            (rd / "plan.json").write_text(json.dumps({"tasks": [{"id": "T1"}]}))
            sha = hashlib.sha256((rd / "plan.json").read_bytes()).hexdigest()
            (rd / "approval.json").write_text(json.dumps({"status": "approved", "plan_sha256": sha}))
            to = "editor@review-site.example"
            base = {"to": to, "sequence_id": "pr-1", "from_name": "Store team", "reply_to": "press@store.example"}
            ops = [{"op_id": f"op-{i}", "connector": "email", "action": "send", "task_id": "T1",
                    "payload": {**base, "touch": i, "subject": s, "body": f"Touch {i}."},
                    "verify": {"type": "status_ok"}}
                   for i, s in ((1, "Data for your linen roundup"), (2, "Re: RE: something else"),
                                (3, "Following up"))]
            (rd / "changeset.json").write_text(json.dumps({"run": "r", "ops": ops}))
            (rd / "suppression.json").write_text("[]")
            out = io.StringIO()
            with Env(SENDER_DOMAIN_VERIFIED="1", GEO_MOCK_FAIL=None), contextlib.redirect_stdout(out):
                code = executor.main([str(rd), "--apply"], transport=t)
            self.assertEqual(code, 0, out.getvalue())
            box = executors_mock.events(t)["outbox"]
            self.assertEqual(len(box), 3)
            first, second, third = box
            self.assertEqual(first["subject"], "Data for your linen roundup")
            self.assertIsNone(first["in_reply_to"])
            self.assertEqual(second["subject"], "Re: Data for your linen roundup")
            self.assertEqual(third["subject"], "Re: Data for your linen roundup")
            self.assertEqual(second["in_reply_to"], first["message_id"])
            self.assertEqual(second["references"], first["message_id"])
            self.assertEqual(third["in_reply_to"], second["message_id"])
            self.assertTrue(third["references"].startswith(first["message_id"]))
            self.assertEqual({m["threadId"] for m in box}, {first["threadId"]})  # Gmail kept one thread
            threads = json.loads((rd / "execution" / "email_threads.json").read_text())
            rec = threads[f"pr-1|{to}"]
            self.assertEqual(rec["thread_id"], first["threadId"])
            self.assertEqual(rec["message_ids"], [m["message_id"] for m in box])
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_old_threads_file_format_still_loads(self):
        from connectors.email_out import _thread_rec, _strip_re
        self.assertEqual(_thread_rec("t123"), {"thread_id": "t123", "subject": "", "message_ids": []})
        self.assertEqual(_strip_re("Re: RE:  Fwd: Hello"), "Hello")


# =========================================================================== 9. Bot tables
class TestBotTables(unittest.TestCase):
    def test_new_bots_and_categories(self):
        cases = {
            "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling)": "Google-Agent",
            "meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)": "Meta-WebIndexer",
            "Mozilla/5.0 (compatible; Amzn-SearchBot/0.1)": "Amzn-SearchBot",
            "Mozilla/5.0 (compatible; Amzn-User/0.1)": "Amzn-User",
            "Mozilla/5.0 (compatible; OAI-AdsBot/1.0; +https://openai.com/adsbot)": "OAI-AdsBot",
            "Mozilla/5.0 (compatible; Google-CloudVertexBot)": "Google-CloudVertexBot",
            "Mozilla/5.0 (compatible; Amazonbot/0.1)": "Amazonbot",
        }
        for ua, name in cases.items():
            self.assertEqual(cl.classify_ua(ua), name, ua)
        cat = {n: cl.BOTS[n]["category"] for n in cases.values()}
        self.assertEqual(cat, {"Google-Agent": "user", "Meta-WebIndexer": "search", "Amzn-SearchBot": "search",
                               "Amzn-User": "user", "OAI-AdsBot": "ads", "Google-CloudVertexBot": "owner",
                               "Amazonbot": "training"})
        for c in cat.values():
            self.assertIn(c, cl.CATEGORY_LABEL)

    def test_signature_agent_detection(self):
        chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"
        line = json.dumps({"timestamp": "2026-12-03T04:05:06Z", "ip": "203.0.113.9", "path": "/products/a",
                           "status": 200, "user_agent": chrome,
                           "request": {"headers": {"signature-agent": '"https://chatgpt.com"'}}})
        r = cl.parse_line(line, "json")
        self.assertEqual(cl.classify(r), "ChatGPT-Agent")
        self.assertEqual(cl.classify({"ua": chrome, "sig": "https://agent.bot.goog"}), "Google-Agent")
        self.assertIsNone(cl.classify({"ua": chrome, "sig": ""}))
        r2 = cl.parse_line('192.0.2.1 - - [03/Dec/2026:04:05:06 +0000] "GET / HTTP/1.1" 200 1 "-" "x"', "combined")
        self.assertEqual(r2["sig"], "")
        rep = cl.analyse([{**r, "ts": cl.parse_ts("2026-12-03T04:05:06Z"), "method": "GET", "query": "",
                           "ref": "", "waf": ""}])
        self.assertIn("ChatGPT-Agent", {b["bot"] for b in rep["bots"]})

    def test_auditor_and_agent_lists(self):
        for b in ("Meta-WebIndexer", "Amzn-SearchBot", "Applebot", "DuckAssistBot", "MistralAI-User"):
            self.assertIn(b, geo_auditor.SEARCH_BOTS)
        self.assertIn("Amazonbot", geo_auditor.TRAINING_BOTS)
        self.assertNotIn("Amazonbot", geo_auditor.SEARCH_BOTS)
        for b in ("Google-Agent", "Amzn-User"):
            self.assertIn(b, agent_ready.USER_AGENTS)


# =========================================================================== 10. robots agent checkout
class TestRobotsAgentCheckout(unittest.TestCase):
    @staticmethod
    def group_rules(body: str, agent: str) -> list[tuple[str, str]]:
        for g in geo_auditor.parse_robots(body):
            if agent.lower() in (a.lower() for a in g["agents"]):
                return g["rules"]
        return []

    def test_allow_gives_user_agents_their_own_group(self):
        body, changes = asset_builder.build_robots("User-agent: *\nDisallow: /cart\n", "https://s.example",
                                                   "allow", "allow")
        for ua in asset_builder.USER_TRIGGERED_AGENTS:
            rules = [(k.lower(), v) for k, v in self.group_rules(body, ua)]
            self.assertIn(("allow", "/"), rules, ua)
            self.assertIn(("disallow", "/account"), rules, ua)
            self.assertNotIn(("disallow", "/cart"), rules, ua)
            self.assertNotIn(("disallow", "/checkout"), rules, ua)
        idx = [(k.lower(), v) for k, v in self.group_rules(body, "OAI-SearchBot")]
        self.assertIn(("disallow", "/checkout"), idx)  # index crawlers keep the disallow
        self.assertTrue(any("cart and checkout allowed" in c for c in changes))

    def test_block_keeps_old_behaviour(self):
        body, _ = asset_builder.build_robots("", "https://s.example", "allow", "block")
        for ua in asset_builder.USER_TRIGGERED_AGENTS:
            rules = [(k.lower(), v) for k, v in self.group_rules(body, ua)]
            self.assertIn(("disallow", "/cart"), rules, ua)
            self.assertIn(("disallow", "/checkout"), rules, ua)
        with self.assertRaises(ValueError):
            asset_builder.build_robots("", "https://s.example", "allow", "maybe")

    def test_client_option_validated(self):
        ok = {"name": "acme", "store_url": "https://acme.example", "brand": "Acme", "timezone": "UTC"}
        errs = client_config.validate({**ok, "agent_checkout": "maybe"})[0]
        self.assertTrue(any("agent_checkout" in e for e in errs))
        self.assertFalse(any("agent_checkout" in e for e in client_config.validate({**ok, "agent_checkout": "block"})[0]))
        self.assertIn("agent_checkout", client_config.KNOWN)


# =========================================================================== 11. Microsoft base
class TestMicrosoftBase(unittest.TestCase):
    def test_default_and_override(self):
        with Env(MSFT_MERCHANT_API_BASE=None):
            self.assertEqual(merchant.msft_base(), "https://content.api.ads.microsoft.com/v9.1/bmc")
        with Env(MSFT_MERCHANT_API_BASE="https://content.api.bingads.microsoft.com/shopping/v9.1/bmc/"):
            self.assertEqual(merchant.msft_base(), "https://content.api.bingads.microsoft.com/shopping/v9.1/bmc")
        self.assertIn("MSFT_MERCHANT_API_BASE", envspec.BY_NAME)

    def test_insert_goes_to_new_host(self):
        t = fixture_transport(FIX / "food")
        c = merchant.MerchantConnector(mode="apply", transport=t)
        with Env(MSFT_MERCHANT_API_BASE=None):
            c.apply_op({"op_id": "m1", "action": "product.upsert", "target": {"network": "microsoft"},
                        "payload": {"offerId": "SKU-1", "title": "T", "link": "https://food.example/p",
                                    "price": {"value": "1.00", "currency": "USD"}}})
        self.assertTrue(any("content.api.ads.microsoft.com" in e["url"] for e in t.log))


# =========================================================================== 12. GA4
class TestGA4FieldNames(unittest.TestCase):
    def test_field_names_collected(self):
        self.assertEqual(live_check.ga4_field_names(executors_mock.GA4_SYSTEM_GROUP),
                         {"eachScopeMedium", "eachScopeSource"})

    def test_live_check_reports_system_group_fields(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = live_check.main(["--fixture", str(FIX / "food"), "--run", "--only", "ga4", "--format", "json"])
        self.assertEqual(code, 0)
        res = json.loads(out.getvalue())["results"][0]
        self.assertEqual(res["status"], "ok")
        self.assertIn("fieldName", res["detail"])
        self.assertIn("eachScopeSource", res["detail"])


if __name__ == "__main__":
    unittest.main()
