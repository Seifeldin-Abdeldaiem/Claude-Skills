#!/usr/bin/env python3
"""A list of stores in, one finished folder per good prospect out: audit, PDF, first email and two follow-ups.

  batch.py --list stores.csv --out DIR --config campaign.json [--limit 50] [--workers 4]

Each store gets the quick scan first. One that already does well is left out, remembered, and not checked again
for 90 days. The rest are audited and sorted:
  ready    every claim was confirmed by a strict check: the words are on the product's own page, and the store's
           tool failed to give them in three wordings
  review   there is a strong lead, but it needs a person's eye (see the reasons in review.html)
Nothing is sent. Run it again any time: finished stores are skipped. Exit codes: 0 = at least one ready or
review, 3 = none.
"""
from __future__ import annotations

import argparse
import html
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


def one(row: dict, out: Path, cfg: dict, today: date, fixture: str | None, delay: float) -> dict:
    d = out / host_of(row["store"])
    st = {"store": row["store"], "host": d.name, "checked": today.isoformat()}
    s = scout.scan(row["store"], today, fixture, delay)
    jw(d / "scout.json", s)
    st.update(score=s["score"], lead=s["leads"][0]["what"] if s["leads"] else "")
    if s["verdict"] != "audit":
        why = {"skip": "already does well" if s["tool"] else "no AI question tool to test", "maybe": "only small gaps",
               "look": s.get("note", ""), "could not read": s.get("note", "")}[s["verdict"]]
        return {**st, "status": "left out" if s["verdict"] in ("skip", "maybe") else "could not judge", "why": why}
    picked, look = choose(s["facts"])
    if not picked:
        return {**st, "status": "review", "why": f"the only strong lead is: {st['lead']}. Run the full audit by hand"}
    ev = probe.crawl(row["store"], d, 14, fixture, delay, tuple(dict.fromkeys(f["path"] for f in s["facts"])))
    brand = row.get("brand") or re.split(r"\s[|–—-]\s", ev["name"])[0].strip() or d.name
    keep = {p["url"]: norm(p["text"]) for p in ev["pages"]}
    picked = picked[:1] + [f for f in picked[1:6] if norm(f["quote"]) in keep.get(ev["store"] + f["path"], "")]
    if norm(picked[0]["quote"]) not in keep.get(ev["store"] + picked[0]["path"], ""):
        return {**st, "status": "review", "why": "the page changed while it was being read; run it again"}
    facts, note = facts_file(brand, ev, picked), ""
    fx = (rj(fixture) or {}).get("searches") if fixture else None
    if fx is not None or not fixture and os.environ.get("BRAVE_SEARCH_KEY"):
        cat = probe.category(ev, picked[0].get("handle", ""), row.get("category", ""))
        try:
            facts["searches"] = probe.run_searches(ev, brand, probe.buyer_searches(cat, picked[0]["name"], picked[0]["says"]), fx) if cat else []
            note = "" if cat else "no search check: the store doesn't say what kind of product it sells (add a \"category\" column to the list)"
        except OSError as e:                                     # a missing extra must not stop a good audit
            note = f"no search check: {e}"
    jw(d / "facts.json", facts)
    ev = probe.ask(d, delay, PROFILE)
    for a in ev["answers"]:                                      # an answer that states the fact counts, however it is hedged
        if a["status"] == "silent" and scout.gives(a["id"].replace("_", " "), a["a"]):
            a["status"] = "answered"
    jw(d / "evidence.json", ev)
    fd = find_aha.findings(ev, rj(d / "facts.json"), today)
    if not fd["hook"]:
        return {**st, "status": "left out", "why": "the full check found no strong aha: the tool got there in another wording"}
    tidy(fd, picked)
    why = ([look] if look else []) + strict(ev, picked, fd, {u: t for u, t in keep.items() if "/products/" in u})
    who = cfg.get("sender", {})
    country = (row.get("country") or ev.get("country") or "").upper()
    if country not in cfg.get("countries", ["US"]):
        why.append(f"the store is in {country or 'an unknown country'}, which is not in \"countries\"")
    if not ev["style"]["guess"].get("sure") and not (d / "theme.json").exists():
        why.append("the brand's main colour is not clear from its site: open the PDF next to their home page, and set the right colours in theme.json if they differ")
    if not why:
        for f in fd["findings"]:
            f["needs_review"] = False
    jw(d / "findings.json", fd)
    agency = who.get("agency") or "[agency name]"
    (d / "report.html").write_text(build_report.build(d, agency, False, None), encoding="utf-8")
    name = re.sub(r"[^A-Za-z0-9]+", "-", brand).strip("-") + "-AI-shopper-check.pdf"
    attach = cfg.get("attach", True)
    attach = sum(map(ord, d.name)) % 2 == 0 if attach == "test" else bool(attach)
    if build_report.to_pdf(d / "report.html"):
        shutil.move(d / "report.pdf", d / name)
    else:
        why.append("no PDF was made: Chrome is missing on this machine")
    a = SimpleNamespace(to=row.get("email"), name=row.get("first_name") or f"{brand} team", sender=who.get("name") or "[your name]", agency=agency,
                        website=who.get("website") or "[website]", address=who.get("address") or "[business mailing address]", attach=name, no_attach=not attach,
                        opener=row.get("note") or f"We check how stores look to AI shopping assistants, and this week we looked at {brand}.")
    (d / "email.md").write_text(write_email.compose(fd, ev, a), encoding="utf-8")
    for n, t in enumerate(write_email.followups(fd, a), 1):
        (d / f"followup{n}.md").write_text(t, encoding="utf-8")
    bad = [c for c in preflight.check(d, fixture, delay, PROFILE) if not c["ok"] and not c["check"].startswith("checked by hand")]
    why += [f"{c['check']}: {c['detail']}" for c in bad]
    return {**st, "status": "review" if why else "ready", "why": "; ".join(why), "brand": brand, "country": country, "note": note, "pdf": name if (d / name).exists() else "",
            "email": a.to or write_email.contact(ev), "attach": attach, "preflight": today.isoformat()}


