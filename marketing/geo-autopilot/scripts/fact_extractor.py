#!/usr/bin/env python3
"""
fact_extractor.py — Pull verifiable facts from the store's own pages, each with its source and quote.

Nothing the swarm writes may state a fact without a source. This tool reads
crawl.json and extracts, deterministically:

  store facts    return window, free-shipping threshold, handling and transit days,
                 founded year, headquarters, contact email, certifications
  product specs  per product, the vertical pack's spec fields (food: ingredients,
                 allergens, calories, protein, sugars …; apparel: fiber content, gsm …)

Every value is a {value, source, quote} record. Agents may add facts later
(brand-confirmed answers from the approval form, or research with URLs);
they never overwrite a sourced value without a newer source.

Stdlib only.

Usage:
    python3 fact_extractor.py crawl.json --vertical food
    python3 fact_extractor.py crawl.json --vertical food --format json --out facts.json

Exit codes: 0 facts extracted, 2 bad input.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vertical_classifier  # noqa: E402

NUM = r"(\d+(?:\.\d+)?)"
RANGE = r"(\d+)\s*(?:-|–|to)\s*(\d+)"


def sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+", text or "") if s.strip()]


def rec(value: Any, source: str, quote: str) -> dict:
    return {"value": value, "source": source, "quote": " ".join(quote.split())[:300]}


def find(pages: list[dict], rx: re.Pattern, types: tuple[str, ...] | None = None):
    """Yield (page, sentence, match) for the first matching sentence per page, preferred page types first."""
    rank = {t: i for i, t in enumerate(types or ())}
    ordered = sorted(pages, key=lambda p: rank.get(p.get("type"), len(rank)))
    for p in ordered:
        if types and p.get("type") not in types and p.get("type") != "home":
            continue
        for s in sentences(p.get("text_excerpt", "")):
            m = rx.search(s)
            if m:
                yield p, s, m
                break


def first(gen):
    return next(gen, None)


def store_facts(crawl: dict) -> dict[str, dict]:
    pages = crawl.get("pages", [])
    out: dict[str, dict] = {}
    pol = ("policy",)
    hit = first(find(pages, re.compile(r"within\s+(\d{1,3})\s+days|(\d{1,3})[- ]day (?:return|refund)", re.I), pol))
    if hit:
        p, s, m = hit
        out["return_window_days"] = rec(int(m.group(1) or m.group(2)), p["url"], s)
    hit = first(find(pages, re.compile(r"free (?:standard )?shipping on (?:all )?(?:orders|purchases) (?:over|above|of)\s*"
                                       r"([$£€])\s?(\d+(?:\.\d\d)?)", re.I), pol + ("faq", "home")))
    if hit:
        p, s, m = hit
        out["free_shipping_threshold"] = rec(f"{m.group(1)}{m.group(2)}", p["url"], s)
    hit = first(find(pages, re.compile(r"(?:ship|dispatch|process)\w*\s+within\s+" + RANGE + r"\s+business days", re.I), pol))
    if hit:
        p, s, m = hit
        out["handling_days_min"] = rec(int(m.group(1)), p["url"], s)
        out["handling_days_max"] = rec(int(m.group(2)), p["url"], s)
    hit = first(find(pages, re.compile(r"(?:delivery|transit|arrives?)\w*\s+(?:takes?\s+|in\s+|within\s+)?" + RANGE
                                       + r"\s+business days", re.I), pol))
    if hit:
        p, s, m = hit
        out["transit_days_min"] = rec(int(m.group(1)), p["url"], s)
        out["transit_days_max"] = rec(int(m.group(2)), p["url"], s)
    about = ("about", "home")
    hit = first(find(pages, re.compile(r"\b(?:founded|started|established|launched|began)\b[^.]{0,80}?\b((?:19|20)\d\d)\b|"
                                       r"\bsince ((?:19|20)\d\d)\b", re.I), about))
    if hit:
        p, s, m = hit
        out["founded"] = rec(m.group(1) or m.group(2), p["url"], s)
    place = re.compile(r"\bin ((?:[A-Z][a-z]+ ){0,2}[A-Z][a-z]+, (?:[A-Z][a-z]+(?: [A-Z][a-z]+)?|[A-Z]{2}))\b")
    for p, s, m in find(pages, place, about):
        if p.get("type") in about:
            out["headquarters"] = rec(m.group(1), p["url"], s)
            break
    for p in sorted(pages, key=lambda p: 0 if p.get("type") in ("contact", "about") else 1):
        emails = re.findall(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", p.get("text_excerpt", ""))
        if emails:
            pick = next((e for e in emails if re.match(r"(hello|support|info|contact|help|care)@", e)), emails[0])
            s = next((x for x in sentences(p.get("text_excerpt", "")) if pick in x), pick)
            out["contact_email"] = rec(pick, p["url"], s)
            break
    certs = []
    cert_rx = re.compile(r"\bcertified\s+((?!by\b)[A-Za-z][\w\-]*(?:\s+[A-Za-z][\w\-]*){0,3}?)(?:\s+by\s+(?:the\s+)?"
                         r"([A-Z][\w\-]*(?:\s+[A-Z(][\w\-()]*){0,5}))?(?=\s*[.,;(]|\s+and\b|$)")
    pre_rx = re.compile(r"\b((?:[A-Z][\w]*(?:-[A-Z][\w]*)*)(?:\s+(?:Standard\s+)?\d+)?)(?:-|\s+)certified\b")
    for p in pages:
        if p.get("type") not in ("about", "home", "faq", "other", "product"):
            continue
        for s in sentences(p.get("text_excerpt", "")):
            for m in pre_rx.finditer(s):  # "ZQ-certified farms", "OEKO-TEX Standard 100 certified"
                name = m.group(1).strip()
                if name.lower() not in ("is", "are", "be", "been", "fully", "independently", "and", "also"):
                    certs.append({"name": name, "certifier": None, "source": p["url"], "quote": s[:300]})
            for m in cert_rx.finditer(s):
                if m.start() > 0 and s[m.start() - 1] in "-":
                    continue  # handled by pre_rx
                name = m.group(1).strip()
                if name.lower() in ("to", "by", "and"):
                    continue
                certs.append({"name": name, "certifier": (m.group(2) or "").strip() or None, "source": p["url"],
                              "quote": s[:300]})
    if certs:
        uniq = {}
        for c in certs:
            uniq.setdefault(c["name"].lower(), c)
        out["certifications"] = {"value": [c["name"] for c in uniq.values()], "items": list(uniq.values()),
                                 "source": next(iter(uniq.values()))["source"], "quote": next(iter(uniq.values()))["quote"]}
    return out


# --------------------------------------------------------------------------- product specs

LABEL_RX = {
    # food
    "ingredients": r"\bingredients?\s*:\s*([^.]{5,400})",
    "allergens": r"\b((?:contains|may contain)\s*:?\s*[^.]{3,160})",
    "serving_size": r"\bper (?:bar|serving|scoop|capsule|piece|pouch)\s*\(([^)]{1,20})\)|\bserving size\s*:?\s*([^.,;]{1,30})",
    "calories": r"\b(\d{1,4})\s*(?:calories|kcal)\b",
    "protein_g": r"\b(\d{1,3}(?:\.\d)?)\s*g(?:rams)?\s+(?:of\s+)?(?:plant\s+)?protein\b",
    "total_sugars_g": r"\b(\d{1,3}(?:\.\d)?)\s*g\s+(?:total\s+)?sugars?\b",
    "added_sugars_g": r"\b(\d{1,3}(?:\.\d)?)\s*g\s+added sugars?\b",
    "fiber_g": r"\b(\d{1,3}(?:\.\d)?)\s*g\s+(?:dietary\s+)?fib(?:er|re)\b",
    "fat_g": r"\b(\d{1,3}(?:\.\d)?)\s*g\s+(?:total\s+)?fat\b",
    "carbs_g": r"\b(\d{1,3}(?:\.\d)?)\s*g\s+(?:total\s+)?carb(?:ohydrate)?s?\b",
    "sodium_mg": r"\b(\d{1,4})\s*mg\s+sodium\b",
    # supplement
    "supplement_facts": r"\bsupplement facts\s*:?\s*([^.]{5,300})",
    "servings_per_container": r"\b(\d{1,4})\s+servings(?: per (?:container|bottle|tub))?\b",
    "other_ingredients": r"\bother ingredients\s*:\s*([^.]{3,300})",
    "directions": r"\b(?:directions|suggested use)\s*:\s*([^.]{3,200})",
    "warnings": r"\bwarnings?\s*:\s*([^.]{3,300})",
    "form": r"\b(capsules?|softgels?|gummies|powder|tablets?|liquid)\b",
    # apparel / home / general
    "fiber_content": r"\b(\d{1,3}%\s*[A-Za-z]+(?:\s*(?:,|/|and)\s*\d{1,3}%\s*[A-Za-z]+)*)",
    "fabric_weight_gsm": r"\b(\d{2,4})\s*(?:gsm|g/m2|g/m²)\b",
    "care": r"\b((?:machine|hand) wash[^.]{0,120}|dry clean[^.]{0,80})",
    "made_in": r"\bmade in ((?:[A-Z][a-z]+)(?:[ ,]+[A-Z][a-z]+)?)",
    "thread_count": r"\b(\d{2,4})[- ]thread[- ]count\b",
    "dimensions": r"\b(\d+(?:\.\d+)?\s*(?:x|×)\s*\d+(?:\.\d+)?(?:\s*(?:x|×)\s*\d+(?:\.\d+)?)?\s*(?:cm|mm|in|inches|\"))",
    # beauty
    "spf": r"\bSPF\s*(\d{1,3})\b",
    "size_ml": r"\b(\d{1,4})\s*ml\b",
    "inci": r"\b(?:inci|full ingredients?)\s*:\s*([^.]{5,500})",
    "skin_type": r"\bfor ((?:dry|oily|combination|sensitive|normal|all)(?:,? (?:and |or )?(?:dry|oily|combination|sensitive|normal))* skin(?: types)?)",
    # pet / electronics
    "guaranteed_analysis": r"\bguaranteed analysis\s*:?\s*([^.]{5,300})",
    "battery": r"\b(\d{2,5}\s*mAh|\d{1,3}\s*(?:hours?|hrs?) (?:of )?battery)",
    "model_number": r"\bmodel(?: number| no\.?)?\s*:?\s*([A-Z0-9][A-Z0-9\-]{2,20})\b",
}
ALIASES = {"certifications": None, "diets": None, "units_per_pack": None, "price_per_unit": None, "price_per_serving": None,
           "net_weight": "serving_size"}


def product_specs(product: dict, page: dict | None, pack: dict) -> dict[str, dict]:
    url = (page or {}).get("url") or f"/products/{product.get('handle')}"
    text = " ".join([product.get("body_text", ""), (page or {}).get("text_excerpt", "")])
    out: dict[str, dict] = {}
    for f in pack.get("spec_fields", []):
        key = f["key"]
        rx = LABEL_RX.get(key) or LABEL_RX.get(ALIASES.get(key) or "")
        if not rx:
            continue
        for s in sentences(text):
            m = re.search(rx, s, re.I)
            if m:
                val = next((g for g in m.groups() if g), m.group(0)).strip(" :")
                out[key] = rec(val, url, s)
                break
    tags = [t.lower() for t in product.get("tags", [])]
    diet_map = pack.get("schema_extras", {}).get("diet_map", {})
    diets = [t for t in tags if t in diet_map]
    if diets and any(f["key"] == "diets" for f in pack.get("spec_fields", [])):
        out["diets"] = rec(diets, url + " (store tags)", "tags: " + ", ".join(product.get("tags", [])))
    return out


def variant_units(title: str) -> int | None:
    m = re.search(r"\b(\d{1,4})\s*[- ]?(?:pack|count|ct|bars?|pcs|pieces|capsules|gummies|servings)\b", title or "", re.I)
    return int(m.group(1)) if m else None


def extract(crawl: dict, vertical: str) -> dict[str, Any]:
    pack = vertical_classifier.load_pack(vertical)
    pages = {p["url"].rstrip("/").split("/")[-1]: p for p in crawl.get("pages", []) if p.get("type") == "product"}
    products = {}
    for c in crawl.get("catalog", []):
        products[c["handle"]] = product_specs(c, pages.get(c["handle"]), pack)
    return {"vertical": pack["vertical"], "store": store_facts(crawl), "products": products}


def main() -> int:
    ap = argparse.ArgumentParser(description="Extract sourced facts from a crawl.")
    ap.add_argument("crawl")
    ap.add_argument("--vertical", default="general")
    ap.add_argument("--format", choices=["md", "json"], default="md")
    ap.add_argument("--out")
    args = ap.parse_args()
    try:
        crawl = json.loads(Path(args.crawl).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    res = extract(crawl, args.vertical)
    if args.out:
        Path(args.out).write_text(json.dumps(res, indent=2), encoding="utf-8")
    if args.format == "json":
        print(json.dumps(res, indent=2))
    else:
        print(f"# Facts ({res['vertical']})\n")
        for k, v in res["store"].items():
            print(f"- {k}: {v['value']}  ← {v['source']}")
        for h, specs in res["products"].items():
            print(f"\n## {h}: {len(specs)} spec(s)")
            for k, v in specs.items():
                print(f"- {k}: {v['value']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
