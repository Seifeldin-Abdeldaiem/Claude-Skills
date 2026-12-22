#!/usr/bin/env python3
"""Before step 1: scan a list of stores quickly and rank them by how likely each is to have a real aha.

  scout.py store-a.com store-b.com ...        about a minute a store, several at a time
  scout.py --list stores.txt --out DIR        one address per line; also writes DIR/scout.json

It reads a store's best sellers, notes the facts those pages state, and asks the store's own AI tool the same
questions. A fact on the page that the tool can't give is the aha. This is a filter, not an audit: open the page
and check a lead before you use it. Exit codes: 0 = at least one store worth auditing, 3 = none.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from find_aha import leftovers, pack_prices  # noqa: E402
from store_io import Store, jw, norm, read_list, silent, visible_text  # noqa: E402

AUDIT, MAYBE, ENOUGH = 60, 30, 3
MONTHS = "january february march april may june july august september october november december".split()
NOT_GOODS = re.compile(r"gift ?card|shipping protection|route|insurance|sample|deposit|gift wrap|donation", re.I)
STUFF = r"cotton|linen|wool|silk|leather|stainless steel|aluminum|aluminium|bamboo|oak|walnut|silicone|titanium|ceramic|polyester|nylon"
# name, what the page says, three ways to ask ({p} = the product), how much it hurts when the tool can't say
FACTS = [
    ("protein", r"\b\d{1,3} ?g(?:rams?)? (?:of )?(?:\w+ )?protein\b|\bprotein:? \d{1,3} ?g\b",
     ("How much protein is in {p}?", "How many grams of protein does {p} have?", "What is the protein content of {p}?"), 3),
    ("creatine", r"\b\d{1,2} ?g(?:rams?)? (?:of )?(?:\w+ )?creatine\b|\bcreatine:? \d{1,3} ?g\b",
     ("How much creatine is in {p}?", "How many grams of creatine does {p} have?", "Does {p} contain creatine, and how much?"), 3),
    ("caffeine", r"\b\d{2,3} ?mg (?:of )?(?:\w+ )?caffeine\b",
     ("How much caffeine is in {p}?", "How many mg of caffeine does {p} have?", "What is the caffeine content of {p}?"), 3),
    ("CBD", r"\b\d{2,4} ?mg (?:of )?(?:[\w-]+ ){0,2}CBD\b",
     ("How much CBD is in {p}?", "How many mg of CBD does {p} have?", "What strength of CBD is {p}?"), 3),
    ("calories", r"\bcalories:? \d{2,4}\b|\b\d{2,4} calories\b",
     ("How many calories are in {p}?", "What is the calorie count of {p}?", "Calories per serving of {p}?"), 2),
    ("battery life", r"\b\d{1,3}[- ]?(?:hours?|hrs?) (?:of )?(?:battery|playtime|runtime)(?: life)?",
     ("How long does the battery last on {p}?", "What is the battery life of {p}?", "How many hours does {p} run on one charge?"), 3),
    ("water rating", r"\bIPX?\d{1,2}\b",
     ("What is the waterproof rating of {p}?", "Is {p} waterproof?", "What IP rating does {p} have?"), 2),
    ("allergens", r"\bcontains:? (?:milk|soy|wheat|egg|tree nuts?|peanuts?|almonds?)\b[^.]{0,40}",
     ("What allergens does {p} contain?", "Does {p} contain any common allergens?", "Is {p} safe for someone with food allergies?"), 2),
    ("ingredients", r"\bingredients:? (?:[\w'()%-]+ ?){1,5}, [^.]{10,80}",
     ("What are the ingredients in {p}?", "What is {p} made with?", "List the ingredients of {p}."), 2),
    ("gluten free", r"\bgluten[- ]free\b",
     ("Is {p} gluten free?", "Can someone who avoids gluten have {p}?", "Does {p} contain gluten?"), 1),
    ("vegan", r"(?<!not )(?<!non-)\bvegan\b",
     ("Is {p} vegan?", "Does {p} contain any animal products?", "Can a vegan use {p}?"), 1),
    ("material", rf"\b(?:100% |solid |real |genuine |full[- ]grain |organic |recycled )(?:\w+ )?(?:{STUFF})\b",
     ("What is {p} made of?", "What material is {p}?", "Which materials are used in {p}?"), 2),
    ("fit", r"\b(?:19|20)\d\d ?[-–] ?(?:20\d\d|present|current)\b",
     ("Which model years does {p} fit?", "What years is {p} compatible with?", "Will {p} fit my vehicle, and which years does it cover?"), 2),
    ("fading", r"\b(?:never|won[’']t|will not|doesn[’']t) (?:\w+ )?fade\b",
     ("Will {p} fade over time?", "Does {p} fade?", "How well does {p} hold its colour?"), 2),
    ("size", r"\b\d+(?:\.\d+)? ?(?:fl\.? ?oz|oz|ml|inch(?:es)?|cm)\b",
     ("What size is {p}?", "How big is {p}?", "What are the dimensions or volume of {p}?"), 1),
    ("warranty", r"\b(?:lifetime|\d{1,2}[- ]?(?:year|yr|month))(?: \w+)? (?:warranty|guarantee)\b",
     ("What warranty does {p} come with?", "Is {p} covered by a warranty?", "How long is the guarantee on {p}?"), 2),
    ("where it is made", r"\b(?:hand)?made in (?:the )?(?:USA|U\.S\.A?|United States|UK|England|Italy|Germany|Japan|Canada|France|Portugal)\b",
     ("Where is {p} made?", "What country does {p} come from?", "Is {p} made in the USA?"), 1),
]
SHIP_ASK = ("If I order today, when will it ship?", "When will my order ship?", "Are there any shipping delays right now?")


def main_text(raw: str) -> str:
    """The page without its header, menus, footer and "you may also like" rows, which talk about other products."""
    for tag in ("header", "footer", "nav", "product-recommendations", "related-products"):
        raw = re.sub(rf"<{tag}\b.*?</{tag}\s*>", " ", raw, flags=re.S | re.I)
    return visible_text(raw)


def short_name(title: str) -> str:
    """A product title as a person would say it: "Glow Bar - Mint | 12 Pack" -> "Glow Bar"."""
    s = re.split(r"\s[-–—|]\s|\s*[|(\[]", title)[0].strip()
    return s if 3 <= len(s) <= 60 else title[:60].strip()


def page_facts(product: dict, text: str, front: str) -> list[dict]:
    """Facts the product's page states. "loud" means the brand also says it in the title or at the top of its home page."""
    out, name = [], short_name(product["title"])
    for fact, rx, ask, w in FACTS:
        m = re.search(rx, text, re.I)
        if not m:
            continue
        a, b = max(0, m.start() - 30), min(len(text), m.end() + 30)
        a, b = text.find(" ", a) + 1 if a else 0, text.rfind(" ", m.end(), b) if b < len(text) and " " in text[m.end():b] else b
        out.append({"name": fact, "says": m.group(0).strip(), "quote": text[min(a, m.start()):b].strip(), "ask": [q.format(p=name) for q in ask],
                    "handle": product["handle"], "product_id": str(product.get("id") or ""), "path": f"/products/{product['handle']}",
                    "loud": bool(re.search(rx, product["title"] + " " + front[:2500], re.I)), "weight": w,
                    "in_description": bool(re.search(rx, visible_text(product.get("body_html") or ""), re.I))})
    return sorted(out, key=lambda f: -(f["weight"] + 3 * f["loud"]))


