#!/usr/bin/env python3
"""AI crawler / agent analytics (crawler_logs.py) and AI shopping feeds (ai_feeds.py).
Stdlib unittest, fully offline: fictional sample logs, fictional fixture store, no network.

    python3 -W error::ResourceWarning -m unittest tests/test_agent_analytics.py
"""
from __future__ import annotations

import csv
import gzip
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
LOGS = ROOT / "assets" / "sample-logs"
STORE = ROOT / "assets" / "fixtures" / "home" / "store"
sys.path.insert(0, str(SCRIPTS))

import ai_feeds  # noqa: E402
import catalog_optimizer  # noqa: E402
import crawler_logs as cl  # noqa: E402
import geo_crawler  # noqa: E402

UA = {
    "GPTBot": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
    "OAI-SearchBot": "Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)",
    "ChatGPT-User": "Mozilla/5.0 (compatible; ChatGPT-User/1.0; +https://openai.com/bot)",
    "ClaudeBot": "Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
    "Claude-User": "Mozilla/5.0 (compatible; Claude-User/1.0)",
    "Claude-SearchBot": "Mozilla/5.0 (compatible; Claude-SearchBot/1.0)",
    "PerplexityBot": "Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
    "Perplexity-User": "Mozilla/5.0 (compatible; Perplexity-User/1.0)",
    "Googlebot": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Bingbot": "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    "Applebot": "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Applebot/0.1",
    "Meta-ExternalAgent": "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
    "Bytespider": "Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)",
    "CCBot": "CCBot/2.0 (https://commoncrawl.org/faq/)",
    "Amazonbot": "Mozilla/5.0 (compatible; Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot)",
    "DuckAssistBot": "DuckAssistBot/1.2; (+http://duckduckgo.com/duckassistbot.html)",
    "MistralAI-User": "Mozilla/5.0 (compatible; MistralAI-User/1.0; +https://docs.mistral.ai/robots)",
}
HUMAN = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15"
SAMPLE_FILES = sorted(LOGS.glob("*.log")) + sorted(LOGS.glob("*.gz")) + sorted(LOGS.glob("*.jsonl"))


def make_run(tmp: Path, with_feed: bool = True) -> Path:
    rd = tmp / "fennmoor.example-test"
    rd.mkdir(parents=True)
    crawl = geo_crawler.crawl("https://fennmoor.example", geo_crawler.DirFetcher(STORE), 40)
    (rd / "crawl.json").write_text(json.dumps(crawl), encoding="utf-8")
    if with_feed:
        res = catalog_optimizer.optimize(crawl, [], "Fennmoor", 25, "home")
        catalog_optimizer.write_outputs(res, rd / "assets" / "catalog", crawl["url"], "Fennmoor", [], 25)
    return rd


def row(ts: str, ip: str, path: str, status: int, ua: str, ref: str = "-") -> dict:
    return {"ip": ip, "ts": datetime.fromisoformat(ts).replace(tzinfo=timezone.utc), "method": "GET", "path": path,
            "query": "", "status": status, "ua": ua, "ref": ref, "waf": ""}


