#!/usr/bin/env python3
"""Step 1 and 3: collect evidence from a live store. Reads only.

  probe.py crawl https://store.com --out DIR     pages, product data, colours, fonts, agent tool
  probe.py starter food > DIR/facts.json         question pack to fill in for this store
  probe.py search DIR "best oats" "..." "..."    who comes up when a buyer searches (needs BRAVE_SEARCH_KEY)
  probe.py ask DIR                               put the facts in DIR/facts.json to the store's AI tool
"""
from __future__ import annotations

import argparse
import colorsys
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from store_io import PROFILE, Store, jw, norm, rj, silent, visible_text  # noqa: E402

PACKS = Path(__file__).resolve().parent.parent / "assets" / "question_packs.json"
PATHS = ["/", "/policies/shipping-policy", "/policies/refund-policy", "/policies/subscription-policy", "/policies/terms-of-service",
         "/pages/faq", "/pages/contact", "/pages/about", "/pages/reviews", "/pages/shipping", "/pages/returns"]
HEX = re.compile(r"#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b")
SHOPIFY_UI = {"#303030", "#616161", "#2332d5", "#108474", "#005bd3", "#cdfee1", "#8051ff", "#29845a", "#5a31f4", "#4f4700", "#fff8db", "#dee6ff", "#334fb4", "#242833"}
GENERIC = {"inherit", "initial", "unset", "serif", "sans-serif", "monospace", "system-ui", "arial", "helvetica", "georgia",
           "times new roman", "-apple-system", "blinkmacsystemfont", "judgemestar", "helvetica neue", "segoe ui", "courier new"}


def lum(h: str) -> float:
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    r, g, b = [x / 12.92 if x <= .03928 else ((x + .055) / 1.055) ** 2.4 for x in c]
    return .2126 * r + .7152 * g + .0722 * b


def sat(h: str) -> float:
    r, g, b = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return colorsys.rgb_to_hsv(r, g, b)[1]


