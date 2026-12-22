#!/usr/bin/env python3
"""
prompt_universe.py — Build the buyer-prompt set an e-commerce brand must win in AI answers.

GEO is won or lost prompt by prompt. This tool turns what we know about a store
(categories, products, attributes, price points, competitors, audiences, use
cases) into a weighted, deduplicated universe of the questions shoppers ask
ChatGPT, Perplexity, Gemini, Copilot, Claude and Google AI Mode — tagged by
intent, funnel stage and the page type that should win each one.

Weights follow the company objective:
  revenue    bottom-funnel: best-for, comparisons, price, product verdicts
  awareness  top-funnel: problem / how-to-choose / category discovery
  category   comparisons, alternatives and "top brands" leadership prompts
  trust      legitimacy, returns, shipping, reviews

Inputs come from crawl.json (catalog + pages) and research.json (the agent's
off-site research). Research values always win over crawl-derived guesses.

Stdlib only. Markdown or JSON.

Usage:
    python3 prompt_universe.py crawl.json --research research.json --objective revenue --out prompts.json
    python3 prompt_universe.py crawl.json --objective awareness --max 150 --format md

Exit codes: 0 universe built, 2 bad input / not enough signal to build prompts.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

OBJECTIVE_WEIGHTS: dict[str, dict[str, float]] = {
    "revenue":   {"best_for": 1.0, "comparison": 0.95, "alternatives": 0.85, "price": 0.9, "product_verdict": 0.9,
                  "attribute": 0.75, "trust": 0.7, "problem": 0.45, "discovery": 0.6},
    "awareness": {"best_for": 0.8, "comparison": 0.5, "alternatives": 0.5, "price": 0.45, "product_verdict": 0.4,
                  "attribute": 0.7, "trust": 0.4, "problem": 1.0, "discovery": 1.0},
    "category":  {"best_for": 0.95, "comparison": 1.0, "alternatives": 1.0, "price": 0.6, "product_verdict": 0.6,
                  "attribute": 0.7, "trust": 0.5, "problem": 0.65, "discovery": 0.95},
    "trust":     {"best_for": 0.6, "comparison": 0.7, "alternatives": 0.6, "price": 0.5, "product_verdict": 0.85,
                  "attribute": 0.4, "trust": 1.0, "problem": 0.4, "discovery": 0.5},
}

STAGE = {"discovery": "awareness", "problem": "awareness", "attribute": "consideration",
         "best_for": "consideration", "comparison": "decision", "alternatives": "decision",
         "price": "decision", "product_verdict": "decision", "trust": "decision"}

TARGET_PAGE = {"discovery": "buying-guide", "problem": "buying-guide", "attribute": "collection",
               "best_for": "buying-guide", "comparison": "comparison-page", "alternatives": "comparison-page",
               "price": "collection", "product_verdict": "product", "trust": "policy-or-faq"}

TEMPLATES: dict[str, list[str]] = {
    "discovery": ["best {category}", "top {category} brands", "what are the best {category} right now",
                  "{category} recommendations", "most durable {category}", "where to buy {category} online",
                  "best {category} brands with good reviews"],
    "problem": ["how to choose {category}", "what to look for when buying {category}",
                "is it worth paying more for {category}", "how long do {category} last",
                "how to care for {category}", "{category} buying guide", "common mistakes when buying {category}"],
    "best_for": ["best {category} for {audience}", "best {category} for {use_case}",
                 "what {category} should I buy for {use_case}", "best {category} gift for {audience}"],
    "attribute": ["best {attribute} {category}", "are {attribute} {category} worth it"],
    "price": ["best {category} under {price}", "best value {category}", "affordable {category} that last"],
    "comparison": ["{brand} vs {competitor}", "{brand} or {competitor} for {use_case}",
                   "which is better {brand} or {competitor}"],
    "alternatives": ["{competitor} alternatives", "brands like {competitor}", "cheaper alternative to {competitor}"],
    "product_verdict": ["is the {brand} {product} worth it", "{brand} {product} review", "{brand} {product} pros and cons"],
    "trust": ["is {brand} legit", "{brand} reviews", "{brand} return policy", "does {brand} ship internationally",
              "is {brand} good quality", "{brand} warranty", "where is {brand} made", "{brand} discount code"],
}

STOP_TAGS = {"sale", "new", "featured", "bestseller", "best seller", "gift", "all", "default", "hidden", "wholesale"}
LIMITS = {"audience": 4, "use_case": 5, "competitor": 6, "product": 6, "attribute": 5, "price": 3, "category": 5}


def _clean(s: str) -> str:
    """Category words only: Shopify product types often carry pack and weight codes ('12PK - 70GR Protein Bars')."""
    s = re.sub(r"\b\d+\s*(?:pk|pack|ct|count|gr|g|oz|ml|x)\b", " ", str(s).replace("_", " "), flags=re.I)
    s = re.sub(r"\s*[-–|/]\s*", " ", s)
    return " ".join(s.split()).strip()


def plural(word: str) -> str:
    w = word.strip()
    if not w or w.endswith("s"):
        return w
    if w.endswith("y") and len(w) > 2 and w[-2] not in "aeiou":
        return w[:-1] + "ies"
    return w + "s"


def singular(phrase: str) -> str:
    words = phrase.split()
    if not words:
        return phrase
    w = words[-1]
    if w.endswith("ies") and len(w) > 4:
        w = w[:-3] + "y"
    elif w.endswith(("ches", "shes", "sses", "xes")):
        w = w[:-2]
    elif w.endswith("s") and not w.endswith("ss"):
        w = w[:-1]
    return " ".join(words[:-1] + [w])


def price_points(prices: list[float]) -> list[str]:
    """Round, human price anchors around the catalog median."""
    if not prices:
        return []
    prices = sorted(p for p in prices if p > 0)
    if not prices:
        return []
    med = prices[len(prices) // 2]
    anchors = []
    for mult in (1.0, 1.6):
        v = med * mult
        step = 10 if v < 100 else 50 if v < 500 else 100
        anchors.append(int(((v // step) + 1) * step))
    return [f"${a}" for a in dict.fromkeys(anchors)]


FORM_ONLY = {"capsules", "capsule", "powder", "powders", "gummies", "gummy", "softgels", "softgel", "tablets",
             "tablet", "liquid", "drops", "tincture", "spray", "serum", "cream", "balm", "oil", "stick"}
BUNDLE_TYPES = {"bundle", "bundles", "kit", "kits", "gift set", "gift sets", "set", "sets", "gift card"}


def derive_inputs(crawl: dict, research: dict, pack: dict | None = None) -> dict[str, Any]:
    # only products someone can buy: wholesale / $0 placeholder items must not shape the prompt set
    catalog = [c for c in crawl.get("catalog", []) if c.get("price_min") or not c.get("variants")]
    if pack and pack.get("vertical"):   # merch and other off-category items don't shape the prompt set
        import vertical_classifier
        catalog = [c for c in catalog if not vertical_classifier.off_vertical(c, pack["vertical"])]
    stop = STOP_TAGS | {t.lower() for t in (pack or {}).get("attribute_stoplist", [])}
    pages = crawl.get("pages", [])
    home = next((p for p in pages if p.get("type") == "home"), {})

    brand = research.get("brand") or home.get("og", {}).get("og:site_name") or ""
    if not brand and home.get("title"):
        brand = re.split(r"\s[|\-–—:]\s", home["title"])[0]
    if not brand:
        brand = crawl.get("host", "").replace("www.", "").split(".")[0].title()

    cats = research.get("categories")
    if not cats:
        counts = Counter(_clean(c.get("product_type", "")).lower() for c in catalog if c.get("product_type"))
        # a product type that is only a form ("Capsules", "Gummies") is qualified by the tag most of the
        # catalogue shares ("magnesium capsules"); bundles/kits are not categories
        tagc = Counter(t.lower() for c in catalog for t in set(c.get("tags", [])))
        lead = next((t for t, n in tagc.most_common(5) if n >= max(2, 0.6 * len(catalog)) and t not in stop
                     and t not in FORM_ONLY and len(t) <= 20), None)
        cats = []
        for c, _ in counts.most_common(6):
            if c in BUNDLE_TYPES:
                continue
            cats.append(plural(f"{lead} {c}") if c in FORM_ONLY and lead else plural(c))
        cats = cats[:4]
    if not cats:  # fall back to collection page H1s
        cats = [plural(_clean(h["text"]).lower()) for p in pages if p.get("type") == "collection"
                for h in p.get("headings", [])[:1] if h["level"] == "h1"][:4]

    products = research.get("hero_products")
    if not products:
        products = [re.sub(r"\s+[-–]\s+", " ", _clean(c["title"])) for c in catalog[:6] if c.get("title")]
    if not products:
        products = [_clean(p.get("headings", [{}])[0].get("text", "")) for p in pages
                    if p.get("type") == "product" and p.get("headings")][:6]

    attributes = research.get("attributes")
    if not attributes:
        tags = Counter(_clean(t).lower() for c in catalog for t in set(c.get("tags", [])))
        brand_words = set(re.findall(r"[a-z]+", brand.lower())) - {"the", "co", "company", "shop", "store"}
        cat_words = {w.rstrip("s") for c in (cats or []) for w in c.split()}
        # an attribute describes products across the range: not a brand line, not the category itself
        attributes = [t for t, n in tags.most_common(16) if t not in stop and len(t) <= 24 and n >= min(2, len(catalog))
                      and not any(ch.isdigit() for ch in t)
                      and not brand_words & set(re.findall(r"[a-z]+", t))
                      and not cat_words & {w.rstrip("s") for w in t.split()}][:4]

    prices = [c["price_min"] for c in catalog if c.get("price_min")]
    return {
        "brand": _clean(brand),
        "categories": [c for c in dict.fromkeys(_clean(c).lower() for c in cats) if c][:5],
        "products": [p for p in dict.fromkeys(products) if p][:6],
        "attributes": [a for a in dict.fromkeys(attributes) if a][:5],
        "competitors": [_clean(c) for c in research.get("competitors", [])][:6],
        "audiences": [_clean(a) for a in research.get("audiences", [])][:4],
        "use_cases": [_clean(u) for u in research.get("use_cases", [])][:5],
        "prices": research.get("price_points") or price_points(prices),
        "custom_prompts": research.get("custom_prompts", []),
    }


def build(inputs: dict, objective: str = "revenue", max_prompts: int = 150, pack: dict | None = None) -> dict[str, Any]:
    """Expand the vertical pack's templates over the inputs, drop blacklisted prompts, rank and cap."""
    weights = OBJECTIVE_WEIGHTS[objective]
    brand = inputs["brand"]
    templates = {**TEMPLATES, **((pack or {}).get("prompt_templates") or {})}
    blacklist = [(re.compile(b["pattern"], re.I), b["why"]) for b in (pack or {}).get("prompt_blacklist", [])]
    prompts: dict[str, dict] = {}
    rejected: dict[str, str] = {}

    def add(text: str, intent: str, boost: float = 1.0, src: str = "template") -> None:
        text = _clean(text).lower().rstrip("?")
        if not text or "{" in text:
            return
        for rx, why in blacklist:
            if rx.search(text):
                rejected[text] = why
                return
        if re.search(r"\b(\w{3,}) \1\b", text):
            rejected[text] = "doubled word (attribute repeats the category)"
            return
        key = re.sub(r"[^a-z0-9 ]", "", text)
        w = round(weights.get(intent, 0.5) * boost, 3)
        if key in prompts and prompts[key]["weight"] >= w:
            return
        prompts[key] = {"text": text, "intent": intent, "stage": STAGE.get(intent, "consideration"),
                        "target_page": TARGET_PAGE.get(intent, "buying-guide"), "weight": w,
                        "branded": brand.lower() in text if brand else False, "source": src}

    values = {"category": inputs["categories"], "category_singular": [singular(c) for c in inputs["categories"]], "audience": inputs["audiences"], "use_case": inputs["use_cases"],
              "attribute": inputs["attributes"], "price": inputs["prices"], "competitor": inputs["competitors"],
              "product": [p if brand.lower() not in p.lower() else p.lower().replace(brand.lower(), "").strip()
                          for p in inputs["products"]], "brand": [brand] if brand else []}

    def expand(tpl: str) -> list[tuple[str, float]]:
        names = re.findall(r"{(\w+)}", tpl)
        combos: list[tuple[dict, float]] = [({}, 1.0)]
        for n in dict.fromkeys(names):
            vals = values.get(n, [])[: LIMITS.get(n.replace("_singular", ""), 6)]
            if n == "use_case" and "competitor" in names:
                vals = vals[:1]
            nxt = []
            for d, b in combos:
                for i, v in enumerate(vals):
                    # first category = biggest by catalog share
                    nxt.append(({**d, n: v}, b * ((1.0 - 0.12 * i) if n.startswith("category") else 1.0)))
            combos = nxt
        return [(tpl.format(**d), b) for d, b in combos]

    for intent, tpls in templates.items():
        for ti, tpl in enumerate(tpls):
            position = 1.0 - 0.05 * ti  # earlier templates are the more common phrasing
            for text, b in expand(tpl):
                add(text, intent, round(b * max(position, 0.7), 3))

    for cp in inputs["custom_prompts"]:
        if isinstance(cp, dict):
            add(cp.get("text", ""), cp.get("intent", "best_for"), float(cp.get("boost", 1.2)), cp.get("source", "research"))
        else:
            add(str(cp), "best_for", 1.2, "research")

    ranked = sorted(prompts.values(), key=lambda p: (-p["weight"], p["text"]))
    # keep intent diversity: guarantee each present intent its top-3 before filling by weight
    chosen: list[dict] = []
    for intent in OBJECTIVE_WEIGHTS[objective]:
        chosen.extend([p for p in ranked if p["intent"] == intent][:6])
    cap = max(6, int(max_prompts * 0.35))  # no single intent may dominate the tracked set
    per_intent = Counter(p["intent"] for p in chosen)
    for relax in (False, True):
        for p in ranked:
            if len(chosen) >= max_prompts:
                break
            if p in chosen or (not relax and per_intent[p["intent"]] >= cap):
                continue
            chosen.append(p)
            per_intent[p["intent"]] += 1
    chosen = sorted(chosen[:max_prompts], key=lambda p: (-p["weight"], p["text"]))
    for i, p in enumerate(chosen, 1):
        p["id"] = f"P{i:03d}"

    by_intent = Counter(p["intent"] for p in chosen)
    return {"objective": objective, "vertical": (pack or {}).get("vertical", "general"), "inputs": inputs,
            "count": len(chosen), "target": max_prompts,
            "rejected": [{"text": t, "why": w} for t, w in sorted(rejected.items())],
            "by_intent": dict(by_intent), "by_stage": dict(Counter(p["stage"] for p in chosen)),
            "unbranded_share": round(sum(1 for p in chosen if not p["branded"]) / max(len(chosen), 1), 2),
            "prompts": chosen}


