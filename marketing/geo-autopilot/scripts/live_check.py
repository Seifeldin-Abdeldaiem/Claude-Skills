#!/usr/bin/env python3
"""live_check.py - go-live smoke test: one read-only call per connected service, nothing written or sent.

    python3 live_check.py                         # list what would be checked and what is missing (no network)
    python3 live_check.py --run                   # make the read-only calls for every service with credentials
    python3 live_check.py --run --only engines     # engines | shopify | merchant | gsc | ga4 | indexnow | email | reviews
    python3 live_check.py --run --store https://shop.example --format json
    python3 live_check.py --fixture ../assets/fixtures/food --run    # the same checks against the mock services

Run it first on go-live day, after the keys are in the environment. It confirms that each API
answers in the format the connectors expect, so a format change shows up here and not halfway
through an approved changeset. Checks:

  engines   one short shopping question per AI engine (about $0.05 in total); the answer must parse
            into text and citations
  shopify   shop name and the published theme (GraphQL read)
  merchant  first product of the Merchant Center account
  gsc       the Search Console site list contains the store
  ga4       the property's channel groups can be listed; reports the filter fieldName values the
            system-defined group uses, to confirm the names connectors/ga4.py writes
  indexnow  the key file is hosted at https://<store>/<INDEXNOW_KEY>.txt (required by IndexNow)
  email     Gmail profile, or SMTP login with STARTTLS (no message is sent)
  reviews   not checked: Klaviyo is checked on the first approved run; Judge.me / Okendo / Yotpo have
            no API switch (manual step in the packet)

Never prints a credential. Exit codes: 0 every check run passed (or plan only) · 1 a check failed ·
2 bad input.
"""
from __future__ import annotations

import argparse
import json
import os
import smtplib
import ssl
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from connectors.base import Budget, ConnectorError, HttpTransport  # noqa: E402
from connectors.engines import ENGINES, MODEL_ENV, EngineClient  # noqa: E402

ENGINE_KEYS = {"chatgpt": ["OPENAI_API_KEY"], "perplexity": ["PERPLEXITY_API_KEY"], "gemini": ["GEMINI_API_KEY"],
               "claude": ["ANTHROPIC_API_KEY"], "copilot": ["SERPAPI_API_KEY"],
               "google-ai-overview": ["SERPAPI_API_KEY"], "google-ai-mode": ["SERPAPI_API_KEY"],
               "grok": ["XAI_API_KEY"]}
NEEDS = {
    "shopify": ["SHOPIFY_SHOP", "SHOPIFY_ADMIN_TOKEN"],
    "merchant": ["GOOGLE_OAUTH_TOKEN", "MERCHANT_ACCOUNT_ID"],
    "gsc": ["GOOGLE_OAUTH_TOKEN"],
    "ga4": ["GOOGLE_OAUTH_TOKEN", "GA4_PROPERTY_ID"],
    "indexnow": ["INDEXNOW_KEY"],
}
QUESTION = "best linen sheets for hot sleepers"   # neutral, no personal data


def have(names: list[str]) -> list[str]:
    return [n for n in names if not os.environ.get(n, "").strip()]


def ga4_field_names(obj) -> set[str]:
    """Every filter.fieldName inside a channel group's groupingRule expressions."""
    out: set[str] = set()
    if isinstance(obj, dict):
        f = obj.get("filter")
        if isinstance(f, dict) and f.get("fieldName"):
            out.add(str(f["fieldName"]))
        for v in obj.values():
            out |= ga4_field_names(v)
    elif isinstance(obj, list):
        for v in obj:
            out |= ga4_field_names(v)
    return out


def engine_key_env(engine: str) -> list[str]:
    return ENGINE_KEYS.get(engine, [])


