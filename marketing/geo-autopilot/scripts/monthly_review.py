#!/usr/bin/env python3
"""
monthly_review.py — Generate the monthly GEO strategy-meeting pack from the month's evidence.

One 60-minute meeting, one document. The pack is built only from files the
pipeline produced — nothing is narrated that the data does not show:

  1. Scorecard        GEO readiness, visibility score, mention/citation rate, share of
                      voice, AI sessions/orders/revenue — this month vs baseline
  2. What shipped     plan tasks done / slipped (from a status CSV or plan.json)
  2b. Weekly trend    weekly_loop.py measurements, carry-over from last month, outreach replies
  3. Prompt movers    biggest gains and losses across the 150 tracked prompts
  4. Competitors      share-of-voice table and the top plays from competitor intel
  5. Catalogue        readiness score and remaining gaps
  6. Decisions        auto-drafted questions the meeting must answer
  7. Next month       proposed objective, focus and content candidates

Stdlib only. Markdown.

Usage:
    python3 monthly_review.py --run-dir RUN_DIR [--status status.csv] [--audit-prev audit-prev.json] \
        [--visibility visibility.json] [--attribution attribution.json] [--intel intel.json] --out meeting-pack.md

Exit codes: 0 pack written, 2 bad input.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path
from typing import Any


def opt(path: str | Path | None) -> Any:
    if not path:
        return None
    p = Path(path)
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None


def pct(v: Any) -> str:
    return f"{v:.0%}" if isinstance(v, (int, float)) else "—"


def pts(v: Any) -> str:
    return f"{v * 100:+.1f} pts" if isinstance(v, (int, float)) else "baseline"


def num(v: Any) -> str:
    return f"{v:+}" if isinstance(v, (int, float)) else "baseline"


def build(run: Path, status_csv: str | None, audit_prev: dict | None, vis: dict | None, attr: dict | None,
          intel: dict | None) -> str:
    plan = opt(run / "plan.json") or {}
    audit = opt(run / "audit.json") or {}
    cat = opt(run / "assets" / "catalog" / "catalog_scores.json") or {}
    manifest = opt(run / "assets" / "manifest.json") or {}
    vis = vis or opt(run / "measurement" / "visibility.json")
    attr = attr or opt(run / "measurement" / "attribution.json")
    intel = intel or opt(run / "measurement" / "intel.json")
    status: dict[str, str] = {}
    if status_csv and Path(status_csv).exists():
        with open(status_csv, newline="", encoding="utf-8") as fh:
            status = {r["id"]: r.get("status", "") for r in csv.DictReader(fh)}

    o = (vis or {}).get("overall", {})
    d = (vis or {}).get("delta", {})
    L = [f"# GEO monthly strategy meeting — {manifest.get('brand', '')}",
         f"Period: {plan.get('start', '?')} → {plan.get('end', '?')} · objective: **{plan.get('objective', '?')}**", "",
         "**Agenda (60 min):** scorecard 10 · what shipped 10 · prompt movers 10 · competitors 10 · "
         "decisions 15 · next month 5", "", "## 1. Scorecard", "", "| Metric | Now | Change |", "|---|---|---|",
         f"| GEO readiness (audit) | {audit.get('score', '—')}/100 | "
         f"{num(audit.get('score', 0) - audit_prev['score']) if audit_prev else 'baseline'} |",
         f"| Visibility score | {o.get('visibility_score', '—')} | {num(d.get('visibility_score'))} |",
         f"| Mention rate | {pct(o.get('mention_rate'))} | {pts(d.get('mention_rate'))} |",
         f"| Citation rate | {pct(o.get('citation_rate'))} | {pts(d.get('citation_rate'))} |",
         f"| Share of voice | {pct(o.get('share_of_voice'))} | {pts(d.get('share_of_voice'))} |"]
    rev = opt(run / "ai_revenue.json")
    if rev and rev.get("headline"):
        hh, cur = rev["headline"], rev.get("currency", "")
        ch = hh.get("revenue_change")
        L += [f"| Revenue from AI (last click) | {cur} {hh.get('ai_revenue', 0):,.2f} from {hh.get('ai_orders', 0):.0f} "
              f"orders ({pct(hh.get('share_of_revenue'))} of revenue) | "
              f"{(f'{ch:+.0%} vs the previous period') if isinstance(ch, (int, float)) else ''} |",
              f"| AI conversion vs site | {pct(hh.get('conversion'))} vs {pct(hh.get('site_conversion'))} | |"]
        lay = rev.get("layers") or {}
        if lay.get("influenced_upper_bound") is not None:
            L.append(f"| AI-influenced revenue (upper bound) | {cur} {lay['influenced_upper_bound']:,.2f} | |")
        if rev.get("roi"):
            L.append(f"| ROAS on GEO spend | {rev['roi']['attributed_roas']}x attributed, "
                     f"{rev['roi']['influenced_roas']}x influenced | |")
    if attr:
        a = attr.get("ai_direct", {})
        L += [f"| AI-referred sessions | {a.get('sessions', 0):.0f} ({pct(attr.get('ai_share', {}).get('sessions'))}) | |",
              f"| AI-referred revenue | {a.get('revenue', 0):,.2f} ({pct(attr.get('ai_share', {}).get('revenue'))}) | |",
              f"| AI conversion-rate index vs site | {attr.get('ai_cvr_index', '—')} | |"]
    elif not (rev and rev.get("headline")):
        L += ["| AI-referred revenue | not yet measured | |"]
    if not vis:
        L += ["", "> No visibility run yet: this pack is a template until the week-4 re-measure lands."]

    proof = opt(run / "measurement" / "proof.json")
    if proof:
        import experiment
        L += ["", "### Did our work cause it?", "", f"**{experiment.headline(proof['verdict'])}** "
              f"({proof['verdict']['pairs']} matched pair(s), month {proof['months']}; see measurement/proof.md)"]
    L += ["", "## 2. What shipped", "", "| Wk | Task | Owner | Status |", "|---|---|---|---|"]
    for t in plan.get("tasks", []):
        L.append(f"| {t['week']} | {t['title']} | {t['role']} | {status.get(t['id'], 'planned')} |")
    slipped = [t["title"] for t in plan.get("tasks", []) if status and status.get(t["id"], "") not in ("done", "shipped")]
    if slipped:
        L += ["", f"**Slipped ({len(slipped)}):** " + "; ".join(slipped[:10])]

    weekly = sorted((run / "measurement" / "weekly").glob("????-??-??.json")) \
        if (run / "measurement" / "weekly").exists() else []
    weekly = [w for w in (opt(p) for p in weekly) if w and w.get("prompts_measured")]
    if weekly:
        L += ["", "**Weekly trend** (weekly_loop.py, matched prompts vs baseline):", "",
              "| Week of | Prompts | Mention rate | Share of voice | Citation rate | Won / lost |", "|---|---|---|---|---|---|"]
        for w in weekly:
            vb = w.get("vs_baseline") or {}
            cell = lambda k: (f"{vb[k]['now']:.0%} ({vb[k]['delta'] * 100:+.1f})" if isinstance(vb.get(k), dict)
                              else pct(w["overall"].get(k)))
            L.append(f"| {w['date']} | {w['prompts_measured']} | {cell('mention_rate')} | {cell('share_of_voice')} | "
                     f"{cell('citation_rate')} | {len(w.get('won', []))} / {len(w.get('lost', []))} |")
    carry = (opt(run / "run.json") or {}).get("carryover")
    if carry:
        nr = carry.get("not_repeated", {})
        L += ["", f"**Carried over from {carry['previous_run']}:** not repeated — {len(nr.get('content', []))} content, "
              f"{len(nr.get('catalog', []))} product rewrites, {len(nr.get('pr_targets', []))} PR targets; deferred "
              f"outreach sent first: {', '.join(carry.get('deferred_outreach_scheduled', [])) or 'none'}."]
    replies = opt(run / "assets" / "pr" / "replies.json")
    if replies and replies.get("counts"):
        L += ["", "**Outreach replies:** " + ", ".join(f"{k} {v}" for k, v in sorted(replies["counts"].items()))
              + " (assets/pr/replies.md)"]

    L += ["", "## 3. Prompt movers", ""]
    movers = d.get("top_movers", []) if d else []
    if movers:
        L += [f"- {pid}: {delta:+}" for pid, delta in movers[:10]]
    lost = (vis or {}).get("lost_prompts", [])[:8]
    if lost:
        L += ["", "**Still losing (highest value):**"] + [
            f"- {l['prompt'] or l['prompt_id']} — won by {', '.join(l['winners'])} on {', '.join(l['engines'])}"
            for l in lost]
    if not movers and not lost:
        L += ["- Available after the second measurement."]

    L += ["", "## 4. Competitors", ""]
    if intel:
        for c, v in sorted(intel.get("competitors", {}).items(), key=lambda kv: -kv[1].get("share_of_voice", 0)):
            L.append(f"- **{c}** SoV {pct(v.get('share_of_voice'))}, won {len(v.get('prompts_won_from_us', []))} "
                     f"of our prompts; they pass: {', '.join(v.get('they_pass_we_fail', [])[:3]) or '—'}")
        L += ["", "Top plays:"] + [f"{i}. {p['play']} — {p['evidence']}" for i, p in enumerate(intel.get("plays", [])[:5], 1)]
    else:
        L += ["- Competitor intel not yet run."]

    aa = opt(run / "measurement" / "answer_audit.json")
    L += ["", "## 4b. What AI says about us", ""]
    if aa:
        s = aa["summary"]
        L.append(f"- Claims checked: {s['claims']['CORRECT']} correct, {s['claims']['WRONG']} wrong, "
                 f"{s['claims']['UNVERIFIABLE']} unverifiable (accuracy {pct(s['accuracy'])})")
        L += [f"- Fix #{f['rank']}: {f['field']}: AI says {f['ai_says']} on {', '.join(f['engines'])}" for f in aa.get("fix_list", [])[:3]]
        L += [f"- Perception gap: {g['descriptor']} (said of {', '.join(g['competitors'])})" for g in aa.get("perception_gaps", [])[:3]]
    else:
        L.append("- Answer audit not yet run.")
    L += ["", "## 5. Catalogue", "", f"Readiness {cat.get('avg_score', '—')}/100 · gaps: "
          + ", ".join(f"{k} ({v})" for k, v in list(cat.get("issue_counts", {}).items())[:6])]

    L += ["", "## 6. Decisions needed", ""]
    dec = []
    if manifest.get("needs_input"):
        dec.append(f"Confirm {len(manifest['needs_input'])} open facts: "
                   + ", ".join(sorted({n['field'] for n in manifest['needs_input']})))
    if d and isinstance(d.get("visibility_score"), (int, float)) and d["visibility_score"] <= 0:
        dec.append("Visibility flat or down: keep the objective, or shift weight to off-site (PR, community)?")
    if intel and intel.get("plays"):
        dec.append(f"Adopt top competitor play next month: \"{intel['plays'][0]['play']}\"?")
    if aa and aa.get("fix_list"):
        dec.append(f"Send correction requests for {len(aa['fix_list'])} wrong AI claims?")
    dec.append(f"Training-crawler policy stays '{manifest.get('training_bots', 'allow')}'?")
    dec.append("Approve next month's 4 content assets (below) and catalogue batch.")
    L += [f"{i}. {x}" for i, x in enumerate(dec, 1)]

    deferred = [x for x in plan.get("deferred", []) if x.get("value", 0) > 0 and not x["id"].startswith("content:")][:5]
    used = set(plan.get("content_assets", []))
    nxt = [c for c in manifest.get("content_candidates", []) if "content:" + c["id"] not in used][:4]
    L += ["", "## 7. Proposed next month", "",
          "- Content candidates: " + ("; ".join(c["title"] for c in nxt) or "rebuild candidates from new prompt data"),
          "- Carry-over / deferred: " + ("; ".join(x["title"] for x in deferred) or "none"),
          "- Re-run the pipeline after this meeting with `--previous-run` (one click): shipped work is skipped, "
          "deferred outreach and held items carry over, and the new visibility + learned priors re-weight the plan."]
    return "\n".join(L) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description="Build the monthly GEO strategy meeting pack.")
    ap.add_argument("--run-dir", required=True)
    ap.add_argument("--status", help="CSV with columns id,status (done/shipped/slipped/...)")
    ap.add_argument("--audit-prev")
    ap.add_argument("--visibility")
    ap.add_argument("--attribution")
    ap.add_argument("--intel")
    ap.add_argument("--out", default="meeting-pack.md")
    args = ap.parse_args()
    try:
        md = build(Path(args.run_dir), args.status, opt(args.audit_prev), opt(args.visibility),
                   opt(args.attribution), opt(args.intel))
    except (OSError, json.JSONDecodeError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    Path(args.out).write_text(md, encoding="utf-8")
    print(f"Meeting pack -> {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
