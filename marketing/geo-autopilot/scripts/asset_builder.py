#!/usr/bin/env python3
"""
asset_builder.py — Prepare every deployable GEO asset so execution is copy-paste.

From crawl.json, audit.json, prompts.json and research.json it writes:

  technical/robots.txt            proposed full robots.txt (AI search bots allowed;
                                  training-bot policy applied; your other rules kept)
  technical/robots-diff.md        what changed and why
  technical/llms.txt              brand / collections / products / policies summary
  technical/technical-seo-fixes.md  one ticket per failing technical/access check
  schema/organization.jsonld      Organization/OnlineStore with stable @id
  schema/policies.jsonld          MerchantReturnPolicy + OfferShippingDetails (from facts)
  schema/products/<handle>.jsonld Product + Offer per product (no invented ratings/GTINs)
  content/briefs/<id>.md          content-asset briefs (buying guides, comparisons,
                                  FAQ hub, best-for guides) — candidates for the
                                  4-per-month content slot the optimizer fills
  pr/targets.csv, pr/pitches.md, pr/outreach-sequence.md   digital PR kit
  measurement/prompt-runs-template.csv, measurement/ga4-ai-channel.md
  manifest.json                   index of all assets + content candidates
  needs_input.json                facts that must be confirmed before publishing

Nothing is fabricated: unknown facts become explicit NEEDS-INPUT fields that
the plan gate and approval packet surface.

Stdlib only.

Usage:
    python3 asset_builder.py --crawl crawl.json --audit audit.json --prompts prompts.json \
        --research research.json --out-dir assets/ [--training-bots allow|block]

Exit codes: 0 assets built, 2 bad input.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from datetime import date
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from geo_auditor import SEARCH_BOTS, TRAINING_BOTS, parse_robots  # noqa: E402
import injection_guard  # noqa: E402
import vertical_classifier  # noqa: E402

NEEDS = "NEEDS-INPUT"


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", str(s).lower()).strip("-")[:60]


def write(path: Path, text: str) -> str:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return str(path)


def jdump(obj: Any) -> str:
    return json.dumps(obj, indent=2, ensure_ascii=False) + "\n"


# --------------------------------------------------------------------------- technical

# User-triggered agents: they fetch a page only because a person asked (and may be completing a purchase
# for them). agent_checkout="allow" gives them their own group without the /cart and /checkout disallow.
USER_TRIGGERED_AGENTS = ["ChatGPT-User", "Claude-User", "Perplexity-User", "MistralAI-User", "Google-Agent",
                         "Amzn-User"]
AGENT_CHECKOUT = ("allow", "block")


def build_robots(existing: str, origin: str, training: str, agent_checkout: str = "allow") -> tuple[str, list[str]]:
    if agent_checkout not in AGENT_CHECKOUT:
        raise ValueError(f"agent_checkout must be one of {AGENT_CHECKOUT}")
    ai = {b.lower() for b in SEARCH_BOTS + TRAINING_BOTS + USER_TRIGGERED_AGENTS}
    kept, changes = [], []
    for g in parse_robots(existing):
        agents = [a for a in g["agents"] if a.lower() not in ai]
        removed = [a for a in g["agents"] if a.lower() in ai]
        if removed:
            changes.append(f"Replaced rules for {', '.join(removed)} (were: "
                           f"{'; '.join(k + ': ' + v for k, v in g['rules']) or 'none'})")
        if agents:
            kept.append("\n".join([f"User-agent: {a}" for a in agents] +
                                  [f"{k.capitalize()}: {v}" for k, v in g["rules"]]))
    sitemaps = re.findall(r"(?im)^\s*sitemap:\s*(\S+)", existing) or [origin + "/sitemap.xml"]
    users = [b for b in USER_TRIGGERED_AGENTS]
    index_bots = [b for b in SEARCH_BOTS if b not in ("Googlebot", "Bingbot") and b not in users]
    ai_block = ["# --- AI search & retrieval: allowed so the store can appear and be cited in AI answers ---"]
    ai_block += [f"User-agent: {b}" for b in index_bots + (users if agent_checkout == "block" else [])]
    ai_block += ["Allow: /", "Disallow: /cart", "Disallow: /checkout", "Disallow: /account", ""]
    if agent_checkout == "allow":
        ai_block += ["# --- AI agents acting for a shopper: may use cart and checkout (agent_checkout = ALLOW, "
                     "see approval packet) ---"]
        ai_block += [f"User-agent: {b}" for b in users]
        ai_block += ["Allow: /", "Disallow: /account", ""]
    ai_block += [f"# --- AI training crawlers: policy = {training.upper()} (business decision, see approval packet) ---"]
    ai_block += [f"User-agent: {b}" for b in TRAINING_BOTS]
    ai_block += ["Allow: /" if training == "allow" else "Disallow: /"]
    if training == "allow":
        ai_block += ["Disallow: /cart", "Disallow: /checkout", "Disallow: /account"]
    changes.append(f"Added explicit allow for {len(index_bots) + len(users)} AI search/retrieval agents")
    changes.append(f"User-triggered AI agents ({', '.join(users)}): cart and checkout "
                   + ("allowed in their own group" if agent_checkout == "allow" else "disallowed (agent_checkout=block)"))
    changes.append(f"Training crawlers set to {training}")
    body = "\n\n".join(kept + ["\n".join(ai_block)]) + "\n\n" + "\n".join(f"Sitemap: {s}" for s in sitemaps) + "\n"
    return body, changes


def build_llms(crawl: dict, brand: str, research: dict) -> str:
    pages = crawl.get("pages", [])
    origin = crawl.get("url", "")
    home = next((p for p in pages if p["type"] == "home"), {})
    summary = home.get("meta_description") or f"{brand} online store."
    lines = [f"# {brand}", "", f"> {injection_guard.redact(summary)}", ""]
    facts = research.get("facts", {})
    def show(v: Any) -> str:
        return ", ".join(map(str, v)) if isinstance(v, list) else str(v)
    # unconfirmed facts never ship in a public file
    fact_lines = [f"- {k.replace('_', ' ').capitalize()}: {show(v)}" for k, v in facts.items()
                  if v not in (None, "", []) and "unconfirmed" not in show(v).lower()]
    if fact_lines:
        lines += ["Key facts:", *fact_lines, ""]
    for title, typ in (("Collections", "collection"), ("Products", "product"), ("Guides", "content"),
                       ("Policies", "policy"), ("About", "about"), ("FAQ", "faq")):
        items = [p for p in pages if p["type"] == typ]
        if typ == "product" and crawl.get("catalog"):
            items = [{"url": f"{origin}/products/{c['handle']}", "title": c["title"]} for c in crawl["catalog"][:30]
                     if c.get("price_min") or not c.get("variants")]
        if items:
            lines += [f"## {title}", ""]
            lines += [f"- [{injection_guard.redact((p.get('title') or p['url']).split(' | ')[0])}]({p['url']})"
                      for p in items[:30]]
            lines.append("")
    return "\n".join(lines)


def technical_tickets(audit: dict) -> str:
    rows = [c for c in audit.get("checks", []) if c["status"] == "fail" and c["pillar"] in ("access", "technical")]
    order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    rows.sort(key=lambda c: order[c["severity"]])
    out = ["# Technical SEO & AI-access fix tickets", "",
           "One ticket per failing check. Each is independently shippable.", ""]
    for c in rows:
        out += [f"## [{c['severity'].upper()}] {c['id']} — {c['title']}", "",
                f"- **Evidence:** {c['evidence']}", f"- **Fix:** {c['fix']}",
                f"- **Done when:** re-crawl shows {c['id']} = pass", ""]
    return "\n".join(out) if rows else "# Technical SEO\n\nNo failing technical or access checks.\n"


# --------------------------------------------------------------------------- schema

def org_schema(crawl: dict, brand: str, research: dict, needs: list) -> dict:
    origin = crawl.get("url", "")
    home = next((p for p in crawl.get("pages", []) if p["type"] == "home"), {})
    home_org = next((n for n in home.get("jsonld", []) if n.get("@type") in ("Organization", "OnlineStore")), {})
    logo = research.get("logo_url") or home_org.get("logo") or home.get("og", {}).get("og:image")
    same = research.get("profiles") or []
    if not logo:
        needs.append({"field": "logo_url", "why": "Organization.logo is required for brand entity cards"})
    if len(same) < 3:
        needs.append({"field": "profiles", "why": "Organization.sameAs: official social / marketplace / review profiles"})
    node = {"@context": "https://schema.org", "@type": "OnlineStore", "@id": f"{origin}/#org",
            "name": brand, "url": origin + "/", "logo": logo or NEEDS, "sameAs": same or [NEEDS],
            "hasMerchantReturnPolicy": {"@id": f"{origin}/#returns"}}
    f = research.get("facts", {})
    if f.get("founded"):
        node["foundingDate"] = str(f["founded"])
    if f.get("headquarters"):
        node["address"] = {"@type": "PostalAddress", "addressLocality": f["headquarters"]}
    if research.get("contact_email"):
        node["contactPoint"] = {"@type": "ContactPoint", "contactType": "customer service",
                                "email": research["contact_email"]}
    return node


def policy_schema(crawl: dict, research: dict, needs: list) -> dict:
    origin = crawl.get("url", "")
    f = research.get("facts", {})
    days = f.get("return_window_days")
    country = (research.get("locales") or ["en-US"])[0].split("-")[-1]
    if not days:
        needs.append({"field": "facts.return_window_days", "why": "MerchantReturnPolicy.merchantReturnDays"})
    ret = {"@context": "https://schema.org", "@type": "MerchantReturnPolicy", "@id": f"{origin}/#returns",
           "applicableCountry": country,
           "returnPolicyCategory": "https://schema.org/MerchantReturnFiniteReturnWindow" if days else NEEDS,
           "merchantReturnDays": days or NEEDS, "returnMethod": "https://schema.org/ReturnByMail",
           "returnFees": research.get("facts", {}).get("return_fees_schema") or NEEDS}
    if ret["returnFees"] == NEEDS:
        needs.append({"field": "facts.return_fees_schema", "why": "FreeReturn or ReturnFeesCustomerResponsibility"})
    thr = f.get("free_shipping_threshold")
    ship = {"@context": "https://schema.org", "@type": "OfferShippingDetails", "@id": f"{origin}/#shipping",
            "shippingDestination": {"@type": "DefinedRegion", "addressCountry": country},
            "deliveryTime": {"@type": "ShippingDeliveryTime",
                             "handlingTime": {"@type": "QuantitativeValue", "minValue": f.get("handling_days_min", NEEDS),
                                              "maxValue": f.get("handling_days_max", NEEDS), "unitCode": "DAY"},
                             "transitTime": {"@type": "QuantitativeValue", "minValue": f.get("transit_days_min", NEEDS),
                                             "maxValue": f.get("transit_days_max", NEEDS), "unitCode": "DAY"}}}
    if thr:
        ship["description"] = f"Free shipping on orders over {thr}"
    for k in ("handling_days_min", "handling_days_max", "transit_days_min", "transit_days_max"):
        if k not in f:
            needs.append({"field": f"facts.{k}", "why": "OfferShippingDetails.deliveryTime"})
    return {"@context": "https://schema.org", "@graph": [ret, ship]}


def product_schema(crawl: dict, c: dict, brand: str, pack: dict, specs: dict, currency: str = "USD") -> dict | None:
    """Product + one Offer per priced variant; vertical extras (food: NutritionInformation, suitableForDiet)
    only from sourced facts. Unsellable products ($0 / wholesale placeholders) get no schema."""
    origin = crawl.get("url", "")
    url = f"{origin}/products/{c['handle']}"
    priced = [v for v in c.get("variants") or [] if float(v.get("price") or 0) > 0]
    if c.get("variants") and not priced:
        return None
    node = {"@context": "https://schema.org", "@type": "Product", "@id": f"{url}#product", "name": c["title"],
            "url": url, "image": c.get("image") or NEEDS, "sku": (priced[0] if priced else c).get("sku") or NEEDS,
            "brand": {"@type": "Brand", "name": c.get("vendor") or brand},
            "description": f"{NEEDS}: answer-first description from product brief"}
    offers = []
    for v in priced or [{"price": c.get("price_min"), "sku": c.get("sku"), "available": c.get("available", True)}]:
        o = {"@type": "Offer", "url": url + (f"?variant={v['id']}" if v.get("id") else ""),
             "price": f"{float(v['price']):.2f}" if v.get("price") else NEEDS, "priceCurrency": currency,
             "availability": "https://schema.org/InStock" if v.get("available", True) else "https://schema.org/OutOfStock",
             "itemCondition": "https://schema.org/NewCondition", "seller": {"@id": f"{origin}/#org"},
             "hasMerchantReturnPolicy": {"@id": f"{origin}/#returns"}, "shippingDetails": {"@id": f"{origin}/#shipping"}}
        if v.get("sku"):
            o["sku"] = v["sku"]
        if v.get("title") and v["title"] != "Default Title":
            o["name"] = v["title"]
        if v.get("barcode"):
            o["gtin"] = v["barcode"]
        offers.append(o)
    node["offers"] = offers if len(offers) > 1 else offers[0]
    extras = pack.get("schema_extras", {})
    if extras.get("nutrition_type"):
        nut = {"@type": extras["nutrition_type"]}
        unit = {"calories": " calories", "sodium_mg": " mg"}
        for f in pack.get("spec_fields", []):
            if f.get("schema") and f["key"] in specs:
                val = str(specs[f["key"]]["value"])
                nut[f["schema"]] = val + unit.get(f["key"], " g" if f["key"].endswith("_g") else "")
        if "serving_size" in specs:
            nut["servingSize"] = str(specs["serving_size"]["value"])
        if len(nut) > 1:
            node["nutrition"] = nut
    diets = (specs.get("diets") or {}).get("value") or []
    dm = extras.get("diet_map", {})
    if diets and dm:
        node["suitableForDiet"] = sorted({dm[d] for d in diets if d in dm})
    node["_sources"] = sorted({v["source"] for v in specs.values() if isinstance(v, dict) and v.get("source")})
    node["_notes"] = ["Add aggregateRating ONLY from your review app's live data, and only if reviews are visible.",
                      "Remove _notes and _sources before publishing (the theme snippet does this)."]
    return node


# --------------------------------------------------------------------------- content briefs

STOP = {"the", "a", "an", "and", "or", "for", "of", "to", "in", "on", "with", "your", "our", "how", "choose", "pages",
        "page", "blogs", "blog", "news", "journal", "html", "2024", "2025", "2026", "2027", "guide", "guides", "us"}


def tokens(text: str) -> set[str]:
    out = set()
    for w in re.findall(r"[a-z0-9]+", str(text).lower()):
        if w in STOP or len(w) < 2:
            continue
        out.add(w[:-1] if w.endswith("s") and len(w) > 3 else w)
    return out


def existing_pages(crawl: dict) -> list[dict]:
    """Every editorial URL we know of: crawled pages plus sitemap URLs (title when crawled)."""
    seen, out = set(), []
    for p in crawl.get("pages", []):
        if p.get("type") in ("content", "other", "faq", "collection", "about"):
            seen.add(p["url"].rstrip("/"))
            out.append({"url": p["url"], "title": p.get("title", ""), "type": p["type"], "words": p.get("word_count", 0)})
    for u in crawl.get("sitemap_urls_sample", []):
        if u.rstrip("/") not in seen and "/products/" not in u:
            out.append({"url": u, "title": "", "type": "sitemap", "words": None})
    return out


FORM_WORDS = {"capsule", "capsules", "powder", "powders", "gummy", "gummies", "softgel", "softgels", "tablet",
              "tablets", "liquid", "liquids", "drop", "drops", "bundle", "bundles", "kit", "kits", "set", "sets",
              "pack", "packs", "stick", "sticks"}


def match_existing(core: set[str], pages: list[dict], kind: str, claimed: set[str] | None = None) -> dict | None:
    """Return the existing page this asset would duplicate, if any (core tokens contained in its URL/title).
    Form words (capsules, powders ...) are not topic words; a page is claimed by one candidate only."""
    claimed = claimed if claimed is not None else set()
    core = (core - FORM_WORDS) or core
    best, best_s = None, 0.0
    for p in pages:
        if p["url"] in claimed:
            continue
        if kind == "faq-hub" and p["type"] == "faq":
            claimed.add(p["url"])
            return p
        pt = tokens(p["url"].rstrip("/").rsplit("/", 1)[-1]) | tokens(p["title"])
        if not core or not pt:
            continue
        s = len(core & pt) / len(core)
        if s > best_s:
            best, best_s = p, s
    if best_s >= 0.75:
        claimed.add(best["url"])
        return best
    return None


def content_candidates(prompts: list[dict], research: dict, brand: str, pack: dict | None = None,
                       crawl: dict | None = None, inputs: dict | None = None) -> list[dict]:
    pack = pack or vertical_classifier.load_pack("general")
    inputs = inputs or {}
    cats = research.get("categories") or inputs.get("categories") or \
        sorted({p["text"] for p in prompts if p["intent"] == "discovery"})[:3]
    comps = research.get("competitors") or inputs.get("competitors") or []
    auds = research.get("audiences") or inputs.get("audiences") or []
    types = {t["type"]: t for t in pack.get("content_types", [])}
    title = lambda typ, default, **kw: (types.get(typ, {}).get("title") or default).format(  # noqa: E731
        brand=brand, n=30, **{"category": "", "competitor": "", "audience": "", **kw})
    pages = existing_pages(crawl or {})
    cands = []
    claimed: set[str] = set()

    def matched(pred) -> list[dict]:
        return sorted([p for p in prompts if pred(p)], key=lambda p: -p["weight"])

    def add(cid: str, typ: str, ttl: str, ps: list[dict], core: set[str]) -> None:
        ex = match_existing(core, pages, typ, claimed)
        cands.append({"id": cid, "type": typ, "title": ttl, "prompts": ps, "mode": "update" if ex else "create",
                      "existing_url": ex["url"] if ex else None,
                      "existing_title": ex["title"] if ex else None})

    for cat in cats[:4]:
        ps = matched(lambda p, c=cat: c in p["text"] and p["intent"] in
                     ("discovery", "best_for", "problem", "price", "attribute"))
        add(f"guide-{slug(cat)}", "buying-guide", title("buying-guide", "The best {category}: how to choose", category=cat),
            ps[:20], tokens(cat) | {"best"})
    for comp in comps[:5]:
        ps = matched(lambda p, c=comp: c.lower() in p["text"])
        add(f"compare-{slug(comp)}", "comparison", title("comparison", "{brand} vs {competitor}", competitor=comp),
            ps[:12], tokens(brand) | tokens(comp))
    if len(comps) >= 2:
        ps = matched(lambda p: p["intent"] == "alternatives")
        add("alternatives-roundup", "comparison", f"{comps[0]} alternatives compared (including {brand})", ps[:15],
            tokens(comps[0]) | {"alternative"})
    faq_ps = matched(lambda p: p["intent"] in ("trust", "problem", "product_verdict"))
    add("faq-hub", "faq-hub", title("faq-hub", "{brand} questions, answered"), faq_ps[:25], {"faq"})
    for aud in auds[:3]:
        ps = matched(lambda p, a=aud: a in p["text"])
        add(f"bestfor-{slug(aud)}", "best-for-guide",
            title("best-for-guide", "Best {category} for {audience}", category=cats[0] if cats else "picks", audience=aud),
            ps[:12], tokens(cats[0] if cats else "") | tokens(aud))
    if "label-study" in types and cats:
        ps = matched(lambda p: p["intent"] in ("problem", "discovery") and cats[0] in p["text"])
        add(f"study-{slug(cats[0])}", "label-study", title("label-study", "{category} study", category=cats[0]),
            ps[:12], tokens(cats[0]) | {"study", "label"})
    for c in cands:
        c["weight"] = round(sum(p["weight"] for p in c["prompts"]), 2)
        c["prompt_ids"] = [p["id"] for p in c["prompts"]]
        c["title"] = re.sub(r"\s{2,}", " ", c["title"]).strip()
    return [c for c in cands if c["prompts"]]


OUTLINES = {
    "buying-guide": ["Verdict box: top picks by need, 1 line each (answer-first, 40-60 words)",
                     "How to choose: 4-6 criteria with concrete thresholds", "Comparison table (attributes x options)",
                     "Who should NOT buy each option", "Care, lifespan and cost-per-year",
                     "FAQ (5-8 questions from the prompt list, 2-3 sentence answers)", "Methodology + last updated date"],
    "comparison": ["Summary table: price, materials, sizes, returns, warranty, shipping — sourced",
                   "Where the competitor is the better choice (be honest: engines reward balance)",
                   "Where we are the better choice, with evidence", "Who each is for",
                   "FAQ from the prompt list", "Sources and last-checked date for competitor facts"],
    "faq-hub": ["Group questions: product, sizing, care, shipping, returns, trust",
                "Each answer: direct first sentence, then detail, then link to the canonical page",
                "Mark up FAQPage JSON-LD only for visible Q&A", "Last updated date"],
    "best-for-guide": ["Answer-first pick + why (who it suits)", "What this audience needs (criteria)",
                       "Top 3 options incl. competitor products where fair", "Comparison table", "FAQ"],
}


def brief_md(c: dict, brand: str, research: dict, pack: dict | None = None, facts: dict | None = None) -> str:
    pack = pack or vertical_classifier.load_pack("general")
    outline = pack.get("content_outlines", {}).get(c["type"]) or OUTLINES.get(c["type"]) or OUTLINES["buying-guide"]
    lines = [f"# Content brief — {c['title']}", ""]
    if c.get("mode") == "update":
        lines += [f"> **UPDATE, do not create.** This topic already lives at {c['existing_url']} "
                  f"(\"{c.get('existing_title') or 'untitled'}\"). Rewrite that page in place; keep its URL; "
                  "add a redirect only if the URL must change.", ""]
    lines += [f"- **Asset id:** {c['id']} · **type:** {c['type']} · **mode:** {c.get('mode', 'create')} · "
              f"**prompt weight covered:** {c['weight']}",
              f"- **Vertical pack:** {pack['vertical']}",
              f"- **Target length:** {'1,800-2,800' if c['type'] in ('buying-guide', 'comparison') else '1,200-2,000'} words",
              "- **Schema:** Article (author, datePublished, dateModified)"
              + (" + ItemList of products" if c["type"] in ("buying-guide", "best-for-guide") else "")
              + (" + FAQPage for visible Q&A" if c["type"] == "faq-hub" else ""),
              "- **Author:** named person with relevant expertise (bio linked) — NEEDS-INPUT if none", "",
              "## Prompts this asset must win", ""]
    lines += [f"- {p['id']} — {p['text']} ({p['intent']}, w={p['weight']})" for p in c["prompts"]]
    lines += ["", "## Outline", ""] + [f"{i}. {s}" for i, s in enumerate(outline, 1)]
    lines += ["", "## Sourced facts (use verbatim; every claim in the draft must trace to one of these)", ""]
    sourced = [(k, v) for k, v in (facts or {}).items() if isinstance(v, dict) and v.get("value") not in (None, "", [])]
    lines += [f"- {k}: {v['value']} — source: {v['source']}" for k, v in sourced] or ["- none extracted"]
    lines += ["", "## Compliance (vertical rules the fact-checker enforces)", ""]
    lines += [f"- {r['id']} ({r['severity']}): {r['why']}" for r in pack.get("compliance", {}).get("rules", [])]
    lines += ["", "## Citation-worthiness rules", "",
              "- First 2 sentences under every H2 answer the heading's question directly.",
              "- Every claim about a competitor is sourced and dated; no disparagement.",
              "- Include at least one original data point (test, survey, label study).",
              "- Use tables for specs and comparisons; lists for steps and criteria.",
              f"- Mention {brand} only where it is genuinely relevant — engines discount brochure copy.",
              "", "## Distribution", "", "- Internal links from the relevant collections and products.",
              "- Add to sitemap + llms.txt; request re-crawl in Search Console and Bing Webmaster Tools.",
              "- Pitch the original data point to PR targets that cover this topic."]
    return "\n".join(lines) + "\n"


# --------------------------------------------------------------------------- PR kit

def pr_kit(out: Path, research: dict, brand: str, files: list) -> int:
    """Targets come from pr_researcher.py (cited sources + published contacts); legacy
    research.pr_targets / third_party_mentions entries are still accepted."""
    targets = []
    for t in research.get("pr_targets", []):
        targets.append({**t, "outlet": t.get("outlet"), "url": t.get("url"),
                        "angle": t.get("angle") or t.get("headline") or "",
                        "contact_name": t.get("contact_name") or (t.get("author") if t.get("contact_role") == "author" else ""),
                        "contact_email": t.get("contact_email") or "", "contact_source": t.get("contact_source") or "",
                        "contact_role": t.get("contact_role") or "editor",
                        "status": t.get("status") or ("ready" if t.get("contact_email") else "needs-contact")})
    for m in research.get("third_party_mentions", []):
        if not m.get("brand_listed") and not any(m["source"].split("/")[0] in t.get("url", "") for t in targets):
            targets.append({"outlet": m["source"].split("/")[0], "url": m["source"],
                            "angle": f"{m.get('type', 'page')} cited by {', '.join(m.get('cited_by', []))}",
                            "contact_role": "editor", "status": "needs-contact"})
    for t in targets:
        if t.get("priority"):
            continue
        cites = next((len(m.get("cited_by", [])) for m in research.get("third_party_mentions", [])
                      if m["source"].split("/")[0] in t.get("url", "")), 0)
        t["priority"] = "A" if cites >= 2 else "B" if cites == 1 else "C"
    targets.sort(key=lambda t: t["priority"])
    with open(out / "pr" / "targets.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["priority", "outlet", "url", "angle", "contact_role", "contact_name",
                                           "contact_email", "contact_source", "status", "sent_1", "sent_2", "sent_3",
                                           "outcome", "link_live"])
        w.writeheader()
        for t in targets:
            w.writerow({k: t.get(k, "") or "" for k in w.fieldnames})
    files.append(str(out / "pr" / "targets.csv"))
    facts = research.get("facts", {})
    pitches = [f"# Digital PR pitches — {brand}", "",
               "Every pitch offers the editor something useful (data, samples, an expert), never a link request.", ""]
    for t in targets:
        pitches += [f"## {t['outlet']} — {t['angle']}", "",
                    f"**Subject:** {t['angle'].capitalize()}: a {brand} angle for your readers", "",
                    f"Hi {{first name}}, I noticed your piece at {t['url']}. "
                    f"{'Readers asking about ' + t['angle'] + ' are' if t['angle'] else 'Your readers are'} "
                    f"one of the questions we hear most. We'd like to offer [ORIGINAL DATA POINT / sample for "
                    f"testing / expert quote] — e.g. {next((f'{k}: {v}' for k, v in facts.items() if v), 'NEEDS-INPUT')}. "
                    "Happy to send product for independent testing, no strings attached.", "",
                    "— {sender name}, {title}", ""]
    files.append(write(out / "pr" / "pitches.md", "\n".join(pitches)))
    files.append(write(out / "pr" / "outreach-sequence.md", "\n".join([
        "# Outreach sequence (per target)", "",
        "| Touch | Day | Content |", "|---|---|---|",
        "| 1 | 0 | Personalised pitch from pitches.md |",
        "| 2 | 4 | Follow-up with one new asset (data chart, sample offer) |",
        "| 3 | 10 | Close the loop: offer an expert quote for their next update |", "",
        "Rules: max 3 touches; no paid placement without disclosure (FTC/ASA); log every touch in targets.csv;",
        "never offer payment for inclusion in editorial 'best of' lists.", "",
        "## Linkable data asset (build once, pitch to all)", "",
        f"Publish one original data piece from {brand}'s own data (returns by reason, customer survey, ",
        "material test). Engines and editors both cite primary data.",
    ])))
    return len(targets)


# --------------------------------------------------------------------------- main build

def build(crawl: dict, audit: dict, prompts_doc: dict, research: dict, out: Path, training: str,
          pack: dict | None = None, facts: dict | None = None, agent_checkout: str | None = None) -> dict:
    pack = pack or vertical_classifier.load_pack(prompts_doc.get("vertical") or "general")
    facts = facts or {"store": {}, "products": {}}
    # sourced store facts fill research gaps; research (agent / brand-confirmed) wins where set
    research = {**research, "facts": {**{k: v["value"] for k, v in facts["store"].items() if isinstance(v, dict)},
                                      **{k: v for k, v in (research.get("facts") or {}).items() if v not in (None, "")}}}
    if not research.get("contact_email") and facts["store"].get("contact_email"):
        research["contact_email"] = facts["store"]["contact_email"]["value"]
    out.mkdir(parents=True, exist_ok=True)
    for sub in ("technical", "schema/products", "content/briefs", "pr", "measurement"):
        (out / sub).mkdir(parents=True, exist_ok=True)
    prompts = prompts_doc.get("prompts", [])
    brand = research.get("brand") or prompts_doc.get("inputs", {}).get("brand") or crawl.get("host", "")
    needs: list[dict] = []
    files: list[str] = []

    agent_checkout = agent_checkout or research.get("agent_checkout") or "allow"
    robots, changes = build_robots(crawl.get("robots_txt", {}).get("body", ""), crawl.get("url", ""), training,
                                   agent_checkout)
    files.append(write(out / "technical" / "robots.txt", robots))
    files.append(write(out / "technical" / "robots-diff.md",
                       "# robots.txt changes\n\n" + "\n".join(f"- {c}" for c in changes) + "\n"))
    files.append(write(out / "technical" / "llms.txt", build_llms(crawl, brand, research)))
    files.append(write(out / "technical" / "technical-seo-fixes.md", technical_tickets(audit)))

    files.append(write(out / "schema" / "organization.jsonld", jdump(org_schema(crawl, brand, research, needs))))
    files.append(write(out / "schema" / "policies.jsonld", jdump(policy_schema(crawl, research, needs))))
    for c in crawl.get("catalog", []):
        node = product_schema(crawl, c, brand, pack, facts["products"].get(c["handle"], {}))
        if node:
            files.append(write(out / "schema" / "products" / f"{slug(c['handle'])}.jsonld", jdump(node)))

    cands = content_candidates(prompts, research, brand, pack, crawl, prompts_doc.get("inputs"))
    for c in cands:
        c["brief"] = write(out / "content" / "briefs" / f"{c['id']}.md",
                           brief_md(c, brand, research, pack, facts["store"]))
        files.append(c["brief"])

    n_targets = pr_kit(out, research, brand, files)

    with open(out / "measurement" / "prompt-runs-template.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["prompt_id", "prompt", "engine", "run_date", "response_text", "cited_urls"])
        for p in prompts:
            for e in ("chatgpt", "perplexity", "gemini", "copilot", "claude", "google-ai-mode"):
                w.writerow([p["id"], p["text"], e, "", "", ""])
    files.append(str(out / "measurement" / "prompt-runs-template.csv"))
    from ai_attribution import ga4_regex
    files.append(write(out / "measurement" / "ga4-ai-channel.md", "\n".join([
        "# Analytics setup for AI attribution", "",
        "1. GA4 Admin → Data display → Channel groups → copy default → add channel **AI assistants** ABOVE 'Referral':",
        f"   - Condition: Source matches regex `{ga4_regex()}`", "",
        "2. Add a post-purchase survey question: *How did you first hear about us?* with option "
        "'AI assistant (ChatGPT, Perplexity, Gemini…)'. Export it as the `hdyhau` column.",
        "3. Weekly export: date, source, medium, landing_page, sessions, conversions, revenue (+ hdyhau, path) "
        "→ `ai_attribution.py`.",
        "4. UTM convention for links you control inside AI-facing assets (feeds, llms.txt): "
        "`utm_source=<engine>&utm_medium=ai-referral`.",
    ]) + "\n"))

    manifest = {"brand": brand, "vertical": pack["vertical"], "generated": date.today().isoformat(), "training_bots": training,
                "agent_checkout": agent_checkout, "files": files, "content_candidates": [{k: v for k, v in c.items() if k != "prompts"} for c in cands],
                "pr_targets": n_targets, "needs_input": needs}
    write(out / "manifest.json", jdump(manifest))
    write(out / "needs_input.json", jdump(needs))
    return manifest


def main() -> int:
    ap = argparse.ArgumentParser(description="Build every deployable GEO asset.")
    ap.add_argument("--crawl", required=True)
    ap.add_argument("--audit", required=True)
    ap.add_argument("--prompts", required=True)
    ap.add_argument("--research", help="research.json")
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--training-bots", choices=["allow", "block"], default="allow")
    ap.add_argument("--agent-checkout", choices=list(AGENT_CHECKOUT), default=None,
                    help="User-triggered AI agents may use /cart and /checkout (default: research.agent_checkout or allow)")
    args = ap.parse_args()
    try:
        crawl = json.loads(Path(args.crawl).read_text(encoding="utf-8"))
        audit = json.loads(Path(args.audit).read_text(encoding="utf-8"))
        prompts = json.loads(Path(args.prompts).read_text(encoding="utf-8"))
        research = json.loads(Path(args.research).read_text(encoding="utf-8")) if args.research else {}
    except (OSError, json.JSONDecodeError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    import fact_extractor
    pack = vertical_classifier.load_pack(prompts.get("vertical") or vertical_classifier.classify(crawl)["vertical"])
    m = build(crawl, audit, prompts, research, Path(args.out_dir), args.training_bots, pack,
              fact_extractor.extract(crawl, pack["vertical"]), agent_checkout=args.agent_checkout)
    print(f"{len(m['files'])} files, {len(m['content_candidates'])} content candidates, {m['pr_targets']} PR targets, "
          f"{len(m['needs_input'])} facts need input -> {args.out_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
