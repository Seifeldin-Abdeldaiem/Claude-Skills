#!/usr/bin/env python3
"""carryover.py - what a month actually shipped, and what month N+1 must carry over.

    carryover.py RUN_DIR [--format json]

Reads a finished (or approved) run directory and answers three questions the next month needs:

  shipped   content pages, data pages, catalogue rewrites and PR targets that are live or committed,
            cumulative across every earlier month (read from the previous run's carryover.json);
  carried   the deferred outreach wave, outreach that failed to send, held content / products and
            open NEEDS-INPUT facts: next month picks them up instead of losing them;
  measured  the newest visibility file (month-end re-measure, else latest weekly) for re-planning.

Sources, most trusted first:
  1. executor reports (``execution/report.json`` and ``execution/reports/*.json``) and the live
     journal (``execution/journal.jsonl``; rolled-back entries are not counted) - "executed";
  2. no report, but ``approval.json`` approved: every op of the approved changeset is committed -
     "approved";
  3. neither: only the plan's content assets count as shipped (legacy behaviour) - "planned".

Also maps shipped work to the tracked prompts it can move (``prompts_for``), used by the weekly
loop, the learner and the simulator's world model.

Stdlib only. Deterministic. Exit codes: 0 ok, 2 bad input (not a run directory).
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

# a sequence whose touch 1 ended in one of these never reached the recipient: carry it over
NOT_SENT_FAIL = ("refused", "error", "not_run", "stopped", "verify_failed", "skipped")
SHIPPED_OK = ("verified",)
# executor task ids -> strategy_optimizer action ids (site work that is not content / catalogue / PR)
TASK_ACTION = {"technical": "robots-ai-policy", "schema": "schema-product", "feed": "merchant-feeds",
               "reviews": "review-velocity", "measurement": "measurement-setup", "indexing": "indexing"}
PR_INTENTS = ("best_for", "discovery", "alternatives")


def rj(path: Path, default=None):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _reports(rd: Path) -> list[dict]:
    ex = rd / "execution"
    paths = sorted((ex / "reports").glob("*.json")) if (ex / "reports").exists() else []
    if (ex / "report.json").exists():
        paths.append(ex / "report.json")
    return [r for r in (rj(p, {}) for p in paths) if isinstance(r, dict) and r.get("mode") == "apply"]


def op_status(rd: Path) -> tuple[str, dict[str, str]]:
    """(mode, {op_id: best status}) across every executor pass of the run."""
    rank = {"verified": 5, "sequence_stopped": 4, "suppressed": 3, "scheduled_later": 2}
    best: dict[str, str] = {}
    reps = _reports(rd)
    for rep in reps:
        for r in rep.get("ops", []):
            s = r.get("status", "")
            if r["op_id"] not in best or rank.get(s, 0) > rank.get(best[r["op_id"]], 0):
                best[r["op_id"]] = s
        for r in rep.get("rolled_back", []):  # undone in this pass: no longer live
            if r.get("op_id"):
                best[r["op_id"]] = "rolled_back"
    jp =rd / "execution" / "journal.jsonl"
    if jp.exists():
        for line in jp.read_text(encoding="utf-8").splitlines():
            if line.strip():
                e = json.loads(line)
                best.setdefault(e.get("op_id", ""), "verified")
    if reps or best:
        return "executed", best
    ap = rj(rd / "approval.json", {}) or {}
    if ap.get("status") == "approved":
        cs = rj(rd / "changeset.json", {}) or {}
        return "approved", {o["op_id"]: "verified" for o in cs.get("ops", [])}
    return "planned", {}


def shipped_this_month(rd: Path) -> dict:
    """Shipped / committed work of this run only (not cumulative)."""
    rd = Path(rd)
    mode, st = op_status(rd)
    cs = rj(rd / "changeset.json", {}) or {}
    seqs = {s["sequence_id"]: s for s in (rj(rd / "assets" / "pr" / "sequences.json", {}) or {}).get("sequences", [])}
    out = {"mode": mode, "content": [], "data": [], "catalog": [], "pr_targets": [], "failed_outreach": [],
           "site_actions": []}
    touch1: dict[str, str] = {}
    for o in cs.get("ops", []):
        tid, s = o.get("task_id") or "", st.get(o["op_id"])
        if o["connector"] == "email":
            if mode != "planned" and int((o.get("payload") or {}).get("touch") or 1) == 1:
                touch1[tid.removeprefix("pr:")] = s or "not_run"
            continue
        if s not in SHIPPED_OK:
            continue
        if tid.startswith("content:") and tid[8:] not in out["content"]:
            out["content"].append(tid[8:])
        elif tid.startswith("data:") and tid[5:] not in out["data"]:
            out["data"].append(tid[5:])
        elif tid.startswith("catalog:") and o["action"] == "product.update" and tid[8:] not in out["catalog"]:
            out["catalog"].append(tid[8:])
        elif tid in TASK_ACTION and TASK_ACTION[tid] not in out["site_actions"]:
            out["site_actions"].append(TASK_ACTION[tid])
    for sid, s in sorted(touch1.items()):
        seq = seqs.get(sid, {})
        rec = {"sequence_id": sid, "outlet": seq.get("outlet"), "to": (seq.get("to") or "").lower() or None,
               "priority": seq.get("priority"), "run": rd.name}
        if mode == "executed" and s in NOT_SENT_FAIL:
            out["failed_outreach"].append({**rec, "status": s})
        else:
            out["pr_targets"].append({**rec, "status": s if mode == "executed" else "committed"})
    if mode == "planned":  # legacy: nothing executed, the plan's content counts as done by people
        plan = rj(rd / "plan.json", {}) or {}
        out["content"] = [c.removeprefix("content:") for c in plan.get("content_assets", [])]
    return out


def held(rd: Path) -> dict:
    ci = (rj(rd / "assets" / "content" / "pages" / "index.json", {}) or {}).get("assets", [])
    cr = (rj(rd / "assets" / "catalog" / "rewrites" / "index.json", {}) or {}).get("products", [])
    sq = (rj(rd / "assets" / "pr" / "sequences.json", {}) or {}).get("sequences", [])
    ni = rj(rd / "assets" / "needs_input.json", []) or []
    return {"content": [a["id"] for a in ci if a.get("status") == "held"],
            "reasons": {a["id"]: list(a.get("reasons") or []) for a in ci if a.get("status") == "held"},
            "catalog": [p["handle"] for p in cr if p.get("status") == "held"],
            "pr_needs_contact": [s.get("outlet") for s in sq if s.get("status") != "ready"],
            "needs_input": sorted({n.get("field") for n in ni if isinstance(n, dict) and n.get("field")})}


def latest_visibility(rd: Path) -> Path | None:
    m = rd / "measurement"
    if (m / "visibility.json").exists():
        return m / "visibility.json"
    weekly = sorted((m / "weekly").glob("????-??-??.json")) if (m / "weekly").exists() else []
    weekly = [w for w in weekly if (rj(w, {}) or {}).get("prompts_measured")]
    if weekly:
        return weekly[-1]
    return (m / "visibility-baseline.json") if (m / "visibility-baseline.json").exists() else None


def build(prev: Path) -> dict:
    """Everything month N+1 needs from month N (``prev``), cumulative over earlier months."""
    prev = Path(prev)
    if not (prev / "plan.json").exists():
        raise ValueError(f"{prev} is not a run directory (no plan.json)")
    earlier = rj(prev / "carryover.json", {}) or {}
    cum = earlier.get("shipped") or {}
    now = shipped_this_month(prev)

    def union(key, idkey=None):
        seen, out = set(), []
        for x in (cum.get(key) or []) + now[key]:
            k = x[idkey] if idkey else x
            if k not in seen:
                seen.add(k)
                out.append(x)
        return out

    pr = []
    seen = set()
    for x in (cum.get("pr_targets") or []) + now["pr_targets"]:
        k = (x.get("outlet") or "", x.get("to") or "")
        if k not in seen:
            seen.add(k)
            pr.append(x)
    pitched_outlets = {x.get("outlet") for x in pr}
    cs = rj(prev / "changeset.json", {}) or {}
    seqs = {s["sequence_id"]: s for s in (rj(prev / "assets" / "pr" / "sequences.json", {}) or {}).get("sequences", [])}
    deferred = []
    for d in cs.get("deferred_outreach", []) + now["failed_outreach"] + \
            [d for d in (earlier.get("carried") or {}).get("deferred_outreach", [])]:
        if d.get("outlet") in pitched_outlets or d.get("outlet") in {x["outlet"] for x in deferred}:
            continue
        s = seqs.get(d.get("sequence_id"), {})
        deferred.append({"outlet": d.get("outlet"), "to": (d.get("to") or s.get("to") or "").lower() or None,
                         "priority": d.get("priority") or s.get("priority"), "from_run": prev.name})
    hp = held(prev)
    shipped_content = {c for c in (cum.get("content") or []) + now["content"]}
    # a page held because it duplicates one that has since shipped is merged, not carried
    superseded = sorted(c for c in hp["content"] if any(
        re.search(r"\boverlaps\s+" + re.escape(x) + r"\b", r) for r in hp["reasons"].get(c, [])
        for x in shipped_content)) + list(earlier.get("superseded") or [])
    superseded += [x["planned"] for x in (rj(prev / "plan.json", {}) or {}).get("substitutions", []) if any(
        re.search(r"\boverlaps\s+" + re.escape(y) + r"\b", x.get("why", "")) for y in shipped_content)]
    hp["content"] = [c for c in hp["content"] if c not in superseded]
    sup = rj(prev / "suppression.json", []) or []
    sup = sup.get("addresses", []) if isinstance(sup, dict) else sup
    vis = latest_visibility(prev)
    return {
        "previous_run": prev.name, "previous_run_dir": str(prev.resolve()), "source": now["mode"],
        "months": int(earlier.get("months", 0)) + 1,
        "shipped": {"content": union("content"), "data": union("data"), "catalog": union("catalog"),
                    "pr_targets": pr, "site_actions": union("site_actions")},
        "shipped_last_month": {k: now[k] for k in ("content", "data", "catalog", "site_actions")} |
                              {"pr_targets": [x.get("outlet") for x in now["pr_targets"]]},
        "carried": {"deferred_outreach": deferred, "held": hp},
        "superseded": sorted(set(superseded)),
        "suppression": sorted({str(a).lower() for a in sup}),
        "visibility": str(vis) if vis else None,
    }


# --------------------------------------------------------------------------- work -> prompts
def _host(u: str) -> str:
    return urlparse(u if "://" in (u or "") else "https://" + (u or "")).netloc.lower().removeprefix("www.")


def prompts_for(kind: str, key: str, prompts: list[dict], plan: dict | None = None,
                manifest: dict | None = None) -> list[str]:
    """Tracked prompt ids a piece of shipped work can move (deterministic, rules only)."""
    if kind == "content":
        for t in (plan or {}).get("tasks", []):
            if t["id"] == "content:" + key and t.get("prompt_ids"):
                return list(t["prompt_ids"])
        for c in (manifest or {}).get("content_candidates", []):
            if c["id"] == key:
                return list(c.get("prompt_ids", []))
        return []
    if kind == "catalog":
        phrase = key.replace("-", " ").lower()
        toks = [t for t in phrase.split() if len(t) > 2]
        return [p["id"] for p in prompts if phrase in p["text"].lower() or
                (len(toks) >= 2 and all(t in p["text"].lower() for t in toks))]
    if kind == "pr":
        hit = [p["id"] for p in prompts if p.get("source") and _host(p["source"]) == (key or "").lower()]
        return hit or [p["id"] for p in prompts if p.get("intent") in PR_INTENTS and not p.get("branded")][:10]
    if kind == "data":
        return [p["id"] for p in prompts if p.get("intent") == "attribute"]
    if kind == "site":
        import strategy_optimizer as so
        serves = so.LIBRARY.get(key, (None,) * 7)[6] or []
        serves = [s for s in serves if s != "*"]
        return [p["id"] for p in prompts if p.get("intent") in serves]
    return []


def items(shipped: dict) -> list[tuple[str, str]]:
    """Flatten a shipped dict into (kind, key) work items."""
    out = [("content", c) for c in shipped.get("content", [])] + [("data", d) for d in shipped.get("data", [])]
    out += [("catalog", h) for h in shipped.get("catalog", [])]
    out += [("pr", x.get("outlet")) for x in shipped.get("pr_targets", []) if x.get("outlet")]
    out += [("site", a) for a in shipped.get("site_actions", [])]
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    try:
        c = build(Path(a.run_dir))
    except (ValueError, OSError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    if a.format == "json":
        print(json.dumps(c, indent=2))
        return 0
    s = c["shipped"]
    print(f"{c['previous_run']} ({c['source']}): shipped {len(s['content'])} content, {len(s['data'])} data pages, "
          f"{len(s['catalog'])} product rewrites, {len(s['pr_targets'])} PR targets pitched (cumulative over "
          f"{c['months']} month(s))")
    print(f"  carry over: {len(c['carried']['deferred_outreach'])} deferred outreach, "
          f"{len(c['carried']['held']['content'])} held content, {len(c['carried']['held']['catalog'])} held products; "
          f"suppressed {len(c['suppression'])}; visibility {c['visibility'] or 'none'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
