#!/usr/bin/env python3
"""
ai_feeds.py — AI shopping feeds and program readiness (ChatGPT, Google UCP, Perplexity, Copilot).

State of play (December 2026; re-check each program's docs before go-live):
  * ChatGPT shopping. Product discovery in ChatGPT is fed by a PUSHED product feed (OpenAI commerce
    product-feed spec, checked 2026-12: item_id, url, is_eligible_search / is_eligible_checkout,
    required brand, seller_name, target_countries, store_country). Delivery is SFTP, a hosted HTTPS
    URL or manual upload (the API onboarding route is sunset); send a full snapshot at least daily.
    This tool writes is_eligible_checkout=false (only OpenAI-approved checkout merchants may set it).
    Applying is a human step.
  * Google Universal Commerce Protocol (UCP). Selected US merchants get Buy buttons in AI Mode and
    Gemini through a Merchant Center UCP hub. `native_commerce` is now an alias of the boolean
    `checkout_eligibility`; set it in a supplemental data source (the group is overwritten on every
    upload). Shopify merchants get UCP through Shopify. Applying / enabling is a human step.
  * Perplexity shopping and Microsoft Copilot merchant programs read on-page Product data and
    merchant feeds (Microsoft Merchant Center takes the Google-format feed). Joining is a human step.

Reads RUN_DIR/crawl.json and the run's merchant feed (RUN_DIR/assets/catalog/merchant_feed.csv; built
from the crawl with catalog_optimizer when absent). Writes RUN_DIR/assets/feeds/:
  openai_product_feed.jsonl / .csv   one row per sellable variant, sourced values only
  openai_feed_exclusions.json        rows left out and why ($0 / unpriced, no link, no image, ...)
  ai_feeds_readiness.json / .md      per program, per requirement: pass / fail / human, with what to do

Never invented: GTINs (taken from the store's barcode field and checksum-validated; an invalid one is
dropped, not repaired), MPNs, ratings, review counts, shipping costs. Review and rating fields are never
written: they need a review-platform export the client supplies.

Stdlib only.

Usage:
    python3 ai_feeds.py runs/shop.example-2026-12-01
    python3 ai_feeds.py runs/shop.example-2026-12-01 --format json

Exit codes: 0 feed and readiness written, 1 no submittable rows (every row excluded),
2 bad input (run dir or crawl.json missing / unreadable).
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import geo_auditor  # noqa: E402

# Our merchant-feed column (or derived key) -> OpenAI product-feed field.
# Checked 2026-12 against developers.openai.com/commerce/specs/file-upload/products (see
# references/api-verification-2026-12.md §5a). The optional fields below item_group_id were in the
# 2025 spec and are not individually re-confirmed. Change names HERE only.
FIELD_MAP: dict[str, str] = {
    "is_eligible_search": "is_eligible_search",
    "is_eligible_checkout": "is_eligible_checkout",
    "id": "item_id",
    "item_group_id": "item_group_id",
    "item_group_title": "item_group_title",
    "title": "title",
    "description": "description",
    "link": "url",
    "image_link": "image_url",
    "additional_images": "additional_image_urls",
    "price": "price",
    "availability": "availability",
    "brand": "brand",
    "gtin": "gtin",
    "mpn": "mpn",
    "condition": "condition",
    "product_type": "product_category",
    "unit_pricing_measure": "unit_pricing_measure",
    "unit_pricing_base_measure": "base_measure",
    "seller_name": "seller_name",
    "target_countries": "target_countries",
    "store_country": "store_country",
    "seller_url": "seller_url",
    "seller_privacy_policy": "seller_privacy_policy",
    "seller_tos": "seller_tos",
    "return_policy": "return_policy",
}
# Required by the spec (internal keys; output names via FIELD_MAP). Rows missing one are excluded
# with the reason. seller_name and store_country are client questions when unknown: never guessed.
REQUIRED = ["id", "title", "description", "link", "brand", "seller_name", "image_link", "price", "availability",
            "target_countries", "store_country"]
CLIENT_QUESTIONS = {
    "seller_name": "client question: confirm the store's display / legal seller name (never guessed from the domain)",
    "store_country": "client question: confirm the country the store sells from (ISO 3166-1 alpha-2)",
    "target_countries": "client question: confirm the countries the store ships to (research locales or brand answers)",
}
# Never written, whatever the input holds: values we cannot source from the store itself.
NEVER_WRITE = {"product_review_count", "product_review_rating", "store_review_count", "store_review_rating",
               "review_count", "rating", "raw_review_data", "popularity_score", "return_rate"}
AVAILABILITY = {"in_stock", "out_of_stock", "pre_order", "backorder", "unknown"}
AVAILABILITY_ALIASES = {"preorder": "pre_order", "pre-order": "pre_order", "back_order": "backorder",
                        "instock": "in_stock", "outofstock": "out_of_stock"}
COUNTRY_RX = re.compile(r"^[A-Z]{2}$")
TITLE_MAX, DESC_MAX = 150, 5000
POLICY_KINDS = {
    "return": re.compile(r"refund|return", re.I),
    "shipping": re.compile(r"shipping|delivery", re.I),
    "privacy": re.compile(r"privacy", re.I),
    "terms": re.compile(r"terms", re.I),
}
RETURN_WINDOW_RX = re.compile(r"\b(\d{1,3})[- ]?(?:day|days)\b", re.I)


# --------------------------------------------------------------------------- helpers

def gtin_valid(code: str) -> bool:
    """GS1 check digit for GTIN-8/12/13/14."""
    s = re.sub(r"\s", "", str(code or ""))
    if not re.fullmatch(r"\d{8}|\d{12,14}", s) or set(s) == {"0"}:
        return False
    digits = [int(c) for c in s]
    body, check = digits[:-1], digits[-1]
    total = sum(d * (3 if i % 2 == 0 else 1) for i, d in enumerate(reversed(body)))
    return (10 - total % 10) % 10 == check


def parse_price(p: str) -> tuple[float, str]:
    m = re.match(r"\s*([0-9]+(?:\.[0-9]+)?)\s*([A-Z]{3})?", str(p or ""))
    if not m:
        return 0.0, ""
    return float(m.group(1)), m.group(2) or ""


def policy_pages(crawl: dict) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for p in crawl.get("pages", []):
        if p.get("type") != "policy":
            continue
        for kind, rx in POLICY_KINDS.items():
            if kind not in out and rx.search(p["url"].rsplit("/", 1)[-1] + " " + p.get("title", "")):
                out[kind] = {"url": p["url"], "text": p.get("main_text") or p.get("text_excerpt") or ""}
    return out


def product_nodes(crawl: dict) -> list[dict]:
    nodes = []
    for p in crawl.get("pages", []):
        if p.get("type") != "product":
            continue
        for n in p.get("jsonld", []):
            t = n.get("@type")
            if "Product" in (t if isinstance(t, list) else [t]):
                nodes.append(n)
    return nodes


def norm_availability(v: str) -> str:
    a = str(v or "").strip().lower().replace(" ", "_")
    a = AVAILABILITY_ALIASES.get(a, a)
    return AVAILABILITY_ALIASES.get(a.replace("-", "_"), a.replace("-", "_"))


def _countries(vals) -> list[str]:
    if isinstance(vals, str):
        vals = re.split(r"[,\s]+", vals)
    out = []
    for v in vals or []:
        c = str(v or "").strip().upper()
        if COUNTRY_RX.match(c) and c not in out:
            out.append(c)
    return out


def seller_facts(rd: Path, crawl: dict) -> dict:
    """seller_name / store_country / target_countries from sourced inputs only: the run's research.json
    (brand_answers confirmed by the client, then top-level keys, then locales such as en-US) and the
    store's own Organization markup for the country. Unknown values stay empty."""
    research: dict = {}
    try:
        research = json.loads((rd / "research.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        research = {}
    ba = research.get("brand_answers") if isinstance(research.get("brand_answers"), dict) else {}

    def pick(key):
        v = ba.get(key)
        if isinstance(v, dict):
            v = v.get("value")
        return v if v not in (None, "") else research.get(key)
    name = str(pick("seller_name") or "").strip()
    store = _countries([pick("store_country") or ""])
    if not store:
        for pg in crawl.get("pages", []):
            for n in pg.get("jsonld", []) or []:
                if not isinstance(n, dict):
                    continue
                t = n.get("@type")
                if not {"Organization", "OnlineStore", "Store"} & set(t if isinstance(t, list) else [t]):
                    continue
                addr = n.get("address") if isinstance(n.get("address"), dict) else {}
                c = addr.get("addressCountry")
                c = c.get("name") if isinstance(c, dict) else c
                store = _countries([c or ""])
                if store:
                    break
            if store:
                break
    targets = _countries(pick("target_countries") or [])
    if not targets:
        targets = _countries([str(loc).replace("_", "-").split("-")[-1] for loc in research.get("locales") or []
                              if "-" in str(loc).replace("_", "-")])
    return {"seller_name": name, "store_country": store[0] if store else "", "target_countries": targets}


def load_merchant_rows(rd: Path, crawl: dict) -> tuple[list[dict], str, list[dict]]:
    """(rows, source, upstream exclusions) — the merchant feed's own exclusions ($0 variants) carry over."""
    p = rd / "assets" / "catalog" / "merchant_feed.csv"
    if p.exists():
        with open(p, newline="", encoding="utf-8") as fh:
            rows = list(csv.DictReader(fh))
        ex = rd / "assets" / "catalog" / "feed_exclusions.json"
        upstream = json.loads(ex.read_text(encoding="utf-8")) if ex.exists() else []
        return rows, str(p.relative_to(rd)), upstream
    import catalog_optimizer  # built on demand: the run did not write a merchant feed
    import vertical_classifier
    res = catalog_optimizer.optimize(crawl, [], "", 10 ** 6, vertical_classifier.classify(crawl)["vertical"])
    rows: list[dict] = []
    upstream: list[dict] = []
    for r in res["products"]:
        got, excl = catalog_optimizer.feed_rows(r, crawl.get("url", ""), "", res["_pack"])
        rows += got
        upstream += excl
    return rows, "built from crawl.json (catalog_optimizer)", upstream


# --------------------------------------------------------------------------- feed

def build_feed(rd: Path, crawl: dict) -> dict[str, Any]:
    rows, source, upstream = load_merchant_rows(rd, crawl)
    catalog = {c.get("handle"): c for c in crawl.get("catalog", [])}
    pol = policy_pages(crawl)
    origin = crawl.get("url", "").rstrip("/")
    facts = seller_facts(rd, crawl)
    seller = {"seller_url": origin,
              "seller_privacy_policy": pol.get("privacy", {}).get("url", ""),
              "seller_tos": pol.get("terms", {}).get("url", ""),
              "return_policy": pol.get("return", {}).get("url", "")}
    items, notes = [], []
    excluded = [{"id": u.get("id", "(no id)"), "title": f"{u.get('product', '')} {u.get('variant') or ''}".strip(),
                 "reasons": [u.get("reason", "excluded from the merchant feed")]} for u in upstream]
    for row in rows:
        rid = (row.get("id") or "").strip()
        price, cur = parse_price(row.get("price", ""))
        handle = row.get("item_group_id") or ""
        if not handle:
            m = re.search(r"/products/([^/?#]+)", row.get("link", ""))
            handle = m.group(1) if m else ""
        cat = catalog.get(handle, {})
        reasons = []
        if price <= 0:
            reasons.append("price is 0 or missing: never list a $0 offer")
        avail = norm_availability(row.get("availability"))
        if avail not in AVAILABILITY:
            reasons.append(f"availability '{row.get('availability')}' not one of {sorted(AVAILABILITY)}")
        desc, desc_src = (row.get("description") or "").strip(), "merchant feed"
        if not desc and cat.get("body_text"):
            desc, desc_src = cat["body_text"].strip(), "store product description (products.json)"
        item: dict[str, Any] = {
            "is_eligible_search": "true",
            "is_eligible_checkout": "false",  # true only for merchants OpenAI approved for checkout
            "id": rid, "item_group_id": row.get("item_group_id", ""),
            "item_group_title": (cat.get("title") or "") if row.get("item_group_id") else "",
            "title": (row.get("title") or "").strip()[:TITLE_MAX],
            "description": desc[:DESC_MAX],
            "link": (row.get("link") or "").strip(),
            "image_link": (row.get("image_link") or "").strip(),
            "additional_images": ",".join(i["src"] for i in (cat.get("images") or [])[1:10] if i.get("src")),
            "price": f"{price:.2f} {cur or 'USD'}" if price > 0 else "",
            "availability": avail,
            "brand": (row.get("brand") or "").strip(),
            "gtin": "", "mpn": (row.get("mpn") or "").strip(),
            "condition": (row.get("condition") or "new").strip(),
            "product_type": (row.get("product_type") or "").strip(),
            "unit_pricing_measure": row.get("unit_pricing_measure", ""),
            "unit_pricing_base_measure": row.get("unit_pricing_base_measure", ""),
            # confirmed by the client (research.json brand_answers), never guessed from the domain
            "seller_name": facts["seller_name"],
            "target_countries": list(facts["target_countries"]),
            "store_country": facts["store_country"],
            **seller,
        }
        g = (row.get("gtin") or "").strip()
        if g and gtin_valid(g):
            item["gtin"] = re.sub(r"\s", "", g)
        elif g:
            notes.append({"id": rid, "note": f"GTIN '{g}' fails the GS1 check digit: left blank, fix it in the store"})
        for k in REQUIRED:
            if not item.get(k):
                why = (" (no sourced description)" if k == "description" else
                       f" ({CLIENT_QUESTIONS[k]})" if k in CLIENT_QUESTIONS else "")
                reasons.append(f"missing {k}{why}")
        if reasons:
            excluded.append({"id": rid or "(no id)", "title": row.get("title", ""), "reasons": sorted(set(reasons))})
            continue
        gaps = []
        if not item["gtin"] and not item["mpn"]:
            gaps.append("gtin_or_mpn")
        for k in ("seller_privacy_policy", "seller_tos", "return_policy"):
            if not item[k]:
                gaps.append(k)
        item["_gaps"] = gaps
        item["_description_source"] = desc_src
        items.append(item)
    return {"items": items, "excluded": excluded, "notes": notes, "source": source, "seller": facts}


def mapped(item: dict) -> dict:
    out = {FIELD_MAP[k]: v for k, v in item.items() if k in FIELD_MAP and v not in ("", None)}
    for k in list(out):
        if k in NEVER_WRITE:
            del out[k]
    return out


def write_feed(feed: dict, out: Path) -> dict[str, str]:
    out.mkdir(parents=True, exist_ok=True)
    rows = [mapped(i) for i in feed["items"]]
    jl = out / "openai_product_feed.jsonl"
    with open(jl, "w", encoding="utf-8") as fh:
        for r in rows:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    cols = [v for v in FIELD_MAP.values() if any(v in r for r in rows)]
    cp = out / "openai_product_feed.csv"
    with open(cp, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=cols)
        w.writeheader()
        for r in rows:
            w.writerow({k: ",".join(v) if isinstance(v, list) else v for k, v in r.items()})
    (out / "openai_feed_exclusions.json").write_text(json.dumps(
        {"excluded": feed["excluded"], "notes": feed["notes"]}, indent=2), encoding="utf-8")
    return {"jsonl": str(jl), "csv": str(cp)}


# --------------------------------------------------------------------------- readiness

def req(rid: str, text: str, status: str, evidence: str, action: str, approval: bool = False) -> dict:
    return {"id": rid, "requirement": text, "status": status, "evidence": evidence, "action": action,
            "needs_program_approval": approval}


def readiness(crawl: dict, feed: dict) -> dict[str, Any]:
    groups = geo_auditor.parse_robots(crawl.get("robots_txt", {}).get("body", ""))
    allowed = {b: not geo_auditor.bot_blocked_at_root(groups, b)
               for b in ("OAI-SearchBot", "Googlebot", "PerplexityBot", "Bingbot")}
    pol = policy_pages(crawl)
    items = feed["items"]
    n = len(items)
    with_id = sum(1 for i in items if i["gtin"] or i["mpn"])
    with_gtin = sum(1 for i in items if i["gtin"])
    nodes = product_nodes(crawl)
    n_prod_pages = sum(1 for p in crawl.get("pages", []) if p.get("type") == "product")
    full_offer = 0
    ret_schema = ship_schema = 0
    for nd in nodes:
        off = nd.get("offers")
        offs = off if isinstance(off, list) else [off] if isinstance(off, dict) else []
        if any(isinstance(o, dict) and o.get("price") and o.get("priceCurrency") and o.get("availability")
               for o in offs):
            full_offer += 1
        if any(isinstance(o, dict) and o.get("hasMerchantReturnPolicy") for o in offs) or nd.get("hasMerchantReturnPolicy"):
            ret_schema += 1
        if any(isinstance(o, dict) and o.get("shippingDetails") for o in offs):
            ship_schema += 1
    rw = RETURN_WINDOW_RX.search(pol.get("return", {}).get("text", ""))
    currencies = sorted({i["price"].split()[-1] for i in items if i["price"]})
    platform = crawl.get("platform", "unknown")
    sf = feed.get("seller") or {}

    def p(ok: bool) -> str:
        return "pass" if ok else "fail"

    robots_fix = "Allow {b} in robots.txt (robots-ai-policy changeset op)."
    bot = lambda b, prog: req(f"{prog}-bot", f"{b} may crawl the store", p(allowed[b]),  # noqa: E731
                              "allowed at /" if allowed[b] else "disallowed at / in robots.txt", robots_fix.format(b=b))
    feed_ok = req("feed", "Feed has submittable rows", p(n > 0), f"{n} rows; {len(feed['excluded'])} excluded",
                  "Fix the excluded rows listed in openai_feed_exclusions.json.")
    ids = req("ids", "Every row has a GTIN or MPN", p(n > 0 and with_id == n), f"{with_id}/{n} rows",
              "Add manufacturer GTINs (barcode field) or brand + MPN in the store; never invent them.")
    ret = req("returns", "Return policy page with a stated return window", p(bool(pol.get("return")) and bool(rw)),
              (pol.get("return", {}).get("url", "no return/refund policy page found")
               + (f"; window: {rw.group(0)}" if rw else "; no N-day window found in its text")),
              "Publish a return policy with an explicit window (e.g. '30 days') and link it in the footer.")
    ship = req("shipping", "Shipping policy page", p(bool(pol.get("shipping"))),
               pol.get("shipping", {}).get("url", "no shipping policy page found"),
               "Publish a shipping policy (regions, costs, delivery times) and link it in the footer.")
    schema = req("schema", "Product pages carry Product + Offer (price, currency, availability)",
                 p(n_prod_pages > 0 and full_offer >= n_prod_pages), f"{full_offer}/{n_prod_pages} product pages",
                 "Ship the sourced Product JSON-LD from assets/schema (schema changeset op).")

    programs: dict[str, Any] = {}
    programs["chatgpt"] = {"name": "ChatGPT shopping (OpenAI product feed)", "requirements": [
        bot("OAI-SearchBot", "CG"), {**feed_ok, "id": "CG-feed"}, {**ids, "id": "CG-ids"},
        req("CG-desc", "Every row has a sourced description", p(n > 0 and all(i["description"] for i in items)),
            f"{sum(1 for i in items if i['_description_source'] != 'merchant feed')} rows use the store's products.json text",
            "Write answer-first product descriptions (catalog rewrites) and re-run."),
        req("CG-policies", "Privacy policy and terms of service URLs (seller_privacy_policy, seller_tos)",
            p(bool(pol.get("privacy")) and bool(pol.get("terms"))),
            f"privacy: {pol.get('privacy', {}).get('url', 'missing')}; terms: {pol.get('terms', {}).get('url', 'missing')}",
            "Publish the missing policy page(s); the feed links them on every row."),
        {**ret, "id": "CG-returns"},
        (req("CG-seller", "seller_name confirmed by the client (required field)", "pass",
             f"seller_name: {sf.get('seller_name')}", "")
         if sf.get("seller_name") else
         req("CG-seller", "seller_name confirmed by the client (required field)", "human",
             "unknown: left blank, never guessed from the domain; every row is held in the exclusions until set",
             "Confirm the legal / display store name, then re-run with brand_answers.seller_name in research.json.")),
        (req("CG-country", "store_country and target_countries (required geo fields)", "pass",
             f"store_country {sf.get('store_country')}; target_countries {','.join(sf.get('target_countries') or [])}", "")
         if sf.get("store_country") and sf.get("target_countries") else
         req("CG-country", "store_country and target_countries (required geo fields)", "human",
             f"store_country: {sf.get('store_country') or 'unknown'}; target_countries: "
             f"{','.join(sf.get('target_countries') or []) or 'unknown'}",
             "Confirm the country the store sells from and the countries it ships to (brand_answers.store_country / "
             "target_countries in research.json, ISO codes).")),
        req("CG-apply", "Approved for OpenAI product-feed access", "human",
            "access limited to approved partners", "Apply for merchant feed access with OpenAI; once approved, "
            "deliver openai_product_feed.jsonl by SFTP, a hosted HTTPS URL or manual upload as a full snapshot at "
            "least daily (the API onboarding route is sunset).", approval=True),
        req("CG-checkout", "is_eligible_checkout=false", "pass", "checkout eligibility needs OpenAI approval",
            "Nothing: discovery only (is_eligible_search=true)."),
    ]}
    shopify = platform == "shopify"
    programs["google_ucp"] = {"name": "Google UCP (AI Mode / Gemini Buy button)", "requirements": [
        bot("Googlebot", "GU"),
        req("GU-feed", "Merchant Center feed ready", p(n > 0), f"{n} variant rows in the merchant feed",
            "Fix excluded rows; submit merchant_feed.csv (merchant changeset op)."),
        req("GU-gtin", "GTINs on branded products", p(n > 0 and with_gtin == n), f"{with_gtin}/{n} rows with a valid GTIN",
            "Add GTINs where the product has one; own-brand items without GTIN use identifier_exists=no + MPN."),
        {**ret, "id": "GU-returns"}, {**ship, "id": "GU-shipping"},
        req("GU-policy-schema", "Return / shipping details in Merchant Center or MerchantReturnPolicy / "
            "OfferShippingDetails markup", p(bool(nodes) and ret_schema > 0 and ship_schema > 0),
            f"MerchantReturnPolicy on {ret_schema}, shippingDetails on {ship_schema} of {len(nodes)} Product nodes",
            "Set return and shipping policies in Merchant Center (human) or ship them in Organization/Offer markup."),
        req("GU-market", "US market, USD prices (early access is US-only)", p(currencies == ["USD"]),
            f"currencies: {', '.join(currencies) or 'none'}", "UCP early access covers selected US merchants only."),
        req("GU-native-commerce", "native_commerce (alias of checkout_eligibility) on eligible items", "human",
            "set only after Google approves the account; not written by this tool",
            ("Shopify store: enable through Shopify (its Google channel / agentic commerce settings)."
             if shopify else "Apply in the Merchant Center UCP hub; after approval set native_commerce (an alias of "
             "the boolean checkout_eligibility) on eligible items in a supplemental data source, since the group "
             "is overwritten on every upload. Stores using direct checkout and cart transfer use the composite "
             "native_commerce(checkout_eligibility:cart_eligibility)."), approval=True),
    ]}
    programs["perplexity"] = {"name": "Perplexity shopping / merchant program", "requirements": [
        bot("PerplexityBot", "PX"), {**schema, "id": "PX-schema"}, {**feed_ok, "id": "PX-feed"},
        {**ret, "id": "PX-returns"},
        req("PX-apply", "Accepted into Perplexity's merchant program", "human", "application reviewed by Perplexity",
            "Apply through Perplexity's merchant program page with the store and feed URL.", approval=True),
    ]}
    programs["copilot"] = {"name": "Microsoft Copilot (Microsoft Merchant Center)", "requirements": [
        bot("Bingbot", "MS"),
        req("MS-feed", "Feed for Microsoft Merchant Center (Google format accepted)", p(n > 0), f"{n} rows",
            "Import the Google Merchant Center feed into Microsoft Merchant Center (merchant op, network=microsoft)."),
        {**ret, "id": "MS-returns"}, {**ship, "id": "MS-shipping"},
        req("MS-store", "Microsoft Merchant Center store created and domain verified", "human",
            "needs the client's Microsoft Advertising account", "Create the MMC store, verify the domain in Bing "
            "Webmaster Tools, then enable the Copilot / shopping programs offered to the account.", approval=True),
    ]}
    for prog in programs.values():
        rs = prog["requirements"]
        prog["failed"] = [r["id"] for r in rs if r["status"] == "fail"]
        prog["human_steps"] = [r["id"] for r in rs if r["status"] == "human"]
        prog["ready_for_application"] = not prog["failed"]
        prog["status"] = ("ready — human steps remain" if not prog["failed"] and prog["human_steps"]
                          else "ready" if not prog["failed"] else f"{len(prog['failed'])} requirement(s) failing")
    return {"generated": datetime.now(timezone.utc).isoformat(timespec="seconds"), "store": crawl.get("url"),
            "platform": platform, "feed_rows": n, "feed_excluded": len(feed["excluded"]),
            "feed_source": feed["source"], "programs": programs}


def render_md(rep: dict) -> str:
    L = ["# AI shopping feeds — readiness", "",
         f"Store: {rep['store']} · platform: {rep['platform']} · OpenAI feed: {rep['feed_rows']} rows, "
         f"{rep['feed_excluded']} excluded (source: {rep['feed_source']})", "",
         "Status as of December 2026: ChatGPT shopping discovery is fed by the product feed (approved partners; "
         "checkout only for approved merchants); Google UCP is early access for selected US merchants. "
         "Re-check each program's docs before applying.", ""]
    mark = {"pass": "✅", "fail": "❌", "human": "👤"}
    for prog in rep["programs"].values():
        L += [f"## {prog['name']} — {prog['status']}", "", "| | Requirement | Evidence | What to do |", "|---|---|---|---|"]
        for r in prog["requirements"]:
            act = r["action"] + (" **(program approval: human step)**" if r["needs_program_approval"] else "")
            L.append(f"| {mark[r['status']]} {r['id']} | {r['requirement']} | {r['evidence']} | "
                     f"{act if r['status'] != 'pass' else ''} |")
        L.append("")
    return "\n".join(L)


def main() -> int:
    ap = argparse.ArgumentParser(description="Build the OpenAI product feed and AI shopping program readiness.")
    ap.add_argument("run_dir", help="Run directory with crawl.json (and assets/catalog/merchant_feed.csv)")
    ap.add_argument("--format", choices=["md", "json"], default="md")
    args = ap.parse_args()
    rd = Path(args.run_dir)
    try:
        crawl = json.loads((rd / "crawl.json").read_text(encoding="utf-8"))
        if "error" in crawl:
            raise ValueError(f"crawl failed: {crawl['error']}")
    except (OSError, ValueError, json.JSONDecodeError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    feed = build_feed(rd, crawl)
    out = rd / "assets" / "feeds"
    paths = write_feed(feed, out)
    rep = readiness(crawl, feed)
    rep["files"] = {**paths, "exclusions": str(out / "openai_feed_exclusions.json")}
    rep["excluded"] = feed["excluded"]
    (out / "ai_feeds_readiness.json").write_text(json.dumps(rep, indent=2), encoding="utf-8")
    (out / "ai_feeds_readiness.md").write_text(render_md(rep), encoding="utf-8")
    if args.format == "json":
        print(json.dumps(rep, indent=2))
    else:
        print(render_md(rep))
        print(f"-> {out}")
    return 0 if feed["items"] else 1


if __name__ == "__main__":
    sys.exit(main())