class TestLogFormats(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="geo-logs-"))

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_combined(self):
        line = ('192.0.2.10 - - [03/Dec/2026:04:05:06 +0000] "GET /products/a?x=1 HTTP/1.1" 403 12 '
                f'"-" "{UA["GPTBot"]}"')
        self.assertEqual(cl.detect_format(line), "combined")
        r = cl.parse_line(line, "combined")
        self.assertEqual((r["ip"], r["path"], r["query"], r["status"]), ("192.0.2.10", "/products/a", "x=1", 403))
        self.assertEqual(r["ts"].isoformat(), "2026-12-03T04:05:06+00:00")
        self.assertEqual(cl.classify_ua(r["ua"]), "GPTBot")

    def test_cloudflare(self):
        line = json.dumps({"ClientIP": "198.51.100.70", "ClientRequestURI": "/products/b", "EdgeResponseStatus": 403,
                           "ClientRequestUserAgent": UA["PerplexityBot"], "EdgeStartTimestamp": 1764561600000000000,
                           "SecurityAction": "block", "ClientRequestReferer": ""})
        self.assertEqual(cl.detect_format(line), "cloudflare")
        r = cl.parse_line(line, "cloudflare")
        self.assertEqual((r["path"], r["status"], r["waf"]), ("/products/b", 403, "block"))
        self.assertEqual(r["ts"].year, 2025)
        self.assertTrue(cl.is_blocked_by_waf(r))
        rfc = cl.parse_line(json.dumps({"ClientRequestURI": "/", "EdgeResponseStatus": 200,
                                        "EdgeStartTimestamp": "2026-12-02T00:00:00Z"}), "cloudflare")
        self.assertEqual(rfc["ts"].isoformat(), "2026-12-02T00:00:00+00:00")

    def test_vercel(self):
        line = json.dumps({"timestamp": 1764979200000, "proxy": {"clientIp": "198.51.100.90", "path": "/products/c",
                           "userAgent": [UA["Perplexity-User"]], "referer": "", "statusCode": 200, "method": "GET"}})
        self.assertEqual(cl.detect_format(line), "vercel")
        r = cl.parse_line(line, "vercel")
        self.assertEqual((r["ip"], r["path"], r["status"]), ("198.51.100.90", "/products/c", 200))
        self.assertEqual(cl.classify_ua(r["ua"]), "Perplexity-User")

    def test_fastly_generic_json(self):
        line = json.dumps({"timestamp": "2026-12-13T03:01:00Z", "client_ip": "203.0.113.70",
                           "url": "https://fennmoor.example/products/d?utm_source=chatgpt.com",
                           "request_user_agent": HUMAN, "response_status": 200, "request_referer": ""})
        self.assertEqual(cl.detect_format(line), "json")
        r = cl.parse_line(line, "json")
        self.assertEqual((r["path"], r["query"]), ("/products/d", "utm_source=chatgpt.com"))

    def test_gzip_and_all_samples(self):
        gz = self.tmp / "a.log.gz"
        with gzip.open(gz, "wt", encoding="utf-8") as fh:
            fh.write(f'192.0.2.10 - - [03/Dec/2026:04:05:06 +0000] "GET / HTTP/1.1" 200 1 "-" "{UA["GPTBot"]}"\n')
            fh.write("garbage line\n")
        rows, stats = cl.read_logs([gz])
        self.assertEqual((len(rows), stats["unparsed"]), (1, 1))
        rows, stats = cl.read_logs(SAMPLE_FILES)
        fmts = {f["file"]: f["format"] for f in stats["files"]}
        self.assertEqual(fmts["nginx-access.log"], "combined")
        self.assertEqual(fmts["nginx-access.log.1.gz"], "combined")
        self.assertEqual(fmts["cloudflare-logpush.jsonl"], "cloudflare")
        self.assertEqual(fmts["vercel-drain.jsonl"], "vercel")
        self.assertEqual(fmts["fastly.jsonl"], "json")
        self.assertEqual(stats["unparsed"], 0)
        self.assertEqual(rows, sorted(rows, key=lambda r: r["ts"]))


class TestClassification(unittest.TestCase):
    def test_every_bot(self):
        for name, ua in UA.items():
            self.assertEqual(cl.classify_ua(ua), name, ua)

    def test_categories(self):
        self.assertEqual(cl.BOTS["GPTBot"]["category"], "training")
        self.assertEqual(cl.BOTS["OAI-SearchBot"]["category"], "search")
        self.assertEqual(cl.BOTS["ChatGPT-User"]["category"], "user")
        self.assertEqual(cl.BOTS["Claude-User"]["category"], "user")
        self.assertEqual(cl.BOTS["CCBot"]["category"], "training")

    def test_not_ai(self):
        self.assertIsNone(cl.classify_ua(HUMAN))
        self.assertIsNone(cl.classify_ua("Googlebot-Image/1.0"))
        self.assertNotIn("Google-Extended", cl.BOTS)  # robots token only, no UA
        self.assertEqual(cl.claims_robots_token("Mozilla/5.0 (compatible; Google-Extended/1.0)"), "Google-Extended")