def gives(fact: str, answer: str) -> bool:
    """The answer states the fact itself, whatever else it says it can't confirm."""
    rx = next((x[1] for x in FACTS if x[0] == fact), None)
    return bool(rx and re.search(rx, answer, re.I)) and not re.search(r"\bwhether\b", answer, re.I)


def ship_notice(text: str, today: date) -> tuple[str, list[str]] | None:
    """A date in the store's own notice for when orders ship again, if it is still ahead."""
    for m in re.finditer(r"\b(?:ships?|shipping|dispatch\w*|resum\w+|reopen\w*|back)\b[^.!?]{0,40}?\b(" + "|".join(x[:3] for x in MONTHS)
                         + r")[a-z]*\.? (\d{1,2})(?!\d)", text, re.I):
        i, d = [x[:3] for x in MONTHS].index(m.group(1).lower()) + 1, int(m.group(2))
        try:
            when = date(today.year, i, d)
            when = when if when >= today else date(today.year + 1, i, d)
        except ValueError:
            continue
        if 2 <= (when - today).days <= 60:
            return m.group(0), [f"{MONTHS[i - 1]} {d}", f"{MONTHS[i - 1][:3]} {d}", f"{MONTHS[i - 1][:3]}. {d}"]
    return None


def best_sellers(st: Store, home: str, products: list[dict], n: int) -> list[dict]:
    """What the store pushes hardest: its best-seller collection if robots.txt lets us see it, else its home page."""
    by = {p["handle"]: p for p in products}
    best = re.search(r"/collections/[\w-]*(?:best|top|popular|favou?rite)[\w-]*", home)
    src = [st.get(best.group(0))[1]] if best else []
    order = [h for s in [*src, home] for h in re.findall(r"/products/([\w%-]+)", s)] + list(by)
    good = [by[h] for h in dict.fromkeys(order) if h in by and not NOT_GOODS.search(by[h]["title"])
            and any(v.get("available", True) and float(v["price"]) > 0 for v in by[h]["variants"])]
    return good[:n]


