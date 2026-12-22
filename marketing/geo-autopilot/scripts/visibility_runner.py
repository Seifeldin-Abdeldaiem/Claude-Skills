#!/usr/bin/env python3
"""Visibility Runner: ask every AI engine every tracked prompt n times and keep the raw answers.

Writes into <out>/:
  raw/<engine>/<prompt_id>-r<n>.json   provider response exactly as received
  runs.csv                             one row per answer (visibility_tracker.py format)
  answers.jsonl                        normalised records (text + citations + usage)
  cost.json                            spend by engine against the run.json cap

Stops and reports when the spend cap is hit (exit 3). Prompts that contain
personal data are refused before any call (exit 0, listed under `blocked`).

Usage:
  visibility_runner.py prompts.json --out DIR [--engines chatgpt,claude] [--runs 3]
                       [--cap 10] [--limit 40] [--branded-only|--unbranded-only]
                       [--fixture assets/fixtures/food]      # offline mocks
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from connectors.base import Budget, BudgetExceeded, Transport, pii_findings  # noqa: E402
from connectors.engines import ENGINES, EngineClient  # noqa: E402

RUN_COLUMNS = ["prompt_id", "prompt", "engine", "run_date", "response_text", "cited_urls"]


def select(prompts: list[dict], limit: int | None, mode: str | None) -> list[dict]:
    ps = sorted(prompts, key=lambda p: -float(p.get("weight", p.get("score", 0.5)) or 0))
    if mode == "unbranded":
        ps = [p for p in ps if not p.get("branded")]
    elif mode == "branded":
        ps = [p for p in ps if p.get("branded")]
    return ps[:limit] if limit else ps


def run(prompts: list[dict], out: Path, engines: list[str], runs: int, budget: Budget,
        transport: Transport | None, run_date: str | None = None, models: dict | None = None,
        costs: dict | None = None) -> dict:
    out.mkdir(parents=True, exist_ok=True)
    run_date = run_date or date.today().isoformat()
    clients = {e: EngineClient(e, transport=transport, audit_dir=out, budget=budget, models=models, costs=costs)
               for e in engines}
    rows, blocked, errors = [], [], []
    stopped = None
    clean = []
    for p in prompts:  # personal data never leaves the machine
        found = pii_findings(p["text"])
        if found:
            blocked.append({"prompt_id": p["id"], "reason": "contains " + ", ".join(found)})
        else:
            clean.append(p)
    with open(out / "answers.jsonl", "w", encoding="utf-8") as aj:
        try:
            for p in clean:
                for r in range(runs):
                    for e, c in clients.items():
                        rec = c.ask(p["text"], r)
                        raw = rec.pop("raw", None)
                        rd = out / "raw" / e
                        rd.mkdir(parents=True, exist_ok=True)
                        (rd / f"{p['id']}-r{r}.json").write_text(json.dumps(raw, indent=1), encoding="utf-8")
                        rec["prompt_id"] = p["id"]
                        aj.write(json.dumps(rec) + "\n")
                        if rec["status"] not in ("ok", "no-ai-answer"):
                            errors.append({"prompt_id": p["id"], "engine": e, "status": rec["status"]})
                        rows.append({"prompt_id": p["id"], "prompt": p["text"], "engine": e, "run_date": run_date,
                                     "response_text": rec["text"],
                                     "cited_urls": " ".join(c["url"] for c in rec["citations"])})
        except BudgetExceeded as ex:
            stopped = str(ex)
    with open(out / "runs.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=RUN_COLUMNS)
        w.writeheader()
        w.writerows(rows)
    summary = {"run_date": run_date, "engines": engines, "runs_per_prompt": runs,
               "prompts": len({r["prompt_id"] for r in rows}), "answers": len(rows),
               "blocked": blocked, "errors": errors[:50], "error_count": len(errors),
               "stopped": stopped, "budget": budget.to_dict(),
               "transport": type(transport).__name__ if transport else "HttpTransport"}
    (out / "cost.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return {**summary, "rows": rows}


def load_rows(path: Path) -> list[dict]:
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("prompts", help="prompts.json from prompt_universe.py")
    ap.add_argument("--out", required=True)
    ap.add_argument("--engines", default=",".join(ENGINES))
    ap.add_argument("--runs", type=int, default=3, help="runs per prompt per engine (>=3 recommended)")
    ap.add_argument("--cap", type=float, default=10.0, help="spend cap in USD for this run")
    ap.add_argument("--limit", type=int, help="only the top-N prompts by weight")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--unbranded-only", action="store_true")
    g.add_argument("--branded-only", action="store_true")
    ap.add_argument("--fixture", help="fixture dir: answer from mocks, never the network")
    ap.add_argument("--run-date")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    if a.runs < 1:
        ap.error("--runs must be >= 1")
    data = json.loads(Path(a.prompts).read_text(encoding="utf-8"))
    prompts = data["prompts"] if isinstance(data, dict) else data
    mode = "unbranded" if a.unbranded_only else "branded" if a.branded_only else None
    transport = None
    if a.fixture:
        from connectors.mocks import fixture_transport
        transport = fixture_transport(a.fixture)
    engines = [e.strip() for e in a.engines.split(",") if e.strip()]
    res = run(select(prompts, a.limit, mode), Path(a.out), engines, a.runs, Budget(a.cap), transport, a.run_date)
    res.pop("rows")
    if a.format == "json":
        print(json.dumps(res, indent=2))
    else:
        print(f"{res['answers']} answers for {res['prompts']} prompts x {len(engines)} engines x {a.runs} runs; "
              f"spent ${res['budget']['spent_usd']:.2f} of ${a.cap:.2f}"
              + (f" (est., {res['transport']})" if a.fixture else ""))
        if res["blocked"]:
            print(f"  {len(res['blocked'])} prompt(s) refused: personal data")
        if res["error_count"]:
            print(f"  {res['error_count']} engine error(s); see cost.json")
        if res["stopped"]:
            print(f"  STOPPED: {res['stopped']}")
    return 3 if res["stopped"] else 0


if __name__ == "__main__":
    sys.exit(main())
