#!/usr/bin/env python3
"""
catalog_optimizer.py — Score every product for AI-shopping readiness and prepare the fix batch.

AI shopping answers (ChatGPT shopping, Google AI Mode, Perplexity, Copilot) are
assembled from product facts: title, description, specs, identifiers, price,
availability, reviews and images — pulled from your pages and your merchant
feeds. This tool scores each product on those facts, ranks the catalogue by
expected payoff, and prepares this month's optimisation batch:

  * catalog_scores.json      per-product score, issues, priority
  * merchant_feed.csv        Google/Microsoft Merchant Center-style feed, gaps flagged, never invented
  * product_briefs/<handle>.md  rewrite brief per batch product: title pattern, required
                             facts, spec table skeleton, the buyer prompts it must answer

Data sources: crawl.json catalog (Shopify /products.json or research-provided)
plus crawled product pages; prompts.json (optional) to attach buyer prompts.

Stdlib only.

Usage:
    python3 catalog_optimizer.py crawl.json --prompts prompts.json --brand Fennmoor --out-dir catalog/
    python3 catalog_optimizer.py crawl.json --batch 25 --format json

Exit codes: 0 batch prepared, 2 bad input / no products found.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from pathlib import Path
from typing import Any

FEED_COLUMNS = ["id", "title", "description", "link", "image_link", "availability", "price", "brand",
                "gtin", "mpn", "identifier_exists", "product_type", "condition", "gaps"]


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", str(s).lower()).strip("-")


def product_node(page: dict) -> dict:
    for n in page.get("jsonld", []):
        t = n.get("@type")
        if "Product" in (t if isinstance(t, list) else [t]):
            return n
    return {}


def merge_products(crawl: dict) -> list[dict]:
    pages = {slug(p["url"].rstrip("/").split("/")[-1]): p for p in crawl.get("pages", []) if p.get("type") == "product"}
    out: list[dict] = []
    seen = set()
    for c in crawl.get("catalog", []):
        h = slug(c.get("handle") or c.get("title", ""))
        seen.add(h)
        out.append({"handle": h, "catalog": c, "page": pages.get(h)})
    for h, p in pages.items():
        if h not in seen:
            out.append({"handle": h, "catalog": {}, "page": p})
    return out


def score_product(item: dict, brand: str) -> dict[str, Any]:
    c, p = item["catalog"], item["page"] or {}
    node = product_node(p)
    offer = node.get("offers") if isinstance(node.get("offers"), dict) else \
        (node.get("offers") or [{}])[0] if isinstance(node.get("offers"), list) else {}
    title = c.get("title") or node.get("name") or (p.get("headings") or [{"text": item["handle"]}])[0]["text"]
    words = max(c.get("body_words", 0), p.get("word_count", 0) - 25 if p else 0)
    checks = [
        ("title", 10, 25 <= len(title) <= 90 and len(title.split()) >= 3,
         "Title too short/generic — add type + key attribute (e.g. material, size)."),
        ("description_depth", 20, words >= 150, f"Description ~{words} words; target 150-300 answer-first words."),
        ("specs", 15, bool(p) and (p.get("tables", 0) > 0 or p.get("list_items", 0) >= 5),
         "No spec table/list — add material, dimensions, care, origin, certifications."),
        ("identifiers", 10, bool(c.get("barcode") or node.get("gtin13") or node.get("gtin") or node.get("mpn")),
         "No GTIN/MPN — add manufacturer GTIN or brand+MPN."),
        ("brand", 5, bool(node.get("brand") or c.get("vendor")), "No brand on product."),
        ("schema_offer", 15, bool(offer.get("price") and offer.get("priceCurrency") and offer.get("availability")),
         "Product schema offer incomplete (price/currency/availability)."),
        ("reviews", 10, bool(node.get("aggregateRating")) or bool(p.get("has_review_text")),
         "No visible or marked-up reviews."),
        ("images", 5, bool(c.get("image") or node.get("image")) and (not p or p.get("images_missing_alt", 0) == 0),
         "Images missing or missing alt text."),
        ("meta", 5, bool(p.get("meta_description")), "No meta description."),
        ("in_stock", 5, c.get("available", True), "Out of stock — AI shopping surfaces deprioritise unavailable items."),
    ]
    total = sum(w for _, w, _, _ in checks)
    earned = sum(w for _, w, ok, _ in checks if ok)
    sc = round(100 * earned / total)
    price = c.get("price_min") or float(offer.get("price") or 0) or 0.0
    # payoff = how much is missing × how much a sale is worth × whether it can sell now
    priority = round((100 - sc) * (1 + min(price, 500) / 100) * (1.0 if c.get("available", True) else 0.3), 1)
    return {
        "handle": item["handle"], "title": title, "url": p.get("url", ""), "price": price,
        "product_type": c.get("product_type", ""), "tags": c.get("tags", []),
        "score": sc, "priority": priority,
        "issues": [msg for name, _, ok, msg in checks if not ok],
        "failed": [name for name, _, ok, _ in checks if not ok],
        "_c": c, "_node": node, "_offer": offer, "_brand": brand,
    }


def suggest_title(r: dict, brand: str) -> str:
    attrs = [t for t in r["tags"] if t.lower() not in ("bestseller", "sale", "new") and t.lower() not in r["title"].lower()]
    core = r["title"]
    extra = f" — {attrs[0].title()}" if attrs else ""
    return f"{core}{extra} | {brand}" if brand else f"{core}{extra}"


def feed_row(r: dict, origin: str, brand: str) -> dict:
    c, node, offer = r["_c"], r["_node"], r["_offer"]
    avail = "in_stock" if c.get("available", True) else "out_of_stock"
    gtin = c.get("barcode") or node.get("gtin13") or node.get("gtin") or ""
    mpn = node.get("mpn") or ""  # a store SKU is not an MPN unless you are the manufacturer: confirm, don't assume
    gaps = []
    if not gtin and not mpn:
        gaps.append("gtin_or_mpn (own-brand: confirm SKU may be used as MPN)")
    if "description_depth" in r["failed"]:
        gaps.append("description")
    if not r["price"]:
        gaps.append("price")
    return {
        "id": c.get("sku") or r["handle"], "title": r["title"],
        "description": node.get("description", "") or "", "link": r["url"] or f"{origin}/products/{r['handle']}",
        "image_link": c.get("image") or node.get("image", "") or "", "availability": avail,
        "price": f"{r['price']:.2f} {offer.get('priceCurrency') or 'USD'}" if r["price"] else "",
        "brand": (node.get("brand") or {}).get("name") if isinstance(node.get("brand"), dict) else (c.get("vendor") or brand),
        "gtin": gtin, "mpn": mpn,
        "identifier_exists": "yes" if gtin or mpn else "",
        "product_type": c.get("product_type", ""), "condition": "new", "gaps": ";".join(gaps),
    }


def brief(r: dict, brand: str, prompts: list[dict]) -> str:
    words = [w for w in re.findall(r"[a-z]+", (r["title"] + " " + r["product_type"]).lower()) if len(w) > 3]
    related = [p for p in prompts if any(w in p["text"] for w in words)
               or (brand and brand.lower() in p["text"] and r["title"].lower().split()[0] in p["text"])]
    related = sorted(related, key=lambda p: -p["weight"])[:8]
    lines = [
        f"# Product rewrite brief — {r['title']}", "",
        f"- URL: {r['url'] or '(not crawled)'}", f"- Current score: {r['score']}/100 · priority {r['priority']}",
        f"- Suggested title: **{suggest_title(r, brand)}**", "",
        "## Fix list", *[f"- [ ] {i}" for i in r["issues"]], "",
        "## Description structure (150-300 words, answer-first)",
        "1. One-sentence verdict: what it is, who it is for, the single best reason to buy.",
        "2. Who it suits / who should pick something else (honest fit).",
        "3. Materials, construction and origin — verifiable facts only.",
        "4. Sizing / fit / compatibility.", "5. Care and expected lifespan.",
        "6. How it compares with the obvious alternative (in your range or category).", "",
        "## Spec table skeleton (fill from supplier data — leave blank rather than guess)", "",
        "| Attribute | Value |", "|---|---|",
        *[f"| {a} |  |" for a in ("Material", "Weave / construction", "Dimensions / sizes", "Weight",
                                  "Certifications", "Country of manufacture", "Care", "Warranty")], "",
        "## Buyer prompts this page should answer", "",
        *([f"- {p['id']} — {p['text']} ({p['intent']})" for p in related] or ["- (no matching prompts in universe)"]),
        "", "## On-page Q&A to add (3-5)", "",
        "- Answer each in 2-3 sentences, first sentence = direct answer. Mirror it in FAQ JSON-LD only if visible.",
    ]
    return "\n".join(lines) + "\n"


def optimize(crawl: dict, prompts: list[dict], brand: str, batch: int) -> dict[str, Any]:
    items = merge_products(crawl)
    rows = [score_product(i, brand) for i in items]
    rows.sort(key=lambda r: -r["priority"])
    avg = round(sum(r["score"] for r in rows) / len(rows)) if rows else 0
    issue_counts: dict[str, int] = {}
    for r in rows:
        for f in r["failed"]:
            issue_counts[f] = issue_counts.get(f, 0) + 1
    return {"products": rows, "avg_score": avg, "batch": [r["handle"] for r in rows[:batch]],
            "issue_counts": dict(sorted(issue_counts.items(), key=lambda kv: -kv[1]))}


def public(r: dict) -> dict:
    return {k: v for k, v in r.items() if not k.startswith("_")}


def main() -> int:
    ap = argparse.ArgumentParser(description="Score the catalogue for AI-shopping readiness; prepare the fix batch.")
    ap.add_argument("crawl")
    ap.add_argument("--prompts", help="prompts.json from prompt_universe.py")
    ap.add_argument("--brand", default="")
    ap.add_argument("--batch", type=int, default=25, help="Products to optimise this month (default 25)")
    ap.add_argument("--out-dir", help="Write scores, merchant_feed.csv and product_briefs/ here")
    ap.add_argument("--format", choices=["md", "json"], default="md")
    args = ap.parse_args()
    try:
        crawl = json.loads(Path(args.crawl).read_text(encoding="utf-8"))
        prompts = json.loads(Path(args.prompts).read_text(encoding="utf-8"))["prompts"] if args.prompts else []
    except (OSError, json.JSONDecodeError, KeyError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    res = optimize(crawl, prompts, args.brand, args.batch)
    if not res["products"]:
        print("ERROR: no products in crawl (catalog empty and no product pages crawled).", file=sys.stderr)
        return 2
    if args.out_dir:
        out = Path(args.out_dir)
        (out / "product_briefs").mkdir(parents=True, exist_ok=True)
        (out / "catalog_scores.json").write_text(json.dumps(
            {**res, "products": [public(r) for r in res["products"]]}, indent=2), encoding="utf-8")
        with open(out / "merchant_feed.csv", "w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=FEED_COLUMNS)
            w.writeheader()
            for r in res["products"]:
                w.writerow(feed_row(r, crawl.get("url", ""), args.brand))
        for r in res["products"][: args.batch]:
            (out / "product_briefs" / f"{r['handle']}.md").write_text(brief(r, args.brand, prompts), encoding="utf-8")
    if args.format == "json":
        print(json.dumps({**res, "products": [public(r) for r in res["products"]]}, indent=2))
    else:
        print(f"Catalogue AI-readiness: {res['avg_score']}/100 across {len(res['products'])} products")
        print("Most common gaps: " + ", ".join(f"{k} ({v})" for k, v in res["issue_counts"].items()))
        print(f"This month's batch ({len(res['batch'])}): " + ", ".join(res["batch"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