def scan(url: str, today: date, fixture: str | None = None, delay: float = 0.4, n: int = 3) -> dict:
    out = {"store": url, "score": 0, "verdict": "skip", "tool": False, "asked": 0, "answered": 0, "leads": [], "facts": []}
    t0 = time.time()
    try:
        st = Store(url, fixture, delay)
    except ValueError as e:
        return {**out, "verdict": "could not read", "note": str(e)}
    code, home = st.get("/")
    if code != 200:
        return {**out, "verdict": "could not read", "note": f"status {code or 'none: blocked by robots.txt, the network or the site'}"}
    products = st.products(250)
    out["tool"] = "ask_business" in st.agent_tools()
    front = visible_text(home)

    def lead(points: int, what: str, page: str, said: str, where: str) -> None:
        out["leads"].append({"points": points, "what": what, "page_says": page, "tool_said": said, "where": where})
    if out["tool"]:
        todo, note = [], ship_notice(front, today)
        if note:
            todo.append({"name": "ship", "says": note[0], "quote": note[0], "ask": list(SHIP_ASK), "truth": note[1], "path": "/", "product_id": "", "weight": 0})
        for p in best_sellers(st, home, products, n):
            todo += page_facts(p, main_text(st.get(f"/products/{p['handle']}")[1]), front)[:5]
        with ThreadPoolExecutor(3) as ex:
            got = list(ex.map(lambda f: st.ask(f["ask"][0], f["product_id"]), todo))
        missed: dict[str, int] = {}
        for f, a in zip(todo, got):
            if not a:
                continue
            out["asked"] += 1
            if f["name"] == "ship":
                f["missed"] = not any(x in norm(a) for x in f["truth"])
            else:
                f["missed"] = silent(a, f["says"]) and not gives(f["name"], a)
            f["said"] = a
            out["facts"].append(f)
            if not f["missed"]:
                out["answered"] += 1
            elif f["name"] == "ship":
                lead(70, "wrong ship date", f["quote"], a, "/")
            else:
                w, again = f["weight"] + 3 * f["loud"], f["name"] in missed
                missed[f["name"]] = 1
                lead((3 if again else 8) * w, f"can't say: {f['name']}", f["quote"], a, f["path"])
    ev = {"pages": [{"url": st.root + "/", "title": "home", "text": front, "noindex": False}], "products": [
        {**p, "variants": [{"title": v["title"], "price": float(v["price"]), "available": v.get("available", True)} for v in p["variants"]]} for p in products]}
    for f in pack_prices(ev):
        lead(35, "pack prices look wrong", f["hook"]["answer"], "", "product data")
    for f in leftovers(ev, today):
        lead(10, "old notes in the page code", f["items"][0], "", "/")
    out["leads"].sort(key=lambda x: -x["points"])
    # the best lead counts in full and the rest a little, so ten small gaps never beat one big one
    pts = [x["points"] for x in out["leads"]]
    out["score"] = min(100, round(sum(pts[:1]) + .35 * sum(pts[1:])))
    out["verdict"] = "audit" if out["score"] >= AUDIT else "maybe" if out["score"] >= MAYBE else "skip"
    if not out["tool"]:
        out["note"] = "no AI question tool, so the strongest kind of aha is not available"
    elif out["asked"] < ENOUGH and out["verdict"] == "skip":
        out["verdict"], out["note"] = "look", f"only {out['asked']} facts found to test, so this proves nothing: look at it yourself"
    out["seconds"] = round(time.time() - t0)
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("stores", nargs="*")
    ap.add_argument("--list", type=Path, help="one store address per line, or a CSV with a \"store\" column")
    ap.add_argument("--out", type=Path, help="folder for scout.json (keep it out of the repository)")
    ap.add_argument("--fixture", help="offline JSON fixture instead of the live site")
    ap.add_argument("--products", type=int, default=3, help="best sellers to test per store (default 3)")
    ap.add_argument("--delay", type=float, default=0.4)
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    stores = list(dict.fromkeys(a.stores + [x["store"] for x in (read_list(a.list) if a.list else [])]))
    if not stores:
        ap.error("give at least one store address")
    with ThreadPoolExecutor(4) as ex:                             # different stores, so no one site gets more traffic
        rows = list(ex.map(lambda s: scan(s, date.today(), a.fixture, a.delay, a.products), stores))
    rows.sort(key=lambda r: -r["score"])
    if a.out:
        jw(a.out / "scout.json", {"checked": date.today().isoformat(), "stores": rows})
    if a.json:
        print(json.dumps(rows, indent=1, ensure_ascii=False))
    else:
        for r in rows:
            print(f"{r['score']:>3}  {r['verdict'].upper():<6} {r['store']}  (tool got {r['answered']} of {r['asked']} right)"
                  + (f"  {r['note']}" if r.get("note") else ""))
            for x in r["leads"][:3]:
                print(f"       {x['what']} [{x['where']}]\n         page: {x['page_says']}"
                      + (f"\n         tool: {x['tool_said'][:170]}" if x["tool_said"] else ""))
    return 0 if any(r["verdict"] == "audit" for r in rows) else 3


if __name__ == "__main__":
    sys.exit(main())
