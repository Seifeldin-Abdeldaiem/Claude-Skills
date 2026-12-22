#!/usr/bin/env python3
"""Step 7, on the morning you send: is every claim still true, and is the draft safe to send?

Re-asks the hook question, re-reads every quoted page, and checks the report and email.
Exit codes: 0 = ready to send, 1 = something must change first.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from store_io import PROFILE, Store, norm, rj, silent, visible_text  # noqa: E402

BANNED = [(r"\b(?:chatgpt|gemini|perplexity|copilot|claude|grok|siri|alexa)\b[^.]{0,40}\b(?:can[’']?t|cannot|doesn[’']?t|won[’']?t|never)\b",
           "says a named assistant fails; you only tested the store's own tool"),
          (r"\bguarantee(?:d|s)?\b[^.]{0,30}\b(?:rank|sales|recommend|results?|traffic)", "promises a result"),
          (r"\b(?:you[’']re|you are) losing (?:sales|customers|money)\b|\blosing \$", "claims a loss nobody measured"),
          (r"\b(?:act now|urgent|last chance|limited time only)\b", "pressures the reader")]


def check(d: Path, fixture: str | None, delay: float, profile: str) -> list[dict]:
    fd, ev, out = rj(d / "findings.json"), rj(d / "evidence.json"), []
    if not fd or not ev:
        raise SystemExit(f"error: run find_aha.py on {d} first")

    def add(ok: bool, what: str, detail: str = "", finding: str = "") -> None:
        out.append({"ok": bool(ok), "check": what, "detail": "" if ok else detail, "finding": finding})      # finding: the section this check is about
    st = Store(ev["store"], fixture or ev.get("fixture"), delay, profile)
    fs = [f for f in fd["findings"] if f["include"]]
    hook = next((f for f in fs if f["type"] == fd["hook"]), None)
    add(hook, "there is a hook", "no hook: do not send")
    if hook and hook["type"] == "agent_silent":
        now = st.ask(hook["hook"]["question"], hook.get("product", ""))
        add(now and silent(now), "the store's tool still gives no answer", f"it now says: {now!r}" if now else "the tool gave no reply; try again later")
    if hook and hook["type"] == "agent_wrong":
        now = st.ask(hook["hook"]["question"], hook.get("product", ""))
        add(now and not any(norm(t) in norm(now) for t in hook["truth"]), "the store's tool still gets it wrong",
            f"it now says: {now!r}" if now else "the tool gave no reply; try again later")
    stock = [f["type"] for f in fs if f["type"] in ("thin_description", "pack_price")]
    if stock:
        try:
            live = json.loads(st.get("/products.json?limit=250&page=1")[1] or "{}").get("products", [])
        except ValueError:
            live = []
        was = {p["handle"]: p for p in ev["products"]}
        for kind in dict.fromkeys(stock):
            moved = [p["title"] for p in live if p["handle"] in was and (
                visible_text(p.get("body_html") or "") != was[p["handle"]]["description"] if kind == "thin_description"
                else [float(v["price"]) for v in p["variants"]] != [v["price"] for v in was[p["handle"]]["variants"]])]
            add(live and not moved, ("descriptions" if kind == "thin_description" else "prices") + " are unchanged",
                f"changed since the audit: {', '.join(moved[:4])}" if live else "could not read product data; try again later", kind)
    if any(f["type"] == "not_found" for f in fs):
        old = (date.today() - date.fromisoformat(fd["date"])).days
        add(old <= 14, "the web searches are recent", f"they are {old} days old: search again", "not_found")
    cache: dict[str, str] = {}
    for kind, q in [(f["type"], q) for f in fs for q in f["quotes"]]:
        if q["url"] not in cache:
            cache[q["url"]] = norm(visible_text(st.get(q["url"])[1]))
        add(norm(q["quote"]) in cache[q["url"]], f"still on the page: “{q['quote'][:50]}”", f"not found now on {q['url']}", kind)
    for f in fs:
        add(not f["needs_review"], f"checked by hand: {f['title']}", "look at it, then set needs_review to false (or include to false) in findings.json")
    rep = d / "report.html"
    texts = {"report": html.unescape(re.sub(r"<style.*?</style>|<[^>]+>", " ", re.sub(r"</?mark>", "", rep.read_text(encoding="utf-8")), flags=re.S)) if rep.exists() else "",
             "email": (d / "email.md").read_text(encoding="utf-8") if (d / "email.md").exists() else ""}
    for p in sorted(d.glob("followup*.md")):
        texts[p.stem.replace("followup", "follow-up ")] = p.read_text(encoding="utf-8")
    for name, t in texts.items():
        add(t, f"{name} exists", "build it first")
        if not t:
            continue
        add(not re.search(r"\[[a-z][^\]]{2,60}\]", t), f"{name}: nothing left to fill in", "a [placeholder] is still there")
        for rx, why in BANNED:
            m = re.search(rx, t.replace("We did not test ChatGPT or other assistants directly.", ""), re.I)
            add(not m, f"{name}: nothing that {why.split(';')[0]}", f"{m.group(0)!r}: {why}" if m else "")
        if name.startswith("follow-up"):
            add(re.search(r"won't write again|unsubscribe|opt out", t, re.I), f"{name}: easy way to say no", "add an opt-out line")
        elif hook:
            full, short = norm(hook["hook"]["answer"]), norm(hook["hook"].get("short") or "")   # short: an exact part, for the email
            add(full in norm(t) or name == "email" and short and short in full and short in norm(t), f"{name}: quotes the hook word for word", "the quote was changed")
    m = texts["email"]
    if m:
        add(re.search(r"won't write again|unsubscribe|opt out", m, re.I), "email: easy way to say no", "add an opt-out line")
        add(len(re.findall(r"\w+", m)) <= 260, "email: short enough to read in a minute", "cut it to about 200 words")
        add(re.search(r"\*\*To:\*\* \S+@\S+", m), "email: goes to a published address", "no address")
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dir", type=Path)
    ap.add_argument("--fixture", help="offline fixture instead of the live site")
    ap.add_argument("--delay", type=float, default=0.5)
    ap.add_argument("--agent-profile", default=PROFILE)
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    r = check(a.dir, a.fixture, a.delay, a.agent_profile)
    bad = [x for x in r if not x["ok"]]
    if a.json:
        print(json.dumps({"ready": not bad, "checks": r}, indent=1, ensure_ascii=False))
    else:
        for x in r:
            print(("ok    " if x["ok"] else "STOP  ") + x["check"] + (f"\n      {x['detail']}" if x["detail"] else ""))
        print("\nready to send" if not bad else f"\nnot ready: {len(bad)} thing(s) to fix")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
