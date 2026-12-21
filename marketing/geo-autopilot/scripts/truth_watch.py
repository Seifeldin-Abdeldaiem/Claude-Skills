#!/usr/bin/env python3
"""truth_watch.py - what AI gets wrong about the store, month to month: new, still wrong, corrected.

    truth_watch.py RUN_DIR [--previous PREVIOUS_RUN_DIR] [--format json]

Builds on answer_audit.py, which checks every stored AI answer against the store's sourced facts, and adds
three things: what changed since last month, whether the store's own pages caused the mistake, and one next
step for each.

  * "corrected" needs proof: the same question was asked again on the same assistant and the wrong claim is
    gone. Not asked again means "not re-checked", never "corrected".
  * When the store's own pages disagree about a topic (fact_sheet.py), nobody can say the AI is wrong. Those
    claims move to "your pages disagree" and wait for the client's answer.

Writes measurement/truth_watch.json and .md. Exit codes: 0 nothing wrong · 1 wrong claims open (a finding) ·
2 bad input or no stored answers.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import answer_audit  # noqa: E402
import fact_sheet  # noqa: E402

TOPIC = {"return_window_days": "return_window", "free_shipping_threshold": "shipping_cost"}


def key(f: dict) -> str:
    return "|".join(str(f.get(k) or "").strip().lower() for k in ("field", "product", "ai_says"))


def asked(rd: Path) -> set[tuple[str, str]]:
    return {(a["engine"], a["prompt"].strip().lower()) for a in answer_audit.load_answers(rd)}


def next_step(f: dict) -> str:
    others = [c for c in f.get("cited_by_engines", []) if not c["own"]]
    if others:
        host = answer_audit._host(others[0]["url"])
        return f"Ask {host} to correct it: the assistant cited {others[0]['url']}"
    if any(c["own"] for c in f.get("cited_by_engines", [])):
        return "Update your own cited page so it states this plainly"
    r = f.get("remediation")
    r = r[0] if isinstance(r, list) and r else r
    if isinstance(r, dict):
        r = r.get("action") or r.get("what") or r.get("where") or ""
    return str(r or "State the right answer plainly on the page it belongs to")


def watch(rd: Path, prev: Path | None = None) -> dict:
    rd = Path(rd)
    now = answer_audit.audit(rd)
    sheet = fact_sheet.build(rd)
    held = {t["topic"]: t for t in sheet["topics"] if t["status"] == "conflict"}
    before = {key(f): f for f in answer_audit.audit(Path(prev))["fix_list"]} if prev else {}
    open_, disputed = [], []
    for f in now["fix_list"]:
        truth = (f.get("correct_sourced_value") or [{}])[0]
        row = {"about": f["field"].replace("_", " "), "product": f.get("product"), "ai_says": f["ai_says"],
               "truth": truth.get("value"), "source": truth.get("source"), "assistants": f["engines"], "times": f["occurrences"],
               "example": (f.get("examples") or [""])[0], "since": "still wrong" if key(f) in before else "new", "do": next_step(f)}
        t = held.get(TOPIC.get(f["field"], ""))
        if t:
            disputed.append({**row, "truth": None, "source": None, "since": None, "your_pages": [i["value"] for i in t["says"]],
                             "do": "Tell us which answer is right, then the pages and the AI answers can be corrected"})
        else:
            open_.append(row)
    corrected, unchecked = [], []
    if prev:
        again, present = asked(rd), {key(f) for f in now["fix_list"]}
        last = answer_audit.load_answers(Path(prev))
        for k, f in before.items():
            if k in present:
                continue
            # by question text: ids are renumbered every month
            pairs = {(a["engine"], a["prompt"].strip().lower()) for a in last
                     if a["engine"] in f["engines"] and a["prompt_id"] in f["prompts"]}
            row = {"about": f["field"].replace("_", " "), "product": f.get("product"), "ai_said": f["ai_says"], "assistants": f["engines"]}
            (corrected if pairs and pairs <= again else unchecked).append(row)
    c = now["summary"]["claims"]
    return {"brand": now["brand"], "checked": now["answers_scanned"], "naming_you": now["answers_naming_brand"],
            "claims": c, "open": open_, "disputed": disputed, "corrected": corrected, "not_rechecked": unchecked,
            "compared_with": str(Path(prev).name) if prev else None}


def render_md(d: dict) -> str:
    c = d["claims"]
    L = [f"# What AI says about {d['brand']}", "",
         f"{d['checked']} answers read, {d['naming_you']} name you. {c['CORRECT']} checkable claims right, {len(d['open'])} wrong "
         f"fact(s) to correct, {c['UNVERIFIABLE']} we could not check.", ""]
    for title, rows in (("Wrong", d["open"]), ("Your own pages disagree", d["disputed"])):
        if rows:
            L.append(f"## {title}")
            for r in rows:
                who = ", ".join(r["assistants"])
                L.append(f"- {r['about']}{' of ' + r['product'] if r['product'] else ''}: AI says \"{r['ai_says']}\" ({who}, {r['times']}x"
                         + (f", {r['since']}" if r["since"] else "") + "). "
                         + (f"Right answer: {r['truth']} ({r['source']}). " if r["truth"] is not None else
                            f"Your pages say {' and '.join(r['your_pages'])}. ") + r["do"] + ".")
            L.append("")
    for title, rows in (("Corrected since last month", d["corrected"]), ("Not asked again this month", d["not_rechecked"])):
        if rows:
            L += [f"## {title}", *[f"- {r['about']}: \"{r['ai_said']}\" ({', '.join(r['assistants'])})" for r in rows], ""]
    return "\n".join(L)


def write(rd: Path, prev: Path | None = None) -> dict:
    d = watch(rd, prev)
    m = Path(rd) / "measurement"
    (m / "truth_watch.json").write_text(json.dumps(d, indent=2, ensure_ascii=False), encoding="utf-8")
    (m / "truth_watch.md").write_text(render_md(d), encoding="utf-8")
    return d


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir")
    ap.add_argument("--previous")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    try:
        d = write(Path(a.run_dir), Path(a.previous) if a.previous else None)
    except (ValueError, KeyError, OSError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    print(json.dumps(d, indent=2, ensure_ascii=False) if a.format == "json" else render_md(d))
    return 1 if d["open"] or d["disputed"] else 0


if __name__ == "__main__":
    sys.exit(main())
