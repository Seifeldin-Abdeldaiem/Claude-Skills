#!/usr/bin/env python3
"""Step 4: turn evidence into findings, and pick the one that lands in 30 seconds.

Writes DIR/findings.json. Edit the wording there; the report and email are built from it.
Exit codes: 0 = a hook was found, 3 = no strong hook (don't pitch this store on this).
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from store_io import jw, norm, rj  # noqa: E402

HOOK_MIN = 60
LEFTOVER = [(r"proposal preview[^.]{0,80}", "an internal proposal note"), (r"lorem ipsum[^.]{0,40}", "placeholder text"),
            (r"translation missing:? ?[\w.]*", "a missing translation"), (r"give your customers a summary of your blog post", "template text"),
            (r"this is where the product description will appear", "template text"), (r"\bnot live\b[^.]{0,50}", "an internal note")]
MIXED = re.compile(r"variety|bundle|sampler|mix(?:ed)?\b|assort|trial|gift", re.I)


def units(title: str) -> int | None:
    """'10-Pack' -> 10; '20 Choc + 10 Oat' -> 30; anything unclear -> None."""
    m = re.fullmatch(r"\s*(\d{1,3})[\s-]*(?:pack|pk|ct|count|bars?|bags?|cans?|bottles?|servings?|pieces?)s?\s*", title, re.I)
    if m:
        return int(m.group(1))
    parts = re.split(r"\s*\+\s*", title)
    if len(parts) > 1 and all(re.match(r"\s*\d{1,3}\s+[A-Za-z]", p) for p in parts):
        return sum(int(re.match(r"\s*(\d+)", p).group(1)) for p in parts)
    return None


def finding(kind, score, title, wrong, why, fix, **kw) -> dict:
    return {"type": kind, "score": score, "title": title, "wrong": wrong, "why": why, "fix": fix, "include": True,
            "needs_review": False, "quotes": [], **kw}


def agent_answers(ev: dict, facts: dict) -> list[dict]:
    """The hook when every wording of the hero question gets a wrong answer, or none at all."""
    rows, hero = [], None
    for f in facts["facts"]:
        got = [a for a in ev["answers"] if a["id"] == f["id"] and a["status"] != "no answer"]
        if not got:
            continue
        gone, wrong = all(a["status"] == "silent" for a in got), got[0]["status"] == "wrong" and all(a["status"] != "answered" for a in got)
        rows.append({"label": f["label"], "site": f["site_says"], "silent": gone, "said": f.get("tool_said") or (
            "Doesn’t say" if gone else "Wrong answer" if wrong else "Answered"), "bad": gone or wrong})
        if f.get("hero"):
            hero = (f, got, gone, wrong)
    if not hero or not (hero[2] or hero[3]):
        return []
    f, got, _, wrong = hero
    n = sum(r["bad"] for r in rows)
    ok = [a["q"] for a in ev["answers"] if a["id"] == "control" and a["status"] == "answered"]
    if wrong:
        return [finding("agent_wrong", 110 if len(got) >= 3 else 60, "Your store’s AI tool gives shoppers the wrong answer",
                        f"Your site says: “{f['quote']}”. The tool never mentioned it, in {len(got)} tries.",
                        "A person sees it on your site. An AI shopper that relies on your store’s tool passes the wrong answer on, and its "
                        "buyer has no reason to doubt it.",
                        f"Put “{f['site_says']}” where the tool reads it, then ask the same questions again.", needs_review=True,
                        hook={"headline": "We asked your store’s AI tool one question.", "question": got[0]["q"], "answer": got[0]["a"],
                              "caption": "Word-for-word answer from the tool your store offers to AI shopping agents."},
                        truth=f["truth"], site_says=f["site_says"], product=got[0].get("product", ""), facts=rows, asked=len(got),
                        also_answered=ok, quotes=[{"quote": f["quote"], "url": f["url"]}])]
    main = f.get("main", True)                 # False: a basic buyer question, not what the brand is known for
    return [finding("agent_silent", 100 if len(got) >= 3 else 55, "Your store’s AI tool doesn’t know your main selling point" if main
                    else "Your store’s AI tool can’t answer a basic buyer question",
                    f"We asked for {len(rows)} facts a buyer would want. A person can find {'both' if len(rows) == 2 else 'all of them'} on your site. "
                    f"The AI tool could not answer {('either' if n == 2 else 'any of them') if n == len(rows) else f'{n} of them'}."
                    if len(rows) > 1 else "A person can find the answer on your site. The AI tool could not give it.",
                    "A person sees the photos, the label and the page. An AI shopper that relies on your store’s tool gets “doesn’t say”. "
                    f"If it can’t confirm “{f['site_says']}”, it has little reason to pick {facts['brand']} over a product that says so.",
                    "Put these facts, in plain words, in each product’s description. Then ask the tool the same questions again.",
                    hook={"headline": "We asked your store’s AI tool one question.", "question": got[0]["q"], "answer": got[0]["a"],
                          "caption": "Word-for-word answer from the tool your store offers to AI shopping agents."},
                    main=main, product=got[0].get("product", ""), facts=rows, asked=len(got), also_answered=ok, quotes=[{"quote": f["quote"], "url": f["url"]}])]


def descriptions(ev: dict, facts: dict) -> list[dict]:
    hero = next(f for f in facts["facts"] if f.get("hero"))
    if hero.get("about") == "store":           # shipping, returns: no product description should carry it
        return []
    hidden = {p["url"].split("/products/")[-1] for p in ev["pages"] if p["noindex"] and "/products/" in p["url"]}
    shown = [p for p in ev["products"] if p["handle"] not in hidden]
    only = facts.get("products")               # limit to the products that really carry the hero fact
    shown = [p for p in shown if not only or p["handle"] in only]
    val = norm(hero["site_says"])
    thin = [p for p in shown if val not in norm(p["title"] + " " + p["description"])]
    if not thin:
        return []
    empty = [p for p in thin if not p["description"]]
    cards = [{"name": p["title"], "text": p["description"][:320] or "(empty)"} for p in sorted(thin, key=lambda p: not p["description"])[:2]]
    return [finding("thin_description", 65 if empty else 55, "Your descriptions leave out the facts",
                    f"{len(thin)} of {len(shown)} product descriptions never give “{hero['site_says']}”"
                    + (f", and {len(empty)} {'is' if len(empty) == 1 else 'are'} empty" if empty else "") + ". Here is what the product data says today:",
                    "Your real details sit elsewhere on the page. A person scrolls down and finds them. "
                    "A tool that works from the product data does not.",
                    f"Write the plain facts into each description, starting with “{hero['site_says']}”.", cards=cards,
                    hook={"headline": "Here is all your store’s product data says.", "question": cards[0]["name"], "answer": cards[0]["text"],
                          "caption": "Word-for-word from your public product data."})]


def pack_prices(ev: dict) -> list[dict]:
    out = []
    for p in ev["products"]:
        v = sorted((units(x["title"]), x["price"], x["title"]) for x in p["variants"] if units(x["title"]) and x["available"] and x["price"] > 0)
        odd = [(a, b) for i, a in enumerate(v) for b in v[i + 1:] if a[0] < b[0] and a[1] > b[1]]
        if odd:
            a, b = odd[0]
            rows = [[f"{n} ({t})", f"${pr:,.2f}", f"${pr / n:,.2f}"] for n, pr, t in dict.fromkeys(v)]
            out.append(finding("pack_price", 65, "Your pack prices look like a mistake", f"{p['title']}: {a[0]} costs more than {b[0]}.",
                               f"An AI comparing unit prices sees {a[0]} costing more than {b[0]}, with no reason given.",
                               "Correct the price, or mark the lower one clearly as a sale.",
                               table={"head": ["Pack", "Price", "Each"], "rows": rows},
                               hook={"headline": f"In your store, {a[0]} costs more than {b[0]}.", "question": f"Which {p['title']} is the better deal?",
                                     "answer": f"{a[0]} for ${a[1]:,.2f}. {b[0]} for ${b[1]:,.2f}.", "caption": "Prices from your public product data."}))
    return out[:1]


def tags(ev: dict) -> list[dict]:
    out = []
    for p in ev["products"]:
        own = re.sub(r"[^a-z0-9]", "", norm(" ".join([p["title"], p["handle"], *(v["title"] for v in p["variants"])])))
        for t in p["tags"]:
            words = norm(t).split()
            if len(words) < 2 or MIXED.search(p["title"]) or any(re.sub(r"[^a-z0-9]", "", w) in own for w in words):
                continue
            other = next((o for o in ev["products"] if o is not p and norm(t) in norm(o["title"])), None)
            if other:
                out.append([p["title"], t])
    if not out:
        return []
    return [finding("wrong_tag", 50, "Some products are labelled as something else", "These tags name a different product:",
                    "Tags are part of the data shopping tools read. A wrong one can put the wrong product in front of a buyer.",
                    "Correct or remove the tags.", table={"head": ["Product", "Tagged as"], "rows": out[:5]}, needs_review=True)]


def contradictions(ev: dict, facts: dict) -> list[dict]:
    seen: dict[str, dict[str, str]] = {"Free shipping": {}, "Rating": {}}
    for p in ev["pages"]:
        if p["noindex"] or re.search(r"wholesale|b2b", p["url"] + p["title"], re.I):
            continue
        t = p["text"]
        for m in re.finditer(r"free (?:[\w.]+ ){0,3}shipping[^.!?]{0,40}?(?:over|above|of|on orders|orders)\s*([$£€])\s?(\d+)", t, re.I):
            seen["Free shipping"].setdefault(f"Over {m.group(1)}{m.group(2)}", p["title"])
        for m in re.finditer(r"\b([345]\.\d)\s*(?:/ ?5\b|out of 5\b)", t):
            seen["Rating"].setdefault(f"{m.group(1)} out of 5", p["title"])
    rows = [[k] + [f"{v} ({w})" for v, w in list(d.items())[:2]] for k, d in seen.items() if len(d) > 1]
    rows += [[c["topic"], c["one"], c["other"]] for c in facts.get("conflicts", [])]
    if not rows:
        return []
    ok = " ".join(a["q"].lower() for a in ev["answers"] if a["id"] == "control" and a["status"] == "answered")
    settled = [r[0] for r in rows if any(w in ok for w in norm(r[0]).split() if len(w) > 4)]
    return [finding("conflict", 45, "Your pages give different answers", "The same question gets a different answer depending on the page.",
                    "A person sees one page. An AI may read several, and may not know which answer is right.",
                    "Pick one true answer for each and use the same words everywhere.",
                    table={"head": ["Question", "One place says", "Another says"], "rows": rows[:7]}, needs_review=True,
                    note=(f"The store’s tool answered a question on: {', '.join(settled)}. Check that answer before you claim this trips up an AI."
                          if settled else ""))]


def leftovers(ev: dict, today: date) -> list[dict]:
    items, quotes, seen = [], [], set()
    for p in ev["pages"]:
        for rx, what in LEFTOVER:
            m = re.search(rx, p["text"], re.I)
            if m and what not in seen and not (what == "an internal note" and "an internal proposal note" in seen):
                seen.add(what)
                q = m.group(0).strip()
                items.append(f"“{q}” is in the code of {p['title']} ({what}).")
                quotes.append({"quote": q, "url": p["url"]})
        m = re.search(r"\border by (\d{1,2})/(\d{1,2})\b", p["text"], re.I)
        if m and "date" not in seen:
            try:
                late = 0 < (today - date(today.year, int(m.group(1)), int(m.group(2)))).days < 120
            except ValueError:
                late = False
            if late:
                seen.add("date")
                items.append(f"“{m.group(0)}” is still in the page code, and that date has passed.")
                quotes.append({"quote": m.group(0), "url": p["url"]})
    if not items:
        return []
    return [finding("leftover", 40, "Old notes are still in your page code", "These are in the code crawlers receive, whether or not shoppers can see them:",
                    "Many crawlers read the code, not the finished page. They may quote an old note.", "Delete them from the theme.",
                    items=items[:5], quotes=quotes[:5])]


def searches(facts: dict) -> list[dict]:
    s = facts.get("searches") or []
    miss = [x for x in s if not x["included"]]
    if len(miss) < 3 or len(miss) < len(s):
        return []
    names = [n for x in s for n in x["came_up"]]
    top = max(set(names), key=names.count) if names else None
    engine = s[0].get("engine", "")
    lead = f" {top} came up in {sum(top in x['came_up'] for x in s)}." if top else ""
    return [finding("not_found", 70, f"Buyers’ searches don’t bring up {facts['brand']}",
                    f"We tried {len(s)} web searches a buyer might make{f' ({engine}, first 10 results)' if engine else ''}.{lead} {facts['brand']} did not come up.",
                    "An assistant that searches the web can only suggest products it comes across.",
                    "Get named on pages that already rank: stockists’ product pages, reviews and “best of” lists.",
                    table={"head": ["Search", "What came up"], "rows": [[x["q"], ", ".join(x["came_up"]) or "No brand"] for x in s]},
                    hook={"headline": f"We searched for what you sell. {facts['brand']} didn’t come up.", "question": s[0]["q"],
                          "answer": ", ".join(s[0]["came_up"]) or "No brand came up.", "caption": "Ordinary web search. Results vary by day."})]


def markup(ev: dict) -> list[dict]:
    pp = [p for p in ev["pages"] if "/products/" in p["url"]]
    if len(pp) < 2 or any("Product" in p["schema"] or "ProductGroup" in p["schema"] for p in pp):
        return []
    return [finding("no_markup", 30, "Your product pages carry no labels for machines", f"None of the {len(pp)} product pages we read carry product markup.",
                    "Product markup tells machines the price, stock and rating without guesswork.", "Add product markup to the product template.")]


def findings(ev: dict, facts: dict, today: date) -> dict:
    """Every finding, strongest first, and which one is the hook."""
    own = [{**finding("custom", 50, "", "", "", ""), **x} for x in facts.get("findings", [])]
    f = (agent_answers(ev, facts) + own + searches(facts) + descriptions(ev, facts) + pack_prices(ev) + tags(ev) + contradictions(ev, facts)
         + leftovers(ev, today) + markup(ev))
    f.sort(key=lambda x: -x["score"])
    hook = next((x for x in f if x.get("hook") and x["score"] >= HOOK_MIN), None)
    return {"brand": facts["brand"], "store": ev["store"], "date": today.isoformat(), "hook": hook["type"] if hook else None, "findings": f}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dir", type=Path)
    ap.add_argument("--today", type=date.fromisoformat, default=date.today())
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    ev, facts = rj(a.dir / "evidence.json"), rj(a.dir / "facts.json")
    if not ev or not facts:
        ap.error(f"need evidence.json and facts.json in {a.dir}")
    d = findings(ev, facts, a.today)
    f, hook = d["findings"], next((x for x in d["findings"] if x["type"] == d["hook"]), None)
    jw(a.dir / "findings.json", d)
    if a.json:
        print(json.dumps(d, indent=1, ensure_ascii=False))
    else:
        for x in f:
            print(f"{x['score']:>3}  {x['title']}{'  [check by hand]' if x['needs_review'] else ''}")
        print(f"\nhook: {hook['hook']['question']} -> {hook['hook']['answer'][:160]}" if hook else
              "\nno strong hook: these are tidy-ups, not a reason to write to a stranger. Pick another store.")
    return 0 if hook else 3


if __name__ == "__main__":
    sys.exit(main())
