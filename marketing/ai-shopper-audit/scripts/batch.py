#!/usr/bin/env python3
"""A list of stores in, one finished folder per good prospect out: audit, PDF, first email and two follow-ups.

  batch.py --list stores.csv --out DIR --config campaign.json [--limit 50] [--workers 4]

Each store gets the quick scan first. One that already does well is left out, remembered, and not checked again
for 90 days. The rest are audited and sorted:
  ready    every claim was confirmed by a strict check: the words are on the product's own page, and the store's
           tool failed to give them in three wordings
  review   there is a strong lead, but it needs a person's eye
With "approval": "auto" in the config nothing waits for a person: whatever code can't confirm is cut, the next
confirmed point leads instead, and a store with nothing confirmed is left out.
Nothing is sent from here. The results are in DIR/desk/index.html. Run it again any time: finished stores are skipped. Exit codes: 0 = at least one ready or
review, 3 = none.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
import traceback
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_report  # noqa: E402
import desk  # noqa: E402
import find_aha  # noqa: E402
import preflight  # noqa: E402
import probe  # noqa: E402
import scout  # noqa: E402
import write_email  # noqa: E402
from store_io import PROFILE, Store, jw, norm, read_list, rj  # noqa: E402

AGAIN_DAYS = 90
DONE = {"ready", "review"}


def host_of(url: str) -> str:
    return Store(url, None).host


def choose(facts: list[dict]) -> tuple[list[dict], str]:
    """The product with the strongest missed fact, that fact first. Second value: why a person must look, if so."""
    ship = next((f for f in facts if f["name"] == "ship" and f["missed"]), None)
    if ship:
        return [ship], "a wrong ship date is a strong lead, but read the notice and the tool's answer side by side"
    missed = sorted((f for f in facts if f["missed"]), key=lambda f: -(f["weight"] + 3 * f["loud"]))
    if not missed:
        return [], ""
    h = missed[0]
    same = [f for f in facts if f["handle"] == h["handle"] and f is not h]
    return [h] + sorted(same, key=lambda f: not f["missed"]), ""


def leads(facts: list[dict]) -> list[list[dict]]:
    """Each missed product fact in turn, strongest first, for when nobody is there to judge the first one."""
    out, seen = [], set()
    for f in sorted((f for f in facts if f["missed"] and f["name"] != "ship"), key=lambda f: -(f["weight"] + 3 * f["loud"])):
        if (f["handle"], f["name"]) not in seen:
            seen.add((f["handle"], f["name"]))
            same = [x for x in facts if x["handle"] == f["handle"] and x is not f]
            out.append([f] + sorted(same, key=lambda x: not x["missed"]))
    return out


def facts_file(brand: str, ev: dict, picked: list[dict]) -> dict:
    out = []
    for n, f in enumerate(picked):
        d = {"id": f["name"].replace(" ", "_"), "label": f["ask"][0], "hero": n == 0, "main": bool(f.get("loud")), "ask": f["ask"] if n == 0 else f["ask"][:1],
             "site_says": f["says"], "quote": f["quote"], "url": ev["store"] + f["path"]}
        out.append({**d, "truth": f["truth"], "about": "store"} if f["name"] == "ship" else {**d, "product": f["handle"]})
    d = {"brand": brand, "facts": out, "controls": ["Do you offer free shipping?", "What is your return policy?"]}
    if picked[0]["name"] != "ship":
        d["products"] = [picked[0]["handle"]]
    return d


def strict(ev: dict, picked: list[dict], fd: dict, texts: dict[str, str]) -> list[str]:
    """Reasons this can't go out without a person looking. An empty list means every claim was confirmed by code."""
    why, hook = [], next(f for f in fd["findings"] if f["type"] == fd["hook"])
    if hook["type"] != "agent_silent":
        return [f"the main point ({hook['title'].lower()}) needs a person's judgement"]
    h = picked[0]
    if hook["asked"] < 3:
        why.append("the tool did not reply to all three wordings")
    elsewhere = [u for u, t in texts.items() if not u.endswith(h["path"]) and norm(h["quote"]) in norm(t)]
    if elsewhere and not h["loud"]:
        why.append(f"the same words are on another product's page ({elsewhere[0]}), so they may not be about this product")
    return why


def tidy(fd: dict, picked: list[dict]) -> None:
    """Keep what code can prove. Anything that needs judgement stays in the file, switched off."""
    for f in fd["findings"]:
        if f["type"] == fd["hook"]:
            continue
        if f["needs_review"] or f["type"] == "thin_description" and picked[0].get("in_description"):
            f["include"] = False


def write_all(d: Path, pdf: bool = True) -> bool:
    """The report, its PDF and the three emails, from findings.json and the names in mail.json. False = no PDF could be made."""
    fd, ev, m = rj(d / "findings.json"), rj(d / "evidence.json"), rj(d / "mail.json")
    a = SimpleNamespace(**m)
    done = True
    if pdf:
        (d / "report.html").write_text(build_report.build(d, a.agency, False, None), encoding="utf-8")
        done = bool(build_report.to_pdf(d / "report.html"))
        if done:
            shutil.move(d / "report.pdf", d / a.attach)
        (d / "email.md").write_text(write_email.compose(fd, ev, a), encoding="utf-8")
    for n, t in enumerate(write_email.followups(fd, a), 1):
        (d / f"followup{n}.md").write_text(t, encoding="utf-8")
    return done