class Checker:
    def __init__(self, transport, store: str, mock: bool):
        self.t, self.store, self.mock = transport, store.rstrip("/"), mock
        self.results: list[dict] = []

    def unmodelled(self, service, r) -> bool:
        """The mock services model what the executor writes, not every list endpoint."""
        if self.mock and r.status == 404:
            self.add(service, "skip", "mock services do not model this read; checked live only")
            return True
        return False

    def add(self, service, status, detail, cost=0.0):
        self.results.append({"service": service, "status": status, "detail": detail, "cost_usd": round(cost, 3)})

    def missing(self, service, names) -> bool:
        if self.mock:
            return False
        miss = have(names)
        if miss:
            self.add(service, "skip", "missing " + ", ".join(miss))
        return bool(miss)

    def engines(self, run: bool):
        for e in ENGINES:
            need = engine_key_env(e) + ([MODEL_ENV[e]] if e in MODEL_ENV else [])
            if self.missing(f"engine:{e}", need):
                continue
            if not run:
                self.add(f"engine:{e}", "ready", "would ask one question")
                continue
            c = EngineClient(e, transport=self.t, budget=Budget(0.25))
            rec = c.ask(QUESTION)
            ok = rec.get("status") == "ok" and bool(rec.get("text")) and isinstance(rec.get("citations"), list)
            self.add(f"engine:{e}", "ok" if ok else "fail",
                     f"{len(rec.get('text') or '')} chars, {len(rec.get('citations') or [])} citations"
                     if ok else str(rec.get("status"))[:200], rec.get("cost_usd", 0))

    def _conn(self, cls):
        return cls(mode="apply", transport=self.t)

    def shopify(self, run):
        if self.missing("shopify", NEEDS["shopify"]):
            return
        if not run:
            return self.add("shopify", "ready", "would read the shop and its published theme")
        from connectors.shopify import ShopifyConnector
        try:
            th = self._conn(ShopifyConnector).main_theme()
            self.add("shopify", "ok", f"published theme found ({str(th.get('name', ''))[:40]})")
        except Exception as e:  # noqa: BLE001 - report any failure as a failed check
            self.add("shopify", "fail", str(e)[:200])

    def merchant(self, run):
        if self.missing("merchant", NEEDS["merchant"]):
            return
        if not run:
            return self.add("merchant", "ready", "would list one product")
        from connectors.merchant import MerchantConnector
        c = self._conn(MerchantConnector)
        try:
            r = c.read("GET", c._g_base() + "/products?pageSize=1", op="read:live_check")
            if self.unmodelled("merchant", r):
                return
            self.add("merchant", "ok" if r.status == 200 else "fail", f"HTTP {r.status}")
        except Exception as e:  # noqa: BLE001
            self.add("merchant", "fail", str(e)[:200])

    def gsc(self, run):
        if self.missing("gsc", NEEDS["gsc"]):
            return
        if not run:
            return self.add("gsc", "ready", "would list Search Console sites")
        from connectors.search_console import GSC, SearchConsoleConnector
        c = self._conn(SearchConsoleConnector)
        try:
            r = c.read("GET", f"{GSC}/sites", op="read:live_check")
            if self.unmodelled("gsc", r):
                return
            sites = [s.get("siteUrl", "") for s in (r.json() or {}).get("siteEntry", [])] if r.status == 200 else []
            host = self.store.split("//")[-1].replace("www.", "")
            found = any(host in s for s in sites)
            self.add("gsc", "ok" if r.status == 200 and (found or self.mock) else "fail",
                     f"HTTP {r.status}; store {'listed' if found else 'not listed: add and verify the property'}")
        except Exception as e:  # noqa: BLE001
            self.add("gsc", "fail", str(e)[:200])

    def ga4(self, run):
        if self.missing("ga4", NEEDS["ga4"]):
            return
        if not run:
            return self.add("ga4", "ready", "would list channel groups")
        from connectors.ga4 import GA4Connector
        c = self._conn(GA4Connector)
        try:
            r = c.read("GET", c._cg_url(), op="read:live_check")
            if r.status != 200:
                return self.add("ga4", "fail", f"HTTP {r.status} (v1alpha channelGroups)")
            groups = (r.json() or {}).get("channelGroups") or []
            sysg = next((g for g in groups if isinstance(g, dict) and g.get("systemDefined")), None)
            if not sysg:
                return self.add("ga4", "ok", f"HTTP 200 (v1alpha channelGroups); {len(groups)} groups, no "
                                "system-defined group listed to read field names from")
            fields = sorted(ga4_field_names(sysg))
            ours = {"eachScopeSource", "eachScopeDefaultChannelGroup"}
            unknown = sorted(ours - set(fields))
            self.add("ga4", "ok", f"HTTP 200; system group {str(sysg.get('displayName'))[:40]!r} uses fieldName "
                     f"{', '.join(fields) or 'none'}" + (f"; ours not seen there: {', '.join(unknown)} "
                                                         "(compare connectors/ga4.py)" if unknown else ""))
        except Exception as e:  # noqa: BLE001
            self.add("ga4", "fail", str(e)[:200])

    def indexnow(self, run):
        if self.missing("indexnow", NEEDS["indexnow"]):
            return
        if not run:
            return self.add("indexnow", "ready", "would fetch the hosted key file")
        key = os.environ.get("INDEXNOW_KEY", "") or ("mock" if self.mock else "")
        if self.mock:
            return self.add("indexnow", "ok", "mock: key file not checked")
        try:
            r = self.t.send("GET", f"{self.store}/{key}.txt", {}, None, 20)
            ok = r.status == 200 and r.text.strip() == key
            self.add("indexnow", "ok" if ok else "fail",
                     "key file hosted" if ok else f"HTTP {r.status}: upload {key[:4]}….txt to the site root")
        except Exception as e:  # noqa: BLE001
            self.add("indexnow", "fail", str(e)[:200])

    def email(self, run):
        if os.environ.get("GMAIL_OAUTH_TOKEN") or self.mock:
            if not run:
                return self.add("email", "ready", "would read the Gmail profile")
            from connectors.email_out import GMAIL, EmailConnector
            c = self._conn(EmailConnector)
            try:
                r = c.read("GET", f"{GMAIL}/profile", op="read:live_check")
                if not self.unmodelled("email", r):
                    self.add("email", "ok" if r.status == 200 else "fail", f"Gmail HTTP {r.status}")
            except Exception as e:  # noqa: BLE001
                self.add("email", "fail", str(e)[:200])
            return
        if self.missing("email", ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"]):
            return
        if not run:
            return self.add("email", "ready", "would log in to SMTP (no message sent)")
        try:
            with smtplib.SMTP(os.environ["SMTP_HOST"], int(os.environ.get("SMTP_PORT", "587")), timeout=20) as s:
                s.starttls(context=ssl.create_default_context())
                s.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
            self.add("email", "ok", "SMTP login with STARTTLS")
        except Exception as e:  # noqa: BLE001
            self.add("email", "fail", type(e).__name__)
        if os.environ.get("SENDER_DOMAIN_VERIFIED") != "1":
            self.add("email:domain", "warn", "set SENDER_DOMAIN_VERIFIED=1 once SPF and DKIM pass for the sender domain")

    def reviews(self, run):
        self.add("reviews", "skip", "Judge.me / Okendo / Yotpo review requests are a manual step (no API switch); "
                 "Klaviyo flows are read on the first approved run")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Go-live smoke test: one read-only call per connected service.")
    ap.add_argument("--run", action="store_true", help="Make the calls (default: show the plan only)")
    ap.add_argument("--only", help="Comma list: engines,shopify,merchant,gsc,ga4,indexnow,email,reviews")
    ap.add_argument("--store", default=os.environ.get("GEO_STORE_URL", ""), help="Store URL (for GSC and IndexNow)")
    ap.add_argument("--fixture", help="Run against the mock services of a fixture store")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    if a.fixture:
        from connectors.mocks import fixture_transport
        spec = json.loads((Path(a.fixture) / "spec.json").read_text(encoding="utf-8"))
        t, store, mock = fixture_transport(a.fixture), f"https://{spec['host']}", True
    else:
        t, store, mock = HttpTransport(), a.store, False
    every = ["engines", "shopify", "merchant", "gsc", "ga4", "indexnow", "email", "reviews"]
    which = a.only.split(",") if a.only else every
    if any(w not in every for w in which):
        print(f"ERROR: --only takes {','.join(every)}", file=sys.stderr)
        return 2
    c = Checker(t, store, mock)
    for w in which:
        try:
            getattr(c, w)(a.run)
        except ConnectorError as e:
            c.add(w, "fail", str(e)[:200])
    failed = [r for r in c.results if r["status"] == "fail"]
    cost = sum(r["cost_usd"] for r in c.results)
    if a.format == "json":
        print(json.dumps({"mode": "run" if a.run else "plan", "results": c.results, "cost_usd": round(cost, 3)}, indent=2))
    else:
        for r in c.results:
            print(f"{r['status'].upper():5} {r['service']:<26} {r['detail']}")
        print(f"\n{'checked' if a.run else 'plan'}: {sum(1 for r in c.results if r['status'] == 'ok')} ok, "
              f"{len(failed)} failed, {sum(1 for r in c.results if r['status'] == 'skip')} skipped"
              + (f"; spent about ${cost:.2f}" if a.run else ""))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