class TestVerification(unittest.TestCase):
    def setUp(self):
        self.ranges = cl.load_ranges(LOGS / "bot-ip-ranges.json")

    def test_ranges_file_formats(self):
        self.assertIn("gptbot", self.ranges)
        self.assertIn("googlebot", self.ranges)  # {"prefixes": [{"ipv4Prefix": ...}]} form
        self.assertNotIn("_note", self.ranges)

    def test_verify_and_spoof(self):
        self.assertEqual(cl.verify("GPTBot", "192.0.2.10", self.ranges), "verified")
        self.assertEqual(cl.verify("GPTBot", "203.0.113.200", self.ranges), "spoofed")
        self.assertEqual(cl.verify("Googlebot", "203.0.113.10", self.ranges), "verified")
        self.assertEqual(cl.verify("Amazonbot", "192.0.2.1", self.ranges), "unverified (UA only)")
        self.assertEqual(cl.verify("GPTBot", "192.0.2.10", None), "unverified (UA only)")

    def test_spoofed_kept_out_of_stats(self):
        rows = [row("2026-12-01T00:00:00", "192.0.2.10", "/products/a", 200, UA["GPTBot"]),
                row("2026-12-01T00:01:00", "203.0.113.200", "/products/a", 200, UA["GPTBot"]),
                row("2026-12-01T00:02:00", "203.0.113.200", "/products/b", 200, UA["GPTBot"])]
        rep = cl.analyse(rows, self.ranges)
        gpt = next(b for b in rep["bots"] if b["bot"] == "GPTBot")
        self.assertEqual((gpt["hits"], gpt["verification"]), (1, "verified"))
        self.assertEqual(rep["spoofed"][0]["ip"], "203.0.113.200")
        self.assertEqual(rep["spoofed"][0]["hits"], 2)
        self.assertTrue(any(f["area"] == "spoofing" for f in rep["fixes"]))

    def test_unverified_without_ranges(self):
        rep = cl.analyse([row("2026-12-01T00:00:00", "203.0.113.200", "/", 200, UA["GPTBot"])], None)
        self.assertEqual(rep["bots"][0]["verification"], "unverified (UA only)")
        self.assertTrue(any(f["area"] == "verification" for f in rep["fixes"]))


