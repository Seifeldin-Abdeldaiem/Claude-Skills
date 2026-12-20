#!/usr/bin/env python3
"""eval_suite.py - run Click 1 on every fixture store and score the run; compare with the baseline.

    python3 eval_suite.py                       # run all fixtures, print scores
    python3 eval_suite.py --write-baseline      # store them in evals/baseline.json
    python3 eval_suite.py --compare             # exit 1 if any score regressed beyond tolerance
    options: --fixtures food,home   --out DIR   --format json

Runs fully offline against the fixture stores and mock services. Per fixture it records:
gate status, red-team warnings, audit score, prompt count and sanity, catalogue ready/held and
mean score after rewrite, content ready/held and mean voice, share of claims sourced on ready
assets, PR sequences and max pitch similarity, changeset operations and emails, and the
approval packet's review time. ``--compare`` checks each against evals/baseline.json with the
tolerances in TOLERANCE (direction-aware: fewer warnings is never a regression).

Exit codes: 0 ok (or no regression) · 1 regression found · 2 bad input.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIX = ROOT / "assets" / "fixtures"
BASELINE = ROOT / "evals" / "baseline.json"
# metric: (direction, tolerance). "up" = higher is better.
TOLERANCE = {
    "gate_pass": ("up", 0), "red_team_warnings": ("down", 0), "audit_score": ("up", 2), "prompts": ("up", 5),
    "prompt_sanity": ("up", 0.02), "catalog_ready": ("up", 0), "catalog_mean_after": ("up", 3),
    "content_ready": ("up", 0), "content_mean_voice": ("up", 3), "claims_sourced": ("up", 0),
    "pr_sequences": ("up", 1), "pr_max_similarity": ("down", 0.05), "packet_minutes": ("down", 2),
}


def rj(p: Path, default=None):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def score_run(rd: Path) -> dict:
    gate, rt = rj(rd / "gate.json", {}), rj(rd / "red_team.json", {})
    audit, prompts, san = rj(rd / "audit.json", {}), rj(rd / "prompts.json", {}), rj(rd / "prompt_sanity.json", {})
    cat = rj(rd / "assets" / "catalog" / "rewrites" / "index.json", {}) or {}
    con = rj(rd / "assets" / "content" / "pages" / "index.json", {}) or {}
    seq = rj(rd / "assets" / "pr" / "sequences.json", {}) or {}
    cs = rj(rd / "changeset.json", {}) or {}
    ap = rj(rd / "approval.json", {}) or {}
    ready_c = [p for p in cat.get("products", []) if p.get("status") == "ready"]
    ready_p = [a for a in con.get("assets", []) if a.get("status") == "ready"]
    claims = [a.get("claims") or {} for a in ready_c + ready_p]
    total = sum(c.get("claim_sentences", 0) for c in claims)
    sourced = sum(c.get("claims_sourced", 0) for c in claims)
    ready_seq = [s for s in seq.get("sequences", []) if s.get("status") == "ready"]
    mean = lambda xs: round(sum(xs) / len(xs), 1) if xs else 0
    return {
        "gate_pass": 1 if gate.get("status") == "pass" else 0,
        "red_team_warnings": rt.get("warnings", 0),
        "audit_score": audit.get("score", 0),
        "prompts": prompts.get("count", 0),
        "prompt_sanity": round(san.get("score", 0), 3) if isinstance(san, dict) else 0,
        "catalog_ready": len(ready_c), "catalog_held": sum(1 for p in cat.get("products", []) if p.get("status") == "held"),
        "catalog_mean_after": mean([p.get("score_after", 0) for p in ready_c]),
        "content_ready": len(ready_p), "content_held": sum(1 for a in con.get("assets", []) if a.get("status") == "held"),
        "content_mean_voice": mean([a.get("voice") or 0 for a in ready_p]),
        "claims_sourced": round(sourced / total, 3) if total else 1.0,
        "pr_sequences": len(ready_seq),
        "pr_max_similarity": round(max([s.get("max_similarity", 0) for s in [seq]] +
                                       [seq.get("max_pitch_similarity", 0) or 0]), 3),
        "changeset_ops": len(cs.get("ops", [])),
        "changeset_emails": sum(1 for o in cs.get("ops", []) if o.get("connector") == "email"),
        "packet_minutes": (ap.get("summary") or {}).get("minutes", 0),
    }


def run_fixture(name: str, out: Path) -> dict:
    spec = rj(FIX / name / "spec.json", {})
    if not spec:
        raise ValueError(f"no fixture {name}")
    if not (FIX / name / "store").exists():
        sys.path.insert(0, str(ROOT / "tests"))
        import fixture_builder
        fixture_builder.build(FIX / name)
    dest = out / name
    p = subprocess.run([sys.executable, str(ROOT / "scripts" / "geo_autopilot.py"), "run", f"https://{spec['host']}",
                        "--fixture", str(FIX / name), "--out", str(dest), "--start", "2026-12-28"],
                       capture_output=True, text=True)
    rd = next(dest.glob("*/"), None)
    if rd is None:
        return {"error": (p.stderr or p.stdout)[-400:]}
    return {"exit": p.returncode, **score_run(rd)}


def compare(now: dict, base: dict) -> list[str]:
    out = []
    for fx, m in base.get("fixtures", {}).items():
        cur = now.get(fx)
        if cur is None:
            continue
        if "error" in cur:
            out.append(f"{fx}: run failed: {cur['error'][:200]}")
            continue
        for k, (direction, tol) in TOLERANCE.items():
            if k not in m or k not in cur:
                continue
            worse = cur[k] < m[k] - tol if direction == "up" else cur[k] > m[k] + tol
            if worse:
                out.append(f"{fx}: {k} {m[k]} -> {cur[k]} (tolerance {tol})")
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Score Click 1 on every fixture store; compare with evals/baseline.json.")
    ap.add_argument("--fixtures", help="Comma list (default: every fixture with a spec.json)")
    ap.add_argument("--out", help="Where to keep the runs (default: a temp dir)")
    ap.add_argument("--write-baseline", action="store_true")
    ap.add_argument("--compare", action="store_true")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    names = a.fixtures.split(",") if a.fixtures else sorted(p.parent.name for p in FIX.glob("*/spec.json"))
    out = Path(a.out) if a.out else Path(tempfile.mkdtemp(prefix="geo-eval-"))
    try:
        res = {n: run_fixture(n, out) for n in names}
    except ValueError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    if a.write_baseline:
        BASELINE.parent.mkdir(parents=True, exist_ok=True)
        BASELINE.write_text(json.dumps({"fixtures": res, "tolerance": TOLERANCE}, indent=2) + "\n", encoding="utf-8")
    problems = compare(res, rj(BASELINE, {})) if a.compare else []
    if a.format == "json":
        print(json.dumps({"fixtures": res, "regressions": problems}, indent=2))
    else:
        keys = ["gate_pass", "red_team_warnings", "audit_score", "prompts", "prompt_sanity", "catalog_ready",
                "catalog_mean_after", "content_ready", "content_mean_voice", "claims_sourced", "pr_sequences",
                "pr_max_similarity", "packet_minutes"]
        print("fixture     " + " ".join(f"{k[:10]:>10}" for k in keys))
        for n, r in res.items():
            print(f"{n:<11} " + (" ".join(f"{str(r.get(k, '-')):>10}" for k in keys) if "error" not in r
                                  else "ERROR " + r["error"][:120]))
        for p in problems:
            print("REGRESSION " + p)
        if a.write_baseline:
            print(f"baseline written: {BASELINE}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