def cut(d: Path, bad: list[dict], pdf: bool = True) -> bool:
    """Take the sections behind these failed checks out and write everything again. False = the main point is one of them, so there is nothing to save."""
    fd, types = rj(d / "findings.json"), {c.get("finding", "") for c in bad}
    if not types or "" in types or fd["hook"] in types or not (d / "mail.json").exists():
        return False
    was = {n: (d / n).read_bytes() for n in ("findings.json", "report.html", "email.md", "followup1.md", "followup2.md")}
    for f in fd["findings"]:
        if f["type"] in types:
            f.update(include=False, cut="it no longer matches their site")
    jw(d / "findings.json", fd)
    if write_all(d, pdf):
        return True
    for n, b in was.items():                                     # the old PDF still holds the cut section: put it all back
        (d / n).write_bytes(b)
    return False


def one(row: dict, out: Path, cfg: dict, today: date, fixture: str | None, delay: float) -> dict:
    d, auto = out / host_of(row["store"]), cfg.get("approval") == "auto"
    st = {"store": row["store"], "host": d.name, "checked": today.isoformat()}
    s = scout.scan(row["store"], today, fixture, delay)
    jw(d / "scout.json", s)
    st.update(score=s["score"], lead=s["leads"][0]["what"] if s["leads"] else "")
    if s["verdict"] != "audit":
        why = {"skip": "already does well" if s["tool"] else "no AI question tool to test", "maybe": "only small gaps",
               "look": s.get("note", ""), "could not read": s.get("note", "")}[s["verdict"]]
        return {**st, "status": "left out" if s["verdict"] in ("skip", "maybe") else "could not judge", "why": why}
    cuts: list[str] = []
    picked, look = choose(s["facts"])
    tries = leads(s["facts"])[:3] if auto else [picked]
    if auto and look:
        cuts.append("A ship date that looks wrong: a person has to read the holiday notice to be sure")
    if not tries or not tries[0]:
        if auto:
            return {**st, "status": "left out", "why": f"nothing certain enough to send. Worth a look by hand: {st['lead'] or 'nothing'}", "cut": cuts}
        return {**st, "status": "review", "why": f"the only strong lead is: {st['lead']}. Run the full audit by hand"}
    ev = probe.crawl(row["store"], d, 14, fixture, delay, tuple(dict.fromkeys(f["path"] for f in s["facts"])))
    brand = row.get("brand") or re.split(r"\s[|–—-]\s", ev["name"])[0].strip() or d.name
    country = (row.get("country") or ev.get("country") or "").upper()
    abroad = "" if country in cfg.get("countries", ["US"]) else f"the store is in {country or 'an unknown country'}, which is not in \"countries\""
    if auto and abroad:
        return {**st, "status": "left out", "why": abroad, "brand": brand, "country": country}
    keep = {p["url"]: norm(p["text"]) for p in ev["pages"]}
    shops = {u: t for u, t in keep.items() if "/products/" in u}
    crawled, fd, why, note = json.dumps(ev), None, [], ""
    for picked in tries:
        picked = picked[:1] + [f for f in picked[1:6] if norm(f["quote"]) in keep.get(ev["store"] + f["path"], "")]
        if norm(picked[0]["quote"]) not in keep.get(ev["store"] + picked[0]["path"], ""):
            why = ["the page changed while it was being read; run it again"]
            continue
        jw(d / "evidence.json", json.loads(crawled))             # each try starts from the pages alone
        facts, note = facts_file(brand, ev, picked), ""
        fx = (rj(fixture) or {}).get("searches") if fixture else None
        if fx is not None or not fixture and os.environ.get("BRAVE_SEARCH_KEY"):
            cat = probe.category(ev, picked[0].get("handle", ""), row.get("category", ""))
            try:
                facts["searches"] = probe.run_searches(ev, brand, probe.buyer_searches(cat, picked[0]["name"], picked[0]["says"]), fx) if cat else []
                note = "" if cat else "no search check: the store doesn't say what kind of product it sells (add a \"category\" column to the list)"
            except OSError as e:                                 # a missing extra must not stop a good audit
                note = f"no search check: {e}"
        jw(d / "facts.json", facts)
        ev = probe.ask(d, delay, PROFILE)
        for a in ev["answers"]:                                  # an answer that states the fact counts, however it is hedged
            if a["status"] == "silent" and scout.gives(a["id"].replace("_", " "), a["a"]):
                a["status"] = "answered"
        fd = find_aha.findings(ev, rj(d / "facts.json"), today)
        if not fd["hook"]:
            why = ["the full check found no strong aha: the tool got there in another wording"]
            continue
        tidy(fd, picked)
        why = ([look] if look and not auto else []) + strict(ev, picked, fd, shops)
        if not why:
            break
    if not fd or auto and why:
        return {**st, "status": "left out" if fd else "could not judge" if auto else "review", "why": "; ".join(why), "brand": brand, "cut": cuts}
    if not fd["hook"]:
        return {**st, "status": "left out", "why": why[0]}
    if abroad:
        why.append(abroad)
    if not ev["style"]["guess"].get("sure") and not (d / "theme.json").exists():
        if auto:                                                 # plain is safe; a wrong brand colour is not
            ev["style"]["guess"] = probe.palette("")
            cuts.append("Brand colours: not clear from their site, so the report is plain black and white")
        else:
            why.append("the brand's main colour is not clear from its site: open the PDF next to their home page, and set the right colours in theme.json if they differ")
    jw(d / "evidence.json", ev)
    if not why:
        for f in fd["findings"]:
            f["needs_review"] = False
    jw(d / "findings.json", fd)
    who, attach = cfg.get("sender", {}), cfg.get("attach", True)
    attach = sum(map(ord, d.name)) % 2 == 0 if attach == "test" else bool(attach)
    name = re.sub(r"[^A-Za-z0-9]+", "-", brand).strip("-") + "-AI-shopper-check.pdf"
    jw(d / "mail.json", {"to": row.get("email"), "name": row.get("first_name") or f"{brand} team", "sender": who.get("name") or "[your name]",
                         "agency": who.get("agency") or "[agency name]", "website": who.get("website") or "[website]", "address": who.get("address") or "[business mailing address]",
                         "attach": name, "no_attach": not attach, "opener": row.get("note") or f"We check how stores look to AI shopping assistants, and this week we looked at {brand}."})
    if not write_all(d):
        why.append("no PDF was made: Chrome is missing on this machine")

    def failed() -> list[dict]:
        return [c for c in preflight.check(d, fixture, delay, PROFILE) if not c["ok"] and not c["check"].startswith("checked by hand")]
    bad = failed()
    if auto and bad and cut(d, bad):
        bad = failed()
    why += [f"{c['check']}: {c['detail']}" for c in bad]
    return {**st, "status": "review" if why else "ready", "why": "; ".join(why), "brand": brand, "country": country, "note": note, "cut": cuts, "pdf": name if (d / name).exists() else "",
            "email": row.get("email") or write_email.contact(ev), "attach": attach, "preflight": today.isoformat()}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--list", type=Path, required=True, help="one address a line, or a CSV: store, email, first_name, note, country, category")
    ap.add_argument("--out", type=Path, required=True, help="keep it out of the repository: it holds real companies' data")
    ap.add_argument("--config", type=Path, help="campaign.json (see assets/campaign.example.json)")
    ap.add_argument("--limit", type=int, default=0, help="stop after this many new stores")
    ap.add_argument("--workers", type=int, default=4, help="stores checked at the same time (default 4)")
    ap.add_argument("--again", action="store_true", help="redo stores that already have a result")
    ap.add_argument("--fixture", help="offline JSON fixture instead of the live site")
    ap.add_argument("--delay", type=float, default=0.4)
    ap.add_argument("--today", type=date.fromisoformat, default=date.today())
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    cfg = (rj(a.config) if a.config else {}) or {}
    seen = {r["host"]: r for r in rj(a.out / "batch.json", [])}
    old = (a.today - timedelta(days=AGAIN_DAYS)).isoformat()
    todo = []
    for row in read_list(a.list):
        try:
            h = host_of(row["store"])
        except ValueError as err:
            print(f"skipped: {err}", file=sys.stderr)
            continue
        was = seen.get(h)
        if a.again or not was or was["status"] == "could not judge" or was["status"] == "left out" and was["checked"] < old:
            todo.append(row)
    todo = todo[:a.limit or None]

    def run(row: dict) -> dict:
        try:
            r = one(row, a.out, cfg, a.today, a.fixture, a.delay)
        except (Exception, SystemExit) as err:                   # one odd store must not stop the list
            if not isinstance(err, SystemExit):
                traceback.print_exc()
            r = {"store": row["store"], "host": host_of(row["store"]), "checked": a.today.isoformat(), "score": 0, "status": "could not judge", "why": str(err)[:200]}
        print(f"{r['status']:<15} {r['host']}" + (f"  {r['why'][:140]}" if r["why"] else ""), file=sys.stderr if a.json else sys.stdout, flush=True)
        return r
    with ThreadPoolExecutor(max(1, a.workers)) as ex:
        for r in ex.map(run, todo):
            seen[r["host"]] = r
            jw(a.out / "batch.json", list(seen.values()))         # saved as it goes, so a stop loses nothing
    rows = list(seen.values())
    page = desk.write(a.out, cfg)
    good = sum(r["status"] in DONE for r in rows)
    print(json.dumps(rows, indent=1, ensure_ascii=False) if a.json else f"\n{sum(r['status'] == 'ready' for r in rows)} ready, "
          f"{sum(r['status'] == 'review' for r in rows)} to look at, {len(rows) - good} left out. See them all in {page}")
    return 0 if good else 3


if __name__ == "__main__":
    sys.exit(main())
