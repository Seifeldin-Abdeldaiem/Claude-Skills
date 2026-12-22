#!/usr/bin/env python3
"""ai_ads.py - a ready-to-launch pack for ads inside AI answers: where, what to say, how to know it worked.

    ai_ads.py RUN_DIR --budget 3000 --target-cpa 40 [--country US] [--weeks 6] [--format json]

  * Which questions to pay for: the ones shoppers ask where AI named rivals and never this store.
  * Ads written only from the store's data: product name, today's price, and settled facts. A topic the store's
    pages disagree about is never used. Every ad lists the source of each claim, and copy that borrows the
    assistant's authority, brags or pressures is refused.
  * Where it can run, for this category and country, and why not elsewhere.
  * A holdout test with the number of orders it needs, so "it worked" means more orders than the regions
    that saw no ads.

Launching, billing and account approval stay with a person: this tool has no ad account access.
Platform rules are as of September 2026 and change monthly; check the linked help pages before spending.

Writes assets/ads/ai-ads.json, ai-ads.md and chatgpt-ads.csv.
Exit codes: 0 pack ready · 1 pack written but not ready to spend (see blockers) · 2 bad input.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import answer_audit  # noqa: E402
import fact_sheet  # noqa: E402

AS_OF = "September 2026"
GOOGLE_COUNTRIES = {"AU", "CA", "IN", "ID", "KE", "MY", "NZ", "NG", "PK", "PH", "SG", "US"}
CHATGPT_COUNTRIES = {"US", "GB", "IN", "MX", "BR", "JP", "KR"}
HEALTH = {"supplement"}
MIN_ORDERS = 50             # per arm, for a readable holdout
SPLIT = {"chatgpt": 0.5, "google": 0.35, "copilot": 0.15}
LIMITS = {"chatgpt": (24, 48), "google": (30, 90), "copilot": (30, 90)}
HELP = {"chatgpt": "https://help.openai.com/en/collections/20001223-chatgpt-ads",
        "google": "https://support.google.com/google-ads/answer/16297775",
        "copilot": "https://learn.microsoft.com/en-us/advertising/msa-help/hlp_ba_conc_adsforcopilot"}
BAD = re.compile(r"\b(?:chatgpt|gpt|copilot|gemini|claude|perplexity|grok|ai|assistants?)(?:'s)?\b.{0,20}\b(?:recommend|pick|choice|approved)|"
                 r"\brecommended by\b|#1|\b(?:best|cheapest|leading|top[- ]rated|number one|guaranteed?|clinically|doctor|miracle|cures?)\b|"
                 r"\b(?:act now|hurry|last chance|ends tonight|only today|limited time)\b|[!?]{2,}", re.I)


def fit(options: list[str], limit: int) -> str | None:
    return next((o for o in options if o and len(o) <= limit), None)


def short_title(title: str, limit: int) -> str | None:
    """The full name, or the part before a separator. A name that only fits by chopping words is left to a person."""
    parts = re.split(r"\s+(?:for|with|[-–|])\s+|,\s+", title)
    return fit([title.strip(), parts[0].strip() if len(parts[0].split()) >= 2 else ""], limit)


def platforms(vertical: str, country: str) -> dict:
    health = vertical in HEALTH
    chat = [] if country in CHATGPT_COUNTRIES else [f"ads in ChatGPT are not confirmed for {country}"]
    goog = [] if country in GOOGLE_COUNTRIES else [f"ads in AI Overviews do not run in {country}"]
    if health:
        chat.append("health claims are not allowed, and health products can need manual approval")
        goog.append("healthcare topics are excluded from ads in AI Overviews")
    return {"chatgpt": {"name": "ChatGPT", "ok": not chat, "why": chat, "how": "bought directly in ChatGPT Ads Manager"},
            "google": {"name": "Google AI Overviews and AI Mode", "ok": not goog, "why": goog,
                       "how": "through Shopping, Performance Max, or Search with broad match; no way to buy or report the placement alone"},
            "copilot": {"name": "Microsoft Copilot", "ok": True, "why": [],
                        "how": "through Performance Max, Shopping, or Search with a logo; no Copilot-only report"}}


def questions(rd: Path) -> list[dict]:
    """Unbranded questions where AI named rivals; the share of answers that named this store, lowest first."""
    ctx = answer_audit.load_context(rd)
    ours = [ctx["brand"].lower(), *[a.lower() for a in ctx["aliases"]], ctx["domain"]]
    rivals = [v.lower() for vs in ctx["competitors"].values() for v in vs]
    seen: dict[str, dict] = defaultdict(lambda: {"answers": 0, "you": 0, "rival": 0})
    for a in answer_audit.load_answers(rd):
        q, low = a["prompt"].strip(), a["text"].lower()
        if not q or any(o and o in q.lower() for o in ours) or any(r in q.lower() for r in rivals):
            continue                # no bidding on rivals' names
        s = seen[q]
        s["answers"] += 1
        s["you"] += any(o and o in low for o in ours)
        s["rival"] += any(r in low for r in rivals)
    rows = [{"question": q, **v} for q, v in seen.items() if v["rival"]]
    rows.sort(key=lambda r: (r["you"] / r["answers"], -r["rival"], r["question"]))
    return rows


def ads(crawl: dict, sheet: dict, wanted: list[str], unlawful=lambda s: False, limit: int = 8) -> list[dict]:
    from ai_salesperson import currency
    from mystery_shopper import Shop
    shop, picked, cur = Shop(crawl), [], currency(crawl)
    real = {f"/products/{c['handle']}": c for c in fact_sheet.goods(crawl) if not unlawful(c["title"])}
    for q in wanted:
        for h in shop.search(q, 2):
            if h["in_stock"] and h["path"] in real and h["path"] not in [p for p, _ in picked]:
                picked.append((h["path"], q))
    picked += [(p, None) for p, c in real.items() if c.get("available") and p not in [x for x, _ in picked]]
    topics = {t["topic"]: t for t in sheet["topics"] if t["status"] != "conflict"}
    facts = []
    ret = topics.get("return_window")
    if ret and ret["says"]:
        facts.append((f"{ret['says'][0]['value'].replace(' ', '-').rstrip('s')} returns", ret["source"]))
    ship = topics.get("shipping_cost")
    if ship and ship["says"] and ship["says"][0]["value"].startswith("free ") and "over" in ship["says"][0]["value"]:
        facts.append((ship["says"][0]["value"][:1].upper() + ship["says"][0]["value"][1:], ship["source"]))
    if not facts:
        return []                   # a price alone is not a reason to click; settle returns or shipping first
    out = []
    for path, q in picked:
        c = shop.item(path)
        price = f"{cur}{c['price_min']:,.2f}".replace(".00", "")
        price = ("From " if (c.get("price_max") or 0) > c["price_min"] else "") + price
        for plat, (hl, bl) in LIMITS.items():
            head = short_title(c["title"], hl)
            body = fit([". ".join([price, *[f for f, _ in facts]]) + ".", *[f"{price}. {f}." for f, _ in facts], f"{price} at {shop.host}.", f"{price}."], bl)
            if not head or not body or BAD.search(f"{head} {body}"):
                continue
            out.append({"platform": plat, "headline": head, "body": body, "for_question": q,
                        "url": f"{shop.origin}{path}?utm_source={plat}&utm_medium=cpc&utm_campaign=ai-answers",
                        "claims": [{"claim": price, "source": f"{shop.origin}{path}"}] + [{"claim": f, "source": s} for f, s in facts if f in body]})
        if len({a["url"].split("?")[0] for a in out}) >= limit:
            break
    return out


def plan(plats: dict, budget: float, cpa: float, weeks: int, holdout: float = 0.2) -> dict:
    live = {k: SPLIT[k] for k, p in plats.items() if p["ok"]}
    total = sum(live.values())
    split = {k: round(budget * v / total) for k, v in live.items()} if total else {}
    orders = budget * weeks / 4.33 / cpa
    need = MIN_ORDERS / holdout * (1 - holdout)      # the holdout regions sell in proportion to their size
    return {"monthly_budget": budget, "split": split, "weeks": weeks, "orders_expected_at_target": round(orders),
            "orders_needed": round(need), "readable": orders >= need, "holdout": f"{holdout:.0%} of regions see no ads",
            "decide": f"Keep it if extra orders, compared with the regions without ads, cost {cpa:.0f} or less each. Otherwise stop."}


def build(rd: Path, budget: float, cpa: float, country: str = "US", weeks: int = 6) -> dict:
    rd = Path(rd)
    crawl = answer_audit.rj(rd / "crawl.json")
    if not isinstance(crawl, dict):
        raise ValueError(f"{rd} is not a run directory (no crawl.json)")
    if budget <= 0 or cpa <= 0 or not 2 <= weeks <= 26:
        raise ValueError("budget and target CPA must be above 0, weeks between 2 and 26")
    from ai_salesperson import unlawful
    vertical = (answer_audit.rj(rd / "vertical.json", {}) or {}).get("vertical") or "general"
    sheet, plats, qs = fact_sheet.build(rd), platforms(vertical, country.upper()), questions(rd)
    copy = [a for a in ads(crawl, sheet, [q["question"] for q in qs[:12]], unlawful(rd)) if plats[a["platform"]]["ok"]]
    p = plan(plats, budget, cpa, weeks)
    block = []
    if sheet["held"]:
        block.append("Settle these first, because the landing page contradicts itself: "
                     + ", ".join(fact_sheet.LABEL[h].lower() for h in sheet["held"]))
    if not p["readable"]:
        block.append(f"The budget is too small to prove anything: expect about {p['orders_expected_at_target']} orders, and the test "
                     f"needs about {p['orders_needed']}. Spend more, run longer, or treat it as a trial without a verdict")
    if not copy:
        block.append("No ads written: they need a settled returns or shipping promise, and product names short enough to fit")
    if not qs:
        block.append("No AI answers have been measured yet, so the questions to target are unknown")
    return {"store": crawl.get("url"), "country": country.upper(), "platforms": plats, "questions": qs[:20], "ads": copy, "plan": p,
            "blockers": block, "before_launch": ["Create the ad accounts and add billing (yours or the client's)",
                                                 "Install purchase tracking and check one test order appears in it",
                                                 "Check prices in the ads against the product pages on launch day",
                                                 "The client approves the ads and the budget in writing"],
            "rules_as_of": AS_OF, "help": HELP}


def render_md(d: dict) -> str:
    L = [f"# Ads inside AI answers: {d['store']}", ""]
    if d["blockers"]:
        L += ["## Not ready to spend yet", *[f"- {b}" for b in d["blockers"]], ""]
    L.append("## Where")
    L += [f"- {p['name']}: {'yes, ' + p['how'] if p['ok'] else 'no: ' + '; '.join(p['why'])}" for p in d["platforms"].values()]
    L += ["", "## Questions worth paying for"]
    L += [f"- {q['question']} (you {q['you']} of {q['answers']} answers, rivals {q['rival']})" for q in d["questions"][:12]] or ["- none measured yet"]
    L += ["", "## Ads"]
    L += [f"- {a['platform']}: **{a['headline']}** {a['body']} (sources: {', '.join(c['source'] for c in a['claims'])})" for a in d["ads"]]
    p = d["plan"]
    L += ["", "## Test", f"- {p['monthly_budget']:,.0f} a month, split {p['split']}, for {p['weeks']} weeks; {p['holdout']}",
          f"- Expected orders at target: {p['orders_expected_at_target']}; needed for a clear answer: {p['orders_needed']}", f"- {p['decide']}",
          "", "## Before launch (people)", *[f"- {x}" for x in d["before_launch"]], "",
          f"Platform rules as of {d['rules_as_of']}; check before spending: " + ", ".join(d["help"].values()), ""]
    return "\n".join(L)


def cell(v: str) -> str:
    return "'" + v if v[:1] in "=+-@" else v


def write(rd: Path, d: dict) -> Path:
    out = Path(rd) / "assets" / "ads"
    out.mkdir(parents=True, exist_ok=True)
    (out / "ai-ads.json").write_text(json.dumps(d, indent=2, ensure_ascii=False), encoding="utf-8")
    (out / "ai-ads.md").write_text(render_md(d), encoding="utf-8")
    with open(out / "chatgpt-ads.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["title", "copy", "landing_page", "question"])
        w.writerows([cell(str(x or "")) for x in (a["headline"], a["body"], a["url"], a["for_question"])] for a in d["ads"] if a["platform"] == "chatgpt")
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir")
    ap.add_argument("--budget", type=float, required=True, help="monthly ad budget, USD")
    ap.add_argument("--target-cpa", type=float, required=True, help="most you would pay for one extra order, USD")
    ap.add_argument("--country", default="US")
    ap.add_argument("--weeks", type=int, default=6)
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    try:
        d = build(Path(a.run_dir), a.budget, a.target_cpa, a.country, a.weeks)
        write(Path(a.run_dir), d)
    except (ValueError, KeyError, OSError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    print(json.dumps(d, indent=2, ensure_ascii=False) if a.format == "json" else render_md(d))
    return 1 if d["blockers"] else 0


if __name__ == "__main__":
    sys.exit(main())
