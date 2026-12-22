#!/usr/bin/env python3
"""ai_services.py - run the store-facts, mystery shopper, truth watch and AI salesperson steps on one run.

    ai_services.py RUN_DIR [--previous PREVIOUS_RUN_DIR] [--format json]

Click 1 calls run() after the crawl and the answer audit; the command does the same on an existing run. Each step
that lacks what it needs is skipped with the reason. Conflicts between the store's own pages come back as questions
for the client. The AI shopping trips run only when a model is set and research.json names rivals
(``"competitor_urls": {"Rival": "https://..."}``), inside what is left of the run's spend cap.

Exit codes: 0 done (findings are in the files) - 2 not a run directory.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ai_salesperson  # noqa: E402
import fact_sheet  # noqa: E402
import geo_crawler  # noqa: E402
import mystery_shopper  # noqa: E402
import truth_watch  # noqa: E402
from close_read import jw  # noqa: E402
from connectors.base import Budget  # noqa: E402

PREFIX = "promise."
TRIPS_CAP = 5.0


def run(rd: Path, research: dict | None = None, previous: Path | None = None, runinfo: dict | None = None,
        live: bool = False, log=print) -> list[dict]:
    """Every AI service that needs no person. Returns the questions the client has to settle."""
    rd, research, runinfo = Path(rd), research or {}, runinfo if runinfo is not None else {}
    said = {k[len(PREFIX):]: v.get("value") if isinstance(v, dict) else v
            for k, v in (research.get("brand_answers") or {}).items() if k.startswith(PREFIX)}
    if said:
        jw(rd / "fact_answers.json", {**(fact_sheet.rj(rd / "fact_answers.json", {}) or {}), **said})
    sheet = fact_sheet.write(rd)
    log(f"   store facts: {len(sheet['topics'])} promises read, {sheet['conflicts']} with more than one answer")

    def step(name, fn):
        try:
            return fn()
        except (ValueError, KeyError, OSError) as e:
            log(f"   {name} skipped: {e}")

    w = step("mystery shopper", lambda: mystery_shopper.walk(rd))
    if w:
        log(f"   mystery shopper (rules): {w['walk']['clear']} of {w['walk']['of']} trips could be bought without guessing")
    rivals = [u for u in (research.get("competitor_urls") or {}).values()][:2]
    if live and rivals and (os.environ.get("GEO_SHOPPER_MODEL") or os.environ.get("GEO_READER_MODEL")) and os.environ.get("ANTHROPIC_API_KEY"):
        left = float(runinfo.get("budget_cap_usd") or 0) - float((runinfo.get("spend") or {}).get("spent_usd", 0))
        s = step("AI shopping trips", lambda: send(rd, rivals, Budget(max(0.0, min(TRIPS_CAP, left)))))
        if s:
            t, sp = s["shop"], runinfo.setdefault("spend", {"spent_usd": 0})
            sp["spent_usd"] = round(sp.get("spent_usd", 0) + t["spend"]["spent_usd"], 4)
            sp.setdefault("by_connector", {})["shopper"] = t["spend"]["spent_usd"]
            log(f"   mystery shopper (AI): bought from us {t['bought_from_us']} of {t['finished']}"
                + (f"; stopped: {t['stopped']}" if t["stopped"] else ""))
    t = step("truth watch", lambda: truth_watch.write(rd, previous))
    if t:
        log(f"   truth watch: {len(t['open'])} wrong fact(s) open, {len(t['corrected'])} corrected since last month")
    if step("AI salesperson", lambda: ai_salesperson.build(rd)):
        c = ai_salesperson.check(rd)
        log(f"   AI salesperson: knows {c['products']} products, can answer {len(c['questions']) - len(c['unanswered'])} of "
            f"{len(c['questions'])} everyday questions")
    return [{"field": PREFIX + q["topic"], "why": q["ask"]} for q in sheet["questions"]
            if q["topic"] != "customer_count"]


def overview(rd: Path) -> list[dict]:
    """The services as the approval pages show them. Reads what earlier steps wrote; a service with no result is left out."""
    rd = Path(rd)

    def j(p):
        return fact_sheet.rj(rd / p, {}) or {}

    def first(s):
        return s[:1].upper() + s[1:]

    out = []

    def add(id_, name, what, status, rows, note=None, **more):
        out.append({"id": id_, "name": name, "what": what, "status": status, "rows": rows, "note": note, **more})

    vis = j("measurement/visibility.json") or j("measurement/visibility-seed.json")
    rate = (vis.get("overall") or {}).get("mention_rate")
    add("recommended", "Get recommended", "AI assistants name your store when people ask what to buy.",
        "Named in about " + str(round(rate * 100)) + " of every 100 answers" if rate is not None else "Measured every month",
        [{"title": "Ask", "sub": "We ask AI assistants the questions your buyers ask and record who they name."},
         {"title": "Improve", "sub": "We rewrite your pages from your own facts and contact editors AI already trusts."},
         {"title": "Measure again", "sub": "You see what moved next month."}])
    m = j("measurement/mystery_shopper.json")
    w, s = m.get("walk"), m.get("shop") or {}
    if w:
        stuck: dict[str, str] = {}
        for trip in w["missions"]:
            for x in trip["steps"]:
                if not x["ok"]:
                    stuck.setdefault(x["step"], first(x["why"]))
        ai = s.get("finished")
        add("shopper", "AI mystery shopper", "An AI tries to buy from you and from your rivals. We find where it gives up. It never pays.",
            f"Bought from you on {s['bought_from_us']} of {ai} trips" if ai else f"Rules check: stuck on {w['of'] - w['clear']} of {w['of']} trips",
            [{"title": k, "sub": v} for k, v in stuck.items()],
            "An AI made these trips." if ai else "This was a check by rules. No AI has shopped the store yet.",
            heading="Where a shopper gets stuck")
    t = j("measurement/truth_watch.json")
    if t:
        c = t.get("claims") or {}
        checked, wrong = c.get("CORRECT", 0) + c.get("WRONG", 0), len(t.get("open") or [])
        add("truth", "AI truth watch", "We check what AI says about your prices, returns and products, and correct the source when it's wrong.",
            f"{wrong} wrong answer{'' if wrong == 1 else 's'} to correct" if wrong else "Nothing wrong found" if checked else "Nothing to check yet",
            [{"title": f"{t['checked']} AI answers read", "sub": f"{t['naming_you']} of them name you"},
             {"title": f"{checked} statements checked against your pages", "sub": f"{c.get('CORRECT', 0)} right, {c.get('WRONG', 0)} wrong"},
             {"title": f"{len(t.get('corrected') or [])} corrected since last month", "sub": "Counted only when the same question was asked again"}])
    f = j("measurement/fact_sheet.json")
    if f:
        n, bad = len(f.get("topics") or []), f.get("conflicts", 0)
        add("agent_ready", "Agent-ready store", "One clear answer to every buying question, in a form AI can read without guessing.",
            f"{bad} answer{'' if bad == 1 else 's'} to settle" if bad else f"{n} promise{'' if n == 1 else 's'}, no contradictions" if n else "No promises found yet",
            [{"title": x["label"], "sub": "Your pages disagree, so we need your answer" if x["status"] == "conflict" else first(str(x["answer"]))}
             for x in f.get("topics") or []], heading="What your store promises")
    k = j("measurement/salesperson_check.json")
    if k:
        qs, no = k["questions"], len(k["unanswered"])
        add("salesperson", "Your own AI salesperson", "A chat assistant on your store that answers only from confirmed facts.",
            f"Answers {len(qs) - no} of {len(qs)} everyday questions", [],
            "Ready to try. It goes on your store only when you say so.", chat=[{"q": q["q"], "a": q["text"]} for q in qs])
    a = j("assets/ads/ai-ads.json")
    if a:
        names, seen = {p: v["name"] for p, v in a["platforms"].items()}, {}
        for x in a["ads"]:
            seen.setdefault(x["headline"], {"title": x["headline"], "sub": x["body"], "where": []})["where"].append(names.get(x["platform"], x["platform"]))
        n = len(seen)
        add("ads", "Ads inside AI", "Paid spots beside AI answers, tested against regions that see no ads.",
            "Not ready to launch" if a["blockers"] else f"{n} product{'' if n == 1 else 's'} ready to advertise", list(seen.values())[:5],
            "Nothing is running and nothing has been spent. You set the budget and approve before launch.", heading="Draft ads")
    return out


def send(rd: Path, urls: list[str], budget: Budget) -> dict:
    fetch = geo_crawler.HttpFetcher(delay=1.0)
    crawls = [c for c in (geo_crawler.crawl(u, fetch, max_pages=20) for u in urls) if not c.get("error") and c.get("catalog")]
    if not crawls:
        raise ValueError("none of the rivals has a public catalogue to shop from")
    ours = fact_sheet.rj(rd / "crawl.json") or {}
    return mystery_shopper.shop(rd, crawls, 2, budget=budget, fetchers={c.get("host"): fetch for c in [ours, *crawls]})


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir")
    ap.add_argument("--previous")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    try:
        lines: list[str] = []
        qs = run(Path(a.run_dir), None, Path(a.previous) if a.previous else None, log=lines.append)
    except (ValueError, OSError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    print(json.dumps({"log": [x.strip() for x in lines], "questions": qs}, indent=2, ensure_ascii=False) if a.format == "json"
          else "\n".join([x.strip() for x in lines] + [f"ask: {q['why']}" for q in qs]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