def hsv(h: str) -> tuple[float, float, float]:
    return colorsys.rgb_to_hsv(*[int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def mix(a: str, b: str, share: float) -> str:
    """a with `share` of b mixed in."""
    return "#" + "".join(f"{round(int(a[i:i + 2], 16) * (1 - share) + int(b[i:i + 2], 16) * share):02x}" for i in (1, 3, 5))


def as_hex(v: str) -> str:
    """#abc, #aabbcc, rgb(1,2,3) or a bare "1, 2, 3" as #aabbcc. Anything else, or see-through, gives ""."""
    v = v.strip().lower()
    if re.fullmatch(r"#[0-9a-f]{6}", v):
        return v
    if re.fullmatch(r"#[0-9a-f]{3}", v):
        return "#" + "".join(c * 2 for c in v[1:])
    m = re.fullmatch(r"(?:rgb\()?\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*\)?", v)
    return "#" + "".join(f"{min(255, int(x)):02x}" for x in m.groups()) if m else ""


# Colours that belong to apps, warnings and social buttons, not to the brand
NOT_BRAND = re.compile(r"jdgm|judge|payment|shop-?pay|paypal|klarna|afterpay|klaviyo|facebook|twitter|pinterest|spotify|instagram|whatsapp|youtube|tiktok|google|error|success|warning"
                       r"|invalid|danger|sale|discount|badge|star|rating|review|cookie|swatch|focus|bundle", re.I)
BRANDISH = re.compile(r"brand|primary|accent|btn|button|header|announce|hero|banner|cta", re.I)
VALUE = r"(#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgb\([\d\s,]+\)|\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3})"


def brand_colors(css: str, theme: str = "") -> Counter:
    """Chromatic colours weighted by how much they look like the brand's own: named so, or on buttons and banners."""
    out = Counter()
    css = re.sub(r"/\*.*?\*/", " ", css, flags=re.S)
    for sel, body in re.findall(r"([^{}]*)\{([^{}]*)\}", css):
        if NOT_BRAND.search(sel):
            continue
        for name, val in re.findall(r"([\w-]+)\s*:\s*" + VALUE, body):
            h = as_hex(val)
            if not h or h in SHOPIFY_UI or NOT_BRAND.search(name) or sat(h) < .12 or sat(h) < .2 and lum(h) < .01:
                continue
            named = name.startswith("--") and BRANDISH.search(name)
            out[h] += 6 if named else 3 if "background" in name and BRANDISH.search(sel) else 2 if "background" in name else 1
    t = as_hex(theme)
    if t and sat(t) >= .12 and .005 < lum(t) < .95:
        out[t] += 1000                             # the store itself says so
    return out


def palette(css: str, theme: str = "") -> dict:
    """One colour family for the whole report, and whether the choice is clear ("sure"). A store with no colour of its own gets black, white and grey."""
    own = brand_colors(css, theme)
    # a family needs a colour with some body: pale tints and near-blacks alone don't make a brand colour
    body = {c: n for c, n in own.items() if sat(c) >= .2 and .01 < lum(c) < .85}
    if not body:
        return {"paper": "#ffffff", "soft": "#f0f0f0", "accent": "#d9d9d9", "strong": "#a5401f", "dark": "#1a1a1a", "sure": sum(own.values()) < 10}

    def near(a: str, b: str) -> bool:
        d = abs(hsv(a)[0] - hsv(b)[0])
        return min(d, 1 - d) <= 18 / 360

    def family(c: str) -> int:
        return sum(n for o, n in body.items() if near(c, o))
    main = max(body, key=lambda c: (family(c), body[c]))
    main = max((c for c in body if near(main, c)), key=lambda c: body[c])      # the family's own leading colour
    rival = max((family(c) for c in body if not near(main, c)), default=0)
    sure = family(main) >= 10 and family(main) >= 1.5 * rival     # otherwise a person should look at the colours
    kin = [c for c, _ in own.most_common() if near(main, c)]

    def pick(test, default: str) -> str:
        return next((c for c in kin if test(c)), default)
    bright = pick(lambda c: .28 < lum(c) < .75 and sat(c) >= .15 and abs(sat(c) - sat(main)) <= .4, "") or (mix(main, "#ffffff", .62) if lum(main) < .28 else main)
    dark = pick(lambda c: .008 < lum(c) < .14 and sat(c) >= .15 and (c == main or lum(main) >= .14), "") or mix(main, "#000000", .8 if lum(main) > .3 else .55)
    if lum(main) < .14:
        dark = main
    return {"paper": pick(lambda c: lum(c) > .88 and .015 < sat(c) < .2, mix(bright, "#ffffff", .9)), "soft": mix(bright, "#ffffff", .74), "accent": bright,
            "strong": pick(lambda c: .03 < lum(c) <= .3 and sat(c) >= .5 and hsv(c)[0] < .12, "#a5401f"), "dark": dark, "sure": sure}


def style_of(css: str, theme: str = "") -> dict:
    """Colours and fonts by how often the store's own CSS uses them, with a first guess at a palette."""
    col = Counter()
    for x in HEX.findall(css):
        x = x.lower()
        col["#" + ("".join(c * 2 for c in x) if len(x) == 3 else x)] += 1
    for c in SHOPIFY_UI:
        col.pop(c, None)
    fonts = Counter()
    for f in re.findall(r"font-family\s*:\s*([^;}{]+)", css):
        name = f.split(",")[0].strip().strip("'\" ")
        if name and not name.startswith("var(") and name.lower() not in GENERIC:
            fonts[name] += 1
    return {"colors": col.most_common(20), "fonts": fonts.most_common(6), "guess": palette(css, theme)}


MAIL = re.compile(r"[\w.+-]+@(?:[\w-]+\.)+[a-z]{2,}", re.I)
NOT_MAIL = re.compile(r"\.(?:png|jpe?g|gif|svg|webp|js|css)$|@(?:example|sentry|shopify|domain|email|yourdomain|2x|3x)\b"
                      r"|^(?:privacy|legal|dmca|abuse|no-?reply|careers?|jobs|returns?)@", re.I)


def crawl(url: str, out: Path, max_pages: int, fixture: str | None, delay: float, first: tuple = ()) -> dict:
    st = Store(url, fixture, delay)
    code, home = st.get("/")
    if code != 200:
        raise SystemExit(f"error: could not open {st.root} (status {code or 'no answer, or blocked by robots.txt'})")
    products = [{"id": str(p.get("id") or ""), "handle": p["handle"], "title": p["title"], "tags": p.get("tags") or [], "type": p.get("product_type") or "",
                      "description": visible_text(p.get("body_html") or ""),
                      "variants": [{"title": v["title"], "price": float(v["price"]), "available": v.get("available", True)}
                                   for v in p.get("variants", [])]} for p in st.products()]
    links = [x.split("?")[0].split("#")[0] for x in re.findall(r'href="([^"]+)"', home)]
    links = [x for x in links if re.search(r"/(?:pages|policies|products)/[^/]+$", x)]
    want = list(dict.fromkeys(PATHS[:1] + list(first) + PATHS[1:5] + links + [f"/products/{p['handle']}" for p in products[:12]] + PATHS[5:]))
    pages, css, seen, mails = [], "", set(), Counter()
    for u in want:
        if len(pages) >= max_pages:
            break
        code, raw = (code, home) if u == "/" else st.get(u)
        full = u if u.startswith("http") else st.root + u
        if u.startswith("//"):
            full = "https:" + u
        if (u != "/" and code != 200) or full in seen or not raw:
            continue
        seen.add(full)
        t = re.search(r"<title[^>]*>(.*?)</title>", raw, re.S | re.I)
        rob = re.search(r"<meta[^>]+name=[\"']robots[\"'][^>]*>", raw, re.I)
        pages.append({"url": full, "title": re.split(r"\s[|–—-]\s", visible_text(t.group(1)))[0] if t else full,
                      "text": visible_text(raw), "noindex": bool(rob and "noindex" in rob.group(0).lower()),
                      "schema": sorted(set(re.findall(r'"@type"\s*:\s*"([^"]+)"', "".join(re.findall(r'<script[^>]+ld\+json[^>]*>(.*?)</script>', raw, re.S))))
                                       | set(re.findall(r'itemtype="https?://schema\.org/(\w+)"', raw)))})
        mails.update({m.lower() for m in MAIL.findall(visible_text(raw) + " " + " ".join(re.findall(r"mailto:([^\"'?>]+)", raw))) if not NOT_MAIL.search(m)})
        if len(pages) <= 3:
            css += " ".join(re.findall(r"<style[^>]*>(.*?)</style>", raw, re.S))
    try:
        about = json.loads(st.get("/meta.json")[1] or "{}")
    except ValueError:
        about = {}
    tag = next((x for x in re.findall(r"<meta[^>]+>", home) if re.search(r"name=[\"']theme-color[\"']", x)), "")
    theme = (re.findall(r"content=[\"']([^\"']*)[\"']", tag) or [""])[0]
    sheets = [s for tag in re.findall(r"<link[^>]+stylesheet[^>]*>", home) for s in re.findall(r'href="([^"]+)"', tag)]
    for s in [x for x in sheets if "shopifycloud" not in x][:6]:
        css += st.get("https:" + s if s.startswith("//") else s)[1]
    ev = {"store": st.root, "checked": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "fixture": fixture, "pages": pages,
          "name": str(about.get("name") or "").strip(), "country": str(about.get("country") or "").upper(),
          "emails": [m for m, _ in mails.most_common(6)],
          "products": products, "style": style_of(css, theme), "agent_tools": st.agent_tools(), "answers": []}
    jw(out / "evidence.json", ev)
    return ev


def check_facts(ev: dict, facts: dict) -> list[str]:
    """Every fact needs a quote that is really on the page it names. That is the whole point of the audit."""
    text = {p["url"].rstrip("/"): norm(p["text"]) for p in ev["pages"]}
    bad, handles = [], {p["handle"] for p in ev["products"]}
    if sum(bool(f.get("hero")) for f in facts.get("facts", [])) != 1:
        bad.append("mark exactly one fact \"hero\": true (the one thing the brand is known for)")
    for f in facts.get("facts", []):
        page = text.get((f.get("url") or "").rstrip("/"))
        if not f.get("ask"):
            bad.append(f"{f['id']}: no question to ask")
        if page is None:
            bad.append(f"{f['id']}: url is not a crawled page: {f.get('url')}")
        elif not f.get("quote") or norm(f["quote"]) not in page:
            bad.append(f"{f['id']}: quote not found on {f['url']}: {f.get('quote')!r}")
        if f.get("product") and f["product"] not in handles:
            bad.append(f"{f['id']}: product is not in the catalogue: {f['product']}")
        if f.get("hero") and len(f.get("ask", [])) < 3:
            bad.append(f"{f['id']}: the hero fact needs at least 3 wordings, so one odd answer can't carry the audit")
    return bad


def product_for(ev: dict, f: dict) -> str:
    """The product to ask about: the one named, else the product page the quote came from, else the store itself."""
    h = f.get("product") or (f["url"].split("/products/")[1].strip("/") if "/products/" in f["url"] else "")
    return next((p.get("id") or "" for p in ev["products"] if p["handle"] == h), "")


def status(answer: str, f: dict) -> str:
    """silent, answered, or wrong: an answer with none of the words in "truth" when the fact lists some."""
    if not answer:
        return "no answer"
    if any(norm(t) in norm(answer) for t in f.get("truth", [])):
        return "answered"
    if silent(answer, f.get("site_says", "")):
        return "silent"
    return "wrong" if f.get("truth") else "answered"


def ask(d: Path, delay: float, profile: str) -> dict:
    ev, facts = rj(d / "evidence.json"), rj(d / "facts.json")
    if not ev or not facts:
        raise SystemExit(f"error: need evidence.json and facts.json in {d} (run crawl, then fill in a starter pack)")
    bad = check_facts(ev, facts)
    if bad:
        raise SystemExit("error: facts.json is not ready\n  " + "\n  ".join(bad))
    if "ask_business" not in ev["agent_tools"]:
        print("this store offers no AI question tool; find_aha.py will look for another hook")
        return ev
    todo = [(f, q, product_for(ev, f)) for f in facts["facts"] for q in f["ask"]] + [({"id": "control"}, q, "") for q in facts.get("controls", [])]
    st = Store(ev["store"], ev.get("fixture"), delay, profile)
    with ThreadPoolExecutor(2) as ex:
        got = list(ex.map(lambda t: st.ask(t[1], t[2]), todo))
    ev["answers"] = [{"id": f["id"], "q": q, "product": p, "a": a, "status": status(a, f)} for (f, q, p), a in zip(todo, got)]
    hero = next(f["id"] for f in facts["facts"] if f.get("hero"))
    if any(a["id"] == hero and a["status"] == "no answer" for a in ev["answers"]):
        print("warning: the tool did not reply to every wording of the hero question; run ask again before relying on it", file=sys.stderr)
    ev["asked"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    jw(d / "evidence.json", ev)
    return ev


SEARCH = "https://api.search.brave.com/res/v1/web/search"
JUNK_TYPE = re.compile(r"\b(?:default|simple|variable|test|misc|other|general|products?|all|new|sale|mws|option|hidden|insurance|gift ?cards?)\b", re.I)
# facts a buyer would put in a search box, after "best protein bars with ..."
SEARCHABLE = {"protein", "creatine", "caffeine", "CBD", "battery life", "material"}
BEFORE = {"gluten free": "gluten free", "vegan": "vegan", "water rating": "waterproof"}


def category(ev: dict, handle: str, given: str = "") -> str:
    """What a buyer calls this kind of thing, from the store's own product type. "" when it isn't clear: never guess."""
    if given:
        return given.strip().lower()
    me = next((p for p in ev["products"] if p["handle"] == handle), None)
    if not me:
        return ""
    types = [me["type"]] + [t for t, _ in Counter(p["type"] for p in ev["products"] if p["type"]).most_common()
                            if re.search(rf"\b{re.escape(t.split()[-1].rstrip('s'))}", me["title"], re.I)]
    for t in types:
        if t and 1 <= len(t.split()) <= 4 and re.fullmatch(r"[A-Za-z][A-Za-z' -]{3,40}", t) and not JUNK_TYPE.search(t):
            return t.strip().lower()
    return ""


def buyer_searches(cat: str, fact: str = "", says: str = "") -> list[str]:
    many = cat if cat.endswith("s") else cat[:-1] + "ies" if re.search(r"[^aeiou]y$", cat) else cat + ("es" if re.search(r"(?:x|ch|sh)$", cat) else "s")
    says = re.sub(r"^([a-z]+):? (\d+ ?m?g)$", r"\2 of \1", says.lower())       # a label's "protein 18g" as a person types it
    first = f"best {many} with {says}" if fact in SEARCHABLE and fact not in cat else f"best {BEFORE[fact]} {many}" if fact in BEFORE else f"top rated {many}"
    return [first, f"best {many}", f"where to buy {many} online"]


def web_search(q: str, country: str = "US", fixture: dict | None = None) -> list[dict]:
    """The first ten results. The key comes from BRAVE_SEARCH_KEY and is never stored. Raises OSError when it can't search."""
    if fixture is not None:
        return fixture.get(q, [])
    url = SEARCH + "?" + urllib.parse.urlencode({"q": q, "count": 10, "country": country or "US"})
    for wait in (0, 2, 5):
        time.sleep(wait)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"Accept": "application/json", "X-Subscription-Token": os.environ["BRAVE_SEARCH_KEY"]}), timeout=20) as r:
                return [{"title": x.get("title") or "", "url": x.get("url") or "", "text": x.get("description") or ""} for x in (json.load(r).get("web") or {}).get("results", [])]
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
    raise OSError("the search service is busy")


