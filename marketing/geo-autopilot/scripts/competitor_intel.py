#!/usr/bin/env python3
"""
competitor_intel.py — Who is winning the AI answers in your category, and why.

Joins three evidence sources into one competitor brief:

  1. Answer share   (visibility.json from visibility_tracker.py)
                    share of voice per competitor, by intent and engine; the
                    prompts each competitor wins that you lose
  2. Site readiness (audit JSON per competitor, from geo_auditor.py — or
                    crawl them now with --crawl, which runs geo_crawler + geo_auditor)
                    head-to-head pillar scores and the checks they pass that you fail
  3. Source graph   cited domains where competitors are present and you are not
                    = the digital PR target list, ranked by how often engines cite them

Outputs ranked "plays": each names the evidence, the competitor it counters and
the plan action ids (strategy_optimizer.py) that execute it.

Stdlib only. Markdown or JSON.

Usage:
    python3 competitor_intel.py --visibility visibility.json --audit audit.json \
        --competitor-audit Larkhaven=larkhaven-audit.json --competitor-audit Bellwick=bellwick-audit.json
    python3 competitor_intel.py --visibility visibility.json --audit audit.json \
        --crawl Larkhaven=https://larkhaven.example --max-pages 15 --out intel.json

Exit codes: 0 brief produced, 2 bad input.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

PILLAR_PLAYS = {
    "access": ["robots-ai-policy", "server-render-product-content"],
    "technical": ["technical-seo-fixes", "sitemap-hygiene"],
    "structured": ["schema-product", "reviews-markup", "schema-policies"],
    "content": ["buying-guides", "comparison-pages", "rewrite-product-descriptions"],
    "entity": ["schema-organization", "entity-profiles", "about-page-facts"],
    "trust": ["review-velocity", "policy-pages"],
    "offsite": ["digital-pr-listicles", "community-presence", "merchant-feeds"],
    "measurement": ["measurement-setup"],
}


def load(path: str) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def crawl_and_audit(url: str, max_pages: int) -> dict:
    import geo_auditor
    import geo_crawler
    crawl = geo_crawler.crawl(url, geo_crawler.HttpFetcher(delay=1.0), max_pages)
    if "error" in crawl:
        return {"error": crawl["error"]}
    return geo_auditor.audit(crawl, {})


def build(vis: dict | None, ours: dict | None, comp_audits: dict[str, dict]) -> dict[str, Any]:
    brief: dict[str, Any] = {"competitors": {}, "plays": []}
    plays: list[dict] = []

    # 1 — answer share
    if vis:
        lb = {e["brand"]: e for e in vis.get("leaderboard", [])}
        brand = vis.get("brand", "")
        ours_sov = lb.get(brand, {}).get("share_of_voice", 0.0)
        wins: dict[str, list] = defaultdict(list)
        for lp in vis.get("lost_prompts", []):
            for comp in lp.get("winners", {}):
                wins[comp].append(lp)
        for comp in vis.get("competitors", []):
            e = lb.get(comp, {"mentions": 0, "share_of_voice": 0.0})
            brief["competitors"].setdefault(comp, {}).update({
                "share_of_voice": e["share_of_voice"], "mentions": e["mentions"],
                "sov_gap_vs_us": round(e["share_of_voice"] - ours_sov, 3),
                "prompts_won_from_us": [w["prompt"] or w["prompt_id"] for w in wins.get(comp, [])][:15],
            })
        brief["our_share_of_voice"] = ours_sov
        leader = max(vis.get("competitors", []) or [""], key=lambda c: lb.get(c, {}).get("share_of_voice", 0))
        if leader and lb.get(leader, {}).get("share_of_voice", 0) > ours_sov:
            plays.append({"play": f"Close the share-of-voice gap to {leader}",
                          "evidence": f"{leader} {lb[leader]['share_of_voice']:.0%} SoV vs us {ours_sov:.0%}",
                          "counters": leader, "impact": 5,
                          "actions": ["comparison-pages", "digital-pr-listicles", "buying-guides"]})
        weak = sorted(((k, v) for k, v in vis.get("by_intent", {}).items() if v.get("runs") and k != "untracked"),
                      key=lambda kv: kv[1].get("visibility_score", 0))[:3]
        for intent, m in weak:
            acts = {"comparison": ["comparison-pages"], "alternatives": ["comparison-pages"],
                    "best_for": ["buying-guides", "digital-pr-listicles"], "discovery": ["buying-guides", "digital-pr-listicles"],
                    "problem": ["buying-guides", "faq-hub"], "price": ["collection-copy", "merchant-feeds"],
                    "attribute": ["collection-copy", "rewrite-product-descriptions"],
                    "product_verdict": ["rewrite-product-descriptions", "review-velocity"],
                    "trust": ["review-velocity", "policy-pages", "faq-hub"]}.get(intent, ["buying-guides"])
            plays.append({"play": f"Lift weakest intent: {intent}",
                          "evidence": f"visibility score {m['visibility_score']} ({m['runs']} answers)",
                          "counters": "category", "impact": 4, "actions": acts})

        # 3 — source graph
        cited = Counter(dict(vis.get("top_cited_domains", [])))
        dom = (vis.get("domain") or "").lower()
        comp_slugs = [re.sub(r"[^a-z0-9]", "", c.lower()) for c in vis.get("competitors", [])]

        def owned_by_competitor(d: str) -> bool:
            return any(sl and sl in re.sub(r"[^a-z0-9.]", "", d).replace(".", "") for sl in comp_slugs)
        targets = [{"domain": d, "citations": n} for d, n in cited.most_common(30)
                   if (not dom or dom not in d) and not owned_by_competitor(d)]
        brief["source_targets"] = targets[:20]
        if targets:
            plays.append({"play": "Earn placement on the sources engines cite most",
                          "evidence": ", ".join(f"{t['domain']} ({t['citations']})" for t in targets[:5]),
                          "counters": "all", "impact": 5, "actions": ["digital-pr-listicles", "community-presence"]})

    # 2 — site readiness head-to-head
    if ours and comp_audits:
        our_ps = ours.get("pillar_scores", {})
        our_fail = {c["id"] for c in ours.get("checks", []) if c["status"] == "fail"}
        h2h = {"us": {"score": ours.get("score"), **our_ps}}
        for comp, a in comp_audits.items():
            if "error" in a:
                brief["competitors"].setdefault(comp, {})["audit_error"] = a["error"]
                continue
            h2h[comp] = {"score": a.get("score"), **a.get("pillar_scores", {})}
            they_pass = [c for c in a.get("checks", []) if c["status"] == "pass" and c["id"] in our_fail]
            brief["competitors"].setdefault(comp, {})["they_pass_we_fail"] = [
                f"{c['id']} {c['title']}" for c in they_pass]
            for pillar, s in a.get("pillar_scores", {}).items():
                if s - our_ps.get(pillar, 0) >= 25:
                    plays.append({"play": f"Match {comp} on {pillar}",
                                  "evidence": f"{comp} {s} vs us {our_ps.get(pillar, 0)} on {pillar}",
                                  "counters": comp, "impact": 3, "actions": PILLAR_PLAYS.get(pillar, [])})
        brief["head_to_head"] = h2h

    # merge duplicate plays, rank by impact then evidence breadth
    merged: dict[str, dict] = {}
    for p in plays:
        merged.setdefault(p["play"], p)
    brief["plays"] = sorted(merged.values(), key=lambda p: -p["impact"])
    act = Counter(a for p in brief["plays"] for a in p["actions"])
    brief["action_boosts"] = {a: round(min(1.0 + 0.15 * n, 1.6), 2) for a, n in act.items()}
    return brief


def render_md(b: dict) -> str:
    lines = ["# Competitor intelligence", ""]
    if "our_share_of_voice" in b:
        lines += [f"Our share of voice: **{b['our_share_of_voice']:.0%}**", "",
                  "| Competitor | SoV | Gap vs us | Prompts won from us |", "|---|---|---|---|"]
        for c, d in sorted(b["competitors"].items(), key=lambda kv: -kv[1].get("share_of_voice", 0)):
            lines.append(f"| {c} | {d.get('share_of_voice', 0):.0%} | {d.get('sov_gap_vs_us', 0):+.0%} | "
                         f"{len(d.get('prompts_won_from_us', []))} |")
    if b.get("head_to_head"):
        pillars = sorted({k for v in b["head_to_head"].values() for k in v if k != "score"})
        lines += ["", "## Site readiness head-to-head", "", "| | Score | " + " | ".join(pillars) + " |",
                  "|---|---|" + "---|" * len(pillars)]
        for who, v in b["head_to_head"].items():
            lines.append(f"| {who} | {v.get('score')} | " + " | ".join(str(v.get(p, '—')) for p in pillars) + " |")
    if b.get("source_targets"):
        lines += ["", "## Sources engines cite (PR targets)", ""]
        lines += [f"- {t['domain']} — cited {t['citations']}x" for t in b["source_targets"][:15]]
    lines += ["", "## Plays (ranked)", ""]
    lines += [f"{i}. **{p['play']}** — {p['evidence']} → actions: {', '.join(p['actions'])}"
              for i, p in enumerate(b["plays"], 1)]
    return "\n".join(lines) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description="Competitor intelligence for AI answers.")
    ap.add_argument("--visibility", help="visibility.json from visibility_tracker.py")
    ap.add_argument("--audit", help="Our audit JSON from geo_auditor.py")
    ap.add_argument("--competitor-audit", action="append", default=[], metavar="NAME=FILE")
    ap.add_argument("--crawl", action="append", default=[], metavar="NAME=URL",
                    help="Crawl + audit a competitor live (polite, bounded)")
    ap.add_argument("--max-pages", type=int, default=15)
    ap.add_argument("--format", choices=["md", "json"], default="md")
    ap.add_argument("--out", help="Write JSON brief here")
    args = ap.parse_args()
    try:
        vis = load(args.visibility) if args.visibility else None
        ours = load(args.audit) if args.audit else None
        comps = {}
        for spec in args.competitor_audit:
            name, f = spec.split("=", 1)
            comps[name] = load(f)
    except (OSError, json.JSONDecodeError, ValueError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    for spec in args.crawl:
        name, url = spec.split("=", 1)
        comps[name] = crawl_and_audit(url, args.max_pages)
    if not vis and not comps:
        print("ERROR: give --visibility and/or competitor audits.", file=sys.stderr)
        return 2
    b = build(vis, ours, comps)
    if args.out:
        Path(args.out).write_text(json.dumps(b, indent=2), encoding="utf-8")
    print(json.dumps(b, indent=2) if args.format == "json" else render_md(b))
    return 0


if __name__ == "__main__":
    sys.exit(main())
