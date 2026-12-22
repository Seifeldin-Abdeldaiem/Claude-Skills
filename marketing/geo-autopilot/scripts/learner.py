#!/usr/bin/env python3
"""learner.py - learn, per vertical, which kinds of work actually moved AI visibility (versioned priors).

    learner.py update RUN_DIR [--learning-dir DIR] [--pool-dir DIR] [--format json]
    learner.py show VERTICAL [--learning-dir DIR] [--format json]

``update`` reads one completed month (a run directory with a baseline and a month-end
measurement) and folds it into ``<learning-dir>/priors/<vertical>.json``:

  * what shipped: executor-verified ops (carryover.py) - content by type, product rewrites, the
    data page, PR targets pitched, site actions - each mapped to the tracked prompts it can move;
  * what moved: per prompt, month-end visibility score minus baseline visibility score, on a 0-1
    scale (visibility_tracker: mention 50 + brand citation 30 + position 20 points, so work that
    gets an already-named brand cited still counts); ``measurement/visibility.json`` vs
    ``measurement/visibility-baseline.json``, else the seed;
  * the estimate: a ridge regression of the per-prompt change on "which shipped work touches this
    prompt" plus a drift term, so overlapping work is not double-counted. Ridge shrinks every
    effect toward the global prior (neutral = no effect, or the opt-in pooled prior) with a
    strength of ``--strength`` pseudo-prompts; evidence accumulates across months as sufficient
    statistics, so month 3 is estimated from months 1-3 together;
  * per action: effect (visibility-score change, 0-1 scale, on the prompts it touches), effect per planned hour,
    observations, months seen, and a planner value multiplier ``clip(1 + effect / 0.5, 0.5, 2.0)``;
    per pillar: the hours-weighted mean. Every update bumps ``version`` and appends to ``history``.
    The same month is never learned twice.

Pooling across clients is OPT-IN only: research.json ``{"learning": {"pool_across_clients": true}}``
plus ``--pool-dir`` (or env GEO_LEARNING_POOL). Only then is the pooled prior read and this
month's anonymous statistics (no brand, host or text: action keys and numbers) added to it.

strategy_optimizer.Planner reads the priors file to re-weight task values.

Stdlib only. Deterministic. Exit codes: 0 updated / shown · 1 nothing to learn (no month-end
measurement, or month already learned) · 2 bad input.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import carryover  # noqa: E402
import strategy_optimizer as so  # noqa: E402

DRIFT = "_drift"
REF_EFFECT = 0.5       # a 50-point visibility-score uplift doubles a task's planned value
MULT_RANGE = (0.5, 2.0)
DEFAULT_STRENGTH = 10.0
PR_HOURS = sum(t["hours"] for t in so.SCOPE_TASKS if t["id"].startswith("pr-"))


def rj(path: Path, default=None):
    return carryover.rj(path, default)


def action_of(kind: str, key: str, content_types: dict[str, str]) -> str | None:
    if kind == "content":
        return "content:" + content_types.get(key, "page")
    if kind == "data":
        return "data-asset"
    if kind == "catalog":
        return "catalog-optimization"
    if kind == "pr":
        return "pr-outreach"
    if kind == "site":
        return key
    return None


def pillar_of(action: str) -> str:
    if action.startswith("content:"):
        return "content"
    if action in ("pr-outreach", "data-asset"):
        return "offsite"
    if action in so.LIBRARY:
        return so.LIBRARY[action][1]
    return "measurement"


def hours_of(action: str, plan: dict) -> float:
    tasks = plan.get("tasks", [])
    if action.startswith("content:"):
        h = [t["hours"] for t in tasks if t.get("kind") == "content"]
        return float(sum(h) / len(h)) if h else 10.0
    if action == "pr-outreach":
        return float(PR_HOURS)
    if action == "data-asset":
        return 4.0
    for t in tasks:
        if t["id"] == action:
            return float(t["hours"]) or 1.0
    return float(so.LIBRARY[action][3]) if action in so.LIBRARY else 2.0


def month_design(rd: Path) -> dict:
    """Per-prompt rows (x: actions touching the prompt, y: change in mention rate) for one month."""
    rd = Path(rd)
    end = rj(rd / "measurement" / "visibility.json")
    base = rj(rd / "measurement" / "visibility-baseline.json") or rj(rd / "measurement" / "visibility-seed.json")
    if not (isinstance(end, dict) and isinstance(base, dict)):
        raise LookupError("no baseline + month-end measurement in this run")
    prompts = (rj(rd / "prompts.json", {}) or {}).get("prompts", [])
    plan = rj(rd / "plan.json", {}) or {}
    manifest = rj(rd / "assets" / "manifest.json", {}) or {}
    ctypes = {c["id"]: c["type"] for c in manifest.get("content_candidates", [])}
    for a in (rj(rd / "assets" / "content" / "pages" / "index.json", {}) or {}).get("assets", []):
        ctypes.setdefault(a["id"], a.get("type", "page"))
    shipped = carryover.shipped_this_month(rd)
    touch: dict[str, set[str]] = {}
    for kind, key in carryover.items(shipped):
        act = action_of(kind, key, ctypes)
        if not act:
            continue
        for pid in carryover.prompts_for(kind, key, prompts, plan, manifest):
            touch.setdefault(pid, set()).add(act)
    a, b = end.get("per_prompt", {}), base.get("per_prompt", {})
    rows = []
    for pid in sorted(set(a) & set(b)):
        y = ((a[pid].get("visibility_score") or 0.0) - (b[pid].get("visibility_score") or 0.0)) / 100.0
        rows.append((sorted(touch.get(pid, ())), round(y, 6)))
    actions = sorted({x for xs, _ in rows for x in xs})
    return {"rows": rows, "actions": actions, "hours": {k: hours_of(k, plan) for k in actions},
            "shipped": {k: v for k, v in shipped.items() if k != "mode"}, "source": shipped["mode"]}


def add_stats(stats: dict, rows: list) -> dict:
    xtx, xty, n = stats.setdefault("xtx", {}), stats.setdefault("xty", {}), stats.setdefault("n_obs", {})
    for xs, y in rows:
        xs = [DRIFT] + list(xs)
        for i in xs:
            xty[i] = round(xty.get(i, 0.0) + y, 6)
            n[i] = n.get(i, 0) + 1
            row = xtx.setdefault(i, {})
            for j in xs:
                row[j] = row.get(j, 0) + 1
    return stats


def solve(A: list[list[float]], b: list[float]) -> list[float]:
    n = len(b)
    M = [row[:] + [b[i]] for i, row in enumerate(A)]
    for c in range(n):
        p = max(range(c, n), key=lambda r: abs(M[r][c]))
        if abs(M[p][c]) < 1e-12:
            continue
        M[c], M[p] = M[p], M[c]
        for r in range(n):
            if r != c and M[r][c]:
                f = M[r][c] / M[c][c]
                M[r] = [x - f * y for x, y in zip(M[r], M[c])]
    return [M[i][n] / M[i][i] if abs(M[i][i]) > 1e-12 else 0.0 for i in range(n)]


def estimate(stats: dict, mu: dict[str, float], strength: float) -> dict[str, float]:
    keys = sorted(stats.get("xtx", {}))
    if not keys:
        return {}
    A = [[float(stats["xtx"][i].get(j, 0)) + (strength if i == j else 0.0) * (0.1 if i == DRIFT else 1.0)
          for j in keys] for i in keys]
    b = [float(stats["xty"].get(i, 0.0)) + strength * (0.1 if i == DRIFT else 1.0) * mu.get(i, 0.0) for i in keys]
    return dict(zip(keys, (round(x, 4) for x in solve(A, b))))


def multiplier(effect: float) -> float:
    return round(min(MULT_RANGE[1], max(MULT_RANGE[0], 1 + effect / REF_EFFECT)), 3)


def summarise(doc: dict, beta: dict[str, float]) -> None:
    acts = {}
    for k, eff in beta.items():
        if k == DRIFT:
            continue
        h = doc["hours"].get(k, {"sum": 2.0, "months": 1})
        hours = round(h["sum"] / max(h["months"], 1), 2)
        acts[k] = {"effect": eff, "effect_per_hour": round(eff / hours, 5) if hours else 0.0, "hours": hours,
                   "n_obs": doc["stats"]["n_obs"].get(k, 0), "months": h["months"], "pillar": pillar_of(k),
                   "multiplier": multiplier(eff)}
    pil: dict[str, dict] = {}
    for k, v in acts.items():
        p = pil.setdefault(v["pillar"], {"w": 0.0, "e": 0.0})
        p["w"] += v["hours"]
        p["e"] += v["hours"] * v["effect"]
    doc["actions"] = acts
    doc["pillars"] = {p: {"effect": round(v["e"] / v["w"], 4) if v["w"] else 0.0,
                          "multiplier": multiplier(v["e"] / v["w"] if v["w"] else 0.0)} for p, v in sorted(pil.items())}
    doc["drift"] = beta.get(DRIFT, 0.0)


def priors_path(learning_dir: Path, vertical: str) -> Path:
    return Path(learning_dir) / "priors" / f"{vertical}.json"


def load(learning_dir: Path | str | None, vertical: str) -> dict | None:
    if not learning_dir:
        return None
    return rj(priors_path(Path(learning_dir), vertical))


def _empty(vertical: str) -> dict:
    return {"vertical": vertical, "version": 0, "n_months": 0, "learned_runs": [], "stats": {}, "hours": {},
            "actions": {}, "pillars": {}, "drift": 0.0, "history": [],
            "method": "ridge regression of per-prompt visibility-score change (0-1) on shipped work, shrunk toward "
              "the prior"}


def _fold(doc: dict, design: dict, run_key: str, mu: dict, strength: float, prior_source: str, on: str) -> dict:
    add_stats(doc["stats"], design["rows"])
    for k, h in design["hours"].items():
        e = doc["hours"].setdefault(k, {"sum": 0.0, "months": 0})
        e["sum"] = round(e["sum"] + h, 3)
        e["months"] += 1
    beta = estimate(doc["stats"], mu, strength)
    summarise(doc, beta)
    doc["version"] += 1
    doc["n_months"] += 1
    doc["learned_runs"].append(run_key)
    doc["prior"] = {"source": prior_source, "strength": strength}
    doc["updated"] = on
    doc["history"].append({"version": doc["version"], "run": run_key, "date": on,
                           "effects": {k: v["effect"] for k, v in doc["actions"].items()},
                           "multipliers": {k: v["multiplier"] for k, v in doc["actions"].items()}})
    return doc


def run_key(rd: Path) -> str:
    plan = (rd / "plan.json").read_bytes() if (rd / "plan.json").exists() else b""
    return f"{rd.name}#{hashlib.sha256(plan).hexdigest()[:12]}"


def update(rd: Path, learning_dir: Path, pool_dir: Path | None = None, strength: float = DEFAULT_STRENGTH,
           on: str | None = None) -> dict:
    """Fold one month into the vertical's priors. Idempotent per run."""
    rd = Path(rd)
    vertical = (rj(rd / "vertical.json", {}) or {}).get("vertical")
    if not vertical:
        raise ValueError(f"{rd} is not a run directory (no vertical.json)")
    path = priors_path(Path(learning_dir), vertical)
    doc = rj(path) or _empty(vertical)
    key = run_key(rd)
    if key in doc["learned_runs"]:
        return {"status": "already-learned", "vertical": vertical, "version": doc["version"], "path": str(path)}
    try:
        design = month_design(rd)
    except LookupError as e:
        return {"status": "skipped", "reason": str(e), "vertical": vertical, "version": doc["version"],
                "path": str(path)}
    on = on or date.today().isoformat()
    research = rj(rd / "research.json", {}) or {}
    pooled = bool((research.get("learning") or {}).get("pool_across_clients"))
    pool_dir = pool_dir or (Path(os.environ["GEO_LEARNING_POOL"]) if os.environ.get("GEO_LEARNING_POOL") else None)
    mu, prior_source = {}, "neutral (no effect)"
    pool_doc = None
    if pooled and pool_dir:
        pool_doc = rj(priors_path(Path(pool_dir), vertical)) or _empty(vertical)
        mu = {k: v["effect"] for k, v in pool_doc.get("actions", {}).items()}
        prior_source = f"pooled across opted-in clients (version {pool_doc['version']})"
    _fold(doc, design, key, mu, strength, prior_source, on)
    doc["pooled"] = pooled and bool(pool_dir)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    if pool_doc is not None:  # anonymous contribution: action keys and numbers only
        host = (rj(rd / "crawl.json", {}) or {}).get("host", "")
        anon = hashlib.sha256(f"{host}|{key}".encode()).hexdigest()[:16]
        if anon not in pool_doc["learned_runs"]:
            _fold(pool_doc, design, anon, {}, strength, "neutral (no effect)", on)
            pp = priors_path(Path(pool_dir), vertical)
            pp.parent.mkdir(parents=True, exist_ok=True)
            pp.write_text(json.dumps(pool_doc, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return {"status": "updated", "vertical": vertical, "version": doc["version"], "n_months": doc["n_months"],
            "path": str(path), "prompts": len(design["rows"]), "actions": doc["actions"], "pooled": doc["pooled"]}


def render(doc: dict) -> str:
    L = [f"Priors for {doc['vertical']}: version {doc['version']}, {doc['n_months']} month(s), prior "
         f"{(doc.get('prior') or {}).get('source', 'neutral')}", "",
         f"{'action':<28} {'effect':>7} {'per h':>8} {'obs':>5} {'mult':>5}"]
    for k, v in sorted(doc.get("actions", {}).items(), key=lambda kv: -kv[1]["effect"]):
        L.append(f"{k:<28} {v['effect']:>+7.3f} {v['effect_per_hour']:>+8.4f} {v['n_obs']:>5} {v['multiplier']:>5.2f}")
    return "\n".join(L)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    u = sub.add_parser("update", help="fold a completed month into the vertical's priors")
    u.add_argument("run_dir")
    u.add_argument("--learning-dir", help="default: <run_dir>/../learning")
    u.add_argument("--pool-dir", help="pooled priors dir (used only if the client opted in)")
    u.add_argument("--strength", type=float, default=DEFAULT_STRENGTH, help="prior strength in pseudo-prompts")
    u.add_argument("--format", choices=["text", "json"], default="text")
    s = sub.add_parser("show", help="print a vertical's priors")
    s.add_argument("vertical")
    s.add_argument("--learning-dir", default="geo-runs/learning")
    s.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    if a.cmd == "show":
        doc = load(a.learning_dir, a.vertical)
        if not doc:
            print(f"error: no priors for {a.vertical} in {a.learning_dir}", file=sys.stderr)
            return 2
        print(json.dumps(doc, indent=2) if a.format == "json" else render(doc))
        return 0
    rd = Path(a.run_dir)
    ld = Path(a.learning_dir) if a.learning_dir else rd.resolve().parent / "learning"
    try:
        res = update(rd, ld, Path(a.pool_dir) if a.pool_dir else None, a.strength)
    except (ValueError, OSError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    if a.format == "json":
        print(json.dumps(res, indent=2))
    elif res["status"] == "updated":
        print(f"{res['status']}: {res['path']} -> version {res['version']} ({res['prompts']} prompts this month)")
        print(render(load(ld, res["vertical"])))
    else:
        print(f"{res['status']}: {res.get('reason', '')} (version {res['version']})")
    return 0 if res["status"] == "updated" else 1


if __name__ == "__main__":
    sys.exit(main())