def run_searches(ev: dict, brand: str, queries: list[str], fixture: dict | None = None) -> list[dict]:
    """Who came up for each search, and whether this brand did. Any mention of the brand's name counts as a yes."""
    host, out = re.sub(r"^https?://(www\.)?", "", ev["store"]), []
    for q in queries:
        got = web_search(q, ev.get("country", ""), fixture)
        if len(got) < 5:
            raise OSError(f"too few results for {q!r} to say anything")
        sites = list(dict.fromkeys((urllib.parse.urlparse(x["url"]).hostname or "").removeprefix("www.") for x in got))
        seen = visible_text(" ".join(x["title"] + " " + x["text"] for x in got))
        out.append({"q": q, "came_up": [h for h in sites if h and not re.search(r"(?:^|\.)(?:reddit|youtube|facebook|instagram|tiktok|pinterest|quora|wikipedia|x)\.", h)][:3],
                    "included": any(h == host or h.endswith("." + host) for h in sites) or bool(re.search(rf"\b{re.escape(brand)}\b", seen, re.I)), "engine": "Brave Search"})
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest="cmd", required=True)
    c = sp.add_parser("crawl", help="collect pages, product data and brand style")
    c.add_argument("url")
    c.add_argument("--out", required=True, type=Path)
    c.add_argument("--max-pages", type=int, default=30)
    c.add_argument("--fixture", help="offline JSON fixture instead of the live site")
    s = sp.add_parser("starter", help="print a question pack to fill in")
    s.add_argument("vertical", choices=sorted(rj(PACKS)))
    a = sp.add_parser("ask", help="ask the store's AI tool about each fact")
    a.add_argument("dir", type=Path)
    a.add_argument("--agent-profile", default=PROFILE)
    w = sp.add_parser("search", help="who comes up when a buyer searches? needs BRAVE_SEARCH_KEY")
    w.add_argument("dir", type=Path)
    w.add_argument("queries", nargs="+", help="three or four searches a buyer might type")
    w.add_argument("--json", action="store_true")
    for x in (c, a):
        x.add_argument("--delay", type=float, default=0.5, help="seconds between requests (default 0.5)")
        x.add_argument("--json", action="store_true")
    args = ap.parse_args()
    if args.cmd == "starter":
        print(json.dumps(rj(PACKS)[args.vertical], indent=1, ensure_ascii=False))
        return 0
    if args.cmd == "search":
        ev, facts = rj(args.dir / "evidence.json"), rj(args.dir / "facts.json")
        if not ev or not facts:
            raise SystemExit(f"error: need evidence.json and facts.json in {args.dir}")
        if not os.environ.get("BRAVE_SEARCH_KEY"):
            raise SystemExit("error: set BRAVE_SEARCH_KEY, or search by hand and fill in \"searches\" in facts.json")
        try:
            facts["searches"] = run_searches(ev, facts["brand"], args.queries)
        except OSError as e:
            raise SystemExit(f"error: could not search: {e}")
        jw(args.dir / "facts.json", facts)
        print(json.dumps(facts["searches"], indent=1) if args.json else "\n".join(
            f"[{'came up' if x['included'] else 'missing'}] {x['q']}: {', '.join(x['came_up'])}" for x in facts["searches"]))
        return 0
    if args.cmd == "crawl":
        try:
            ev = crawl(args.url, args.out, args.max_pages, args.fixture, args.delay)
        except ValueError as e:
            raise SystemExit(f"error: {e}")
        d = {"pages": len(ev["pages"]), "products": len(ev["products"]), "agent_question_tool": "ask_business" in ev["agent_tools"],
             "palette_guess": ev["style"]["guess"], "fonts": [f for f, _ in ev["style"]["fonts"]]}
        print(json.dumps(d, indent=1) if args.json else "\n".join(f"{k.replace('_', ' ')}: {v}" for k, v in d.items()))
    else:
        ev = ask(args.dir, args.delay, args.agent_profile)
        print(json.dumps(ev["answers"], indent=1, ensure_ascii=False) if args.json else
              "\n".join(f"[{x['status']}] {x['q']}\n    {x['a'][:240]}" for x in ev["answers"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
