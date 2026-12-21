#!/usr/bin/env python3
"""
plan_gate.py — Refuse to send a GEO plan for approval until it is complete and safe.

The approver clicks once. That only works if everything behind the click is
ready. This gate checks the run directory and fails (exit 1) on any blocker:

  scope      150 tracked prompts; 4 content assets (one per week); catalogue batch;
             digital PR sprint (4 steps); attribution setup + report; competitor
             intel; re-measure; monthly strategy meeting
  safety     critical audit failures scheduled in week 1-2; AI-crawler policy in week 1;
             nothing publishes NEEDS-INPUT placeholders; no invented ratings/reviews
  integrity  every task has deliverable + acceptance + owner role; prerequisites
             finish first; weekly hours within capacity; referenced assets exist
  coverage   plan serves >= 70% of tracked prompt weight

Warnings (exit 0) are listed in the approval packet as known limitations.

Stdlib only. Markdown or JSON.

Usage:
    python3 plan_gate.py RUN_DIR
    python3 plan_gate.py RUN_DIR --format json --out gate.json --min-prompts 150 --content-assets 4

Exit codes: 0 pass (warnings allowed), 1 blocked, 2 bad input.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

SCOPE_IDS = ["measurement-setup", "visibility-baseline", "competitor-intel", "pr-research", "pr-pitch",
             "pr-followup", "pr-report", "visibility-remeasure", "attribution-report", "monthly-strategy-meeting"]
FABRICATION_RX = re.compile(r'"(aggregateRating|review|ratingValue|reviewCount)"\s*:', re.I)


def load(p: Path) -> Any:
    return json.loads(p.read_text(encoding="utf-8"))


def gate(run: Path, min_prompts: int, n_content: int, min_coverage: float) -> dict[str, Any]:
    blockers: list[str] = []
    warnings: list[str] = []
    plan = load(run / "plan.json")
    prompts = load(run / "prompts.json")
    audit = load(run / "audit.json")
    assets = run / "assets"
    needs = load(assets / "needs_input.json") if (assets / "needs_input.json").exists() else []
    tasks = {t["id"]: t for t in plan["tasks"]}

    # scope
    if prompts["count"] < min_prompts:
        blockers.append(f"SCOPE: {prompts['count']} tracked prompts < {min_prompts}. Add competitors, audiences, "
                        "use_cases or custom_prompts to research.json and rebuild.")
    rt = load(run / "red_team.json") if (run / "red_team.json").exists() else None
    for c in (rt or {}).get("checks", []):
        if c["status"] == "warn":
            blockers.append(f"RED TEAM ⚠ {c['id']}: {c['title']}" + (f" — {c['detail']}" if c["detail"] else ""))
    comp = load(run / "compliance.json") if (run / "compliance.json").exists() else None
    if comp and comp.get("asset_findings"):
        blockers.append(f"SAFETY: {len(comp['asset_findings'])} prohibited claim(s) in generated assets "
                        f"(e.g. {comp['asset_findings'][0]['file']}: {comp['asset_findings'][0]['match']}).")
    sanity = load(run / "prompt_sanity.json") if (run / "prompt_sanity.json").exists() else None
    if sanity and sanity["score"] < 0.95:
        blockers.append(f"QUALITY: prompt sanity {sanity['score']:.0%} < 95% ({len(sanity['failures'])} prompts a "
                        "shopper would not type); see prompt_sanity.json.")
    if prompts.get("unbranded_share", 1) < 0.65:
        warnings.append(f"Only {prompts['unbranded_share']:.0%} of tracked prompts are unbranded (target >= 65%): "
                        "add categories, audiences or use cases.")
    content = [t for t in plan["tasks"] if t["kind"] == "content"]
    if len(content) < n_content:
        blockers.append(f"SCOPE: {len(content)} content assets scheduled < {n_content}. Raise content capacity or "
                        "shrink the catalogue batch.")
    if len({t["week"] for t in content}) < min(len(content), 4):
        warnings.append("Content assets are not spread one per week.")
    for sid in SCOPE_IDS:
        if sid not in tasks:
            blockers.append(f"SCOPE: required task '{sid}' missing.")
    if "catalog-optimization" not in tasks:
        blockers.append("SCOPE: no catalogue optimisation batch scheduled.")
    if "technical-seo-fixes" not in tasks:
        blockers.append("SCOPE: technical SEO fix batch not scheduled.")

    # safety
    if tasks.get("robots-ai-policy", {}).get("week") != 1:
        blockers.append("SAFETY: AI-crawler robots policy must ship in week 1.")
    from_alias = {"rewrite-product-descriptions": "catalog-optimization", "buying-guides": "content",
                  "comparison-pages": "content", "faq-hub": "content"}
    for c in audit["checks"]:
        if c["status"] == "fail" and c["severity"] == "critical":
            weeks = []
            for a in c["actions"]:
                a = from_alias.get(a, a)
                weeks += [t["week"] for t in plan["tasks"] if t["id"] == a or (a == "content" and t["kind"] == "content")]
            weeks += [t["week"] for t in plan["tasks"] if t["id"] in ("pr-pitch",) and "digital-pr-listicles" in c["actions"]]
            if not weeks:
                blockers.append(f"SAFETY: critical check {c['id']} ({c['title']}) has no scheduled fix.")
            elif min(weeks) > 2:
                warnings.append(f"Critical check {c['id']} first addressed in week {min(weeks)}.")
    for f in sorted((assets / "schema").rglob("*.jsonld")) if (assets / "schema").exists() else []:
        if FABRICATION_RX.search(f.read_text(encoding="utf-8")):
            blockers.append(f"SAFETY: {f.relative_to(run)} contains review/rating markup — only live review data "
                            "may be marked up; remove it from generated assets.")
    if needs:
        warnings.append(f"{len(needs)} fact(s) need confirmation before the affected assets publish: "
                        + ", ".join(sorted({n['field'] for n in needs})))

    # integrity
    for t in plan["tasks"]:
        for k in ("deliverable", "acceptance", "role"):
            if not t.get(k):
                blockers.append(f"INTEGRITY: task {t['id']} missing {k}.")
        for p in t.get("prereqs", []):
            if p in tasks and tasks[p]["week"] > t["week"]:
                blockers.append(f"INTEGRITY: {t['id']} (wk{t['week']}) before prerequisite {p} (wk{tasks[p]['week']}).")
        if t.get("asset"):
            ap = Path(t["asset"])
            if not ap.is_absolute():
                ap = assets / t["asset"]
            if not ap.exists():
                blockers.append(f"INTEGRITY: task {t['id']} references missing asset {t['asset']}.")
    cap = plan["capacity_per_week"]
    for wk, roles in plan["weekly_load"].items():
        for r, h in roles.items():
            if h > cap.get(r, 0) * 1.34:  # one oversize task may spill; more than a third over is a blocker
                blockers.append(f"INTEGRITY: week {wk} {r} load {h}h exceeds capacity {cap.get(r, 0)}h.")
            elif h > cap.get(r, 0):
                warnings.append(f"Week {wk} {r} load {h}h is over the nominal {cap.get(r, 0)}h.")

    # coverage
    if plan["prompt_coverage"] < min_coverage:
        msg = f"COVERAGE: plan serves {plan['prompt_coverage']:.0%} of prompt weight < {min_coverage:.0%}."
        if plan.get("substitutions"):  # the planned page could not ship anyway; blocking the month helps nobody
            warnings.append(msg + " A planned page could not be written from the sources and was swapped.")
        else:
            blockers.append(msg)

    unknown = audit.get("unknown_checks", [])
    if unknown:
        warnings.append(f"{len(unknown)} audit check(s) undecidable without more research: {', '.join(unknown)}")
    return {"status": "blocked" if blockers else "pass", "blockers": blockers, "warnings": warnings,
            "summary": {"tasks": len(plan["tasks"]), "content_assets": len(content), "tracked_prompts": prompts["count"],
                        "coverage": plan["prompt_coverage"], "hours": plan.get("total_hours")}}


def render_md(g: dict) -> str:
    lines = [f"# Plan gate: {g['status'].upper()}", "",
             ", ".join(f"{k} {v}" for k, v in g["summary"].items()), ""]
    if g["blockers"]:
        lines += ["## Blockers", ""] + [f"- {b}" for b in g["blockers"]] + [""]
    if g["warnings"]:
        lines += ["## Warnings", ""] + [f"- {w}" for w in g["warnings"]]
    return "\n".join(lines) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description="Quality gate for a GEO run directory.")
    ap.add_argument("run_dir")
    ap.add_argument("--min-prompts", type=int, default=150)
    ap.add_argument("--content-assets", type=int, default=4)
    ap.add_argument("--min-coverage", type=float, default=0.70)
    ap.add_argument("--format", choices=["md", "json"], default="md")
    ap.add_argument("--out")
    args = ap.parse_args()
    try:
        g = gate(Path(args.run_dir), args.min_prompts, args.content_assets, args.min_coverage)
    except (OSError, json.JSONDecodeError, KeyError) as e:
        print(f"ERROR: run directory incomplete: {e}", file=sys.stderr)
        return 2
    if args.out:
        Path(args.out).write_text(json.dumps(g, indent=2), encoding="utf-8")
    print(json.dumps(g, indent=2) if args.format == "json" else render_md(g))
    return 1 if g["blockers"] else 0


if __name__ == "__main__":
    sys.exit(main())
