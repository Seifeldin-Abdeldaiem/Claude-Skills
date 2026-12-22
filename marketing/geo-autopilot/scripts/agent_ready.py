#!/usr/bin/env python3
"""agent_ready.py - can an AI agent shop this store on someone's behalf?

    agent_ready.py RUN_DIR [--format json]

Personal AI agents (ChatGPT agent mode, Perplexity's Comet, Gemini and Claude in the browser,
shopping assistants) browse a store, compare, pick a variant and get the shopper to checkout.
They fail on stores that hide prices behind scripts, block them with CAPTCHAs or bot walls, use
unlabelled controls, or keep shipping and return terms out of reach. This audit scores the store
on those points from the Click-1 crawl (plus server-log analytics and the AI feed check when the
run has them) and lists the fixes.

Checks (each pass / fail / unknown, with evidence and the fix):
  AG-01 user-triggered AI fetchers may load pages (robots.txt)       critical
  AG-02 no CAPTCHA or challenge page on product pages                 high
  AG-03 price and availability readable without running scripts       high
  AG-04 add to cart is a real form or a labelled button               high
  AG-05 AI agents are not blocked by the CDN/WAF (server logs)        high
  AG-06 structured price matches the visible default price            medium
  AG-07 variant pickers are labelled                                  medium
  AG-08 each variant can be identified (SKU per variant in data)      medium
  AG-09 shipping and returns are machine-readable                     medium
  AG-10 product identifiers in structured data (GTIN/MPN/SKU)         medium
  AG-11 product data is offered to AI shopping channels (feed)        low
  AG-12 pages are light enough for agents' time budgets               low

Writes RUN_DIR/measurement/agent_ready.json and .md.
Exit codes: 0 no critical failure · 1 a critical check failed · 2 not a run directory.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fact_sheet  # noqa: E402
import geo_auditor  # noqa: E402

# Fetchers that act for a person in real time (they load the page the shopper asked about).
USER_AGENTS = ["ChatGPT-User", "Claude-User", "Perplexity-User", "MistralAI-User", "Google-Agent", "Amzn-User"]
WEIGHT = {"critical": 4, "high": 3, "medium": 2, "low": 1}


def rj(p: Path, default=None):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def robots_allows(groups: list[dict], token: str, path: str) -> bool:
    specific = [g for g in groups if any(a.lower() == token.lower() for a in g["agents"])]
    chosen = specific or [g for g in groups if "*" in g["agents"]]
    best = (-1, True)
    for g in chosen:
        for kind, rule in g["rules"]:
            r = rule.rstrip("$").replace("*", "")
            if r and path.startswith(r) and (len(rule) > best[0] or (len(rule) == best[0] and kind == "allow")):
                best = (len(rule), kind == "allow")
    return best[1]


def offers(node: dict) -> list[dict]:
    o = node.get("offers")
    if isinstance(o, dict) and o.get("@type") == "AggregateOffer":
        o = o.get("offers") or [o]
    return o if isinstance(o, list) else [o] if isinstance(o, dict) else []


def check(cid, title, sev, status, evidence, fix=""):
    return {"id": cid, "title": title, "severity": sev, "status": status, "evidence": evidence, "fix": fix}


def audit(rd: Path) -> dict:
    crawl = rj(rd / "crawl.json")
    if not isinstance(crawl, dict):
        raise ValueError(f"{rd} is not a run directory (no crawl.json)")
    pages = crawl.get("pages", [])
    prods = [p for p in pages if p.get("type") == "product"]
    agent = [p.get("agent") or {} for p in prods]
    out = []

    body = (crawl.get("robots_txt") or {}).get("body", "") if isinstance(crawl.get("robots_txt"), dict) else ""
    groups = geo_auditor.parse_robots(body or "")
    path = next((re.sub(r"^https?://[^/]+", "", p["url"]) for p in prods), "/products/x")
    blocked = [u for u in USER_AGENTS if not robots_allows(groups, u, path)]
    out.append(check("AG-01", "AI agents acting for shoppers may load product pages", "critical",
                     "fail" if blocked else "pass",
                     f"robots.txt blocks {', '.join(blocked)} on {path}" if blocked else "not blocked in robots.txt",
                     "Allow ChatGPT-User, Claude-User, Perplexity-User, MistralAI-User, Google-Agent and Amzn-User; "
                     "they fetch a page only when a person asks about it."))

    cap = sorted({a["captcha"] for a in agent if a.get("captcha")})
    out.append(check("AG-02", "No CAPTCHA or challenge on product pages", "high",
                     "fail" if cap else ("pass" if agent else "unknown"),
                     f"{', '.join(cap)} found on product pages" if cap else f"{len(agent)} product pages checked",
                     "Show challenges only at checkout or on abuse signals, and let verified AI agents through "
                     "(Cloudflare verified bots / signed agents, Shopify bot protection allow-list)."))

    no_price = [p["url"] for p in prods if not (p.get("agent") or {}).get("price_in_html", p.get("has_price_text"))]
    no_offer = [p["url"] for p in prods if not any(offers(n) for n in p.get("jsonld", []) if isinstance(n, dict))]
    out.append(check("AG-03", "Price and availability readable without running scripts", "high",
                     "fail" if (no_price or len(no_offer) == len(prods)) and prods else ("pass" if prods else "unknown"),
                     (f"{len(no_price)} product pages show no price in the HTML; " if no_price else "") +
                     f"{len(prods) - len(no_offer)}/{len(prods)} carry an Offer with price and availability",
                     "Render the price and stock state in the page HTML and in Product/Offer JSON-LD (the schema "
                     "snippets in this run do this)."))

    no_cart = [p["url"] for p in prods if not ((p.get("agent") or {}).get("cart_forms") or (p.get("agent") or {}).get("buy_buttons"))]
    out.append(check("AG-04", "Add to cart is a real form or a labelled button", "high",
                     "fail" if no_cart and prods and len(no_cart) == len(prods) else
                     ("pass" if prods and not no_cart else ("fail" if no_cart else "unknown")),
                     f"{len(prods) - len(no_cart)}/{len(prods)} product pages have a cart form or an 'Add to cart' button",
                     "Use a standard <form action=\"/cart/add\"> with a <button> whose text says 'Add to cart'; avoid "
                     "click handlers on unlabelled divs."))

    aa = rj(rd / "measurement" / "agent_analytics.json", {}) or {}
    errs = [e for e in aa.get("errors_to_bots", []) if e.get("category") in ("user", "search")
            and str(e.get("cause", "")).lower() in ("waf", "403", "429", "challenge")]
    out.append(check("AG-05", "AI agents are not blocked by the CDN or firewall", "high",
                     "unknown" if not aa else ("fail" if errs else "pass"),
                     "no server logs connected" if not aa else
                     (f"{len(errs)} kinds of block served to AI agents" if errs else "no blocks to AI agents in the logs"),
                     "Allow verified AI agents in the bot rules (by published IP ranges or signed-agent verification)."))

    cat = {c["handle"]: c for c in crawl.get("catalog", []) if c.get("handle")}
    mism = []
    for p in prods:
        h = p["url"].rstrip("/").split("/")[-1]
        c = cat.get(h)
        prices = [float(o.get("price")) for n in p.get("jsonld", []) if isinstance(n, dict) for o in offers(n)
                  if re.fullmatch(r"\d+(\.\d+)?", str(o.get("price", "")))]
        if c and prices and c.get("variants"):
            vp = {round(float(v.get("price") or 0), 2) for v in c["variants"]}
            if not any(round(x, 2) in vp for x in prices):
                mism.append(h)
    out.append(check("AG-06", "Structured price matches a real variant price", "medium",
                     "fail" if mism else ("pass" if prods else "unknown"),
                     f"mismatched on {', '.join(mism[:5])}" if mism else "structured prices match the catalogue",
                     "Output the selected variant's price in the Offer (the run's Product snippet does)."))

    sel = sum(a.get("selects", 0) for a in agent)
    lab = sum(a.get("labelled_selects", 0) for a in agent)
    out.append(check("AG-07", "Variant pickers are labelled", "medium",
                     "unknown" if not sel else ("pass" if lab >= sel else "fail"),
                     f"{lab}/{sel} selects have a label" if sel else "no select controls found",
                     "Give every size/colour picker a <label> or aria-label so agents know what they choose."))

    multi = [c for c in cat.values() if len(c.get("variants") or []) > 1]
    skus = [c for c in multi if all(v.get("sku") for v in c["variants"])]
    out.append(check("AG-08", "Each variant can be told apart (SKU per variant)", "medium",
                     "unknown" if not multi else ("pass" if len(skus) == len(multi) else "fail"),
                     f"{len(skus)}/{len(multi)} multi-variant products have a SKU on every variant",
                     "Give every variant its own SKU (and GTIN where one exists)."))

    types = {t for p in pages for t in (p.get("jsonld_types") or [])}
    ship_ret = {"OfferShippingDetails", "MerchantReturnPolicy"} & types
    pol = {p.get("type") for p in pages} & {"policy"}
    out.append(check("AG-09", "Shipping and returns are machine-readable", "medium",
                     "pass" if len(ship_ret) == 2 else "fail",
                     f"structured: {', '.join(sorted(ship_ret)) or 'none'}; policy pages found: {'yes' if pol else 'no'}",
                     "Add OfferShippingDetails and MerchantReturnPolicy (this run's Organization/Product schema covers "
                     "them once the return and shipping facts are confirmed)."))

    ids = [p for p in prods for n in p.get("jsonld", []) if isinstance(n, dict) and n.get("@type") == "Product"
           and (n.get("gtin") or n.get("gtin13") or n.get("gtin12") or n.get("mpn") or n.get("sku"))]
    out.append(check("AG-10", "Products carry identifiers in structured data", "medium",
                     "pass" if prods and len(ids) >= len(prods) else ("fail" if prods else "unknown"),
                     f"{len(ids)}/{len(prods)} product pages carry a GTIN, MPN or SKU",
                     "Include sku and gtin/mpn in Product JSON-LD so agents can match products across stores."))

    feed = rj(rd / "assets" / "feeds" / "ai_feeds_readiness.json", {}) or {}
    rows = (feed.get("feed") or {}).get("rows") if isinstance(feed.get("feed"), dict) else feed.get("rows")
    llms = bool((crawl.get("llms_txt") or {}).get("ok") or (crawl.get("llms_txt") or {}).get("status") == 200) \
        if isinstance(crawl.get("llms_txt"), dict) else False
    out.append(check("AG-11", "Product data is offered to AI shopping channels", "low",
                     "pass" if (rows or (rd / "assets" / "feeds" / "openai_product_feed.jsonl").exists()) else "fail",
                     f"AI product feed {'prepared' if (rd / 'assets' / 'feeds' / 'openai_product_feed.jsonl').exists() else 'missing'}; "
                     f"llms.txt {'present' if llms else 'missing'}",
                     "Submit the prepared product feed to ChatGPT shopping and Merchant Center; host llms.txt."))

    heavy = [p["url"] for p in prods if (p.get("script_ratio") or 0) > 0.6]
    out.append(check("AG-12", "Pages are light enough for agents' time budgets", "low",
                     "fail" if heavy else ("pass" if prods else "unknown"),
                     f"{len(heavy)} product pages are mostly script" if heavy else "product pages are mostly content",
                     "Defer non-essential scripts so the product facts arrive first."))

    sheet = fact_sheet.build(rd)
    held = [t["label"].lower() for t in sheet["topics"] if t["status"] == "conflict"]
    out.append(check("AG-13", "The store gives one answer to each buying question", "high",
                     "fail" if held else "pass" if sheet["topics"] else "unknown",
                     "pages disagree on: " + ", ".join(held) if held else "no conflicts found in the promises we can read",
                     "Choose one answer for each and use it on every page; see measurement/fact_sheet.md."))

    decided = [c for c in out if c["status"] != "unknown"]
    total = sum(WEIGHT[c["severity"]] for c in decided) or 1
    score = round(100 * sum(WEIGHT[c["severity"]] for c in decided if c["status"] == "pass") / total)
    fails = sorted([c for c in out if c["status"] == "fail"], key=lambda c: -WEIGHT[c["severity"]])
    return {"store": crawl.get("host"), "score": score, "checks": out, "fixes": fails,
            "critical_fail": any(c["severity"] == "critical" for c in fails),
            "note": "Personal AI agents act for one shopper in real time; they need what a fast, careful human "
                    "needs: visible prices, labelled controls, no walls, clear terms."}


def render_md(r: dict) -> str:
    L = [f"# Ready for AI shopping agents — {r['store']}", "", f"Score **{r['score']}/100** (unknown checks excluded).",
         "", "| Check | Severity | Status | Evidence |", "|---|---|---|---|"]
    L += [f"| {c['id']} {c['title']} | {c['severity']} | {c['status']} | {c['evidence']} |" for c in r["checks"]]
    if r["fixes"]:
        L += ["", "## Fixes", ""] + [f"- **{c['id']}** {c['fix']}" for c in r["fixes"]]
    return "\n".join(L) + "\n"


def write(rd: Path, r: dict) -> None:
    m = rd / "measurement"
    m.mkdir(parents=True, exist_ok=True)
    (m / "agent_ready.json").write_text(json.dumps(r, indent=2) + "\n", encoding="utf-8")
    (m / "agent_ready.md").write_text(render_md(r), encoding="utf-8")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Score how well AI agents can shop the store for someone.")
    ap.add_argument("run_dir")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    try:
        r = audit(Path(a.run_dir))
    except ValueError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    write(Path(a.run_dir), r)
    print(json.dumps(r, indent=2) if a.format == "json" else render_md(r))
    return 1 if r["critical_fail"] else 0


if __name__ == "__main__":
    sys.exit(main())
