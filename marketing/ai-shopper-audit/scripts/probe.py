#!/usr/bin/env python3
"""Step 1 and 3: collect evidence from a live store. Reads only.

  probe.py crawl https://store.com --out DIR     pages, product data, colours, fonts, agent tool
  probe.py starter food > DIR/facts.json         question pack to fill in for this store
  probe.py ask DIR                               put the facts in DIR/facts.json to the store's AI tool
"""
from __future__ import annotations

import argparse
import colorsys
import json
import re
import sys
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from store_io import PROFILE, Store, jw, norm, rj, silent, visible_text  # noqa: E402

PACKS = Path(__file__).resolve().parent.parent / "assets" / "question_packs.json"
PATHS = ["/", "/policies/shipping-policy", "/policies/refund-policy", "/policies/subscription-policy", "/policies/terms-of-service",
         "/pages/faq", "/pages/contact", "/pages/about", "/pages/reviews", "/pages/shipping", "/pages/returns"]
HEX = re.compile(r"#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b")
SHOPIFY_UI = {"#303030", "#616161", "#2332d5", "#108474", "#005bd3", "#cdfee1", "#8051ff", "#29845a", "#5a31f4", "#4f4700", "#fff8db"}
GENERIC = {"inherit", "initial", "unset", "serif", "sans-serif", "monospace", "system-ui", "arial", "helvetica", "georgia",
           "times new roman", "-apple-system", "blinkmacsystemfont", "judgemestar", "helvetica neue", "segoe ui", "courier new"}


def lum(h: str) -> float:
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    r, g, b = [x / 12.92 if x <= .03928 else ((x + .055) / 1.055) ** 2.4 for x in c]
    return .2126 * r + .7152 * g + .0722 * b


def sat(h: str) -> float:
    r, g, b = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return colorsys.rgb_to_hsv(r, g, b)[1]


def style_of(css: str) -> dict:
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
    ranked = [c for c, _ in col.most_common(40)]

    def first(test, default):
        return next((c for c in ranked if test(c)), default)
    return {"colors": col.most_common(20), "fonts": fonts.most_common(6), "guess": {
        "paper": first(lambda c: lum(c) > .88 and .015 < sat(c) < .2, "#ffffff"),
        "soft": first(lambda c: .55 < lum(c) <= .88 and .05 < sat(c) < .5, "#ececec"),
        "accent": first(lambda c: .3 < lum(c) < .8 and sat(c) >= .35, "#d9d9d9"),
        "strong": first(lambda c: .05 < lum(c) <= .3 and sat(c) >= .5, "#444444"),
        "dark": first(lambda c: lum(c) < .05, "#1a1a1a")}}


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
    sheets = [s for tag in re.findall(r"<link[^>]+stylesheet[^>]*>", home) for s in re.findall(r'href="([^"]+)"', tag)]
    for s in [x for x in sheets if "shopifycloud" not in x][:6]:
        css += st.get("https:" + s if s.startswith("//") else s)[1]
    ev = {"store": st.root, "checked": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "fixture": fixture, "pages": pages,
          "name": str(about.get("name") or "").strip(), "country": str(about.get("country") or "").upper(),
          "emails": [m for m, _ in mails.most_common(6)],
          "products": products, "style": style_of(css), "agent_tools": st.agent_tools(), "answers": []}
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
    for x in (c, a):
        x.add_argument("--delay", type=float, default=0.5, help="seconds between requests (default 0.5)")
        x.add_argument("--json", action="store_true")
    args = ap.parse_args()
    if args.cmd == "starter":
        print(json.dumps(rj(PACKS)[args.vertical], indent=1, ensure_ascii=False))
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
