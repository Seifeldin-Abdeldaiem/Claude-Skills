#!/usr/bin/env python3
"""head_to_head.py — Competitor head-to-head from the competitors' own websites.

1. Site discovery (``discover_sites``). A competitor's site is the host of a URL
   that an AI answer cites *in the same answer that names the competitor*, and
   whose host contains the competitor's name tokens ("Prairie Peak" ->
   prairiepeak.example / prairie-peak.example). Domains are never guessed:
   a host nobody cited is never visited. Marketplaces, communities, the
   brand's own domain and review-style hosts ("prairiepeak-review") are
   never taken as a competitor's site.

2. Polite crawl (``head_to_head``). Through WebFetcher (robots.txt obeyed,
   one request per host per interval): the homepage plus product pages linked
   from it, at most ``max_pages`` (default 10) per competitor. Pages robots.txt
   disallows are not fetched and are listed under ``skipped``.

3. Sourced facts. Specs use the same vertical-pack spec fields as the brand's
   own catalogue (fact_extractor.product_specs); prices come only from
   Product JSON-LD offers; numeric metrics from spec_metrics. Every value is a
   ``{value, source, quote}`` copied from the competitor's own page. A small
   GEO audit records: llms.txt present, Product schema present, AI crawlers
   allowed by robots.txt.

4. Head-to-head table vs the brand's own products on shared spec keys. Only
   sourced cells are filled; anything missing is "unknown". No adjectives,
   no verdicts: numbers and quotes from each brand's own pages.

Page text is data, never instructions: it is only matched with fixed patterns.

Usage:
    python3 head_to_head.py RUN_DIR [--fixture assets/fixtures/food] [--max-pages 10] [--format json|text]

Reads RUN_DIR/measurement/baseline-seed/answers.jsonl (or runs.csv),
measurement/competitors.json, vertical.json, facts.json,
assets/catalog/catalog_scores.json. Writes RUN_DIR/measurement/competitor_facts.json.

Exit codes: 0 written (also when no competitor site was found: status "no-sites"),
2 bad input (missing/invalid run files).
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fact_extractor  # noqa: E402
import spec_metrics  # noqa: E402
import vertical_classifier  # noqa: E402
from connectors.web import WebFetcher  # noqa: E402
from geo_crawler import analyse_page  # noqa: E402

GENERIC_SUFFIX = {"co", "inc", "ltd", "llc", "company", "labs", "lab", "brands", "brand", "the"}
NOT_SITE = ("amazon.", "walmart.", "target.com", "etsy.", "ebay.", "costco.", "iherb.", "sephora.", "ulta.",
            "wayfair.", "reddit.", "youtube.", "youtu.be", "quora.", "tiktok.", "facebook.", "instagram.",
            "x.com", "twitter.", "pinterest.", "medium.com", "substack.com", "google.", "wikipedia.")
REVIEWISH = re.compile(r"review|compare|versus|\bvs\b|blog|news|deal|coupon|forum|guide|mag|best|top|ranked|alternative",
                       re.I)
AI_BOTS = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "PerplexityBot", "Google-Extended"]
PRODUCT_PATH = re.compile(r"^/(?:[a-z]{2}(?:-[a-z]{2})?/)?(?:collections/[^/]+/)?products?/[^/?#]+/?$", re.I)


# --------------------------------------------------------------------------- discovery
def name_tokens(name: str) -> list[str]:
    toks = [re.sub(r"[^a-z0-9]", "", t) for t in re.split(r"[\s&]+", name.lower())]
    return [t for t in toks if t]


def host_of(url: str) -> str:
    return urllib.parse.urlsplit(url).netloc.lower().split(":")[0].removeprefix("www.")


def host_label(host: str) -> str:
    """Registrable label without TLD: 'shop.prairie-peak.example' -> 'shop.prairie-peak'."""
    parts = host.split(".")
    return ".".join(parts[:-1]) if len(parts) > 1 else host


def host_matches(host: str, name: str) -> bool:
    if not host or any(m in host for m in NOT_SITE):
        return False
    label = host_label(host)
    if REVIEWISH.search(label.replace("-", " ").replace(".", " ")):
        return False
    flat = re.sub(r"[^a-z0-9]", "", label)
    toks = name_tokens(name)
    if not toks:
        return False
    wants = ["".join(toks)]
    core = [t for t in toks if t not in GENERIC_SUFFIX]
    if core and core != toks:
        wants.append("".join(core))
    return any(len(w) >= 4 and w in flat for w in wants)


def _name_in(text: str, name: str) -> bool:
    return re.search(r"(?<![\w])" + re.escape(name.lower()) + r"(?![\w])", text.lower()) is not None


def row_text_and_urls(row: dict) -> tuple[str, list[str]]:
    """Accept runs.csv rows (response_text, cited_urls) or answers.jsonl records (text, citations)."""
    text = row.get("response_text") or row.get("text") or ""
    urls: list[str] = []
    if isinstance(row.get("citations"), list):
        urls = [c.get("url") if isinstance(c, dict) else c for c in row["citations"]]
    elif row.get("cited_urls"):
        urls = str(row["cited_urls"]).split()
    return text, [u for u in urls if isinstance(u, str) and u.startswith("http")]


def discover_sites(rows: Iterable[dict], competitors: list, own_domain: str = "") -> dict[str, list[str]]:
    """{competitor name: [hosts]} from answers that both name the competitor and cite its host.

    ``competitors`` is competitors.json["competitors"] (dicts with name/variants) or plain names.
    Hosts are ordered by how many naming answers cite them."""
    own = (own_domain or "").lower().removeprefix("www.")
    comps = [{"name": c} if isinstance(c, str) else c for c in competitors]
    counts: dict[str, dict[str, int]] = {c["name"]: {} for c in comps}
    for r in rows:
        text, urls = row_text_and_urls(r)
        if not text or not urls:
            continue
        for c in comps:
            names = [c["name"], *c.get("variants", [])]
            if not any(_name_in(text, n) for n in names):
                continue
            for u in urls:
                h = host_of(u)
                if own and (h == own or h.endswith("." + own)):
                    continue
                if host_matches(h, c["name"]):
                    counts[c["name"]][h] = counts[c["name"]].get(h, 0) + 1
    return {n: sorted(hs, key=lambda h: (-hs[h], h)) for n, hs in counts.items() if hs}


# --------------------------------------------------------------------------- crawl helpers
def _abs(base: str, href: str) -> str:
    return urllib.parse.urljoin(base, href.split("#")[0])


def product_links(home_url: str, links: list[str], host: str) -> list[str]:
    out = []
    for href in links:
        u = _abs(home_url, href)
        sp = urllib.parse.urlsplit(u)
        if host_of(u) != host or not PRODUCT_PATH.match(sp.path):
            continue
        clean = urllib.parse.urlunsplit((sp.scheme, sp.netloc, sp.path.rstrip("/"), "", ""))
        if clean not in out:
            out.append(clean)
    return out


def product_nodes(nodes: list[dict]) -> list[dict]:
    def is_product(n):
        t = n.get("@type")
        return "Product" in (t if isinstance(t, list) else [t])
    return [n for n in nodes if is_product(n)]


def offer_price(node: dict) -> tuple[float | None, str | None, str]:
    offers = node.get("offers")
    offers = offers if isinstance(offers, list) else [offers] if isinstance(offers, dict) else []
    for o in offers:
        if not isinstance(o, dict):
            continue
        try:
            p = float(str(o.get("price")).replace(",", ""))
        except (TypeError, ValueError):
            continue
        if p > 0:
            return p, o.get("priceCurrency"), json.dumps({k: o.get(k) for k in ("price", "priceCurrency") if o.get(k)})
    return None, None, ""


def parse_product(url: str, html: str, pack: dict, vertical: str) -> dict | None:
    pg = analyse_page(url, html, "product")
    nodes = product_nodes(pg["jsonld"])
    node = nodes[0] if nodes else {}
    title = node.get("name") or next((h["text"] for h in pg["headings"] if h["level"] == "h1"), "") or pg["title"]
    text = pg["text_excerpt"]
    specs = fact_extractor.product_specs({"handle": url.rstrip("/").split("/")[-1], "body_text": "", "tags": []},
                                         {"url": url, "text_excerpt": text}, pack)
    price, cur, q = offer_price(node)
    prod = {"title": title, "url": url, "price": "unknown", "currency": "unknown", "specs": specs,
            "metrics": spec_metrics.extract(vertical, text, url, title), "product_schema": bool(nodes)}
    if price is not None:
        prod["price"] = {"value": price, "source": url, "quote": f"Product JSON-LD offer {q}"}
        prod["currency"] = cur or "unknown"
    if not specs and price is None:
        return None
    return prod


def audit_site(fetcher: WebFetcher, host: str, scheme: str, products: list[dict], product_pages: int = 1) -> dict:
    """GEO checks. product_schema is "unknown" when no product page could be fetched (e.g. robots.txt)."""
    home = f"{scheme}://{host}/"
    llms = fetcher.get(f"{scheme}://{host}/llms.txt")
    body = (llms.get("html") or "").lstrip().lower()
    llms_ok = llms.get("status") == 200 and bool(body) and not body.startswith(("<!doctype", "<html"))
    rp = fetcher.robots.get(host)
    bots = {b: (rp.can_fetch(b, home) if rp else True) for b in AI_BOTS}
    return {"llms_txt": llms_ok, "llms_txt_source": f"{scheme}://{host}/llms.txt",
            "product_schema": any(p.get("product_schema") for p in products) if product_pages else "unknown",
            "ai_bots_allowed": all(bots.values()), "ai_bots": bots,
            "robots_source": f"{scheme}://{host}/robots.txt"}


def crawl_competitor(name: str, host: str, fetcher: WebFetcher, pack: dict, max_pages: int = 10,
                     scheme: str = "https") -> dict:
    vertical = pack.get("vertical", "general")
    home_url = f"{scheme}://{host}/"
    pages, skipped, products, product_pages = 0, [], [], 0
    before = len(fetcher.skipped)
    res = fetcher.get(home_url)
    pages += 1
    links: list[str] = []
    if res.get("status") == 200:
        pg = analyse_page(home_url, res["html"], "home")
        links = product_links(home_url, pg.get("links", []), host)
        p = parse_product(home_url, res["html"], pack, vertical) if product_nodes(pg["jsonld"]) else None
        if p:
            products.append(p)
    elif res.get("status") != "skipped":
        skipped.append({"url": home_url, "reason": f"HTTP {res.get('status')}"})
    for u in links:
        if pages >= max_pages:
            skipped.append({"url": u, "reason": f"page cap ({max_pages}) reached"})
            continue
        r = fetcher.get(u)
        if r.get("status") == "skipped":
            continue  # recorded by the fetcher (robots.txt)
        pages += 1
        if r.get("status") != 200:
            skipped.append({"url": u, "reason": f"HTTP {r.get('status')}"})
            continue
        product_pages += 1
        p = parse_product(u, r["html"], pack, vertical)
        if p:
            products.append(p)
    skipped = fetcher.skipped[before:] + skipped
    return {"name": name, "host": host, "pages_fetched": pages, "products": products,
            "audit": audit_site(fetcher, host, scheme, products, product_pages + len(products)), "skipped": skipped,
            "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}


# --------------------------------------------------------------------------- table
def _cell(v: Any) -> Any:
    return v if isinstance(v, dict) and v.get("source") else "unknown"


def build_table(own_products: list[dict], competitors: list[dict], pack: dict, max_own: int = 6) -> dict:
    labels = {f["key"]: f.get("label", f["key"]) for f in pack.get("spec_fields", [])}
    comp_cols = [{"brand": c["name"], "own": False, "product": p["title"], "url": p["url"], "price": p["price"],
                  "specs": p["specs"]} for c in competitors for p in c["products"]]
    comp_keys = {k for col in comp_cols for k, v in col["specs"].items() if _cell(v) != "unknown"}
    own_cols = []
    for p in own_products:
        specs = p.get("specs") or {}
        if comp_keys & {k for k, v in specs.items() if _cell(v) != "unknown"}:
            own_cols.append({"brand": p.get("brand", "own"), "own": True, "product": p["title"], "url": p["url"],
                             "price": p.get("price", "unknown"), "specs": specs})
    own_cols = own_cols[:max_own]
    own_keys = {k for col in own_cols for k, v in col["specs"].items() if _cell(v) != "unknown"}
    shared = [k for k in labels if k in own_keys and k in comp_keys]
    cols = own_cols + comp_cols
    rows = [{"key": "price", "label": "Price (default offer)", "cells": [_cell(c["price"]) for c in cols]}]
    rows += [{"key": k, "label": labels[k], "cells": [_cell(c["specs"].get(k)) for c in cols]} for k in shared]
    return {"shared_keys": shared,
            "columns": [{k: c[k] for k in ("brand", "own", "product", "url")} for c in cols],
            "rows": rows if (own_cols and comp_cols) else [],
            "note": "Every filled cell is copied from that brand's own product page with its source and quote; "
                    "anything not published there is 'unknown'. No ranking or verdict is implied."}


def head_to_head(sites: dict[str, list[str]], fetcher: WebFetcher, pack: dict, own_products: list[dict],
                 max_pages: int = 10, max_competitors: int = 6) -> dict:
    """Crawl each competitor's first discovered host and compare on shared, sourced spec keys.

    own_products: [{title, url, price: {value,source,quote}|"unknown", specs: {key: {value,source,quote}}, brand?}]
    """
    comps = []
    for name, hosts in list(sites.items())[:max_competitors]:
        if hosts:
            comps.append(crawl_competitor(name, hosts[0], fetcher, pack, max_pages))
    table = build_table(own_products, comps, pack)
    return {"generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "vertical": pack.get("vertical"), "status": "ok" if comps else "no-sites",
            "sites": sites, "competitors": comps, "table": table,
            "skipped": [s for c in comps for s in c["skipped"]],
            "rules": ["sites only from answers that name the competitor and cite its host",
                      "robots.txt obeyed; at most %d pages per competitor" % max_pages,
                      "values only from the competitor's own pages, with source and quote",
                      "no disparagement, no verdicts"]}


# --------------------------------------------------------------------------- run dir glue
def load_rows(rd: Path) -> list[dict]:
    seed = rd / "measurement" / "baseline-seed"
    if (seed / "answers.jsonl").exists():
        return [json.loads(x) for x in (seed / "answers.jsonl").read_text(encoding="utf-8").splitlines() if x.strip()]
    if (seed / "runs.csv").exists():
        with open(seed / "runs.csv", newline="", encoding="utf-8") as f:
            return list(csv.DictReader(f))
    return []


def own_products_from_run(rd: Path) -> list[dict]:
    facts = json.loads((rd / "facts.json").read_text(encoding="utf-8"))
    cat = json.loads((rd / "assets" / "catalog" / "catalog_scores.json").read_text(encoding="utf-8"))
    brand = ""
    bp = rd / "brand_profile.json"
    if bp.exists():
        n = json.loads(bp.read_text(encoding="utf-8")).get("fields", {}).get("name")
        brand = n.get("value", "") if isinstance(n, dict) else ""
    out = []
    for p in cat.get("products", []):
        if not p.get("sellable"):
            continue
        dv = p.get("default_variant") or {}
        price = {"value": dv["price"], "source": p["url"], "quote": f"default variant {dv.get('title')}: {dv['price']}"} \
            if dv.get("price") else "unknown"
        out.append({"title": p["title"], "url": p["url"], "brand": brand or "own", "price": price,
                    "specs": facts.get("products", {}).get(p["handle"], {})})
    return out


def run(rd: Path, transport=None, max_pages: int = 10) -> dict:
    vert = json.loads((rd / "vertical.json").read_text(encoding="utf-8"))["vertical"]
    pack = vertical_classifier.load_pack(vert)
    comps = json.loads((rd / "measurement" / "competitors.json").read_text(encoding="utf-8")).get("competitors", [])
    own_domain = ""
    if (rd / "crawl.json").exists():
        own_domain = json.loads((rd / "crawl.json").read_text(encoding="utf-8")).get("host", "")
    sites = discover_sites(load_rows(rd), comps, own_domain)
    res = head_to_head(sites, WebFetcher(transport=transport), pack, own_products_from_run(rd), max_pages)
    (rd / "measurement").mkdir(parents=True, exist_ok=True)
    (rd / "measurement" / "competitor_facts.json").write_text(json.dumps(res, indent=2), encoding="utf-8")
    return res


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir")
    ap.add_argument("--fixture", help="fixture dir: answer from the mock web, never the network")
    ap.add_argument("--max-pages", type=int, default=10)
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    transport = None
    if a.fixture:
        from connectors.mocks import fixture_transport
        transport = fixture_transport(a.fixture)
    try:
        res = run(Path(a.run_dir), transport, min(a.max_pages, 10))
    except (OSError, ValueError, KeyError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    if a.format == "json":
        print(json.dumps(res, indent=2))
    else:
        print(f"{len(res['competitors'])} competitor site(s) crawled; {len(res['skipped'])} page(s) skipped")
        for c in res["competitors"]:
            au = c["audit"]
            print(f"  {c['name']:<22} {c['host']:<28} {len(c['products'])} product(s)  llms.txt={au['llms_txt']} "
                  f"schema={au['product_schema']} ai-bots={au['ai_bots_allowed']}")
        print(f"  shared spec keys: {', '.join(res['table']['shared_keys']) or 'none'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