def render_md(u: dict) -> str:
    lines = [f"# Prompt universe — objective: {u['objective']}", "",
             f"{u['count']} prompts · unbranded share {u['unbranded_share']:.0%} · by intent: "
             + ", ".join(f"{k} {v}" for k, v in sorted(u["by_intent"].items())), "",
             "| ID | Prompt | Intent | Stage | Wins with | Weight |", "|---|---|---|---|---|---|"]
    lines += [f"| {p['id']} | {p['text']} | {p['intent']} | {p['stage']} | {p['target_page']} | {p['weight']} |"
              for p in u["prompts"]]
    if u["count"] < u.get("target", u["count"]):
        lines += ["", f"> Only {u['count']} of {u['target']} target prompts could be generated — "
                  "add competitors, audiences, use_cases or custom_prompts to research.json."]
    missing = [k for k in ("competitors", "audiences", "use_cases") if not u["inputs"].get(k)]
    if missing:
        lines += ["", f"> Thin inputs: no {', '.join(missing)} — add them to research.json for a sharper universe."]
    return "\n".join(lines) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description="Build the weighted buyer-prompt universe for GEO.")
    ap.add_argument("crawl", help="crawl.json from geo_crawler.py")
    ap.add_argument("--research", help="research.json (brand, categories, competitors, audiences, use_cases ...)")
    ap.add_argument("--objective", choices=sorted(OBJECTIVE_WEIGHTS), default="revenue")
    ap.add_argument("--max", type=int, default=150, help="Max tracked prompts (default 150)")
    ap.add_argument("--vertical", help="Vertical pack (default: classify the crawl)")
    ap.add_argument("--format", choices=["md", "json"], default="json")
    ap.add_argument("--out", help="Output file (default stdout)")
    args = ap.parse_args()
    try:
        crawl = json.loads(Path(args.crawl).read_text(encoding="utf-8"))
        research = json.loads(Path(args.research).read_text(encoding="utf-8")) if args.research else {}
    except (OSError, json.JSONDecodeError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    import vertical_classifier
    pack = vertical_classifier.load_pack(args.vertical or vertical_classifier.classify(crawl)["vertical"])
    inputs = derive_inputs(crawl, research, pack)
    if not inputs["categories"]:
        print("ERROR: no product categories found in crawl or research.json; add `categories`.", file=sys.stderr)
        return 2
    u = build(inputs, args.objective, args.max, pack)
    text = json.dumps(u, indent=2) if args.format == "json" else render_md(u)
    if args.out:
        Path(args.out).write_text(text, encoding="utf-8")
        print(f"{u['count']} prompts ({args.objective}); by intent {u['by_intent']} -> {args.out}")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