def sheet(rows: list[dict], out: Path) -> Path:
    """One page to skim before approving: what each email claims, next to the page and the tool's answer it rests on."""
    e, cards = html.escape, ""
    order = {"review": 0, "ready": 1}
    for r in sorted((r for r in rows if r["status"] in DONE), key=lambda r: (order[r["status"]], -r["score"])):
        d = out / r["host"]
        fd, mail = rj(d / "findings.json"), d / "email.md"
        hook = next((f for f in (fd or {}).get("findings", []) if f["type"] == fd["hook"]), None)
        cards += f'<section class="{r["status"]}"><h2>{e(r.get("brand") or r["host"])} <small>{r["status"]} · {r["score"]}</small></h2>'
        if r["why"]:
            cards += f"<p><b>Look at:</b> {e(r['why'])}</p>"
        look = {**(rj(d / "evidence.json") or {"style": {"guess": {}}})["style"]["guess"], **(rj(d / "theme.json") or {})}
        cards += "<p>Report colours: " + "".join(f'<span class="c" style="background:{e(str(look[k]))}"></span>' for k in ("dark", "accent", "soft", "paper") if look.get(k)) \
            + f' <a href="{e(r["store"] if "//" in r["store"] else "https://" + r["store"])}">compare with their site</a></p>'
        if r.get("note"):
            cards += f"<p>{e(r['note'])}</p>"
        if hook and hook.get("quotes"):
            q = hook["quotes"][0]
            cards += (f'<table><tr><th>Their page says</th><th>Their AI tool said</th></tr><tr><td>{e(q["quote"])}<br><a href="{e(q["url"])}">open the page</a></td>'
                      f'<td><i>{e(hook["hook"]["question"])}</i><br>{e(hook["hook"]["answer"])}</td></tr></table>')
        off = [f for f in (fd or {}).get("findings", []) if not f["include"]]
        if off:
            cards += "<p><b>Also spotted, left out until you check:</b></p><ul>" + "".join(f"<li>{e(f['title'])}: {e('; '.join(' / '.join(map(str, x)) for x in (f.get('table') or {}).get('rows', [])[:4]) or f['wrong'])}</li>" for f in off) + "</ul>"
        if mail.exists():
            pdf = f'<a href="{e(r["host"])}/{e(r["pdf"])}">open the PDF</a>' if r.get("pdf") else ""
            cards += f"<details><summary>Email to {e(r.get('email', ''))}</summary><pre>{e(mail.read_text(encoding='utf-8'))}</pre></details>{pdf}"
        cards += "</section>"
    gone = "".join(f"<li>{e(r['host'])}: {e(r['why'])}</li>" for r in rows if r["status"] not in DONE)
    n = {s: sum(r["status"] == s for r in rows) for s in ("ready", "review", "left out", "could not judge")}
    p = out / "review.html"
    p.write_text('<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Batch review</title><style>'
                 "body{font:16px/1.5 system-ui,sans-serif;max-width:820px;margin:0 auto;padding:24px 16px;background:#f6f6f3;color:#1c1c1a}section{background:#fff;border-left:5px solid #2f7d4f;"
                 "border-radius:8px;padding:6px 18px 14px;margin:0 0 16px}.c{display:inline-block;width:26px;height:18px;border:1px solid #bbb;margin-right:4px;vertical-align:-4px}.review{border-color:#c77700}h2{font-size:19px;margin:10px 0 6px}small{font-weight:400;color:#666}table{width:100%;border-collapse:"
                 "collapse;table-layout:fixed}th,td{text-align:left;vertical-align:top;padding:6px 10px 6px 0;overflow-wrap:anywhere}pre{white-space:pre-wrap;font:inherit;background:#f6f6f3;padding:12px;"
                 f'border-radius:6px}}</style><h1>{n["ready"]} ready, {n["review"]} to look at</h1><p>{n["left out"]} left out, {n["could not judge"]} could not be judged. Nothing has been sent.</p>'
                 f"{cards}<h2>Left out</h2><ul>{gone or '<li>none</li>'}</ul></html>\n", encoding="utf-8")
    return p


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
    page = sheet(rows, a.out)
    good = sum(r["status"] in DONE for r in rows)
    print(json.dumps(rows, indent=1, ensure_ascii=False) if a.json else f"\n{sum(r['status'] == 'ready' for r in rows)} ready, "
          f"{sum(r['status'] == 'review' for r in rows)} to look at, {len(rows) - good} left out. Skim {page} before you approve anything.")
    return 0 if good else 3


if __name__ == "__main__":
    sys.exit(main())
