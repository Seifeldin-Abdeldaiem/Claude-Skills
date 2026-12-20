#!/usr/bin/env python3
"""
geo_auditor.py — Score an e-commerce crawl for Generative Engine Optimization.

Reads crawl.json (from geo_crawler.py) and optional research.json (facts the
agent gathered off-site: review platforms, merchant feeds, third-party
mentions), then scores 49 checks across 8 pillars:

  access       AI search / retrieval crawlers can reach and read the store
  technical    Technical SEO hygiene: canonicals, titles, status codes, sitemap
               coverage, HTTPS, mobile, page weight, internationalisation
  structured   Product, Offer, Organization, policy and review schema
  content      Product pages carry extractable, answer-first facts
  entity       The brand is an unambiguous, verifiable entity
  trust        Reviews, policies and freshness signals AI engines rely on
  offsite      Presence where AI engines source shopping answers
  measurement  The store can see AI-driven visibility and traffic

Each failing check names the plan actions (strategy_optimizer.py library ids)
that close it. Checks that cannot be decided from the crawl are "unknown" and
are excluded from the score, never guessed.

Stdlib only. Markdown or JSON.

Usage:
    python3 geo_auditor.py crawl.json
    python3 geo_auditor.py crawl.json --research research.json --format json --out audit.json

Exit codes: 0 audit produced, 1 at least one critical check failed, 2 bad input.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any, Callable

# Retrieval / search agents: blocking these removes the store from live AI answers.
# Checked 2026-12 (references/api-verification-2026-12.md §3): Meta-WebIndexer feeds Meta AI search,
# Amzn-SearchBot Amazon's search (Alexa / Rufus); Amazonbot moved to training.
SEARCH_BOTS = ["OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Perplexity-User",
               "Claude-SearchBot", "Claude-User", "Googlebot", "Bingbot",
               "Meta-WebIndexer", "Amzn-SearchBot", "Applebot", "DuckAssistBot", "MistralAI-User"]
# Training crawlers: allowing or blocking is a business decision, not a defect.
TRAINING_BOTS = ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot", "meta-externalagent",
                 "Amazonbot"]

PILLAR_WEIGHTS = {"access": 0.18, "technical": 0.12, "structured": 0.18, "content": 0.18, "entity": 0.08,
                  "trust": 0.10, "offsite": 0.10, "measurement": 0.06}
SEVERITY_POINTS = {"critical": 5, "high": 3, "medium": 2, "low": 1}


# --------------------------------------------------------------------------- robots

def parse_robots(body: str) -> list[dict]:
    """Group robots.txt into [{agents:[..], rules:[(allow|disallow, path)]}]."""
    groups: list[dict] = []
    cur: dict | None = None
    last_was_agent = False
    for line in body.splitlines():
        line = line.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        key, val = (s.strip() for s in line.split(":", 1))
        key = key.lower()
        if key == "user-agent":
            if cur is None or not last_was_agent:
                cur = {"agents": [], "rules": []}
                groups.append(cur)
            cur["agents"].append(val)
            last_was_agent = True
        elif key in ("allow", "disallow") and cur is not None:
            cur["rules"].append((key, val))
            last_was_agent = False
        else:
            last_was_agent = False
    return groups


def bot_blocked_at_root(groups: list[dict], bot: str) -> bool:
    """True if the most specific group for `bot` disallows '/' without re-allowing it."""
    specific = [g for g in groups if any(a.lower() == bot.lower() for a in g["agents"])]
    chosen = specific or [g for g in groups if "*" in g["agents"]]
    for g in chosen:
        disallow_root = any(k == "disallow" and v == "/" for k, v in g["rules"])
        allow_root = any(k == "allow" and v in ("/", "/*") for k, v in g["rules"])
        if disallow_root and not allow_root:
            return True
    return False


# --------------------------------------------------------------------------- helpers

def pages_of(crawl: dict, *types: str) -> list[dict]:
    return [p for p in crawl.get("pages", []) if p.get("type") in types]


def nodes_of(pages: list[dict], typ: str) -> list[dict]:
    out = []
    for p in pages:
        for n in p.get("jsonld", []):
            t = n.get("@type")
            if typ in (t if isinstance(t, list) else [t]):
                out.append(n)
    return out


def ratio(hits: int, total: int) -> float:
    return hits / total if total else 0.0


def offers_of(product: dict) -> list[dict]:
    off = product.get("offers")
    if isinstance(off, dict):
        if off.get("@type") == "AggregateOffer" and isinstance(off.get("offers"), list):
            return off["offers"] or [off]
        return [off]
    return [o for o in off if isinstance(o, dict)] if isinstance(off, list) else []


# --------------------------------------------------------------------------- checks

Check = dict[str, Any]


def run_checks(crawl: dict, research: dict) -> list[Check]:
    checks: list[Check] = []

    def add(cid: str, pillar: str, severity: str, title: str, status: str, evidence: str,
            actions: list[str], fix: str) -> None:
        checks.append({"id": cid, "pillar": pillar, "severity": severity, "title": title,
                       "status": status, "evidence": evidence, "actions": actions, "fix": fix})

    robots_body = crawl.get("robots_txt", {}).get("body", "")
    groups = parse_robots(robots_body)
    products = pages_of(crawl, "product")
    home = pages_of(crawl, "home")
    all_pages = crawl.get("pages", [])
    catalog = crawl.get("catalog", [])

    # ---------------- access
    blocked = [b for b in SEARCH_BOTS if bot_blocked_at_root(groups, b)]
    add("AC-01", "access", "critical", "AI search & retrieval bots can crawl the store",
        "fail" if blocked else "pass",
        f"blocked at '/': {', '.join(blocked)}" if blocked else "no search/retrieval bot blocked at root",
        ["robots-ai-policy"], "Allow OAI-SearchBot, ChatGPT-User, PerplexityBot, Claude-SearchBot, "
        "Claude-User, Googlebot, Bingbot in robots.txt.")

    tb_blocked = [b for b in TRAINING_BOTS if bot_blocked_at_root(groups, b)]
    explicit = [b for b in TRAINING_BOTS if any(b.lower() in (a.lower() for a in g["agents"]) for g in groups)]
    add("AC-02", "access", "low", "Training-crawler policy is an explicit decision",
        "pass" if explicit else "fail",
        (f"explicit rules for {', '.join(explicit)}; blocked: {', '.join(tb_blocked) or 'none'}")
        if explicit else "no explicit rules for training crawlers (implicit default)",
        ["robots-ai-policy"], "Decide and write explicit rules for GPTBot, ClaudeBot, Google-Extended, "
        "Applebot-Extended, CCBot. Blocking them does not remove you from live AI search answers.")

    noindex = [p["url"] for p in all_pages if "noindex" in p.get("robots_meta", "").lower()]
    add("AC-03", "access", "high", "Key pages are indexable (no meta noindex)",
        "fail" if any(p.get("type") in ("product", "collection", "home") for p in all_pages
                      if p["url"] in noindex) else "pass",
        f"{len(noindex)} noindex page(s)" + (f": {noindex[:3]}" if noindex else ""),
        ["fix-indexability"], "Remove meta robots noindex from product, collection and home pages.")

    sm = crawl.get("sitemaps", {})
    add("AC-04", "access", "high", "XML sitemap exists and is referenced in robots.txt",
        "pass" if sm.get("url_count", 0) > 0 and sm.get("referenced_in_robots") else "fail",
        f"{sm.get('url_count', 0)} URLs; referenced in robots: {sm.get('referenced_in_robots')}",
        ["sitemap-hygiene"], "Publish a sitemap index with product URLs and add `Sitemap:` to robots.txt.")

    thin_render = [p for p in products if p.get("word_count", 0) < 60 and p.get("script_ratio", 0) > 0.5]
    add("AC-05", "access", "critical", "Product content is in server-rendered HTML",
        "unknown" if not products else ("fail" if ratio(len(thin_render), len(products)) > 0.3 else "pass"),
        f"{len(thin_render)}/{len(products)} product pages look client-rendered (little text, script-heavy)",
        ["server-render-product-content"], "Render title, price, description and specs server-side; "
        "most AI crawlers do not execute JavaScript.")

    add("AC-06", "access", "low", "llms.txt published",
        "pass" if crawl.get("llms_txt", {}).get("present") else "fail",
        "present" if crawl.get("llms_txt", {}).get("present") else "missing (/llms.txt returned no content)",
        ["publish-llms-txt"], "Publish /llms.txt summarizing brand, top collections, products and policies. "
        "Cheap to ship; adoption by AI engines is still limited, so it is low priority.")

    # ---------------- technical SEO
    def _norm(u: str) -> str:
        return u.split("?")[0].split("#")[0].rstrip("/").lower()

    canon_missing = [p["url"] for p in all_pages if not p.get("canonical")]
    add("TS-01", "technical", "high", "Every page declares a canonical URL",
        "pass" if ratio(len(canon_missing), len(all_pages)) <= 0.1 else "fail",
        f"{len(canon_missing)}/{len(all_pages)} pages without rel=canonical", ["technical-seo-fixes"],
        "Add a self-referencing canonical to every indexable template.")

    host = crawl.get("host", "")
    off_canon = [p["url"] for p in products if p.get("canonical")
                 and _norm(p["canonical"]).split("//")[-1].split("/")[0] not in ("", host.lower())]
    variant_canon = [p["url"] for p in products if p.get("canonical") and "/collections/" in p["canonical"]]
    add("TS-02", "technical", "medium", "Product canonicals point at the clean product URL on this host",
        "unknown" if not products else ("fail" if off_canon or variant_canon else "pass"),
        f"{len(off_canon)} cross-host, {len(variant_canon)} collection-scoped canonical(s)",
        ["technical-seo-fixes"], "Canonicalise products to /products/<handle> on the primary domain.")

    titles = [p.get("title", "") for p in all_pages]
    bad_len = [t for t in titles if not (20 <= len(t) <= 65)]
    dup_titles = len(titles) - len(set(titles))
    add("TS-03", "technical", "medium", "Titles 20-65 chars and unique",
        "pass" if ratio(len(bad_len) + dup_titles, len(titles)) <= 0.2 else "fail",
        f"{len(bad_len)} out-of-range, {dup_titles} duplicate of {len(titles)}", ["meta-cleanup"],
        "Pattern: <Product> — <key attribute> | <Brand>. Keep under ~65 characters.")

    fails = crawl.get("failures", [])
    add("TS-04", "technical", "high", "Sampled sitemap/linked URLs return 200",
        "pass" if ratio(len(fails), len(fails) + len(all_pages)) <= 0.05 else "fail",
        f"{len(fails)} failing URL(s)" + (f": {[f['url'] + ' ' + str(f['status']) for f in fails[:3]]}" if fails else ""),
        ["technical-seo-fixes", "sitemap-hygiene"], "Remove dead URLs from the sitemap and 301 retired products "
        "to their closest live replacement.")

    redirected = [p["url"] for p in all_pages if p.get("final_url") and _norm(p["final_url"]) != _norm(p["url"])]
    add("TS-05", "technical", "low", "Internal/sitemap URLs resolve without redirects",
        "pass" if ratio(len(redirected), len(all_pages)) <= 0.1 else "fail",
        f"{len(redirected)} redirected URL(s)", ["sitemap-hygiene"],
        "List final URLs in the sitemap and internal links to save crawl budget.")

    cat_handles = {c.get("handle") for c in catalog if c.get("handle")}
    sm_urls = " ".join(crawl.get("sitemap_urls_sample", [])).lower()
    covered = sum(1 for h in cat_handles if f"/{str(h).lower()}" in sm_urls)
    add("TS-06", "technical", "high", "Sitemap covers the live product catalog",
        "unknown" if not cat_handles else ("pass" if ratio(covered, len(cat_handles)) >= 0.9 else "fail"),
        f"{covered}/{len(cat_handles)} catalog products found in sitemap sample", ["sitemap-hygiene"],
        "Regenerate the product sitemap from the catalog; include lastmod.")

    add("TS-07", "technical", "critical", "Site served over HTTPS",
        "pass" if crawl.get("https", True) else "fail", f"https: {crawl.get('https', True)}",
        ["technical-seo-fixes"], "Serve every URL over HTTPS with HSTS.")

    no_vp = [p["url"] for p in all_pages if "viewport" in p and not p["viewport"]]
    add("TS-08", "technical", "medium", "Mobile viewport meta present",
        "pass" if ratio(len(no_vp), len(all_pages)) <= 0.1 else "fail",
        f"{len(no_vp)}/{len(all_pages)} pages missing viewport", ["technical-seo-fixes"],
        "Add <meta name=viewport content='width=device-width, initial-scale=1'>.")

    heavy = [p["url"] for p in all_pages if p.get("html_bytes", 0) > 600_000]
    add("TS-09", "technical", "medium", "HTML payload under 600 KB per page",
        "pass" if ratio(len(heavy), len(all_pages)) <= 0.2 else "fail",
        f"{len(heavy)} page(s) over 600 KB of HTML", ["technical-seo-fixes"],
        "Trim inline JSON/app scripts; crawlers truncate or skip oversized HTML.")

    og_img = sum(1 for p in all_pages if p.get("og", {}).get("og:image"))
    add("TS-10", "technical", "low", "Open Graph image + title on shareable pages",
        "pass" if ratio(og_img, len(all_pages)) >= 0.8 else "fail",
        f"{og_img}/{len(all_pages)} pages with og:image", ["meta-cleanup"],
        "Set og:title, og:description and og:image on every template (used in AI answer cards).")

    no_lang = [p["url"] for p in all_pages if "lang" in p and not p["lang"]]
    add("TS-11", "technical", "low", "<html lang> declared",
        "pass" if ratio(len(no_lang), len(all_pages)) <= 0.1 else "fail",
        f"{len(no_lang)}/{len(all_pages)} pages without lang", ["technical-seo-fixes"],
        "Declare the page language; add hreflang if you sell in several locales.")

    multi = research.get("locales") or []
    hl = sum(p.get("hreflang_count", 0) for p in all_pages)
    add("TS-12", "technical", "medium", "hreflang alternates for each selling locale",
        "unknown" if len(multi) < 2 else ("pass" if hl > 0 else "fail"),
        f"locales {multi or 'single/unknown'}; {hl} hreflang link(s)", ["technical-seo-fixes"],
        "Emit reciprocal hreflang for every locale/currency storefront.")

    sm_dupes = len(crawl.get("sitemap_urls_sample", [])) - len(set(crawl.get("sitemap_urls_sample", [])))
    params = [u for u in crawl.get("sitemap_urls_sample", []) if "?" in u]
    add("TS-13", "technical", "low", "Sitemap free of parameter and duplicate URLs",
        "pass" if not params and sm_dupes == 0 else "fail",
        f"{len(params)} parameterised, {sm_dupes} duplicate", ["sitemap-hygiene"],
        "Keep only canonical, parameter-free URLs in sitemaps.")

    ids = [n.get("@id") for p in all_pages for n in p.get("jsonld", []) if n.get("@type") in ("Organization", "OnlineStore")]
    add("TS-14", "technical", "low", "Organization node uses a stable @id across pages",
        "unknown" if not ids else ("pass" if all(ids) and len(set(ids)) == 1 else "fail"),
        f"{len(set(i for i in ids if i))} distinct @id value(s) across {len(ids)} node(s)", ["schema-organization"],
        "Give the Organization a single @id (e.g. https://shop/#org) and reference it from Product.brand/seller.")

    # ---------------- structured data
    org_nodes = nodes_of(all_pages, "Organization") + nodes_of(all_pages, "OnlineStore") + nodes_of(all_pages, "Store")
    org_ok = any(n.get("name") and n.get("url") and n.get("logo") for n in org_nodes)
    add("SD-01", "structured", "high", "Organization / OnlineStore schema with name, url, logo",
        "pass" if org_ok else "fail",
        f"{len(org_nodes)} organization node(s); complete: {org_ok}",
        ["schema-organization"], "Add Organization (or OnlineStore) JSON-LD to the homepage.")

    prod_nodes = nodes_of(products, "Product") + nodes_of(products, "ProductGroup")
    with_product = sum(1 for p in products if {"Product", "ProductGroup"} & set(p.get("jsonld_types", [])))
    add("SD-02", "structured", "critical", "Product schema on product pages",
        "unknown" if not products else ("pass" if ratio(with_product, len(products)) >= 0.9 else "fail"),
        f"{with_product}/{len(products)} product pages carry Product JSON-LD",
        ["schema-product"], "Emit Product JSON-LD on every product template.")

    complete_offer = 0
    for n in prod_nodes:
        if any(o.get("price") not in (None, "") and o.get("priceCurrency") and o.get("availability")
               for o in offers_of(n)):
            complete_offer += 1
    add("SD-03", "structured", "high", "Offers carry price, currency and availability",
        "unknown" if not prod_nodes else ("pass" if ratio(complete_offer, len(prod_nodes)) >= 0.9 else "fail"),
        f"{complete_offer}/{len(prod_nodes)} Product nodes have a complete Offer",
        ["schema-product"], "Fill offers.price, offers.priceCurrency, offers.availability.")

    ident = sum(1 for n in prod_nodes if any(n.get(k) for k in ("gtin", "gtin8", "gtin12", "gtin13", "gtin14", "mpn"))
                and n.get("brand"))
    add("SD-04", "structured", "medium", "Products carry brand + GTIN/MPN identifiers",
        "unknown" if not prod_nodes else ("pass" if ratio(ident, len(prod_nodes)) >= 0.8 else "fail"),
        f"{ident}/{len(prod_nodes)} Product nodes have brand and gtin/mpn",
        ["schema-product", "product-identifiers"], "Add brand and gtin13/mpn so engines can match your "
        "products across retailers and reviews.")

    rated = sum(1 for n in prod_nodes if n.get("aggregateRating") or n.get("review"))
    add("SD-05", "structured", "high", "Review / AggregateRating markup on products",
        "unknown" if not prod_nodes else ("pass" if ratio(rated, len(prod_nodes)) >= 0.5 else "fail"),
        f"{rated}/{len(prod_nodes)} Product nodes expose ratings",
        ["reviews-markup"], "Pipe real review data (from your review app) into aggregateRating. "
        "Never mark up ratings you do not display.")

    policy_markup = sum(1 for n in prod_nodes for o in offers_of(n)
                        if o.get("hasMerchantReturnPolicy") or o.get("shippingDetails"))
    org_policy = any(n.get("hasMerchantReturnPolicy") or n.get("shippingDetails") for n in org_nodes)
    add("SD-06", "structured", "medium", "Return and shipping policy markup",
        "unknown" if not prod_nodes else ("pass" if policy_markup or org_policy else "fail"),
        f"{policy_markup} offer(s) with policy markup; organization-level policy: {org_policy}",
        ["schema-policies"], "Add MerchantReturnPolicy and OfferShippingDetails (organization-level is fine).")

    bc = sum(1 for p in products if "BreadcrumbList" in p.get("jsonld_types", []))
    add("SD-07", "structured", "low", "BreadcrumbList on product pages",
        "unknown" if not products else ("pass" if ratio(bc, len(products)) >= 0.8 else "fail"),
        f"{bc}/{len(products)} product pages", ["schema-breadcrumbs"],
        "Add BreadcrumbList so engines learn your category hierarchy.")

    bad_ld = sum(p.get("jsonld_parse_errors", 0) for p in all_pages)
    add("SD-08", "structured", "high", "All JSON-LD blocks parse", "fail" if bad_ld else "pass",
        f"{bad_ld} unparseable JSON-LD block(s)", ["schema-product"], "Fix the broken JSON-LD blocks.")

    # ---------------- content
    if products:
        avg_words = sum(p.get("word_count", 0) for p in products) / len(products)
    elif catalog:
        avg_words = sum(c.get("body_words", 0) for c in catalog) / len(catalog)
    else:
        avg_words = 0
    add("CT-01", "content", "high", "Product descriptions are substantive (>=250 words of page text)",
        "unknown" if not (products or catalog) else ("pass" if avg_words >= 250 else "fail"),
        f"average product page text: {avg_words:.0f} words",
        ["rewrite-product-descriptions"], "Rewrite thin descriptions answer-first: who it is for, "
        "what problem it solves, materials/specs, sizing, care, comparisons.")

    specs = sum(1 for p in products if p.get("tables", 0) > 0 or p.get("list_items", 0) >= 5)
    add("CT-02", "content", "high", "Product pages expose specs as tables or lists",
        "unknown" if not products else ("pass" if ratio(specs, len(products)) >= 0.7 else "fail"),
        f"{specs}/{len(products)} product pages have a spec table/list",
        ["rewrite-product-descriptions"], "Add a spec table (material, dimensions, weight, compatibility, "
        "care, origin) to every product page.")

    qa_pages = [p for p in all_pages if len(p.get("question_headings", [])) >= 3]
    add("CT-03", "content", "high", "Question-led, answer-first content exists",
        "pass" if len(qa_pages) >= 2 else "fail",
        f"{len(qa_pages)} page(s) with >=3 question headings",
        ["faq-hub", "product-faqs"], "Publish an FAQ hub and per-product Q&A that answer the exact "
        "questions buyers ask AI assistants.")

    guide_rx = re.compile(r"\b(vs\.?|versus|compare|comparison|best|guide|how to choose|alternatives?)\b", re.I)
    guides = [p for p in pages_of(crawl, "content", "other", "collection")
              if guide_rx.search(p.get("title", "") + " " + p["url"])]
    add("CT-04", "content", "critical", "Comparison / buying-guide content exists",
        "pass" if len(guides) >= 2 else "fail",
        f"{len(guides)} comparison or buying-guide page(s) found in sample",
        ["buying-guides", "comparison-pages"], "Publish 'best X for Y' guides and honest brand-vs-competitor "
        "comparisons; these are the pages AI answers quote for shopping prompts.")

    collections = pages_of(crawl, "collection")
    rich_coll = sum(1 for p in collections if p.get("word_count", 0) >= 200)
    add("CT-05", "content", "medium", "Collection pages carry explanatory copy",
        "unknown" if not collections else ("pass" if ratio(rich_coll, len(collections)) >= 0.5 else "fail"),
        f"{rich_coll}/{len(collections)} collection pages with >=200 words",
        ["collection-copy"], "Add 150-300 words of answer-first intro copy to top collections.")

    metas = [p.get("meta_description", "") for p in all_pages]
    missing = sum(1 for m in metas if not m.strip())
    dup = len(metas) - len(set(m for m in metas if m.strip())) - missing
    add("CT-06", "content", "low", "Meta descriptions present and unique",
        "pass" if ratio(missing + max(dup, 0), len(metas)) <= 0.2 else "fail",
        f"{missing} missing, {max(dup, 0)} duplicate of {len(metas)}", ["meta-cleanup"],
        "Write unique meta descriptions; engines use them as page summaries.")

    imgs = sum(p.get("images", 0) for p in all_pages)
    no_alt = sum(p.get("images_missing_alt", 0) for p in all_pages)
    add("CT-07", "content", "low", "Image alt text coverage >= 80%",
        "pass" if imgs == 0 or ratio(imgs - no_alt, imgs) >= 0.8 else "fail",
        f"{imgs - no_alt}/{imgs} images have alt text", ["alt-text"],
        "Describe product images (color, angle, use) in alt text; multimodal engines read it.")

    h1_bad = [p["url"] for p in all_pages if p.get("h1_count", 0) != 1]
    add("CT-08", "content", "low", "Exactly one H1 per page",
        "pass" if ratio(len(h1_bad), len(all_pages)) <= 0.2 else "fail",
        f"{len(h1_bad)}/{len(all_pages)} pages without exactly one H1", ["meta-cleanup"],
        "Fix templates so each page has one descriptive H1.")

    # ---------------- entity
    same_as = [s for n in org_nodes for s in (n.get("sameAs") or [])]
    add("EN-01", "entity", "high", "Organization sameAs links to verified profiles",
        "pass" if len(same_as) >= 3 else "fail", f"{len(same_as)} sameAs link(s)",
        ["schema-organization", "entity-profiles"], "List official social, marketplace, Wikipedia/Wikidata "
        "and review-platform profiles in sameAs.")

    about = pages_of(crawl, "about")
    add("EN-02", "entity", "medium", "About page states verifiable brand facts",
        "fail" if not about else ("pass" if about[0].get("word_count", 0) >= 250 else "fail"),
        f"about page: {'found, ' + str(about[0].get('word_count', 0)) + ' words' if about else 'not found'}",
        ["about-page-facts"], "State founding year, founders, location, what you make, how, and for whom.")

    brand_name = (research.get("brand") or (home[0].get("og", {}).get("og:site_name") if home else "") or "")
    consistent = bool(brand_name) and all(brand_name.lower() in (p.get("title", "").lower())
                                          for p in (home + about))
    add("EN-03", "entity", "low", "Brand name used consistently in titles",
        "pass" if consistent else "fail", f"brand='{brand_name or '?'}'", ["meta-cleanup"],
        "Use one exact brand name everywhere (titles, schema, profiles).")

    wd = research.get("wikidata", research.get("knowledge_panel"))
    add("EN-04", "entity", "low", "Brand has a knowledge-graph entity (Wikidata / knowledge panel)",
        "unknown" if wd is None else ("pass" if wd else "fail"),
        "from research.json" if wd is not None else "not researched", ["entity-profiles"],
        "Create or correct a Wikidata item if the brand meets notability; link it in sameAs.")

    # ---------------- trust
    policies = pages_of(crawl, "policy")
    pol_text = " ".join(p["url"] + " " + p.get("title", "") for p in policies).lower()
    have = [k for k in ("return", "shipping", "privacy") if k in pol_text or (k == "return" and "refund" in pol_text)]
    add("TR-01", "trust", "high", "Return, shipping and privacy policies are crawlable",
        "pass" if len(have) == 3 else "fail", f"found: {', '.join(have) or 'none'}",
        ["policy-pages"], "Publish plain-HTML return, shipping and privacy pages linked from the footer. "
        "(Standard policy URLs are probed directly, so a page that exists but is unlinked counts as present.)")

    probed = [p["url"] for p in policies if p.get("discovered_via") == "probe" or not p.get("linked_from_home", True)]
    add("TR-05", "trust", "medium", "Policy pages are linked from the site (footer / navigation)",
        "unknown" if not policies else ("fail" if probed else "pass"),
        (f"exist but are not linked from the homepage: {[u.split('/', 3)[-1] for u in probed]}" if probed
         else f"{len(policies)} policy page(s) linked"),
        ["link-policy-pages"], "The pages exist; link them from the footer and list them in the sitemap so "
        "engines and shoppers can find them. Do not rewrite them.")

    agent_text = crawl.get("untrusted_instructions") or []
    add("TR-06", "trust", "medium", "Public files carry no instructions aimed at AI agents",
        "fail" if agent_text else "pass",
        (f"{len(agent_text)} passage(s) in {sorted({a['source'] for a in agent_text})} tell AI agents what to do "
         "(recorded as data; not followed)") if agent_text else "none found",
        ["remove-agent-instructions"], "Remove instructions to AI agents from robots.txt comments, agents.md and "
        "hidden text. Engines treat them as manipulation; they can cost trust and citations.")

    rev_visible = sum(1 for p in products if p.get("has_review_text"))
    add("TR-02", "trust", "high", "Reviews visible in product page HTML",
        "unknown" if not products else ("pass" if ratio(rev_visible, len(products)) >= 0.5 else "fail"),
        f"{rev_visible}/{len(products)} product pages show review text in HTML",
        ["reviews-markup", "review-velocity"], "Render reviews server-side (not in an iframe) and "
        "run a post-purchase review request flow.")

    fresh = sum(1 for p in all_pages if p.get("freshness_marker"))
    dated = sum(1 for n in [x for p in all_pages for x in p.get("jsonld", [])] if n.get("dateModified"))
    add("TR-03", "trust", "medium", "Freshness signals (visible updated dates / dateModified)",
        "pass" if fresh + dated >= 3 else "fail", f"{fresh} visible date marker(s), {dated} dateModified",
        ["content-refresh-cadence"], "Show 'Last updated' on guides and FAQs and keep dateModified current.")

    add("TR-04", "trust", "medium", "Third-party review platform presence",
        "unknown" if "review_platforms" not in research else
        ("pass" if len(research["review_platforms"]) >= 1 else "fail"),
        f"platforms: {research.get('review_platforms', 'not researched')}",
        ["review-velocity", "entity-profiles"], "Claim Trustpilot / Google Merchant / Reviews.io profiles "
        "and route post-purchase review requests there.")

    # ---------------- offsite
    feeds = research.get("merchant_feeds")
    add("OS-01", "offsite", "critical", "Product feed submitted to AI shopping surfaces",
        "unknown" if feeds is None else ("pass" if feeds else "fail"),
        f"feeds: {feeds if feeds is not None else 'not researched'}",
        ["merchant-feeds"], "Submit/verify Google Merchant Center (feeds AI Mode / AI Overviews shopping), "
        "Microsoft Merchant Center (Copilot) and the ChatGPT / Perplexity merchant programs.")

    cites = research.get("third_party_mentions")
    add("OS-02", "offsite", "high", "Brand appears on pages AI engines cite for category prompts",
        "unknown" if cites is None else ("pass" if len(cites) >= 5 else "fail"),
        f"{len(cites) if cites is not None else 'not researched'} third-party mention(s) on cited sources",
        ["digital-pr-listicles", "community-presence"], "Earn inclusion in the listicles, review sites, "
        "Reddit threads and YouTube videos that AI answers cite for your category.")

    comm = research.get("community_presence")
    add("OS-03", "offsite", "medium", "Authentic community presence (Reddit, forums, YouTube)",
        "unknown" if comm is None else ("pass" if comm else "fail"),
        f"{comm if comm is not None else 'not researched'}", ["community-presence"],
        "Answer real category questions as the brand, disclosed, where buyers already ask.")

    # ---------------- measurement
    ga = research.get("analytics")
    add("MS-01", "measurement", "high", "AI referral traffic is segmented in analytics",
        "unknown" if ga is None else ("pass" if ga.get("ai_channel") else "fail"),
        f"{ga if ga is not None else 'not researched'}", ["measurement-setup"],
        "Create an 'AI assistants' channel group (chatgpt.com, perplexity.ai, claude.ai, gemini.google.com, "
        "copilot.microsoft.com) in GA4 or your analytics.")

    base = research.get("visibility_baseline")
    add("MS-02", "measurement", "high", "Prompt-level AI visibility baseline exists",
        "pass" if base else "fail", "baseline present" if base else "no baseline in research.json",
        ["visibility-baseline"], "Run the prompt universe across ChatGPT, Perplexity, Gemini, Copilot, "
        "Claude and AI Overviews; record mentions and citations.")

    return checks


def score(checks: list[Check]) -> dict[str, Any]:
    pillars: dict[str, dict[str, float]] = {}
    for c in checks:
        if c["status"] == "unknown":
            continue
        pts = SEVERITY_POINTS[c["severity"]]
        p = pillars.setdefault(c["pillar"], {"earned": 0.0, "possible": 0.0})
        p["possible"] += pts
        if c["status"] == "pass":
            p["earned"] += pts
    pillar_scores = {k: round(100 * v["earned"] / v["possible"]) for k, v in pillars.items() if v["possible"]}
    wsum = sum(PILLAR_WEIGHTS[k] for k in pillar_scores)
    overall = round(sum(PILLAR_WEIGHTS[k] * s for k, s in pillar_scores.items()) / wsum) if wsum else 0
    return {"overall": overall, "pillars": pillar_scores}


def audit(crawl: dict, research: dict | None = None) -> dict[str, Any]:
    research = research or {}
    checks = run_checks(crawl, research)
    sc = score(checks)
    fails = [c for c in checks if c["status"] == "fail"]
    fails.sort(key=lambda c: -SEVERITY_POINTS[c["severity"]])
    return {
        "site": crawl.get("url"),
        "platform": crawl.get("platform"),
        "score": sc["overall"],
        "grade": "A" if sc["overall"] >= 85 else "B" if sc["overall"] >= 70 else "C" if sc["overall"] >= 55
                 else "D" if sc["overall"] >= 40 else "F",
        "pillar_scores": sc["pillars"],
        "counts": {s: sum(1 for c in checks if c["status"] == s) for s in ("pass", "fail", "unknown")},
        "critical_failures": [c["id"] for c in fails if c["severity"] == "critical"],
        "unknown_checks": [c["id"] for c in checks if c["status"] == "unknown"],
        "checks": checks,
    }


def render_md(a: dict) -> str:
    lines = [f"# GEO Audit — {a['site']}", "",
             f"**Score:** {a['score']}/100 (grade {a['grade']}) · platform: {a['platform']} · "
             f"pass {a['counts']['pass']} / fail {a['counts']['fail']} / unknown {a['counts']['unknown']}", "",
             "| Pillar | Score |", "|---|---|"]
    lines += [f"| {k} | {v} |" for k, v in sorted(a["pillar_scores"].items())]
    lines += ["", "## Failing checks (most severe first)", "",
              "| ID | Severity | Check | Evidence | Fix |", "|---|---|---|---|---|"]
    order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    for c in sorted([c for c in a["checks"] if c["status"] == "fail"], key=lambda c: order[c["severity"]]):
        lines.append(f"| {c['id']} | {c['severity']} | {c['title']} | {c['evidence']} | {c['fix']} |")
    unk = [c for c in a["checks"] if c["status"] == "unknown"]
    if unk:
        lines += ["", "## Not decidable from the crawl (research needed)", ""]
        lines += [f"- **{c['id']}** {c['title']} — {c['evidence']}" for c in unk]
    return "\n".join(lines) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description="Score a crawl for GEO readiness.")
    ap.add_argument("crawl", help="crawl.json from geo_crawler.py")
    ap.add_argument("--research", help="research.json with off-site facts gathered by the agent")
    ap.add_argument("--format", choices=["md", "json"], default="md")
    ap.add_argument("--out", help="Write output to this file instead of stdout")
    args = ap.parse_args()
    try:
        crawl = json.loads(Path(args.crawl).read_text(encoding="utf-8"))
        research = json.loads(Path(args.research).read_text(encoding="utf-8")) if args.research else {}
    except (OSError, json.JSONDecodeError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    if "error" in crawl:
        print(f"ERROR: crawl failed: {crawl['error']}", file=sys.stderr)
        return 2
    result = audit(crawl, research)
    text = json.dumps(result, indent=2) if args.format == "json" else render_md(result)
    if args.out:
        Path(args.out).write_text(text, encoding="utf-8")
        print(f"GEO score {result['score']}/100 ({result['grade']}); "
              f"critical failures: {result['critical_failures'] or 'none'} -> {args.out}")
    else:
        print(text)
    return 1 if result["critical_failures"] else 0


if __name__ == "__main__":
    sys.exit(main())
