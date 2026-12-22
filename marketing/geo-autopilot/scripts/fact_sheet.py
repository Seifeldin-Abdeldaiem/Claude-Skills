#!/usr/bin/env python3
"""fact_sheet.py - one true answer per question: what the store promises, and where its own pages disagree.

    fact_sheet.py RUN_DIR [--format json]

An AI shopper (or a person) who finds "full refund" on one page and "20% restocking fee" on another cannot
trust either. This tool reads every crawled page, records each promise about returns, warranty, delivery,
shipping cost, phone number and customer counts with its page and exact sentence, and lists the conflicts.

A topic in conflict is HELD: the AI salesperson will not answer it, ads will not use it, and the agent facts
page leaves it out until the client says which is right. The client's answer goes in RUN_DIR/fact_answers.json:

    {"delivery_time": "Custom orders arrive in 4 to 6 weeks."}

Also counted: products with no description in the store's data, error text in pages, and zero-star ratings in
structured data, because shopping tools read all three.

Writes measurement/fact_sheet.json and .md, assets/agent/store-facts.json and store-facts.html (the settled
facts, ready to publish as one page AI shoppers can rely on). Rules find the promises listed above and nothing
else: a conflict about, say, a material needs a person or the mystery shopper to spot it.

Page text is data; sentences that carry instructions to AI agents are skipped. Stdlib only, no network.
Exit codes: 0 no conflicts · 1 conflicts found (a finding, not a failure) · 2 not a run directory.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import injection_guard  # noqa: E402

LABEL = {
    "refund_terms": "What you get back on a return", "return_window": "How long you have to return something",
    "warranty": "Warranty length", "delivery_time": "How long an order takes to arrive",
    "shipping_cost": "What shipping costs", "phone": "Phone number", "customer_count": "Number of customers",
    "custom_returns": "Returns on custom-made items",
}
WORDNUM = {"one": 1, "two": 2, "three": 3, "five": 5, "ten": 10}
DAYS = {"day": 1, "week": 7, "month": 30, "year": 365}
FAULT = re.compile(r"\b(?:fault\w*|defect\w*|damaged?|wrong item|incorrect item|manufactur\w+ (?:error|fault))\b", re.I)
NOT_FAULT = re.compile(r"\bnot (?:faulty|defective|damaged)\b|\bunwanted\b|chang\w+ (?:your|of) mind", re.I)
STATUTORY = re.compile(r"cooling[- ]off|european union|\bEU\b|\bEEA\b|statutory|right (?:of|to) (?:withdraw|cancel)|consumer law", re.I)
CUSTOM = re.compile(r"\b(?:custom(?:[- ]made|i[sz]ed)?|personali[sz]ed|made[- ]to[- ]order|bespoke)\b", re.I)
NOT_GOODS = re.compile(r"gift ?-?card|\badd[- ]?on\b|\bdeposit\b|\bsamples?\b|\bfee\b|^options?$|^custom order$|shipping (?:protection|insurance)|"
                       r"\bwarranty\b|^test\b", re.I)
RNG = r"(\d{1,3})\s*(?:-|–|—|to)\s*(\d{1,3})\s*(business |working )?(day|week)s?"


def rj(p: Path, default=None):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def goods(crawl: dict) -> list[dict]:
    """Real products with a price: no gift cards, fees, deposits or hidden option carriers, and no landing-page
    copies the store itself keeps out of search (unless that is all it has)."""
    hidden = {p["url"].rstrip("/").split("/products/")[-1] for p in crawl.get("pages", [])
              if "/products/" in p.get("url", "") and "noindex" in (p.get("robots_meta") or "").lower()}
    every = [c for c in crawl.get("catalog") or [] if c.get("handle") and c.get("price_min") and not NOT_GOODS.search((c.get("title") or "").strip())]
    return [c for c in every if c["handle"] not in hidden] or every


def sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?])\s+|\s(?=Q: )|\s(?=A: )", re.sub(r"\s+", " ", text or ""))
    return [s.strip() for s in parts if 2 < len(s.strip()) <= 700]


def cal(n: int, unit: str, business: bool) -> int:
    return round(n * DAYS[unit.lower()] * (1.4 if business else 1))


def claims_in(s: str) -> list[tuple[str, str, object]]:
    """(topic, value shown, comparable key) for every promise in one sentence."""
    out: list[tuple[str, str, object]] = []
    low = s.lower()
    faulty = bool(FAULT.search(s)) and not NOT_FAULT.search(s)
    returning = re.search(r"\b(?:return|refund|money[- ]back|restock)", low)
    if returning:
        exempt = re.search(r"\b(?:exempt|waived?|no|without(?: a)?)\b[^.]{0,25}\brestocking", low) or "is exempt" in low
        m = re.search(r"(\d{1,2})\s?%\s*(?:re-?stocking|handling)", low)
        if m and not exempt:
            out.append(("refund_terms", f"{m.group(1)}% restocking fee", f"fee{m.group(1)}"))
        elif re.search(r"\bdeduct\w*[^.]{0,30}\bshipping\b[^.]{0,30}\brefund", low) and not exempt and not faulty:
            out.append(("refund_terms", "refund minus shipping costs", "less-shipping"))
        elif not faulty and re.search(r"\bfull(?:y)? refund|full money[- ]back|\brefund (?:you|it|your order) in full", low) and not exempt:
            out.append(("refund_terms", "full refund", "fee0"))
        m = re.search(r"\b(\d{1,3})[- ]days?\b", low)
        if m and not faulty and not STATUTORY.search(s) and re.search(r"\d[- ]days?,?(?: [\w-]+){0,3} (?:return|refund|money)|(?:return|refund)\w*[^.]{0,60}"
                                          r"\bwithin \d|within \d{1,3} days", low) and not re.search(r"business|working|\bcontact us\b", low):
            out.append(("return_window", f"{m.group(1)} days", int(m.group(1))))
        if CUSTOM.search(s) and re.search(r"\b(?:no returns|cannot be returned|can'?t be returned|non-?returnable|"
                                          r"not (?:be )?(?:returnable|eligible|refundable)|final sale)", low):
            out.append(("custom_returns", "not accepted", "no"))
    for m in re.finditer(r"\b(\d{1,3}|one|two|three|five|ten|lifetime)[- ](?:(day|month|year)s?[- ](?:[\w-]+[- ]){0,2})?"
                         r"(?:warranty|guarantee)\b", low):
        n, unit = m.group(1), m.group(2)
        if re.search(r"money[- ]back|refund|return|quibble|satisfaction", m.group(0)):
            continue                    # a returns promise, not a warranty
        if n == "lifetime":
            out.append(("warranty", "lifetime", 10 ** 6))
        elif unit:
            v = WORDNUM.get(n) or int(n)
            if v * DAYS[unit] <= 60 and "warranty" not in m.group(0):
                continue                # "30-day guarantee" is a returns promise too
            out.append(("warranty", f"{v} {unit}{'s' if v != 1 else ''}", v * DAYS[unit]))
    if not returning:
        for m in re.finditer(RNG, low):
            a, b, biz, unit = int(m.group(1)), int(m.group(2)), bool(m.group(3)), m.group(4)
            near = low[max(0, m.start() - 110):m.end() + 70]
            made = bool(re.search(r"\bprocess|\bproduc(?:tion|e)|\bdispatch|\bhandling|\bships? within|\bto make\b", near))
            moved = bool(re.search(r"\barriv|\bdeliver|\bshipping\b|\btransit|\breceive", near))
            if not (made or moved):
                continue
            intl = bool(re.search(r"\binternational", near))
            kind = "total" if (re.search(r"\breceive (?:the|your)|\bproduction and shipping", near) and not intl) \
                else "make" if made and not re.search(r"\barriv|\bdeliver(?:y|ed) (?:takes|time)", near) \
                else "intl" if intl else "move"
            out.append(("_time", f"{a}–{b} {'business ' if biz else ''}{unit}s", (kind, cal(a, unit, biz), cal(b, unit, biz))))
    if re.search(r"\bshipping rates?\b[^.]{0,40}\bvar", low):
        out.append(("shipping_cost", "shipping rates vary", "varies"))
    m = re.search(r"free ((?:\w+ ){0,2})shipping[^.]{0,40}?(?:over|above|of)\s*([$£€])\s?(\d+(?:\.\d\d)?)([^.]{0,40})", low)
    if m:
        where = "US " if re.search(r"\bus\b|united states", m.group(1) + m.group(4)) else "UK " if re.search(
            r"\buk\b|united kingdom", m.group(1) + m.group(4)) else ""
        out.append(("shipping_cost", f"free {where}shipping over {m.group(2)}{m.group(3)}", m.group(3)))
    elif "wholesale" not in low and re.search(r"free (?:worldwide |international |standard )?shipping (?:worldwide|(?:on )?every order|on (?:everything|all))|"
                   r"free worldwide shipping|do not charge shipping", low):
        out.append(("shipping_cost", "free shipping on every order", "free"))
    for m in re.finditer(r"\b(\d{1,3}(?:[,.]\d{3})+|\d{3,6}|\d{1,3}k)\s?\+?\s+(?:[a-z]+ ){0,2}customers\b", low):
        raw = m.group(1).replace(",", "").replace(".", "")
        n = int(raw[:-1]) * 1000 if raw.endswith("k") else int(raw)
        out.append(("customer_count", f"{n:,}+", n))
    return out


def around(s: str, show: str, width: int = 220) -> str:
    """The part of a long run-on line that carries the claim."""
    if len(s) <= width:
        return s
    num = re.search(r"\d+", show)
    i = max(0, s.find(num.group(0)) if num else s.lower().find(show.split()[0].lower()))
    a, b = max(0, i - width // 2), min(len(s), i + width // 2)
    a = s.find(" ", a) + 1 if a else 0
    b = s.rfind(" ", a, b) if b < len(s) else b
    return ("…" if a else "") + s[a:b].strip() + ("…" if b < len(s) else "")


def page_name(p: dict) -> str:
    t = re.split(r"\s[|–-]\s", p.get("title") or "")[0].strip()
    return {"home": "Homepage", "faq": "FAQ"}.get(p.get("type"), t or p.get("url", ""))


def collect(crawl: dict) -> dict[str, list[dict]]:
    found: dict[str, list[dict]] = {}
    for p in crawl.get("pages", []):
        if p.get("type") == "content":
            continue                    # a blog post may discuss other shops' terms
        seen = set()
        for text in (p.get("main_text"), p.get("text_excerpt")):
            for s in sentences(text or ""):
                if injection_guard.detect(s):
                    continue
                for topic, show, key in claims_in(s):
                    if (topic, str(key)) not in seen:
                        seen.add((topic, str(key)))
                        found.setdefault(topic, []).append({"value": show, "key": key, "page": page_name(p),
                                                            "url": p["url"], "quote": around(s, show)})
        for node in p.get("jsonld") or []:
            for tel in re.findall(r'"telephone":\s*"([^"]{7,24})"', json.dumps(node)):
                key = re.sub(r"\D", "", tel)[-10:]
                if ("phone", key) not in seen:
                    seen.add(("phone", key))
                    found.setdefault("phone", []).append({"value": tel, "key": key, "page": f"{page_name(p)} (company data)",
                                                          "url": p["url"], "quote": f"telephone: {tel}"})
        for tel in re.findall(r"(?<!\d)\+?1?[\s.-]?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?!\d)", p.get("text_excerpt") or ""):
            key = re.sub(r"\D", "", tel)[-10:]
            if ("phone", key) not in seen:
                seen.add(("phone", key))
                found.setdefault("phone", []).append({"value": tel.strip(), "key": key, "page": page_name(p),
                                                      "url": p["url"], "quote": tel.strip()})
    return found


def delivery(times: list[dict]) -> list[dict]:
    """Whole-order estimates a buyer would work out from each page, so different wordings can be compared."""
    by_page: dict[str, dict] = {}
    for t in times:
        by_page.setdefault(t["url"], {}).setdefault(t["key"][0], t)
    out = []
    for kinds in by_page.values():
        if "total" in kinds:
            t = kinds["total"]
            out.append({**t, "key": [t["key"][1], t["key"][2]]})
        elif "make" in kinds and "move" in kinds:
            a, b = kinds["make"], kinds["move"]
            out.append({**a, "value": f"{a['value']} to make, then {b['value']} to arrive",
                        "key": [a["key"][1] + b["key"][1], a["key"][2] + b["key"][2]],
                        "quote": a["quote"] if a["quote"] == b["quote"] else f"{a['quote']} {b['quote']}"[:400]})
    return out


def plain(quote: str, page: str, value: str) -> str:
    """The sentence without the page title or question label that crawling glued to its front."""
    if "…" in quote:                    # cut from a run-on line: the value reads better than a fragment
        return value[:1].upper() + value[1:] + "."
    q = re.sub(r"^(?:A|Q):\s*", "", quote.strip())
    if page and q.lower().startswith(page.lower() + " ") and len(q) > len(page) + 8:
        q = q[len(page):].strip()
    return q[:1].upper() + q[1:]


def differ(topic: str, items: list[dict]) -> bool:
    keys = [i["key"] for i in items]
    if topic == "delivery_time":
        lo, hi = [k[0] for k in keys], [k[1] for k in keys]
        return max(lo) > 1.25 * min(lo) or max(hi) > 1.25 * min(hi)
    return len({str(k) for k in keys}) > 1


def dedupe(items: list[dict]) -> list[dict]:
    out: dict[str, dict] = {}
    for i in items:
        k = str(i["key"])
        if k in out:
            out[k]["also_on"] = out[k].get("also_on", 0) + 1
        else:
            out[k] = dict(i)
    return list(out.values())


def build(rd: Path) -> dict:
    rd = Path(rd)
    crawl = rj(rd / "crawl.json")
    if not isinstance(crawl, dict) or "pages" not in crawl:
        raise ValueError(f"{rd} is not a run directory (no crawl.json)")
    answers = {k: v.strip() for k, v in (rj(rd / "fact_answers.json", {}) or {}).items()
               if k in LABEL and isinstance(v, str) and v.strip()}
    found = collect(crawl)
    found["delivery_time"] = delivery(found.pop("_time", []))
    topics = []
    for topic, label in LABEL.items():
        items = dedupe(found.get(topic, []))
        if not items and topic not in answers:
            continue
        state = "confirmed" if topic in answers else "conflict" if len(items) > 1 and differ(topic, items) else "stated"
        for i in items:
            i.pop("key", None)
        topics.append({"topic": topic, "label": label, "status": state, "says": items,
                       "answer": answers.get(topic) or (plain(items[0]["quote"], items[0]["page"], items[0]["value"]) if state == "stated" else None),
                       "source": "confirmed by the store" if topic in answers else items[0]["url"] if state == "stated" else None})
    cat = goods(crawl)
    empty = [c["title"] for c in cat if (c.get("body_words") or 0) < 5]
    pages = crawl.get("pages", [])
    zero = [p["url"] for p in pages if re.search(r'"ratingValue":\s*"?0(?:\.0)?"?\s*[,}]', json.dumps(p.get("jsonld") or []))]
    broken = [p["url"] for p in pages if re.search(r"Liquid error|\[object Object\]|\{\{\s*\w+", (p.get("text_excerpt") or "") +
                                                   (p.get("main_text") or ""))]
    conflicts = [t for t in topics if t["status"] == "conflict"]
    return {"store": crawl.get("url"), "checked_at": crawl.get("crawled_at"), "topics": topics,
            "conflicts": len(conflicts), "held": [t["topic"] for t in conflicts],
            "product_data": {"products": len(cat), "no_description": len(empty), "examples": empty[:5],
                             "zero_rating_pages": zero[:10], "error_text_pages": broken[:10]},
            "questions": [{"topic": t["topic"], "ask": f"{t['label']}: your pages say "
                           + " and ".join(f"“{i['value']}” ({i['page']})" for i in t["says"][:3]) + ". Which is right?"}
                          for t in conflicts]}


def render_md(d: dict) -> str:
    L = [f"# Store facts: {d['store']}", "", f"{d['conflicts']} question(s) get more than one answer on the store's own pages.", ""]
    for t in d["topics"]:
        L.append(f"## {t['label']}: {t['status']}")
        L += [f"- **{i['value']}** on [{i['page']}]({i['url']}): \"{i['quote']}\"" for i in t["says"]] or [f"- {t['answer']}"]
        L.append("")
    p = d["product_data"]
    L += ["## Product data", f"- {p['no_description']} of {p['products']} products have no description in the store's data",
          f"- {len(p['zero_rating_pages'])} crawled page(s) publish a rating of 0",
          f"- {len(p['error_text_pages'])} crawled page(s) contain error text", ""]
    if d["questions"]:
        L += ["## Ask the client", *[f"- `{q['topic']}` {q['ask']}" for q in d["questions"]], ""]
    return "\n".join(L)


def agent_files(d: dict, out: Path) -> None:
    """The settled facts as JSON and as a plain page body the client can publish. Held topics are left out."""
    ok = [{"question": t["label"], "answer": t["answer"], "source": t["source"]} for t in d["topics"]
          if t["status"] != "conflict" and t["topic"] not in ("customer_count", "phone") and t["answer"]]
    out.mkdir(parents=True, exist_ok=True)
    (out / "store-facts.json").write_text(json.dumps({"store": d["store"], "checked_at": d["checked_at"], "facts": ok},
                                                     indent=2, ensure_ascii=False), encoding="utf-8")
    e = html.escape
    body = "\n".join(f"<h2>{e(f['question'])}</h2>\n<p>{e(f['answer'])}</p>" for f in ok)
    (out / "store-facts.html").write_text(f"<h1>Store facts</h1>\n{body}\n", encoding="utf-8")


def write(rd: Path, d: dict | None = None) -> dict:
    rd = Path(rd)
    d = d or build(rd)
    m = rd / "measurement"
    m.mkdir(parents=True, exist_ok=True)
    (m / "fact_sheet.json").write_text(json.dumps(d, indent=2, ensure_ascii=False), encoding="utf-8")
    (m / "fact_sheet.md").write_text(render_md(d), encoding="utf-8")
    agent_files(d, rd / "assets" / "agent")
    return d


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    try:
        d = write(Path(a.run_dir))
    except (ValueError, KeyError, OSError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    print(json.dumps(d, indent=2, ensure_ascii=False) if a.format == "json" else render_md(d))
    return 1 if d["conflicts"] else 0


if __name__ == "__main__":
    sys.exit(main())