class TestSampleReport(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="geo-agent-"))
        cls.rd = make_run(cls.tmp, with_feed=False)
        rows, _ = cl.read_logs(SAMPLE_FILES)
        cls.rep = cl.analyse(rows, cl.load_ranges(LOGS / "bot-ip-ranges.json"), cl.run_context(cls.rd))

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_never_fetched_products(self):
        never = [p["path"] for p in self.rep["products_never_fetched"]]
        self.assertEqual(never, ["/products/waffle-cotton-throw"])
        fix = next(f for f in self.rep["fixes"] if f["area"] == "discovery")
        self.assertIn("/products/waffle-cotton-throw", fix["evidence"])
        self.assertIn("sitemap", fix["fix"])

    def test_waf_403_to_search_bot_is_high(self):
        waf = [f for f in self.rep["fixes"] if f["area"] == "waf"]
        self.assertTrue(waf)
        self.assertEqual(waf[0]["severity"], "high")
        self.assertIn("PerplexityBot got 403 on /products/*", waf[0]["finding"])

    def test_robots_and_other_errors(self):
        areas = {(f["area"], f["severity"]) for f in self.rep["fixes"]}
        self.assertIn(("robots", "high"), areas)  # OAI-SearchBot / PerplexityBot disallowed in the fixture
        self.assertIn(("server-errors", "high"), areas)  # Googlebot 500 (Vercel)
        self.assertIn(("rate-limit", "high"), areas)  # Bingbot 429 (Fastly)
        self.assertIn(("broken-urls", "medium"), areas)  # discontinued product 404
        oai = next(f for f in self.rep["fixes"] if f["area"] == "robots" and "OAI-SearchBot" in f["finding"])
        self.assertIn("turned away", oai["finding"])

    def test_spoofed_and_token_claims(self):
        claimed = {(s["claimed"], s["ip"]) for s in self.rep["spoofed"]}
        self.assertEqual(claimed, {("GPTBot", "203.0.113.200"), ("Google-Extended", "203.0.113.201")})

    def test_ai_referred_humans(self):
        a = self.rep["ai_referred_visits"]
        self.assertEqual(a["by_engine"], {"chatgpt": 2, "perplexity": 2, "gemini": 1})
        self.assertNotIn("google", a["by_engine"])

    def test_per_day_sections_recency(self):
        g = next(b for b in self.rep["bots"] if b["bot"] == "Googlebot")
        self.assertEqual(sum(g["hits_per_day"].values()), g["hits"])
        self.assertIn("/products/*", g["sections"])
        home = next(r for r in self.rep["key_page_recency"] if r["path"] == "/")
        self.assertIsNotNone(home["last_search"])
        self.assertEqual(self.rep["product_coverage"]["search"]["products_total"], 7)
        self.assertIn("## Fixes", cl.render_md(self.rep))

    def test_4xx_to_training_bot_is_medium(self):
        rows = [row("2026-12-01T00:00:00", "192.0.2.10", "/products/a", 403, UA["GPTBot"]),
                row("2026-12-01T00:00:01", "192.0.2.140", "/products/a", 403, UA["OAI-SearchBot"])]
        rep = cl.analyse(rows, None)
        sev = {f["finding"].split()[0]: f["severity"] for f in rep["fixes"] if f["area"] == "waf"}
        self.assertEqual(sev, {"GPTBot": "medium", "OAI-SearchBot": "high"})

    def test_cli(self):
        args = [sys.executable, str(SCRIPTS / "crawler_logs.py"), *map(str, SAMPLE_FILES), "--run", str(self.rd),
                "--ip-ranges", str(LOGS / "bot-ip-ranges.json"), "--format", "json"]
        p = subprocess.run(args, capture_output=True, text=True)
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertTrue((self.rd / "measurement" / "agent_analytics.json").exists())
        self.assertTrue((self.rd / "measurement" / "agent_analytics.md").exists())
        self.assertEqual(json.loads(p.stdout)["input"]["unparsed"], 0)
        p = subprocess.run(args + ["--fail-on", "high"], capture_output=True, text=True)
        self.assertEqual(p.returncode, 1)
        p = subprocess.run([sys.executable, str(SCRIPTS / "crawler_logs.py"), str(self.tmp / "missing.log")],
                           capture_output=True, text=True)
        self.assertEqual(p.returncode, 2)


