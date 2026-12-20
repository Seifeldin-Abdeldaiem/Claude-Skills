#!/usr/bin/env python3
"""
visibility_tracker.py — Measure brand visibility across the tracked prompt set in AI answers.

Input is a CSV of prompt runs: one row per (prompt, engine, date) with the
answer text and the URLs the engine cited. Collect it however your stack
allows — an AI-visibility tool export, the engines' APIs, or manual copy —
the format is the same. The tool never calls an AI engine itself.

Per run it detects: brand mention, brand-domain citation, mention position
among all tracked brands, competitor mentions and cited domains. It then
reports, overall and by engine / intent / stage:

  mention rate      share of answers that name the brand
  citation rate     share of answers that cite a brand URL
  share of voice    brand mentions / all tracked-brand mentions
  avg position      1 = named first among tracked brands
  visibility score  prompt-weighted 0-100 (mention 50, citation 30, position 20)
  lost prompts      a competitor is named and the brand is not
  cited domains     which sites the engines trust for this category

Compare against a previous run with --baseline to get deltas.

Stdlib only. Markdown or JSON.

Usage:
    python3 visibility_tracker.py --template prompts.json --engines chatgpt,perplexity,gemini,copilot,claude,google-ai-mode > runs.csv
    python3 visibility_tracker.py runs.csv --prompts prompts.json --brand Fennmoor --domain fennmoor.example \
        --competitors "Larkhaven,Bellwick" --out visibility.json
    python3 visibility_tracker.py runs.csv --prompts prompts.json --brand Fennmoor --baseline visibility-prev.json

Exit codes: 0 report produced, 2 bad input.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import urllib.parse
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

RUN_COLUMNS = ["prompt_id", "prompt", "engine", "run_date", "response_text", "cited_urls"]
DEFAULT_ENGINES = ["chatgpt", "perplexity", "gemini", "copilot", "claude", "google-ai-mode"]


def name_rx(name: str) -> re.Pattern:
    return re.compile(r"(?<![\w])" + re.escape(name.lower()) + r"(?![\w])")


def domain_of(url: str) -> str:
    u = url.strip()
    if not u:
        return ""
    if "://" not in u:
        u = "https://" + u
    return urllib.parse.urlparse(u).netloc.lower().removeprefix("www.")


def analyse_run(row: dict, brand_names: list[str], domain: str, competitors: list[str]) -> dict[str, Any]:
    text = (row.get("response_text") or "").lower()
    cited = [domain_of(u) for u in re.split(r"[\s;|,]+", row.get("cited_urls") or "") if u.strip()]
    positions: dict[str, int] = {}
    for label, names in [("__brand__", brand_names)] + [(c, [c]) for c in competitors]:
        hits = [m.start() for n in names for m in [name_rx(n).search(text)] if m]
        if hits:
            positions[label] = min(hits)
    order = sorted(positions, key=positions.get)
    brand_pos = order.index("__brand__") + 1 if "__brand__" in positions else None
    return {
        "prompt_id": row.get("prompt_id", ""), "engine": (row.get("engine") or "").strip().lower(),
        "run_date": row.get("run_date", ""), "answered": bool(text.strip()),
        "mentioned": "__brand__" in positions, "position": brand_pos,
        "cited": bool(domain) and any(d == domain or d.endswith("." + domain) for d in cited),
        "competitors": [c for c in order if c != "__brand__"], "cited_domains": cited,
    }


def aggregate(runs: list[dict], weights: dict[str, float]) -> dict[str, Any]:
    answered = [r for r in runs if r["answered"]]
    n = len(answered)
    if not n:
        return {"runs": 0}
    mentions = sum(r["mentioned"] for r in answered)
    comp_mentions = sum(len(r["competitors"]) for r in answered)
    pos = [r["position"] for r in answered if r["position"]]
    wsum = sum(weights.get(r["prompt_id"], 0.5) for r in answered)
    vis = sum(weights.get(r["prompt_id"], 0.5) * (
        50 * r["mentioned"] + 30 * r["cited"] + (20 / r["position"] if r["position"] else 0)) for r in answered)
    return {
        "runs": n,
        "mention_rate": round(mentions / n, 3),
        "citation_rate": round(sum(r["cited"] for r in answered) / n, 3),
        "share_of_voice": round(mentions / (mentions + comp_mentions), 3) if mentions + comp_mentions else 0.0,
        "avg_position": round(sum(pos) / len(pos), 2) if pos else None,
        "visibility_score": round(vis / wsum, 1) if wsum else 0.0,
    }


def track(rows: list[dict], prompts: list[dict], brand: str, aliases: list[str], domain: str,
          competitors: list[str]) -> dict[str, Any]:
    meta = {p["id"]: p for p in prompts}
    by_text = {p["text"].lower(): p for p in prompts}
    for row in rows:  # tolerate runs keyed by prompt text only
        if not row.get("prompt_id") and (row.get("prompt") or "").lower() in by_text:
            row["prompt_id"] = by_text[row["prompt"].lower()]["id"]
    weights = {pid: p.get("weight", 0.5) for pid, p in meta.items()}
    runs = [analyse_run(r, [brand] + aliases, domain.lower().removeprefix("www."), competitors) for r in rows]

    def group(key) -> dict[str, Any]:
        g: dict[str, list] = defaultdict(list)
        for r in runs:
            g[key(r)].append(r)
        return {k: aggregate(v, weights) for k, v in sorted(g.items()) if k}

    comp_sov: Counter = Counter()
    for r in runs:
        comp_sov.update(r["competitors"])
    total_mentions = sum(comp_sov.values()) + sum(r["mentioned"] for r in runs)
    leaderboard = sorted(
        [{"brand": brand, "mentions": sum(r["mentioned"] for r in runs)}] +
        [{"brand": c, "mentions": comp_sov.get(c, 0)} for c in competitors], key=lambda x: -x["mentions"])
    for e in leaderboard:
        e["share_of_voice"] = round(e["mentions"] / total_mentions, 3) if total_mentions else 0.0

    lost: dict[str, dict] = {}
    for r in runs:
        if r["answered"] and not r["mentioned"] and r["competitors"]:
            e = lost.setdefault(r["prompt_id"], {"prompt_id": r["prompt_id"],
                                                 "prompt": meta.get(r["prompt_id"], {}).get("text", ""),
                                                 "weight": weights.get(r["prompt_id"], 0.5),
                                                 "engines": set(), "winners": Counter()})
            e["engines"].add(r["engine"])
            e["winners"].update(r["competitors"][:1])
    lost_list = sorted(({**v, "engines": sorted(v["engines"]), "winners": dict(v["winners"])}
                        for v in lost.values()), key=lambda x: (-x["weight"], -len(x["engines"])))

    covered = {r["prompt_id"] for r in runs if r["answered"]}
    return {
        "brand": brand, "domain": domain, "competitors": competitors,
        "run_dates": sorted({r["run_date"] for r in runs if r["run_date"]}),
        "prompts_tracked": len(covered), "prompts_in_universe": len(prompts),
        "overall": aggregate(runs, weights),
        "by_engine": group(lambda r: r["engine"]),
        "by_intent": group(lambda r: meta.get(r["prompt_id"], {}).get("intent", "untracked")),
        "by_stage": group(lambda r: meta.get(r["prompt_id"], {}).get("stage", "untracked")),
        "leaderboard": leaderboard,
        "lost_prompts": lost_list[:40],
        "top_cited_domains": Counter(d for r in runs for d in r["cited_domains"]).most_common(25),
        "per_prompt": {pid: aggregate([r for r in runs if r["prompt_id"] == pid], weights) for pid in sorted(covered)},
    }


def deltas(cur: dict, base: dict) -> dict[str, Any]:
    out = {}
    for k in ("mention_rate", "citation_rate", "share_of_voice", "visibility_score"):
        a, b = cur["overall"].get(k), base.get("overall", {}).get(k)
        if isinstance(a, (int, float)) and isinstance(b, (int, float)):
            out[k] = round(a - b, 3)
    movers = []
    for pid, m in cur.get("per_prompt", {}).items():
        b = base.get("per_prompt", {}).get(pid)
        if b and "visibility_score" in m and "visibility_score" in b:
            movers.append((pid, round(m["visibility_score"] - b["visibility_score"], 1)))
    movers.sort(key=lambda x: -abs(x[1]))
    out["top_movers"] = movers[:15]
    return out


def render_md(t: dict) -> str:
    o = t["overall"]
    lines = [f"# AI visibility — {t['brand']}", "",
             f"{t['prompts_tracked']}/{t['prompts_in_universe']} prompts tracked · {o.get('runs', 0)} answers · "
             f"dates {', '.join(t['run_dates']) or 'n/a'}", "",
             f"**Visibility score {o.get('visibility_score', 0)}** · mention rate {o.get('mention_rate', 0):.0%} · "
             f"citation rate {o.get('citation_rate', 0):.0%} · share of voice {o.get('share_of_voice', 0):.0%} · "
             f"avg position {o.get('avg_position') or '—'}", ""]
    if "delta" in t:
        lines += ["**Change vs baseline:** " + ", ".join(f"{k} {v:+}" for k, v in t["delta"].items()
                                                         if k != "top_movers"), ""]
    lines += ["## Share of voice", "", "| Brand | Mentions | SoV |", "|---|---|---|"]
    lines += [f"| {e['brand']} | {e['mentions']} | {e['share_of_voice']:.0%} |" for e in t["leaderboard"]]
    for title, key in (("By engine", "by_engine"), ("By intent", "by_intent")):
        lines += ["", f"## {title}", "", "| Segment | Runs | Mention | Cited | SoV | Score |", "|---|---|---|---|---|---|"]
        lines += [f"| {k} | {v['runs']} | {v['mention_rate']:.0%} | {v['citation_rate']:.0%} | "
                  f"{v['share_of_voice']:.0%} | {v['visibility_score']} |" for k, v in t[key].items() if v.get("runs")]
    lines += ["", "## Highest-value lost prompts", "", "| Prompt | Engines | Winner(s) |", "|---|---|---|"]
    lines += [f"| {l['prompt'] or l['prompt_id']} | {', '.join(l['engines'])} | "
              f"{', '.join(l['winners'])} |" for l in t["lost_prompts"][:15]]
    lines += ["", "## Domains the engines cite most", ""]
    lines += [f"- {d} ({n})" for d, n in t["top_cited_domains"][:15]]
    return "\n".join(lines) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description="Score brand visibility across tracked AI prompts.")
    ap.add_argument("runs", nargs="?", help="CSV of prompt runs")
    ap.add_argument("--template", metavar="PROMPTS_JSON", help="Print an empty runs CSV for these prompts and exit")
    ap.add_argument("--engines", default=",".join(DEFAULT_ENGINES))
    ap.add_argument("--prompts", help="prompts.json (weights, intents)")
    ap.add_argument("--brand", default="")
    ap.add_argument("--aliases", default="", help="Comma-separated alternate brand spellings")
    ap.add_argument("--domain", default="")
    ap.add_argument("--competitors", default="", help="Comma-separated competitor names")
    ap.add_argument("--baseline", help="Previous visibility JSON to compute deltas")
    ap.add_argument("--format", choices=["md", "json"], default="md")
    ap.add_argument("--out", help="Write JSON report here (markdown still printed)")
    args = ap.parse_args()

    if args.template:
        prompts = json.loads(Path(args.template).read_text(encoding="utf-8"))["prompts"]
        w = csv.DictWriter(sys.stdout, fieldnames=RUN_COLUMNS)
        w.writeheader()
        for p in prompts:
            for e in [x.strip() for x in args.engines.split(",") if x.strip()]:
                w.writerow({"prompt_id": p["id"], "prompt": p["text"], "engine": e,
                            "run_date": "", "response_text": "", "cited_urls": ""})
        return 0
    if not args.runs or not args.brand:
        print("ERROR: runs CSV and --brand are required (or use --template).", file=sys.stderr)
        return 2
    try:
        with open(args.runs, newline="", encoding="utf-8") as fh:
            rows = list(csv.DictReader(fh))
        prompts = json.loads(Path(args.prompts).read_text(encoding="utf-8"))["prompts"] if args.prompts else []
        base = json.loads(Path(args.baseline).read_text(encoding="utf-8")) if args.baseline else None
    except (OSError, json.JSONDecodeError, KeyError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    comps = [c.strip() for c in args.competitors.split(",") if c.strip()]
    aliases = [a.strip() for a in args.aliases.split(",") if a.strip()]
    t = track(rows, prompts, args.brand, aliases, args.domain, comps)
    if base:
        t["delta"] = deltas(t, base)
    if args.out:
        Path(args.out).write_text(json.dumps(t, indent=2), encoding="utf-8")
    print(json.dumps(t, indent=2) if args.format == "json" else render_md(t))
    return 0


if __name__ == "__main__":
    sys.exit(main())
