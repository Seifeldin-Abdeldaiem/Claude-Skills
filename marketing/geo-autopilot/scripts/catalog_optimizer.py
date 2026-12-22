#!/usr/bin/env python3
"""
catalog_optimizer.py — Score every product for AI-shopping readiness and prepare the fix batch.

AI shopping answers (ChatGPT shopping, Google AI Mode, Perplexity, Copilot) are
assembled from product facts: title, description, specs, identifiers, price,
availability, reviews and images, pulled from pages and merchant feeds. This
tool scores each product, ranks the catalogue by payoff and prepares the batch:

  * catalog_scores.json      per-product score, issues, priority, default variant
  * merchant_feed.csv        one row PER VARIANT (item_group_id = product), the variant's own price
                             and availability; $0 / unpriced variants are excluded and listed
  * feed_exclusions.json     what was left out of the feed and why
  * product_briefs/<handle>.md  rewrite brief: title pattern, spec table pre-filled from sourced
                             facts (vertical pack fields — food gets nutrition and allergens, never
                             "weave" or "care"), description structure, buyer prompts to answer

Which variant is "the" price: the variant the product page offers by default
(its JSON-LD Offer price), else the first available priced variant. A cheap
3-pack listed first is not the 12-pack the page sells.

Stdlib only.

Usage:
    python3 catalog_optimizer.py crawl.json --vertical food --prompts prompts.json --brand Tallgrass --out-dir catalog/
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

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fact_extractor  # noqa: E402
import vertical_classifier  # noqa: E402

FEED_COLUMNS = ["id", "item_group_id", "title", "description", "link", "image_link", "availability", "price",
                "brand", "gtin", "mpn", "identifier_exists", "product_type", "condition", "unit_pricing_measure",
                "unit_pricing_base_measure", "gaps"]
ACRONYMS = {"usda": "USDA", "gmo": "GMO", "spf": "SPF", "usb": "USB", "nsf": "NSF", "usp": "USP", "gots": "GOTS",
            "oeko-tex": "OEKO-TEX", "inci": "INCI"}


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", str(s).lower()).strip("-")


def nice(tag: str) -> str:
    return " ".join(ACRONYMS.get(w.lower(), w[:1].upper() + w[1:]) for w in tag.split())


def product_node(page: dict) -> dict:
    for n in page.get("jsonld", []):
        t = n.get("@type")
        if "Product" in (t if isinstance(t, list) else [t]):
            return n
    return {}


def first_offer(node: dict) -> dict:
    off = node.get("offers")
    if isinstance(off, dict):
        return off
    if isinstance(off, list) and off and isinstance(off[0], dict):
        return off[0]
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


def variants_of(c: dict, node: dict) -> list[dict]:
    vs = c.get("variants")
    if vs:
        return vs
    offer = first_offer(node)
    price = float(offer.get("price") or c.get("price_min") or 0) if (offer.get("price") or c.get("price_min")) else 0.0
    return [{"title": "Default Title", "price": price, "sku": c.get("sku") or node.get("sku") or "",
             "barcode": c.get("barcode") or "", "available": c.get("available", "OutOfStock" not in str(offer.get("availability")))}]


def default_variant(variants: list[dict], node: dict) -> dict | None:
    """The variant the page sells by default: its JSON-LD offer price/sku, else first available priced variant."""
    offer = first_offer(node)
    priced = [v for v in variants if float(v.get("price") or 0) > 0]
    if offer:
        sku = offer.get("sku") or node.get("sku")
        try:
            op = float(offer.get("price"))
        except (TypeError, ValueError):
            op = None
        for v in priced:
            if sku and v.get("sku") == sku:
                return v
        for v in priced:
            if op is not None and abs(float(v["price"]) - op) < 0.005:
                return v
    return next((v for v in priced if v.get("available")), priced[0] if priced else None)


def score_product(item: dict, brand: str, pack: dict, facts: dict) -> dict[str, Any]:
    c, p = item["catalog"], item["page"] or {}
    node = product_node(p)
    offer = first_offer(node)
    variants = variants_of(c, node)
    dv = default_variant(variants, node)
    sellable = dv is not None
    title = c.get("title") or node.get("name") or (p.get("headings") or [{"text": item["handle"]}])[0]["text"]
    words = max(c.get("body_words", 0), p.get("word_count", 0) - 25 if p else 0)
    req = [f["label"].split(" (")[0] for f in pack.get("spec_fields", []) if f.get("required")]
    have_req = [f for f in pack.get("spec_fields", []) if f.get("required") and f["key"] in facts]
    n_req = max(1, sum(1 for f in pack.get("spec_fields", []) if f.get("required")))
    checks = [
        ("title", 10, 25 <= len(title) <= 90 and len(title.split()) >= 3,
         "Title too short/generic — add the product type and key attribute."),
        ("description_depth", 20, words >= 150, f"Description ~{words} words; target 150-300 answer-first words."),
        ("specs", 15, bool(p) and (p.get("tables", 0) > 0 or p.get("list_items", 0) >= 5),
         "No spec table — add: " + ", ".join(req[:8]) + "."),
        ("spec_facts", 5, len(have_req) / n_req >= 0.8,
         f"{len(have_req)}/{n_req} required facts found on the page ({pack['vertical']} pack)."),
        ("identifiers", 10, bool(c.get("barcode") or (dv or {}).get("barcode") or node.get("gtin13") or node.get("gtin")
                                 or node.get("mpn")), "No GTIN/MPN — add manufacturer GTIN or brand+MPN."),
        ("brand", 5, bool(node.get("brand") or c.get("vendor")), "No brand on product."),
        ("schema_offer", 10, bool(offer.get("price") and offer.get("priceCurrency") and offer.get("availability")),
         "Product schema offer incomplete (price/currency/availability)."),
        ("reviews", 10, bool(node.get("aggregateRating")) or bool(p.get("has_review_text")),
         "No visible or marked-up reviews."),
        ("images", 5, bool(c.get("image") or node.get("image")) and (not p or p.get("images_missing_alt", 0) == 0),
         "Images missing or missing alt text."),
        ("meta", 5, bool(p.get("meta_description")), "No meta description."),
        ("in_stock", 5, bool(dv and dv.get("available")), "Default variant out of stock — AI shopping surfaces "
         "deprioritise unavailable items."),
    ]
    total = sum(w for _, w, _, _ in checks)
    earned = sum(w for _, w, ok, _ in checks if ok)
    sc = round(100 * earned / total)
    price = float(dv["price"]) if dv else 0.0
    priority = round((100 - sc) * (1 + min(price, 500) / 100) * (1.0 if dv and dv.get("available") else 0.3), 1) \
        if sellable else 0.0
    return {
        "handle": item["handle"], "title": title, "url": p.get("url", ""), "price": price,
        "default_variant": {k: dv.get(k) for k in ("title", "price", "sku", "available")} if dv else None,
        "variants": len(variants), "sellable": sellable,
        "product_type": c.get("product_type", ""), "tags": c.get("tags", []),
        "score": sc, "priority": priority,
        "issues": [msg for name, _, ok, msg in checks if not ok],
        "failed": [name for name, _, ok, _ in checks if not ok],
        "facts": facts,
        "_c": c, "_node": node, "_offer": offer, "_variants": variants, "_dv": dv, "_brand": brand,
    }


def key_attribute(r: dict, pack: dict) -> str:
    stop = {s.lower() for s in pack.get("attribute_stoplist", [])}
    title = r["title"].lower()
    for t in r["tags"]:
        if t.lower() not in stop and t.lower() not in title and len(t) <= 24:
            return nice(t)
    return ""


def suggest_title(r: dict, brand: str, pack: dict) -> str:
    attr = key_attribute(r, pack)
    dv = r.get("default_variant") or {}
    units = dv.get("title") if dv.get("title") and dv.get("title") != "Default Title" else ""
    vals: dict[str, str] = {}
    for k, v in (r.get("facts") or {}).items():  # sourced spec values only
        val = v.get("value") if isinstance(v, dict) else v
        if isinstance(val, (str, int, float)) and str(val).strip():
            vals[k] = str(val)
    vals.update({"product": r["title"], "key_attribute": attr, "brand": brand})
    for k in ("units_per_pack", "size"):  # the default variant names the pack the title describes
        if units:
            vals[k] = units
        else:
            vals.setdefault(k, "")

    class Blank(dict):
        def __missing__(self, key):  # unknown spec stays out of the title, never invented
            return ""
    out = pack.get("title_pattern", "{product} — {key_attribute} | {brand}").format_map(Blank(vals))
    out = re.sub(r"\s+—\s*,?\s*\|", " |", out)  # empty attribute
    out = re.sub(r",\s*\|", " |", out)
    out = re.sub(r"—\s*,\s*", "— ", out)
    return re.sub(r"\s{2,}", " ", out).strip(" |—,")


def unit_count(title: str) -> int | None:
    return fact_extractor.variant_units(title)


def feed_rows(r: dict, origin: str, brand: str, pack: dict) -> tuple[list[dict], list[dict]]:
    """One feed item per variant. Unpriced / $0 variants are excluded, never published at $0."""
    c, node, offer = r["_c"], r["_node"], r["_offer"]
    rows, excluded = [], []
    link = r["url"] or f"{origin}/products/{r['handle']}"
    cur = offer.get("priceCurrency") or "USD"
    b = (node.get("brand") or {}).get("name") if isinstance(node.get("brand"), dict) else (c.get("vendor") or brand)
    multi = len(r["_variants"]) > 1
    for v in r["_variants"]:
        price = float(v.get("price") or 0)
        vid = v.get("sku") or (f"{r['handle']}-{slug(v.get('title', ''))}" if multi else r["handle"])
        if price <= 0:
            excluded.append({"id": vid, "product": r["handle"], "variant": v.get("title"),
                             "reason": "price is 0 or missing (wholesale / placeholder variant): never feed a $0 offer"})
            continue
        gtin = v.get("barcode") or ""
        mpn = node.get("mpn") or ""
        gaps = []
        if not gtin and not mpn:
            gaps.append("gtin_or_mpn (own-brand: confirm SKU may be used as MPN)")
        if "description_depth" in r["failed"]:
            gaps.append("description")
        vt = v.get("title") or ""
        title = r["title"] + (f" — {vt}" if vt and vt != "Default Title" else "")
        units = unit_count(vt) if pack.get("units", {}).get("price_per_unit") else None
        rows.append({
            "id": vid, "item_group_id": r["handle"] if multi else "", "title": title,
            "description": node.get("description", "") or "", "link": link + (f"?variant={v['id']}" if v.get("id") else ""),
            "image_link": c.get("image") or node.get("image", "") or "",
            "availability": "in_stock" if v.get("available") else "out_of_stock",
            "price": f"{price:.2f} {cur}", "brand": b, "gtin": gtin, "mpn": mpn,
            "identifier_exists": "yes" if gtin or mpn else "no",
            "product_type": c.get("product_type", ""), "condition": "new",
            "unit_pricing_measure": f"{units}ct" if units else "", "unit_pricing_base_measure": "1ct" if units else "",
            "gaps": ";".join(gaps)})
    return rows, excluded


def related_prompts(r: dict, brand: str, prompts: list[dict]) -> list[dict]:
    words = [w for w in re.findall(r"[a-z]+", (r["title"] + " " + r["product_type"]).lower()) if len(w) > 3]
    related = [p for p in prompts if any(w in p["text"] for w in words)
               or (brand and brand.lower() in p["text"] and r["title"].lower().split()[0] in p["text"])]
    return sorted(related, key=lambda p: -p["weight"])[:8]


def brief(r: dict, brand: str, prompts: list[dict], pack: dict) -> str:
    facts = r.get("facts", {})
    related = related_prompts(r, brand, prompts)
    dv = r.get("default_variant") or {}
    lines = [
        f"# Product rewrite brief — {r['title']}", "",
        f"- URL: {r['url'] or '(not crawled)'}", f"- Vertical pack: **{pack['vertical']}** ({pack['label']})",
        f"- Current score: {r['score']}/100 · priority {r['priority']}",
        f"- Default variant: {dv.get('title')} at {dv.get('price')} ({'in stock' if dv.get('available') else 'out of stock'})"
        if dv else "- Default variant: none sellable",
        f"- Suggested title: **{suggest_title(r, brand, pack)}**", "",
        "## Fix list", *[f"- [ ] {i}" for i in r["issues"]], "",
        "## Description structure (150-300 words, answer-first)",
        *[f"{i}. {s}" for i, s in enumerate(pack.get("description_structure", []), 1)], "",
        "## Spec table (pre-filled from sourced facts — blank = NEEDS-INPUT, never guess)", "",
        "| Attribute | Value | Source |", "|---|---|---|",
    ]
    for f in pack.get("spec_fields", []):
        v = facts.get(f["key"])
        if f["key"] == "units_per_pack" and dv.get("title"):
            v = {"value": dv["title"], "source": "variant title"}
        if f["key"] in ("price_per_unit", "price_per_serving") and dv.get("price"):
            n = unit_count(dv.get("title") or "")
            if n:
                v = {"value": f"${dv['price'] / n:.2f}", "source": f"computed: {dv['price']} / {n}"}
        val = v["value"] if v else ""
        if isinstance(val, list):
            val = ", ".join(map(str, val))
        req = " *(required)*" if f.get("required") else ""
        lines.append(f"| {f['label']}{req} | {val or 'NEEDS-INPUT'} | {(v or {}).get('source', f['source_hint'])} |")
    lines += ["", "## Buyer prompts this page should answer", "",
              *([f"- {p['id']} — {p['text']} ({p['intent']})" for p in related] or ["- (no matching prompts in universe)"]),
              "", "## On-page Q&A to add (3-5)", "",
              *[f"- {t}" for t in pack.get("faq_topics", [])[:5]],
              "- Answer each in 2-3 sentences, first sentence = direct answer. FAQ markup only for visible Q&A.",
              "", "## Compliance (vertical rules)", "",
              *[f"- {x['id']}: {x['why']}" for x in pack.get("compliance", {}).get("rules", [])[:6]]]
    return "\n".join(lines) + "\n"


def optimize(crawl: dict, prompts: list[dict], brand: str, batch: int, vertical: str = "general") -> dict[str, Any]:
    pack = vertical_classifier.load_pack(vertical)
    facts = fact_extractor.extract(crawl, pack["vertical"])["products"]
    items = merge_products(crawl)
    rows = [score_product(i, brand, pack, facts.get(i["handle"], {})) for i in items]
    rows.sort(key=lambda r: (-r["sellable"], -r["priority"]))
    sell = [r for r in rows if r["sellable"]]
    avg = round(sum(r["score"] for r in sell) / len(sell)) if sell else 0
    issue_counts: dict[str, int] = {}
    for r in sell:
        for f in r["failed"]:
            issue_counts[f] = issue_counts.get(f, 0) + 1
    return {"vertical": pack["vertical"], "products": rows, "avg_score": avg,
            "batch": [r["handle"] for r in sell[:batch]],
            "not_sellable": [r["handle"] for r in rows if not r["sellable"]],
            "issue_counts": dict(sorted(issue_counts.items(), key=lambda kv: -kv[1])), "_pack": pack}


def public(r: dict) -> dict:
    return {k: v for k, v in r.items() if not k.startswith("_")}


def write_outputs(res: dict, out: Path, origin: str, brand: str, prompts: list[dict], batch: int) -> dict:
    pack = res["_pack"]
    (out / "product_briefs").mkdir(parents=True, exist_ok=True)
    (out / "catalog_scores.json").write_text(json.dumps(
        {**{k: v for k, v in res.items() if not k.startswith("_")}, "products": [public(r) for r in res["products"]]},
        indent=2), encoding="utf-8")
    excluded_all: list[dict] = []
    n_rows = 0
    with open(out / "merchant_feed.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=FEED_COLUMNS)
        w.writeheader()
        for r in res["products"]:
            rows, excl = feed_rows(r, origin, brand, pack)
            excluded_all += excl
            for row in rows:
                w.writerow(row)
                n_rows += 1
    (out / "feed_exclusions.json").write_text(json.dumps(excluded_all, indent=2), encoding="utf-8")
    for r in [x for x in res["products"] if x["handle"] in res["batch"]][:batch]:
        (out / "product_briefs" / f"{r['handle']}.md").write_text(brief(r, brand, prompts, pack), encoding="utf-8")
    return {"feed_rows": n_rows, "feed_excluded": len(excluded_all)}


def main() -> int:
    ap = argparse.ArgumentParser(description="Score the catalogue for AI-shopping readiness; prepare the fix batch.")
    ap.add_argument("crawl")
    ap.add_argument("--prompts", help="prompts.json from prompt_universe.py")
    ap.add_argument("--brand", default="")
    ap.add_argument("--vertical", default=None, help="Vertical pack (default: classify the crawl)")
    ap.add_argument("--batch", type=int, default=25, help="Products to optimise this month (default 25)")
    ap.add_argument("--out-dir", help="Write scores, merchant_feed.csv, feed_exclusions.json and product_briefs/ here")
    ap.add_argument("--format", choices=["md", "json"], default="md")
    args = ap.parse_args()
    try:
        crawl = json.loads(Path(args.crawl).read_text(encoding="utf-8"))
        prompts = json.loads(Path(args.prompts).read_text(encoding="utf-8"))["prompts"] if args.prompts else []
    except (OSError, json.JSONDecodeError, KeyError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    vertical = args.vertical or vertical_classifier.classify(crawl)["vertical"]
    res = optimize(crawl, prompts, args.brand, args.batch, vertical)
    if not res["products"]:
        print("ERROR: no products in crawl (catalog empty and no product pages crawled).", file=sys.stderr)
        return 2
    stats = write_outputs(res, Path(args.out_dir), crawl.get("url", ""), args.brand, prompts, args.batch) \
        if args.out_dir else {}
    if args.format == "json":
        print(json.dumps({**{k: v for k, v in res.items() if not k.startswith("_")},
                          "products": [public(r) for r in res["products"]], **stats}, indent=2))
    else:
        print(f"Catalogue AI-readiness ({res['vertical']}): {res['avg_score']}/100 across "
              f"{sum(r['sellable'] for r in res['products'])} sellable products"
              + (f"; not sellable (no priced variant): {', '.join(res['not_sellable'])}" if res["not_sellable"] else ""))
        print("Most common gaps: " + ", ".join(f"{k} ({v})" for k, v in res["issue_counts"].items()))
        print(f"This month's batch ({len(res['batch'])}): " + ", ".join(res["batch"]))
        if stats:
            print(f"Feed: {stats['feed_rows']} variant rows, {stats['feed_excluded']} excluded -> {args.out_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
