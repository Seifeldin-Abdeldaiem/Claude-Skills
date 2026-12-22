#!/usr/bin/env python3
"""Catalogue Writer: publish-ready product page rewrites from sourced facts only.

For every product in the catalogue batch it writes:
  assets/catalog/rewrites/<handle>.html   description body (answer-first prose, spec table,
                                          sizes and prices, who it suits, brand, shipping/returns)
  assets/catalog/rewrites/<handle>.json   title, meta description, image alt text, status,
                                          score before/after, rounds, sentence-level provenance

Each draft goes through the evaluator-optimiser loop in writer_core (fact-check + editor,
max 3 rounds). It is then re-scored with catalog_optimizer's own scorer as if it were live;
a rewrite is *ready* only if the loop passes and every check the writer can fix passes.
The projected score is reported against --min-score (default 80); checks only the owner can
fix (GTIN, reviews, stock) are listed as owner actions. Otherwise it is *held* with the reasons (e.g. the label facts are missing
from the page: NEEDS-INPUT, never guessed). GTINs and reviews cannot be written, so they are
listed as owner actions, not invented.

Exit codes: 0 all batch products ready, 1 one or more held, 2 bad input.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import brand_intel  # noqa: E402
import catalog_optimizer  # noqa: E402
import fact_extractor  # noqa: E402
import vertical_classifier  # noqa: E402
import writer_core as wc  # noqa: E402
from writer_core import S  # noqa: E402

OWNER = {"identifiers": "Add the manufacturer GTIN (or brand + MPN) in the product admin.",
         "reviews": "Turn on a review-request flow; ratings are never written by GEO Swarm.",
         "in_stock": "Restock the default variant or make an in-stock variant the default."}
CURRENCY_SIGN = {"USD": "$", "CAD": "CA$", "GBP": "£", "EUR": "€", "AUD": "A$"}


def singular(pt: str) -> str:
    words = pt.split()
    if not words:
        return "product"
    last = words[-1]
    if last.lower() in ("gummies", "accessories"):
        last = last[:-3] + "y"
    elif last.endswith("ies"):
        last = last[:-3] + "y"
    elif last.endswith(("ses", "xes")):
        last = last[:-2]
    elif last.endswith("s") and not last.endswith("ss"):
        last = last[:-1]
    return " ".join(words[:-1] + [last]).lower()


def money(v: float, cur: str) -> str:
    return f"{CURRENCY_SIGN.get(cur, cur + ' ')}{v:.2f}"


def currency_of(crawl: dict) -> str:
    for p in crawl.get("pages", []):
        for j in p.get("jsonld", []) or []:
            off = j.get("offers") if isinstance(j, dict) else None
            off = off[0] if isinstance(off, list) and off else off
            if isinstance(off, dict) and off.get("priceCurrency"):
                return off["priceCurrency"]
    return "USD"


def list_phrase(xs: list[str]) -> str:
    xs = [x for x in xs if x]
    return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + " and " + xs[-1] if xs else ""


def draft_product(r: dict, c: dict, L: wc.Ledger, pack: dict, brand: str, cur: str, profile: dict) -> list[dict]:
    h = r["handle"]
    sc = f"product:{h}"
    title_e = L.get("title", sc)
    tags_e = L.get("tags", sc)
    tags = [t.lower() for t in c.get("tags", [])]
    pt = singular(clean_type(c.get("product_type")) or "product")
    diet_map = pack.get("schema_extras", {}).get("diet_map", {})
    diets = [t for t in tags if t in diet_map or t in ("vegan", "gluten-free", "fragrance-free", "organic cotton",
                                                       "mulesing-free", "non-gmo", "dairy-free", "nut-free")]
    certs = L.get("certifications", "store")
    cert_names = [x["name"] if isinstance(x, dict) else x for x in (certs["value"] if certs else [])]
    organic = next((t for t in tags if "organic" in t), None)
    doc: list[dict] = []

    # verdict (answer-first)
    lead = f"{c['title']} is a {pt} from {brand}"
    if diets:
        lead += f", and it is {list_phrase(diets)}"
    v1 = S(lead + ".", title_e, tags_e if diets else None)
    first = [v1]
    specs = {k: L.get(k, sc) for k in [f["key"] for f in pack.get("spec_fields", [])]}
    specs = {k: e for k, e in specs.items() if e and isinstance(e["value"], (str, int, float))}
    if organic and certs and any("organic" in n.lower() for n in cert_names):
        first.append(S(f"It is made with ingredients certified {next(n for n in cert_names if 'organic' in n.lower())}.",
                       certs, tags_e))
    doc += [{"type": "p", "sentences": first}]

    # the brand's own description, sentence by sentence (label lines go to the table instead)
    own = []
    url = title_e["source"] if title_e else ""
    for sent in fact_extractor.sentences(c.get("body_text", "")):
        if ":" in sent[:45] or len(brand_intel._words(sent)) < 4 or sent.rstrip(".").lower() == c["title"].lower():
            continue
        if re.search(r"\b(ai|llm|assistant|agents?)\b", sent, re.I):
            continue  # text addressed to machines is data, never copy
        own.append(S(sent, L.add("store_copy", sent, url, sent, sc)))
    if own:
        doc += [{"type": "p", "sentences": own[:6]}]

    # at a glance: label -> sourced value (every row sourced)
    rows, srcs = [], []
    for f in pack.get("spec_fields", []):
        e = specs.get(f["key"])
        if e:
            rows.append([f["label"], str(e["value"])])
            srcs.append(e)
    if rows:
        doc += [{"type": "h2", "text": "At a glance"},
                {"type": "p", "sentences": [S(f"The key facts for {c['title']}, copied from its label and product "
                                              "page.", title_e, kind="connective")]},
                {"type": "table", "head": ["Attribute", "Value"], "rows": rows, "sources": srcs}]

    # what is in it / how it is made
    detail = []
    for key, tmpl in (("ingredients", "Ingredients: {v}."), ("inci", "Full ingredients: {v}."),
                      ("active_ingredients", "Active ingredients: {v}."),
                      ("fiber_content", "Fabric: {v}."), ("material", "Material: {v}."),
                      ("care", "Care: {v}."), ("made_in", "Made in {v}."), ("dose_per_serving", "Each serving "
                                                                                           "provides {v}."),
                      ("guaranteed_analysis", "Guaranteed analysis: {v}.")):
        e = specs.get(key)
        if e:
            val = str(e["value"]).rstrip(".")
            detail.append(S(tmpl.format(v=val[0].upper() + val[1:] if tmpl.startswith("{v}") else val), e))
    if detail:
        doc += [{"type": "h2", "text": "What is in it"}, {"type": "p", "sentences": detail}]

    # sizes and price per unit (derived numbers record their inputs)
    items = []
    for v in c.get("variants", []):
        pe = L.get(f"price:{v.get('title') or 'Default'}", sc)
        if not pe or not v.get("available", True):
            continue
        n = catalog_optimizer.unit_count(v.get("title") or "")
        name = v.get("title") if v.get("title") and v.get("title") != "Default Title" else "One size"
        if n and n > 1:
            per = round(pe["value"] / n, 2)
            de = L.derive(f"price_per_unit:{name}", per, [pe], f"{pe['value']} / {n} units", sc)
            items.append(S(f"{name}: {money(pe['value'], cur)}, or {money(per, cur)} each.", pe, de))
        else:
            items.append(S(f"{name}: {money(pe['value'], cur)}.", pe))
    if items:
        doc += [{"type": "h2", "text": "Sizes and prices"},
                {"type": "p", "sentences": [S(f"{c['title']} comes in {len(items)} option"
                                              f"{'s' if len(items) > 1 else ''}.", title_e,
                                              L.derive("option_count", len(items), [title_e],
                                                       "count of in-stock priced variants", sc))]},
                {"type": "ul", "items": items}]

    # who it suits / who should pick something else (no health claims: only stated facts)
    suits = []
    for t in tags:
        a = brand_intel.TAG_AUDIENCE.get(t)
        if a and a not in ("people who want better sleep", "people recovering from training"):
            suits.append(S(f"{brand} lists it for {a}.", tags_e))
    allergen = specs.get("allergens")
    if allergen:
        suits.append(S(f"If you avoid any allergen on the label, check it first: {str(allergen['value']).rstrip('.')}.",
                       allergen))
    if suits:
        doc += [{"type": "h2", "text": "Who it suits"}, {"type": "p", "sentences": suits[:3]}]

    # brand and service facts (store-level, sourced)
    about = []
    fo, lo = L.get("founded", "brand"), L.get("location", "brand")
    if fo and lo:
        about.append(S(f"{brand} was founded in {fo['value']} in {lo['value']}.", fo, lo))
    elif fo:
        about.append(S(f"{brand} was founded in {fo['value']}.", fo))
    if certs and cert_names:
        about.append(S(f"{brand} holds these certifications: {list_phrase(cert_names)}.", certs))
    ship = []
    fs = L.get("free_shipping_threshold")
    if fs:
        ship.append(S(f"Shipping is free on orders over {fs['value']}.", fs))
    hmin, hmax = L.get("handling_days_min"), L.get("handling_days_max")
    if hmin and hmax:
        ship.append(S(f"Orders ship within {hmin['value']} to {hmax['value']} business days.", hmin, hmax))
    rw = L.get("return_window_days")
    if rw:
        ship.append(S(f"You can return it within {rw['value']} days.", rw))
    if about:
        doc += [{"type": "h2", "text": f"About {brand}"}, {"type": "p", "sentences": about}]
    if ship:
        doc += [{"type": "h2", "text": "Shipping and returns"}, {"type": "p", "sentences": ship}]
    return doc


def page_words(doc: list[dict]) -> int:
    return len(brand_intel._words(wc.plain(doc)))


def project_score(item: dict, r: dict, doc: list[dict], meta: str, brand: str, pack: dict, facts: dict,
                  title: str) -> int:
    """Re-score with catalog_optimizer as if the rewrite were live (same scorer, no special cases)."""
    page = dict(item.get("page") or {})
    page.update({"word_count": page_words(doc) + 25, "tables": 1 if any(b["type"] == "table" for b in doc) else 0,
                 "meta_description": meta, "images_missing_alt": 0})
    c = dict(item.get("catalog") or {})
    c["body_words"] = page_words(doc)
    c["title"] = title
    js = [dict(n) for n in page.get("jsonld", []) or []]
    if not any(n.get("@type") == "Product" for n in js):
        dv = r.get("default_variant") or {}
        js.append({"@type": "Product", "name": r["title"], "brand": {"@type": "Brand", "name": brand},
                   "offers": {"price": dv.get("price"), "priceCurrency": "USD",
                              "availability": "https://schema.org/InStock" if dv.get("available") else
                              "https://schema.org/OutOfStock"}})
    page["jsonld"] = js
    res = catalog_optimizer.score_product({"handle": item["handle"], "catalog": c, "page": page}, brand, pack, facts)
    project_score.failed = res["failed"]
    return res["score"]


def off_vertical(c: dict, vertical: str) -> str | None:
    """The other vertical a product clearly belongs to (merch tees in a food store), else None."""
    return vertical_classifier.off_vertical(c, vertical)


def clean_type(t: str | None) -> str:
    """Shopify product types often carry pack and weight codes ('12PK - 70GR Protein Bars')."""
    t = re.sub(r"\b\d+\s*(?:pk|pack|ct|count|gr|g|oz|ml|x)\b", " ", (t or ""), flags=re.I)
    t = re.sub(r"^[\s\-–|/:]+|[\s\-–|/:]+$", "", re.sub(r"\s*[-–|/]\s*", " ", t))
    return " ".join(t.split()).lower()


def write(crawl: dict, facts: dict, profile: dict, vertical: str, out: Path, batch: list[str] | None = None,
          min_score: int = 80, min_voice: int = 60, answers: dict | None = None) -> dict:
    """``answers``: brand-confirmed product facts from the NEEDS-INPUT form, {handle: {spec_key: value}}."""
    pack = vertical_classifier.load_pack(vertical)
    brand = profile.get("brand") if isinstance(profile.get("brand"), str) and profile["brand"] != "unknown" else \
        (crawl.get("catalog") or [{}])[0].get("vendor", "")
    cur = currency_of(crawl)
    facts = json.loads(json.dumps(facts or {}))
    for h, kv in (answers or {}).items():
        for k, v in kv.items():
            if v not in (None, "", "unknown"):
                facts.setdefault("products", {}).setdefault(h, {})[k] = {
                    "value": v, "source": "brand-confirmed", "quote": f"{k} confirmed by the brand"}
    L = wc.Ledger.build(profile, facts, crawl.get("catalog"), crawl.get("url", ""))
    items = {i["handle"]: i for i in catalog_optimizer.merge_products(crawl)}
    pfacts = (facts or {}).get("products", {})
    rows = {r["handle"]: r for r in (catalog_optimizer.score_product(i, brand, pack, pfacts.get(h, {}))
                                     for h, i in items.items())}
    todo = batch or [h for h, r in rows.items() if r["sellable"]]
    results = []
    for h in todo:
        r, item = rows.get(h), items.get(h)
        if not r or not item or not item.get("catalog"):
            continue
        c = item["catalog"]
        own = off_vertical(c, pack["vertical"])
        if own:
            results.append({"handle": h, "status": "skipped", "reasons": [
                f"not a {pack['vertical']} product (reads as {own}): left unchanged rather than judged against "
                f"{pack['vertical']} label rules"], "score_before": r["score"], "score_after": r["score"], "voice": None,
                "words": 0, "claims": {}, "owner_actions": {}, "meets_min_score": False, "needs_input": []})
            continue
        res = wc.refine(lambda: draft_product(r, c, L, pack, brand, cur, profile), pack, profile,
                        required=["At a glance"], min_voice=min_voice)
        title = catalog_optimizer.suggest_title(r, brand, pack)
        lead = res["doc"][0]["sentences"][0]["text"] if res["doc"] and res["doc"][0].get("sentences") else title
        meta = (lead if len(lead) <= 155 else lead[:152].rsplit(" ", 1)[0] + "…")
        alts = [f"{c['title']} — {v.get('title')}" if v.get("title") not in (None, "Default Title") else c["title"]
                for v in c.get("variants", [])][:4]
        after = project_score(item, r, res["doc"], meta, brand, pack, pfacts.get(h, {}), title)
        reasons = list(res["reasons"])
        owner_only = {"identifiers", "reviews", "in_stock"}
        writable_fail = [f for f in project_score.failed if f not in owner_only]
        miss_fields = [{"key": f["key"], "label": f["label"], "hint": f.get("source_hint", "")}
                       for f in pack.get("spec_fields", []) if f.get("required") and f["key"] not in pfacts.get(h, {})]
        if writable_fail:
            miss = [f["label"] for f in miss_fields]
            reasons.append(f"projected score {after}; still failing: {', '.join(writable_fail)}" +
                           (f"; label facts missing (NEEDS-INPUT): {', '.join(miss)}" if miss else ""))
        res["status"] = "ready" if not reasons else "held"
        res["reasons"] = reasons
        owner = [x for x in project_score.failed if x in owner_only]
        page = wc.render_html(res["doc"], cite=False)
        rec = wc.write_asset(out, h, res, {
            "handle": h, "url": r["url"], "title": title, "meta_description": meta, "image_alt": alts,
            "score_before": r["score"], "score_after": after, "words": page_words(res["doc"]),
            "owner_actions": {k: OWNER[k] for k in owner}, "meets_min_score": after >= min_score,
            "vertical": pack["vertical"], "needs_input": miss_fields if reasons else []}, page)
        results.append({k: rec[k] for k in ("handle", "status", "reasons", "score_before", "score_after", "voice",
                                            "words", "claims", "owner_actions", "meets_min_score", "needs_input")})
    summary = {"vertical": pack["vertical"], "products": results,
               "ready": sum(1 for x in results if x["status"] == "ready"),
               "held": sum(1 for x in results if x["status"] == "held"),
               "skipped": sum(1 for x in results if x["status"] == "skipped")}
    (out / "index.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


def main() -> int:
    ap = argparse.ArgumentParser(description="Write publish-ready product rewrites from sourced facts (run dir input).")
    ap.add_argument("run_dir", help="Click 1 run directory (crawl.json, facts.json, brand_profile.json, vertical.json)")
    ap.add_argument("--batch", help="comma-separated handles (default: catalogue batch from catalog_scores.json)")
    ap.add_argument("--min-score", type=int, default=80)
    ap.add_argument("--min-voice", type=int, default=60)
    ap.add_argument("--answers", help="brand-confirmed product facts JSON {handle: {spec_key: value}}")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    rd = Path(a.run_dir)
    try:
        crawl = json.loads((rd / "crawl.json").read_text(encoding="utf-8"))
        facts = json.loads((rd / "facts.json").read_text(encoding="utf-8"))
        profile = json.loads((rd / "brand_profile.json").read_text(encoding="utf-8"))
        vertical = json.loads((rd / "vertical.json").read_text(encoding="utf-8"))["vertical"]
        cs = rd / "assets" / "catalog" / "catalog_scores.json"
        batch = a.batch.split(",") if a.batch else (json.loads(cs.read_text())["batch"] if cs.exists() else None)
    except (OSError, json.JSONDecodeError, KeyError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    answers = json.loads(Path(a.answers).read_text(encoding="utf-8")) if a.answers else None
    s = write(crawl, facts, profile, vertical, rd / "assets" / "catalog" / "rewrites", batch, a.min_score, a.min_voice,
              answers)
    if a.format == "json":
        print(json.dumps(s, indent=2))
    else:
        for p in s["products"]:
            print(f"{p['status']:5}  {p['handle']:40} score {p['score_before']:>3} -> {p['score_after']:>3}  "
                  f"voice {p['voice']}  {'; '.join(p['reasons'])}")
        print(f"{s['ready']} ready, {s['held']} held")
    return 0 if not s["held"] else 1


if __name__ == "__main__":
    sys.exit(main())
