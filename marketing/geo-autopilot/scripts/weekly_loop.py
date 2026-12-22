#!/usr/bin/env python3
"""weekly_loop.py - re-measure a run's tracked prompts every week and say what moved.

    weekly_loop.py RUN_DIR [--fixture DIR] [--prompts 30] [--date YYYY-MM-DD]
                   [--kind weekly|baseline|month-end] [--runs 1] [--engines a,b] [--cap USD] [--format json]

weekly (default)  a weighted sample of the run's tracked prompts: the highest-weight half every
                  week plus a rotating slice of the rest (a different slice each week), so every
                  prompt is seen within the month while the money prompts are watched weekly.
                  Writes measurement/weekly/<date>.json and <date>.md (+ weekly.md = latest).
baseline          every tracked prompt (or --prompts N) once, before work ships:
                  measurement/visibility-baseline.json (the plan's week-1 baseline task).
month-end         every tracked prompt: measurement/visibility.json with deltas vs the baseline
                  (the plan's week-4 re-measure; monthly_review.py and the learner read it).

Engines and mocks are set up exactly as geo_autopilot.py does it: --fixture answers from the
fixture's mock engines (never the network); otherwise the run's engines are called live with keys
from the environment. Every call is charged to the run's spend cap (run.json ``budget_cap_usd``,
or --cap), net of what Click 1 and earlier weekly passes already spent (ledger:
measurement/weekly/spend.json). When the next call would cross the cap the loop stops cleanly,
writes what it measured and exits 3.

The report compares like with like: mention rate, share of voice and citation rate are averaged
over the prompts measured both now and in the reference (baseline, last week), then lists the
prompts won and lost and which shipped work (executor-verified ops) maps to each mover.

Stdlib only. Deterministic for fixture runs. Never prints secrets.
Exit codes: 0 measured · 2 bad input (not a run dir, no engines) · 3 spend cap reached (partial).
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import carryover  # noqa: E402
import visibility_runner  # noqa: E402
import visibility_tracker  # noqa: E402
from connectors.base import Budget  # noqa: E402
from connectors.engines import ENGINES  # noqa: E402

METRICS = ("mention_rate", "share_of_voice", "citation_rate")


def rj(path: Path, default=None):
    return carryover.rj(path, default)


def jw(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False), encoding="utf-8")


def sample(prompts: list[dict], n: int, week_index: int) -> list[dict]:
    """Top half by weight every week + a rotating slice of the remainder."""
    if n >= len(prompts):
        return list(prompts)
    ranked = sorted(prompts, key=lambda p: (-float(p.get("weight", 0.5) or 0), p["id"]))
    top_n = math.ceil(n / 2)
    top, rest = ranked[:top_n], sorted(ranked[top_n:], key=lambda p: p["id"])
    k = n - top_n
    off = (week_index * k) % len(rest) if rest else 0
    rot = (rest[off:] + rest[:off])[:k]
    return top + rot


def matched(cur: dict, ref: dict | None) -> dict:
    """Unweighted per-prompt means over prompts measured in both."""
    if not ref:
        return {}
    a, b = cur.get("per_prompt", {}), ref.get("per_prompt", {})
    common = sorted(set(a) & set(b))
    if not common:
        return {"n_prompts": 0}
    out = {"n_prompts": len(common)}
    for m in METRICS:
        now = sum(a[p].get(m, 0) or 0 for p in common) / len(common)
        then = sum(b[p].get(m, 0) or 0 for p in common) / len(common)
        out[m] = {"now": round(now, 3), "then": round(then, 3), "delta": round(now - then, 3)}
    return out


def won_lost(cur: dict, ref: dict | None) -> tuple[list[str], list[str]]:
    if not ref:
        return [], []
    a, b = cur.get("per_prompt", {}), ref.get("per_prompt", {})
    won = sorted(p for p in set(a) & set(b) if (a[p].get("mention_rate") or 0) > 0 and not b[p].get("mention_rate"))
    lost = sorted(p for p in set(a) & set(b) if not a[p].get("mention_rate") and (b[p].get("mention_rate") or 0) > 0)
    return won, lost


def shipped_map(rd: Path, prompts: list[dict]) -> dict[str, list[str]]:
    """'kind:key' -> prompt ids, for work shipped this month and in earlier months."""
    plan = rj(rd / "plan.json", {}) or {}
    manifest = rj(rd / "assets" / "manifest.json", {}) or {}
    now = carryover.shipped_this_month(rd)
    earlier = (rj(rd / "carryover.json", {}) or {}).get("shipped") or {}
    out: dict[str, list[str]] = {}
    for src in (earlier, now):
        for kind, key in carryover.items(src):
            ids = carryover.prompts_for(kind, key, prompts, plan, manifest)
            if ids:
                out[f"{kind}:{key}"] = ids
    return out


def spend_ledger(rd: Path, cap: float | None) -> dict:
    led = rj(rd / "measurement" / "weekly" / "spend.json", None)
    if not led:
        run = rj(rd / "run.json", {}) or {}
        led = {"cap_usd": float(run.get("budget_cap_usd") or 10.0),
               "click1_usd": float((run.get("spend") or {}).get("spent_usd", 0.0)), "passes": []}
    return led


def spent(led: dict) -> float:
    return round(led["click1_usd"] + sum(p["spent_usd"] for p in led["passes"]), 6)


def measure(rd: Path, *, kind: str = "weekly", n: int = 30, on: str | None = None, fixture: str | None = None,
            runs: int = 1, engines: list[str] | None = None, cap: float | None = None, transport=None) -> dict:
    rd = Path(rd)
    run = rj(rd / "run.json")
    pdoc = rj(rd / "prompts.json")
    crawl = rj(rd / "crawl.json")
    if not (isinstance(run, dict) and isinstance(pdoc, dict) and isinstance(crawl, dict)):
        raise ValueError(f"{rd} is not a Click-1 run directory (run.json, prompts.json, crawl.json)")
    prompts = pdoc["prompts"]
    engines = engines or [e for e in run.get("engines", []) if e in ENGINES]
    if transport is None and fixture:
        from connectors.mocks import fixture_transport
        transport = fixture_transport(fixture)
    if not engines:
        raise ValueError("no engines: the run had none (no keys at Click 1); pass --engines")
    on = on or date.today().isoformat()
    wk = rd / "measurement" / "weekly"
    week_index = len(list(wk.glob("????-??-??.json"))) if wk.exists() else 0
    sel = sample(prompts, n, week_index) if kind == "weekly" else \
        sorted(prompts, key=lambda p: (-float(p.get("weight", 0.5) or 0), p["id"]))[:n]
    led = spend_ledger(rd, cap)
    cap_now = float(cap) if cap is not None else led["cap_usd"]  # an override applies to this pass only
    budget = Budget(cap_now, spent_usd=spent(led))
    research = rj(rd / "research.json", {}) or {}
    brand = research.get("brand") or (rj(rd / "brand_profile.json", {}) or {}).get("brand") or crawl["host"]
    aliases = research.get("aliases", [])
    comps = [c["name"] for c in (rj(rd / "measurement" / "competitors.json", {}) or {}).get("competitors", [])][:6]
    before = budget.spent_usd
    vr = visibility_runner.run(sel, wk / f"{on}-{kind}", engines, runs, budget, transport, run_date=on)
    probe_vis = None
    if kind != "weekly" and not vr["stopped"]:  # the randomised test's own questions, kept out of every other number
        import experiment
        probes = experiment.probe_prompts(rd)
        if probes:
            pv = visibility_runner.run(probes, wk / f"{on}-{kind}-probes", engines, runs, budget, transport, run_date=on)
            probe_vis = visibility_tracker.track(pv["rows"], probes, brand, aliases, crawl["host"], comps)
            jw(rd / "measurement" / ("probes-baseline.json" if kind == "baseline" else "probes.json"), probe_vis)
            vr["stopped"] = pv["stopped"]
    led["passes"].append({"date": on, "kind": kind, "prompts": len(sel), "spent_usd": round(budget.spent_usd - before, 6),
                          "stopped": vr["stopped"]})
    jw(wk / "spend.json", led)
    cur = visibility_tracker.track(vr["rows"], prompts, brand, aliases, crawl["host"], comps)
    base = rj(rd / "measurement" / "visibility-baseline.json") or rj(rd / "measurement" / "visibility-seed.json")
    prev_weeks = [w for w in sorted(p for p in wk.glob("????-??-??.json") if p.stem < on)
                  if (rj(w, {}) or {}).get("prompts_measured")]
    last = rj(prev_weeks[-1]) if prev_weeks else None
    last_vis = (last or {}).get("visibility")
    ref = last_vis or base
    won, lost = won_lost(cur, ref)
    smap = shipped_map(rd, prompts)
    movers = {}
    for pid in won + lost:
        tasks = sorted(k for k, ids in smap.items() if pid in ids)
        movers[pid] = tasks
    text = {p["id"]: p["text"] for p in prompts}
    doc = {"date": on, "kind": kind, "run": rd.name, "engines": engines, "runs_per_prompt": runs,
           "prompts_measured": cur["prompts_tracked"], "sample": [p["id"] for p in sel], "week_index": week_index,
           "overall": cur["overall"], "vs_baseline": matched(cur, base), "vs_last_week": matched(cur, last_vis),
           "won": [{"prompt_id": p, "prompt": text.get(p, ""), "shipped_work": movers[p]} for p in won],
           "lost": [{"prompt_id": p, "prompt": text.get(p, ""), "shipped_work": movers[p]} for p in lost],
           "shipped_work": sorted(smap), "stopped": vr["stopped"],
           "spend": {"cap_usd": cap_now, "spent_usd": spent(led), "this_pass_usd": led["passes"][-1]["spent_usd"],
                     "transport": vr["transport"]},
           "visibility": cur}
    if kind == "weekly":
        jw(wk / f"{on}.json", doc)
        md = render_md(doc, brand)
        (wk / f"{on}.md").write_text(md, encoding="utf-8")
        (wk / "weekly.md").write_text(md, encoding="utf-8")
    elif kind == "baseline":
        jw(rd / "measurement" / "visibility-baseline.json", cur)
    else:
        if base:
            cur["delta"] = visibility_tracker.deltas(cur, base)
        cur["vs_baseline_matched"] = doc["vs_baseline"]
        jw(rd / "measurement" / "visibility.json", cur)
        (rd / "measurement" / "visibility.md").write_text(visibility_tracker.render_md(cur), encoding="utf-8")
        try:   # month end: check what the engines now say about the brand
            import answer_audit
            import community_brief
            answer_audit.write(rd, answer_audit.audit(rd))
            community_brief.write(rd, community_brief.brief(rd))
            import truth_watch
            prev = (json.loads((rd / "carryover.json").read_text(encoding="utf-8")) if (rd / "carryover.json").exists() else {}).get("previous_run_dir")
            truth_watch.write(rd, Path(prev) if prev and Path(prev).is_dir() else None)
        except ValueError:
            pass
        import experiment
        try:   # did our work cause it? (randomised pairs registered at Click 1)
            doc["proof"] = experiment.analyse(rd)["verdict"]
        except LookupError as e:
            doc["proof"] = {"status": "no_data", "why": str(e)}
        except ValueError as e:  # a broken seal must be visible, never quietly skipped
            doc["proof"] = {"status": "void", "why": str(e)}
            jw(rd / "measurement" / "proof-void.json", doc["proof"])
            print(f"warning: {e}", file=sys.stderr)
    return doc


def _line(label: str, m: dict) -> str:
    if not m or not m.get("n_prompts"):
        return f"- {label}: no common prompts yet"
    return (f"- {label} ({m['n_prompts']} prompts): mention rate {m['mention_rate']['now']:.0%} "
            f"({m['mention_rate']['delta'] * 100:+.1f} pts), share of voice {m['share_of_voice']['now']:.0%} "
            f"({m['share_of_voice']['delta'] * 100:+.1f} pts), citation rate {m['citation_rate']['now']:.0%} "
            f"({m['citation_rate']['delta'] * 100:+.1f} pts)")


def render_md(d: dict, brand: str) -> str:
    o = d["overall"]
    L = [f"# Weekly AI visibility — {brand} — {d['date']}", "",
         f"{d['prompts_measured']} prompts × {len(d['engines'])} engines × {d['runs_per_prompt']} run(s); "
         f"mention rate {o.get('mention_rate', 0):.0%}, share of voice {o.get('share_of_voice', 0):.0%}, "
         f"citation rate {o.get('citation_rate', 0):.0%}.", "",
         _line("vs baseline", d["vs_baseline"]), _line("vs last week", d["vs_last_week"]), ""]
    for title, key in (("Prompts won", "won"), ("Prompts lost", "lost")):
        L += [f"**{title} ({len(d[key])}):**"]
        L += [f"- {x['prompt'] or x['prompt_id']}" + (f" — shipped: {', '.join(x['shipped_work'])}"
                                                      if x["shipped_work"] else "") for x in d[key][:10]] or ["- none"]
        L.append("")
    L.append(f"Spend ${d['spend']['spent_usd']:.2f} of ${d['spend']['cap_usd']:.2f} cap"
             + (f" — STOPPED: {d['stopped']}" if d["stopped"] else ""))
    return "\n".join(L) + "\n"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir")
    ap.add_argument("--fixture", help="fixture dir: mock engines, never the network")
    ap.add_argument("--prompts", type=int, help="prompts to measure (weekly default 30; baseline/month-end: all)")
    ap.add_argument("--kind", choices=["weekly", "baseline", "month-end"], default="weekly")
    ap.add_argument("--date", help="measurement date YYYY-MM-DD (default today)")
    ap.add_argument("--runs", type=int, default=1, help="runs per prompt per engine (default 1)")
    ap.add_argument("--engines", help="comma list (default: the run's engines)")
    ap.add_argument("--cap", type=float, help="spend cap in USD (default: run.json budget_cap_usd)")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    if a.runs < 1:
        ap.error("--runs must be >= 1")
    n = a.prompts or (30 if a.kind == "weekly" else 10 ** 6)
    try:
        d = measure(Path(a.run_dir), kind=a.kind, n=n, on=a.date, fixture=a.fixture, runs=a.runs,
                    engines=[e.strip() for e in a.engines.split(",")] if a.engines else None, cap=a.cap)
    except (ValueError, OSError, KeyError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    if a.format == "json":
        print(json.dumps({k: v for k, v in d.items() if k != "visibility"}, indent=2))
    else:
        brand = (rj(Path(a.run_dir) / "research.json", {}) or {}).get("brand", "")
        print(render_md(d, brand))
    return 3 if d["stopped"] else 0


if __name__ == "__main__":
    sys.exit(main())
