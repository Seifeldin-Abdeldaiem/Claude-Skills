#!/usr/bin/env python3
"""
ai_attribution.py — Attribute sessions, orders and revenue to AI answer engines.

AI visibility only matters if it moves revenue. Most AI-driven demand is
under-reported (copied links, app traffic without referrers, "I asked
ChatGPT" shoppers who later type the URL), so this model reports four
layers, from hard evidence to clearly labelled estimates:

  1. Direct AI referrals   sessions whose source/referrer/utm_source is an AI engine
                           (chatgpt.com, perplexity.ai, claude.ai, gemini.google.com,
                           copilot.microsoft.com, meta.ai, grok.com, deepseek, you.com ...)
  2. Self-reported         post-purchase "how did you hear about us" answers that
                           name an AI assistant (column `hdyhau`, optional)
  3. Assisted              conversions whose path contains an AI touch before the last
                           touch (column `path`, "src > src > src", optional)
  4. Dark-AI estimate      uplift in direct sessions landing on deep product/guide URLs
                           above their pre-period baseline — an ESTIMATE, labelled so

Plus lagged correlation between weekly AI visibility (visibility_tracker runs)
and AI-referred sessions, to show whether visibility gains lead traffic.

Input: analytics export CSV with columns
    date, source, medium, landing_page, sessions, conversions, revenue
  optional: utm_source, referrer, hdyhau, path

Stdlib only. Markdown or JSON.

Usage:
    python3 ai_attribution.py analytics.csv
    python3 ai_attribution.py analytics.csv --visibility-history vis-w1.json vis-w2.json vis-w3.json vis-w4.json
    python3 ai_attribution.py analytics.csv --baseline-end 2026-11-30 --format json --out attribution.json
    python3 ai_attribution.py --ga4-regex   # print the GA4 custom channel-group regex

Exit codes: 0 report produced, 2 bad input.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import re
import sys
from collections import defaultdict
from datetime import date, datetime
from pathlib import Path
from typing import Any

AI_SOURCES = {
    "chatgpt": r"chatgpt\.com|chat\.openai\.com|openai",
    "perplexity": r"perplexity",
    "claude": r"claude\.ai|anthropic",
    "gemini": r"gemini\.google|bard\.google",
    "copilot": r"copilot\.microsoft|copilot\.cloud\.microsoft|edgeservices\.bing",
    "meta-ai": r"meta\.ai",
    "grok": r"grok\.com|(^|\W)x\.ai",
    "deepseek": r"deepseek",
    "you": r"(^|\W)you\.com",
    "mistral": r"chat\.mistral",
}
AI_RX = {k: re.compile(v, re.I) for k, v in AI_SOURCES.items()}
HDYHAU_RX = re.compile(r"chat ?gpt|openai|perplexity|claude|gemini|copilot|\bai\b|a\.i\.|assistant|grok", re.I)
DEEP_RX = re.compile(r"/(products?|collections?|blogs?|guides?|pages)/", re.I)


def ga4_regex() -> str:
    return "|".join(v for v in AI_SOURCES.values())


def engine_of(*fields: str) -> str | None:
    blob = " ".join(f or "" for f in fields)
    for k, rx in AI_RX.items():
        if rx.search(blob):
            return k
    return None


def num(v: Any) -> float:
    try:
        return float(str(v).replace(",", "").replace("$", "") or 0)
    except ValueError:
        return 0.0


def parse_date(s: str) -> date | None:
    for fmt in ("%Y-%m-%d", "%Y%m%d", "%m/%d/%Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(s.strip(), fmt).date()
        except (ValueError, AttributeError):
            continue
    return None


def week_key(d: date) -> str:
    y, w, _ = d.isocalendar()
    return f"{y}-W{w:02d}"


def pearson(x: list[float], y: list[float]) -> float | None:
    n = len(x)
    if n < 3:
        return None
    mx, my = sum(x) / n, sum(y) / n
    sx = math.sqrt(sum((a - mx) ** 2 for a in x))
    sy = math.sqrt(sum((b - my) ** 2 for b in y))
    if sx == 0 or sy == 0:
        return None
    return round(sum((a - mx) * (b - my) for a, b in zip(x, y)) / (sx * sy), 3)


def attribute(rows: list[dict], baseline_end: date | None, vis_history: list[dict]) -> dict[str, Any]:
    tot = {"sessions": 0.0, "conversions": 0.0, "revenue": 0.0}
    ai = defaultdict(lambda: {"sessions": 0.0, "conversions": 0.0, "revenue": 0.0})
    landing = defaultdict(float)
    weekly_ai = defaultdict(float)
    weekly_direct_deep = defaultdict(float)
    self_reported = defaultdict(int)
    assisted = {"conversions": 0.0, "revenue": 0.0}
    has_hdyhau = has_path = False

    for r in rows:
        d = parse_date(r.get("date", ""))
        s, c, rev = num(r.get("sessions")), num(r.get("conversions")), num(r.get("revenue"))
        tot["sessions"] += s
        tot["conversions"] += c
        tot["revenue"] += rev
        eng = engine_of(r.get("source", ""), r.get("utm_source", ""), r.get("referrer", ""))
        if eng:
            for k, v in (("sessions", s), ("conversions", c), ("revenue", rev)):
                ai[eng][k] += v
            landing[r.get("landing_page", "")] += s
            if d:
                weekly_ai[week_key(d)] += s
        src = (r.get("source", "") or "").lower()
        if not eng and src in ("(direct)", "direct", "") and DEEP_RX.search(r.get("landing_page", "")) and d:
            weekly_direct_deep[(d, week_key(d))] += s
        if r.get("hdyhau") is not None:
            has_hdyhau = True
            if HDYHAU_RX.search(r.get("hdyhau") or ""):
                self_reported[engine_of(r["hdyhau"]) or "ai-unspecified"] += int(c or 1)
        if r.get("path") is not None:
            has_path = True
            touches = [t.strip() for t in (r.get("path") or "").split(">") if t.strip()]
            if len(touches) > 1 and any(engine_of(t) for t in touches[:-1]) and not engine_of(touches[-1]):
                assisted["conversions"] += c
                assisted["revenue"] += rev

    ai_tot = {k: sum(v[k] for v in ai.values()) for k in ("sessions", "conversions", "revenue")}
    site_cvr = tot["conversions"] / tot["sessions"] if tot["sessions"] else 0
    ai_cvr = ai_tot["conversions"] / ai_tot["sessions"] if ai_tot["sessions"] else 0

    # dark-AI estimate: deep direct sessions above pre-period weekly mean
    dark = None
    if baseline_end and weekly_direct_deep:
        pre, post = defaultdict(float), defaultdict(float)
        for (d, wk), s in weekly_direct_deep.items():
            (pre if d <= baseline_end else post)[wk] += s
        if pre and post:
            base_mean = sum(pre.values()) / len(pre)
            uplift = sum(max(0.0, v - base_mean) for v in post.values())
            dark = {"baseline_weekly_deep_direct": round(base_mean, 1), "post_weeks": len(post),
                    "estimated_dark_ai_sessions": round(uplift, 1),
                    "note": "Estimate: uplift in direct sessions to deep URLs vs pre-period. Other causes "
                            "(email, offline, seasonality) are not excluded; treat as an upper bound."}

    corr = None
    if vis_history:
        pts = []
        for v in vis_history:
            dates = [parse_date(x) for x in v.get("run_dates", [])]
            dates = [d for d in dates if d]
            if dates:
                pts.append((week_key(max(dates)), v.get("overall", {}).get("visibility_score", 0)))
        pts.sort()
        weeks = sorted(weekly_ai)
        corr = {}
        for lag in (0, 1, 2):
            xs, ys = [], []
            for wk, score in pts:
                if wk in weeks:
                    i = weeks.index(wk) + lag
                    if i < len(weeks):
                        xs.append(score)
                        ys.append(weekly_ai[weeks[i]])
            corr[f"lag_{lag}w"] = pearson(xs, ys)
        corr["points"] = len(pts)
        corr["note"] = "Correlation, not causation; needs >= 6 weekly points to be meaningful."

    return {
        "totals": {k: round(v, 2) for k, v in tot.items()},
        "ai_direct": {k: round(v, 2) for k, v in ai_tot.items()},
        "ai_share": {k: round(ai_tot[k] / tot[k], 4) if tot[k] else 0 for k in tot},
        "ai_cvr": round(ai_cvr, 4), "site_cvr": round(site_cvr, 4),
        "ai_cvr_index": round(ai_cvr / site_cvr, 2) if site_cvr else None,
        "by_engine": {k: {kk: round(vv, 2) for kk, vv in v.items()} for k, v in
                      sorted(ai.items(), key=lambda kv: -kv[1]["revenue"])},
        "top_ai_landing_pages": sorted(landing.items(), key=lambda kv: -kv[1])[:15],
        "weekly_ai_sessions": dict(sorted(weekly_ai.items())),
        "self_reported": dict(self_reported) if has_hdyhau else "no hdyhau column",
        "assisted": {k: round(v, 2) for k, v in assisted.items()} if has_path else "no path column",
        "dark_ai_estimate": dark or "needs --baseline-end and deep direct traffic",
        "visibility_correlation": corr or "needs --visibility-history",
        "ga4_channel_regex": ga4_regex(),
    }


def render_md(a: dict) -> str:
    d, s = a["ai_direct"], a["ai_share"]
    lines = ["# AI attribution", "",
             f"**Direct AI referrals:** {d['sessions']:.0f} sessions ({s['sessions']:.1%}), "
             f"{d['conversions']:.0f} orders ({s['conversions']:.1%}), revenue {d['revenue']:,.2f} ({s['revenue']:.1%})",
             f"AI conversion rate {a['ai_cvr']:.2%} vs site {a['site_cvr']:.2%} (index {a['ai_cvr_index']})", "",
             "| Engine | Sessions | Orders | Revenue |", "|---|---|---|---|"]
    lines += [f"| {k} | {v['sessions']:.0f} | {v['conversions']:.0f} | {v['revenue']:,.2f} |"
              for k, v in a["by_engine"].items()]
    lines += ["", f"**Self-reported:** {a['self_reported']}", f"**Assisted (AI touch before last touch):** {a['assisted']}",
              f"**Dark-AI estimate:** {a['dark_ai_estimate']}", f"**Visibility → traffic correlation:** "
              f"{a['visibility_correlation']}", "", "## Top AI landing pages", ""]
    lines += [f"- {p} ({n:.0f})" for p, n in a["top_ai_landing_pages"]]
    lines += ["", "## GA4 'AI assistants' channel group — source matches regex", "", f"`{a['ga4_channel_regex']}`"]
    return "\n".join(lines) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description="Attribute traffic and revenue to AI answer engines.")
    ap.add_argument("analytics", nargs="?", help="Analytics export CSV")
    ap.add_argument("--visibility-history", nargs="*", default=[], help="visibility.json files, one per week")
    ap.add_argument("--baseline-end", help="Last date (YYYY-MM-DD) of the pre-GEO baseline period")
    ap.add_argument("--ga4-regex", action="store_true", help="Print the GA4 channel regex and exit")
    ap.add_argument("--format", choices=["md", "json"], default="md")
    ap.add_argument("--out")
    args = ap.parse_args()
    if args.ga4_regex:
        print(ga4_regex())
        return 0
    if not args.analytics:
        print("ERROR: analytics CSV required.", file=sys.stderr)
        return 2
    try:
        with open(args.analytics, newline="", encoding="utf-8") as fh:
            rows = list(csv.DictReader(fh))
        hist = [json.loads(Path(p).read_text(encoding="utf-8")) for p in args.visibility_history]
    except (OSError, json.JSONDecodeError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    if not rows or not {"source", "sessions"} <= set(rows[0]):
        print("ERROR: CSV needs at least columns: date, source, sessions (+ conversions, revenue, landing_page).",
              file=sys.stderr)
        return 2
    a = attribute(rows, parse_date(args.baseline_end) if args.baseline_end else None, hist)
    if args.out:
        Path(args.out).write_text(json.dumps(a, indent=2), encoding="utf-8")
    print(json.dumps(a, indent=2) if args.format == "json" else render_md(a))
    return 0


if __name__ == "__main__":
    sys.exit(main())
