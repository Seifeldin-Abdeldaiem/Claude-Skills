#!/usr/bin/env python3
"""
ai_revenue.py — the AI revenue funnel: how much money AI visibility makes.

Like an email platform's "attributed revenue", but for AI answer engines
(ChatGPT, Perplexity, Gemini, Copilot, Claude, Meta AI, Grok ...). It follows
shoppers from being named in an AI answer to paying, and reports every step:

    AI visibility      share of tracked prompts where AI names the brand (visibility_tracker runs)
 -> AI visits          sessions referred by an AI engine
 -> Product views      sessions / events that viewed a product (view_item)
 -> Add to cart        add_to_cart
 -> Checkout           begin_checkout
 -> Orders             purchases
 -> Revenue            purchase revenue

and the same funnel for the whole site, so AI shoppers can be compared with
everyone else. Revenue is split by engine, by week and by landing page, and
three wider layers are reported beside the last-click number, each labelled:
self-reported ("how did you hear about us" = an AI assistant, from an orders
export), assisted (an AI touch earlier in the path), and an estimate of
"dark" AI traffic that arrives without a referrer. With --cost it gives ROAS.

Input 1 — analytics export (GA4 Explore free-form, or Shopify / any tool), one
row per date x source (x landing page). Required: date, source, sessions.
Funnel columns, each optional (missing steps are shown as "not tracked"):
    engaged_sessions, view_item, add_to_cart, begin_checkout, purchases, revenue
Also accepted: conversions (= purchases), medium, landing_page, utm_source,
referrer, path ("src > src > src", for assisted revenue).

Input 2 (optional, --orders) — orders export: order_id, date, total, and any of
source / referring_site / landing_site / utm_source, hdyhau (survey answer).

Input 3 (optional, --visibility) — visibility.json files from visibility_tracker.py,
one per measurement (baseline, re-measure ...).

Usage:
    python3 ai_revenue.py analytics.csv
    python3 ai_revenue.py analytics.csv --orders orders.csv --visibility vis-w1.json vis-w4.json \\
        --start 2027-01-04 --end 2027-01-31 --cost 3000 --currency USD --format json --out ai_revenue.json
    python3 ai_revenue.py --template           # print an empty analytics CSV with every column

Stdlib only. Exit codes: 0 report produced, 2 bad input.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ai_attribution import DEEP_RX, HDYHAU_RX, engine_of, num, parse_date, week_key  # noqa: E402

STEPS = [("sessions", "AI visits"), ("view_item", "Viewed a product"),
         ("add_to_cart", "Added to cart"), ("begin_checkout", "Started checkout"), ("purchases", "Orders")]
ENGINE_NAMES = {"chatgpt": "ChatGPT", "perplexity": "Perplexity", "claude": "Claude", "gemini": "Gemini",
                "copilot": "Copilot", "meta-ai": "Meta AI", "grok": "Grok", "deepseek": "DeepSeek",
                "you": "You.com", "mistral": "Mistral", "ai-unspecified": "AI (unspecified)"}
TEMPLATE_COLS = ["date", "source", "medium", "landing_page", "sessions", "engaged_sessions", "view_item",
                 "add_to_cart", "begin_checkout", "purchases", "revenue", "path"]


def read_csv(p: str) -> list[dict]:
    with open(p, newline="", encoding="utf-8-sig") as f:
        return [{(k or "").strip().lower(): (v or "").strip() for k, v in r.items()} for r in csv.DictReader(f)]


def blank() -> dict:
    return {k: 0.0 for k, _ in STEPS} | {"revenue": 0.0, "engaged_sessions": 0.0}


def rnd(d: dict) -> dict:
    return {k: (round(v, 2) if isinstance(v, float) else v) for k, v in d.items()}


def rate(a: float, b: float) -> float | None:
    return round(a / b, 4) if b else None


def in_window(d: date | None, start: date | None, end: date | None) -> bool:
    return d is not None and (start is None or d >= start) and (end is None or d <= end)


def funnel(rows, start, end):
    site, ai = blank(), blank()
    engines = defaultdict(blank)
    weekly = defaultdict(blank)
    pages = defaultdict(blank)
    present = set()
    assisted = {"orders": 0.0, "revenue": 0.0}
    has_path = False
    deep_direct = defaultdict(float)
    for r in rows:
        d = parse_date(r.get("date", ""))
        vals = {k: num(r.get(k)) for k, _ in STEPS} | {"engaged_sessions": num(r.get("engaged_sessions"))}
        if not r.get("purchases") and r.get("conversions"):
            vals["purchases"] = num(r["conversions"])
        vals["revenue"] = num(r.get("revenue"))
        for k in list(vals):
            if r.get(k) or (k == "purchases" and r.get("conversions")):
                present.add(k)
        eng = engine_of(r.get("source", ""), r.get("utm_source", ""), r.get("referrer", ""))
        src = (r.get("source") or "").lower()
        if d and not eng and src in ("(direct)", "direct", "") and DEEP_RX.search(r.get("landing_page", "")):
            deep_direct[d] += vals["sessions"]
        if not in_window(d, start, end):
            continue
        for k, v in vals.items():
            site[k] += v
        if eng:
            for k, v in vals.items():
                ai[k] += v
                engines[eng][k] += v
                weekly[week_key(d)][k] += v
                pages[r.get("landing_page") or "(not set)"][k] += v
        if "path" in r:
            has_path = True
            touches = [t.strip() for t in (r.get("path") or "").split(">") if t.strip()]
            if len(touches) > 1 and any(engine_of(t) for t in touches[:-1]) and not engine_of(touches[-1]):
                assisted["orders"] += vals["purchases"]
                assisted["revenue"] += vals["revenue"]
    return site, ai, engines, weekly, pages, present, (assisted if has_path else None), deep_direct


def dark_estimate(deep_direct: dict, start: date | None, end: date | None, rpv: float | None):
    if not start or not deep_direct:
        return None
    pre = [v for d, v in deep_direct.items() if d < start]
    post_days = [d for d in deep_direct if in_window(d, start, end)]
    pre_days = [d for d in deep_direct if d < start]
    if len(pre_days) < 7 or not post_days:
        return None
    base = sum(pre) / len(set(pre_days))
    post = sum(deep_direct[d] for d in post_days) / len(set(post_days))
    extra = max(0.0, post - base) * len(set(post_days))
    return {"extra_sessions": round(extra, 1), "baseline_daily": round(base, 1), "period_daily": round(post, 1),
            "est_revenue": round(extra * rpv, 2) if rpv else None,
            "note": "Estimate only: rise in direct visits to deep pages versus before the period, valued at the "
                    "AI revenue per visit. Email, offline and seasonality are not excluded, so treat it as an upper bound."}


def orders_layer(path: str | None, start, end):
    if not path:
        return None
    rows = read_csv(path)
    out = {"orders": 0, "revenue": 0.0, "referred_orders": 0, "referred_revenue": 0.0,
           "survey_answers": 0, "by_engine": defaultdict(lambda: {"orders": 0, "revenue": 0.0})}
    for r in rows:
        d = parse_date(r.get("date", "") or r.get("created_at", ""))
        if not in_window(d, start, end):
            continue
        total = num(r.get("total") or r.get("total_price") or r.get("revenue"))
        out["orders"] += 1
        out["revenue"] += total
        if engine_of(r.get("source", ""), r.get("referring_site", ""), r.get("landing_site", ""), r.get("utm_source", "")):
            out["referred_orders"] += 1
            out["referred_revenue"] += total
        ans = r.get("hdyhau") or r.get("how_did_you_hear") or ""
        if ans:
            out["survey_answers"] += 1
        if HDYHAU_RX.search(ans):
            e = engine_of(ans) or "ai-unspecified"
            out["by_engine"][e]["orders"] += 1
            out["by_engine"][e]["revenue"] += total
    sr_orders = sum(v["orders"] for v in out["by_engine"].values())
    sr_rev = sum(v["revenue"] for v in out["by_engine"].values())
    return {"orders_in_export": out["orders"], "survey_answers": out["survey_answers"],
            "self_reported_orders": sr_orders, "self_reported_revenue": round(sr_rev, 2),
            "self_reported_share": rate(sr_orders, out["survey_answers"]),
            "by_engine": [{"engine": ENGINE_NAMES.get(k, k), "orders": v["orders"], "revenue": round(v["revenue"], 2)}
                          for k, v in sorted(out["by_engine"].items(), key=lambda kv: -kv[1]["revenue"])],
            "note": "Shoppers who said an AI assistant sent them. Many of these orders show as direct or search in analytics."}


def visibility_points(paths: list[str]):
    pts = []
    for p in paths or []:
        v = json.loads(Path(p).read_text(encoding="utf-8"))
        ds = sorted(d for d in (parse_date(x) for x in v.get("run_dates", [])) if d)
        o = v.get("overall", {})
        pts.append({"date": ds[-1].isoformat() if ds else None, "week": week_key(ds[-1]) if ds else None,
                    "mention_rate": o.get("mention_rate"), "citation_rate": o.get("citation_rate"),
                    "share_of_voice": o.get("share_of_voice"), "visibility_score": o.get("visibility_score"),
                    "prompts": v.get("prompts_tracked")})
    return sorted(pts, key=lambda x: x["date"] or "")


def build(a) -> dict:
    rows = read_csv(a.analytics)
    if not rows or "sessions" not in rows[0] or "date" not in rows[0] or "source" not in rows[0]:
        raise ValueError("analytics CSV needs at least date, source and sessions columns")
    dates = [d for d in (parse_date(r.get("date", "")) for r in rows) if d]
    if not dates:
        raise ValueError("no readable dates in the analytics CSV")
    end = parse_date(a.end) if a.end else max(dates)
    start = parse_date(a.start) if a.start else max(min(dates), end - timedelta(days=27))
    site, ai, engines, weekly, pages, present, assisted, deep = funnel(rows, start, end)
    span = (end - start).days + 1
    pstart, pend = start - timedelta(days=span), start - timedelta(days=1)
    _, prev, *_ = funnel(rows, pstart, pend)
    has_prev = any(in_window(d, pstart, pend) for d in dates)

    rpv = rate(ai["revenue"], ai["sessions"])
    steps = []
    for i, (k, label) in enumerate(STEPS):
        tracked = k in present
        steps.append({"key": k, "label": label if k != "sessions" else "AI visits", "tracked": tracked,
                      "ai": round(ai[k], 1) if tracked else None, "site": round(site[k], 1) if tracked else None,
                      "ai_rate_from_visits": rate(ai[k], ai["sessions"]) if tracked else None,
                      "site_rate_from_visits": rate(site[k], site["sessions"]) if tracked else None})
    tracked_steps = [s for s in steps if s["tracked"]]
    for prev_s, s in zip(tracked_steps, tracked_steps[1:]):
        s["ai_step_rate"] = rate(s["ai"], prev_s["ai"])
        s["site_step_rate"] = rate(s["site"], prev_s["site"])

    def change(cur, old):
        return round((cur - old) / old, 4) if has_prev and old else None

    vis = visibility_points(a.visibility)
    wk = []
    for w, v in sorted(weekly.items()):
        point = next((p for p in vis if p["week"] == w), None)
        wk.append({"week": w, "sessions": round(v["sessions"], 1), "orders": round(v["purchases"], 1),
                   "revenue": round(v["revenue"], 2), "visibility_score": point["visibility_score"] if point else None})
    eng = [{"engine": ENGINE_NAMES.get(k, k), "sessions": round(v["sessions"], 1), "orders": round(v["purchases"], 1),
            "revenue": round(v["revenue"], 2), "conversion": rate(v["purchases"], v["sessions"]),
            "revenue_per_visit": rate(v["revenue"], v["sessions"]),
            "share_of_ai_revenue": rate(v["revenue"], ai["revenue"])}
           for k, v in sorted(engines.items(), key=lambda kv: -kv[1]["revenue"])]
    pg = [{"page": k, "sessions": round(v["sessions"], 1), "orders": round(v["purchases"], 1), "revenue": round(v["revenue"], 2)}
          for k, v in sorted(pages.items(), key=lambda kv: -kv[1]["revenue"])[:12]]
    orders = orders_layer(a.orders, start, end)
    dark = dark_estimate(deep, start, end, rpv)
    head = {"ai_revenue": round(ai["revenue"], 2), "ai_orders": round(ai["purchases"], 1),
            "ai_visits": round(ai["sessions"], 1), "conversion": rate(ai["purchases"], ai["sessions"]),
            "site_conversion": rate(site["purchases"], site["sessions"]),
            "aov": rate(ai["revenue"], ai["purchases"]), "site_aov": rate(site["revenue"], site["purchases"]),
            "revenue_per_visit": rpv,
            "engagement": rate(ai["engaged_sessions"], ai["sessions"]) if "engaged_sessions" in present else None,
            "site_engagement": rate(site["engaged_sessions"], site["sessions"]) if "engaged_sessions" in present else None,
            "share_of_revenue": rate(ai["revenue"], site["revenue"]),
            "share_of_visits": rate(ai["sessions"], site["sessions"]),
            "revenue_change": change(ai["revenue"], prev["revenue"]), "visits_change": change(ai["sessions"], prev["sessions"]),
            "orders_change": change(ai["purchases"], prev["purchases"])}
    influenced = head["ai_revenue"] + (assisted["revenue"] if assisted else 0) + \
        (orders["self_reported_revenue"] if orders else 0)
    out = {
        "kind": "geo-ai-revenue", "version": 1, "currency": a.currency, "sample": bool(a.sample),
        "period": {"start": start.isoformat(), "end": end.isoformat(), "days": span,
                   "previous": {"start": pstart.isoformat(), "end": pend.isoformat()} if has_prev else None},
        "headline": head, "funnel": steps, "visibility": vis, "engines": eng, "weekly": wk, "landing_pages": pg,
        "layers": {
            "attributed": {"revenue": head["ai_revenue"], "orders": head["ai_orders"],
                           "note": "Last click from an AI engine: the visit that bought came from ChatGPT, Perplexity and so on."},
            "assisted": rnd(assisted) | {"note": "An AI engine sent the shopper earlier; another channel got the last click."} if assisted else None,
            "self_reported": orders,
            "dark_estimate": dark,
            "influenced_upper_bound": round(influenced, 2),
        },
        "roi": ({"cost": a.cost, "attributed_roas": round(head["ai_revenue"] / a.cost, 2),
                 "influenced_roas": round(influenced / a.cost, 2)} if a.cost else None),
        "not_tracked": [lbl for k, lbl in STEPS if k not in present] + ([] if "revenue" in present else ["Revenue"]),
    }
    return out


def render_md(r: dict) -> str:
    h, c = r["headline"], r["currency"]
    money = lambda x: "—" if x is None else f"{c} {x:,.2f}"
    pct = lambda x: "—" if x is None else f"{x:.1%}"
    lines = [f"# AI revenue — {r['period']['start']} to {r['period']['end']}", "",
             f"**{money(h['ai_revenue'])}** from {h['ai_orders']:.0f} orders and {h['ai_visits']:.0f} AI visits "
             f"({pct(h['share_of_revenue'])} of revenue). Conversion {pct(h['conversion'])} vs site {pct(h['site_conversion'])}; "
             f"revenue per AI visit {money(h['revenue_per_visit'])}.", "", "## Funnel", "",
             "| Step | AI shoppers | Rate | Whole site | Rate |", "|---|---|---|---|---|"]
    for s in r["funnel"]:
        if s["tracked"]:
            lines.append(f"| {s['label']} | {s['ai']:,.0f} | {pct(s.get('ai_step_rate'))} | {s['site']:,.0f} | {pct(s.get('site_step_rate'))} |")
        else:
            lines.append(f"| {s['label']} | not tracked | | | |")
    lines += ["", "## By engine", "", "| Engine | Visits | Orders | Revenue | Conversion |", "|---|---|---|---|---|"]
    lines += [f"| {e['engine']} | {e['sessions']:,.0f} | {e['orders']:,.0f} | {money(e['revenue'])} | {pct(e['conversion'])} |" for e in r["engines"]]
    L = r["layers"]
    lines += ["", "## Beyond the last click", "",
              f"- Attributed (last click from AI): {money(L['attributed']['revenue'])}",
              f"- Assisted: {money(L['assisted']['revenue']) if L['assisted'] else 'needs a path column'}",
              f"- Self-reported: {money(L['self_reported']['self_reported_revenue']) if L['self_reported'] else 'needs --orders with a survey column'}",
              f"- Dark-AI estimate: {money(L['dark_estimate']['est_revenue']) if L['dark_estimate'] else 'needs data from before the period'}",
              f"- AI-influenced, upper bound: {money(L['influenced_upper_bound'])}"]
    if r["roi"]:
        lines.append(f"- ROAS: {r['roi']['attributed_roas']}x attributed, {r['roi']['influenced_roas']}x influenced on {money(r['roi']['cost'])}")
    return "\n".join(lines) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("analytics", nargs="?", help="Analytics export CSV (date, source, sessions, funnel columns)")
    ap.add_argument("--orders", help="Orders export CSV with survey answers (optional)")
    ap.add_argument("--visibility", nargs="*", default=[], help="visibility.json files from visibility_tracker.py")
    ap.add_argument("--start", help="Period start YYYY-MM-DD (default: last 28 days of data)")
    ap.add_argument("--end", help="Period end YYYY-MM-DD (default: last date in the data)")
    ap.add_argument("--cost", type=float, help="GEO spend for the period, for ROAS")
    ap.add_argument("--currency", default="USD")
    ap.add_argument("--sample", action="store_true", help="Mark the report as sample data")
    ap.add_argument("--template", action="store_true", help="Print an empty analytics CSV and exit")
    ap.add_argument("--format", choices=["md", "json"], default="md")
    ap.add_argument("--out")
    a = ap.parse_args()
    if a.template:
        print(",".join(TEMPLATE_COLS))
        return 0
    if not a.analytics:
        ap.error("analytics CSV required (or --template)")
    try:
        r = build(a)
    except (OSError, ValueError, json.JSONDecodeError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    text = json.dumps(r, indent=2) if a.format == "json" else render_md(r)
    if a.out:
        Path(a.out).write_text(text, encoding="utf-8")
        print(f"written: {a.out}")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
