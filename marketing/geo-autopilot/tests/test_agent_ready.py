#!/usr/bin/env python3
"""Personal AI shopping agents: can they browse, choose and reach checkout?

    python3 -m unittest tests/test_agent_ready.py
"""
from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import agent_ready  # noqa: E402
import geo_crawler  # noqa: E402

GOOD = """<html><body><main><h1>Midnight Caramel</h1><p class=price>$39.99</p>
<form action="/cart/add" method="post"><label for="v">Pack size</label><select id="v" name="id"><option>12 Pack</option>
<option>3 Pack</option></select><button type="submit">Add to cart</button></form></main>
<script type="application/ld+json">{"@type":"Product","name":"Midnight Caramel","sku":"MC-12","offers":{"@type":"Offer",
"price":"39.99","priceCurrency":"USD","availability":"https://schema.org/InStock"}}</script></body></html>"""
BAD = """<html><body><main><h1>Midnight Caramel</h1><div id="app"></div><div class="g-recaptcha"></div>
<select name="id"><option>12 Pack</option></select><div onclick="buy()">Buy</div></main></body></html>"""


def run_dir(html: str, robots: str = "User-agent: *\nDisallow: /cart\n") -> Path:
    rd = Path(tempfile.mkdtemp(prefix="geo-agent-"))
    page = geo_crawler.analyse_page("https://bf.example/products/midnight-caramel", html, "product")
    page["jsonld_types"] = [n.get("@type") for n in page.get("jsonld", []) if isinstance(n, dict)]
    crawl = {"host": "bf.example", "robots_txt": {"status": 200, "body": robots}, "pages": [page],
             "catalog": [{"handle": "midnight-caramel", "variants": [{"price": 39.99, "sku": "MC-12"},
                                                                     {"price": 14.99, "sku": "MC-3"}]}]}
    (rd / "crawl.json").write_text(json.dumps(crawl))
    return rd


def status(r: dict) -> dict:
    return {c["id"]: c["status"] for c in r["checks"]}


class AgentReady(unittest.TestCase):
    def test_a_store_agents_can_use(self):
        s = status(agent_ready.audit(run_dir(GOOD)))
        for cid in ("AG-01", "AG-02", "AG-03", "AG-04", "AG-06", "AG-07", "AG-08", "AG-10"):
            self.assertEqual(s[cid], "pass", cid)

    def test_walls_scripts_and_unlabelled_controls_fail(self):
        r = agent_ready.audit(run_dir(BAD))
        s = status(r)
        for cid in ("AG-02", "AG-03", "AG-04", "AG-07"):
            self.assertEqual(s[cid], "fail", cid)
        self.assertLess(r["score"], 50)

    def test_blocking_user_triggered_agents_is_critical(self):
        r = agent_ready.audit(run_dir(GOOD, "User-agent: ChatGPT-User\nDisallow: /\n\nUser-agent: *\nAllow: /\n"))
        self.assertEqual(status(r)["AG-01"], "fail")
        self.assertTrue(r["critical_fail"])
        self.assertEqual(agent_ready.main([str(run_dir(GOOD, "User-agent: Perplexity-User\nDisallow: /products\n"))]), 1)

    def test_structured_price_must_be_a_real_variant_price(self):
        s = status(agent_ready.audit(run_dir(GOOD.replace('"price":"39.99"', '"price":"0.00"'))))
        self.assertEqual(s["AG-06"], "fail")

    def test_no_logs_means_unknown_not_pass(self):
        self.assertEqual(status(agent_ready.audit(run_dir(GOOD)))["AG-05"], "unknown")


if __name__ == "__main__":
    unittest.main(verbosity=1)