class TestAIFeeds(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="geo-feeds-"))
        self.rd = make_run(self.tmp)
        # seller_name and store_country are required feed fields and only ever come from the client
        (self.rd / "research.json").write_text(json.dumps({
            "locales": ["en-US"], "brand_answers": {"seller_name": "Fennmoor Home", "store_country": "US"}}),
            encoding="utf-8")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def feed_lines(self) -> list[dict]:
        with open(self.rd / "assets" / "feeds" / "openai_product_feed.jsonl", encoding="utf-8") as fh:
            return [json.loads(x) for x in fh]

    def run_cli(self, *extra: str) -> subprocess.CompletedProcess:
        return subprocess.run([sys.executable, str(SCRIPTS / "ai_feeds.py"), str(self.rd), *extra],
                              capture_output=True, text=True)

    def test_gtin_checksum(self):
        self.assertTrue(ai_feeds.gtin_valid("4006381333931"))
        self.assertFalse(ai_feeds.gtin_valid("4006381333932"))
        self.assertFalse(ai_feeds.gtin_valid("00000000"))
        self.assertFalse(ai_feeds.gtin_valid("FM-100"))

    def test_feed_drops_zero_price_and_invents_nothing(self):
        p = self.run_cli()
        self.assertEqual(p.returncode, 0, p.stderr)
        lines = self.feed_lines()
        ids = {x["item_id"] for x in lines}
        self.assertNotIn("FM-101-TS", ids)  # $0 trade-sample variant
        self.assertIn("FM-100", ids)
        excl = json.loads((self.rd / "assets" / "feeds" / "openai_feed_exclusions.json").read_text())["excluded"]
        self.assertIn("FM-101-TS", {e["id"] for e in excl})
        for x in lines:
            self.assertNotIn("gtin", x)  # the fixture store has no barcodes: none may appear
            self.assertNotIn("mpn", x)
            self.assertFalse(set(x) & ai_feeds.NEVER_WRITE)
            self.assertEqual(x["is_eligible_checkout"], "false")
            self.assertTrue(float(x["price"].split()[0]) > 0)
            self.assertEqual(x["seller_name"], "Fennmoor Home")  # client-confirmed, never guessed from the domain
        with open(self.rd / "assets" / "feeds" / "openai_product_feed.csv", newline="", encoding="utf-8") as fh:
            self.assertEqual(len(list(csv.DictReader(fh))), len(lines))

    def test_identifiers_only_from_source(self):
        path = self.rd / "assets" / "catalog" / "merchant_feed.csv"
        with open(path, newline="", encoding="utf-8") as fh:
            rows = list(csv.DictReader(fh))
            cols = list(rows[0].keys())
        rows[0]["gtin"] = "4006381333931"  # valid
        rows[1]["gtin"] = "4006381333932"  # bad check digit
        rows[2]["image_link"] = ""  # unsellable in AI feed
        rows[3]["price"] = "0.00 USD"
        with open(path, "w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=cols)
            w.writeheader()
            w.writerows(rows)
        self.assertEqual(self.run_cli().returncode, 0)
        by_id = {x["item_id"]: x for x in self.feed_lines()}
        self.assertEqual(by_id[rows[0]["id"]]["gtin"], "4006381333931")
        self.assertNotIn("gtin", by_id[rows[1]["id"]])
        self.assertNotIn(rows[2]["id"], by_id)
        self.assertNotIn(rows[3]["id"], by_id)
        out = json.loads((self.rd / "assets" / "feeds" / "openai_feed_exclusions.json").read_text())
        self.assertTrue(any("check digit" in n["note"] for n in out["notes"]))
        reasons = {e["id"]: " ".join(e["reasons"]) for e in out["excluded"]}
        self.assertIn("image_link", reasons[rows[2]["id"]])
        self.assertIn("price", reasons[rows[3]["id"]])

    def test_readiness_flags(self):
        self.assertEqual(self.run_cli().returncode, 0)
        rep = json.loads((self.rd / "assets" / "feeds" / "ai_feeds_readiness.json").read_text())
        self.assertTrue((self.rd / "assets" / "feeds" / "ai_feeds_readiness.md").exists())
        st = {r["id"]: r for prog in rep["programs"].values() for r in prog["requirements"]}
        self.assertEqual(st["CG-bot"]["status"], "fail")  # OAI-SearchBot disallowed in the fixture robots.txt
        self.assertEqual(st["PX-bot"]["status"], "fail")
        self.assertEqual(st["GU-bot"]["status"], "pass")
        self.assertEqual(st["CG-ids"]["status"], "fail")  # no GTIN / MPN anywhere
        self.assertEqual(st["CG-policies"]["status"], "fail")  # no terms page
        self.assertEqual(st["GU-returns"]["status"], "pass")
        self.assertIn("30 days", st["GU-returns"]["evidence"])
        self.assertEqual(st["GU-market"]["status"], "pass")
        for rid in ("CG-apply", "GU-native-commerce", "PX-apply", "MS-store"):
            self.assertEqual(st[rid]["status"], "human")
            self.assertTrue(st[rid]["needs_program_approval"])
        self.assertIn("Shopify", st["GU-native-commerce"]["action"])
        self.assertFalse(rep["programs"]["chatgpt"]["ready_for_application"])
        self.assertTrue(rep["programs"]["copilot"]["ready_for_application"])

    def test_builds_feed_without_merchant_csv(self):
        shutil.rmtree(self.rd / "assets")
        self.assertEqual(self.run_cli().returncode, 0)
        ids = {x["item_id"] for x in self.feed_lines()}
        self.assertIn("FM-100", ids)
        self.assertNotIn("FM-101-TS", ids)

    def test_bad_input(self):
        p = subprocess.run([sys.executable, str(SCRIPTS / "ai_feeds.py"), str(self.tmp / "nope")],
                           capture_output=True, text=True)
        self.assertEqual(p.returncode, 2)


if __name__ == "__main__":
    unittest.main()
