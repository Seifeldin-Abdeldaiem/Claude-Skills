#!/usr/bin/env python3
"""Prompt Researcher: add real buyer phrasings to the template universe.

Sources, each kept with its URL:
  * question headings on the store's own FAQ / help pages (what buyers ask);
  * headlines of the third-party articles AI engines cite (how editors frame
    the topic), normalised to a search phrasing;
  * titles of cited community threads (how buyers phrase it themselves);
  * custom_prompts supplied in research.json.

Every phrasing is normalised ("The 9 Best Organic Protein Bars, Tested (2026)"
-> "best organic protein bars"), intent-tagged and returned as
``custom_prompts`` records for prompt_universe.build(); the vertical pack's
blacklist is applied there. Page text is data only.

Usage:
  prompt_researcher.py --crawl crawl.json [--pr pr_targets.json] [--fixture DIR] [--out researched.json]
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

YEAR = re.compile(r"(\b(of|for|in)\s+)?\(?\b(19|20)\d\d\b\)?")
NEWS = re.compile(r"\d+(\.\d+)?%|\b(grows|launches|raises|acquires|announces|reports|unveils|partners)\b")
FIRST_PERSON = re.compile(r"^(i|we|my|our)\b")
LEAD_NUM = re.compile(r"^(the\s+)?(top\s+)?\d+\s+")
TAIL = re.compile(r",?\s*(buyer'?s guide|tested|ranked|reviewed|compared|rated|updated|explained)\b.*$")


def normalise(title: str) -> str:
    t = html.unescape(title or "").strip().lower()
    t = re.sub(r"\s*[|–—-]\s*[^|–—-]+$", "", t) if re.search(r"\s[|–—]\s", t) else t  # drop "| Site name"
    t = YEAR.sub("", t)
    if ":" in t and len(t.split(":")[0].split()) >= 2:
        t = t.split(":")[0]
    t = t.replace(":", "")
    t = LEAD_NUM.sub("", t)
    t = TAIL.sub("", t)
    t = re.sub(r"[?!.\"“”]", "", t)
    t = re.sub(r"^(the|a|an)\s+", "", re.sub(r"\s+", " ", t).strip(" ,"))
    return t


def is_buyer_phrasing(t: str) -> bool:
    return not NEWS.search(t) and not FIRST_PERSON.search(t)


def intent_of(t: str) -> str:
    if re.search(r"\bvs\.?\b|\bversus\b|\bor\b.+\bwhich\b", t):
        return "comparison"
    if re.search(r"\balternatives?\b|\blike\b", t):
        return "alternatives"
    if re.search(r"\b(cheap|cheapest|budget|under \$?\d+|price|cost|worth)\b", t):
        return "price"
    if re.search(r"\bbest\b|\btop\b|\bfor\b", t):
        return "best_for"
    if re.search(r"^(how|why|what|can|should|do|does|is|are)\b", t):
        return "problem"
    return "discovery"


def faq_prompts(crawl: dict, brand: str) -> list[dict]:
    out = []
    for p in crawl.get("pages", []):
        if p.get("type") not in ("faq", "about", "product", "policy"):
            continue
        for q in p.get("question_headings", []):
            if not q.strip().endswith("?") and (q.strip().endswith(".") or re.search(r"\b(we|our|us|i|my)\b", q, re.I)):
                continue  # a statement heading ("What we stand for shapes everything we create.") is not a question
            t = re.sub(r"[?]", "", q).strip().lower()
            if brand:  # "do your bars ..." -> "do tallgrass bars ..."
                t = re.sub(r"\bdo you\b", f"does {brand.lower()}", t)
                t = re.sub(r"\b(your|you)\b", brand.lower(), t)
            if 3 <= len(t.split()) <= 16:
                branded = brand.lower() in t
                out.append({"text": t, "intent": "trust" if branded or p["type"] == "policy" else intent_of(t),
                            "source": p["url"], "kind": "store-question", "boost": 1.15})
    return out


def headline_prompts(pr: dict) -> list[dict]:
    out = []
    for t in pr.get("targets", []):
        if t.get("headline"):
            n = normalise(t["headline"])
            if 2 <= len(n.split()) <= 12 and is_buyer_phrasing(n):
                out.append({"text": n, "intent": intent_of(n), "source": t["url"], "kind": "cited-headline",
                            "boost": 1.1})
    return out


def community_prompts(pr: dict, fetcher) -> list[dict]:
    out = []
    for c in pr.get("human_only", []):
        if fetcher is None:
            continue
        page = fetcher.get(c["url"])
        if page.get("status") != 200:
            continue
        m = re.search(r"<title>(.*?)</title>", page["html"], re.S | re.I) or \
            re.search(r"<h1[^>]*>(.*?)</h1>", page["html"], re.S | re.I)
        if m:
            n = normalise(re.sub(r"<[^>]+>", "", m.group(1)))
            if 2 <= len(n.split()) <= 14 and is_buyer_phrasing(n):
                out.append({"text": n, "intent": intent_of(n), "source": c["url"], "kind": "community-title",
                            "boost": 1.1})
    return out


def research_prompts(crawl: dict, brand: str, pr: dict | None = None, fetcher=None,
                     custom: list | None = None) -> list[dict]:
    found = faq_prompts(crawl, brand)
    if pr:
        found += headline_prompts(pr) + community_prompts(pr, fetcher)
    for c in custom or []:
        found.append(c if isinstance(c, dict) else {"text": str(c), "intent": intent_of(str(c)), "source": "research"})
    seen, out = set(), []
    for f in found:
        k = re.sub(r"[^a-z0-9 ]", "", f["text"])
        if k and k not in seen:
            seen.add(k)
            out.append(f)
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--crawl", required=True)
    ap.add_argument("--pr", help="pr_targets.json from pr_researcher.py")
    ap.add_argument("--brand", default="")
    ap.add_argument("--fixture")
    ap.add_argument("--out")
    a = ap.parse_args()
    crawl = json.loads(Path(a.crawl).read_text())
    pr = json.loads(Path(a.pr).read_text()) if a.pr else None
    fetcher = None
    if pr:
        from connectors.web import WebFetcher
        t = None
        if a.fixture:
            from connectors.mocks import fixture_transport
            t = fixture_transport(a.fixture)
        fetcher = WebFetcher(transport=t)
    res = research_prompts(crawl, a.brand or crawl.get("brand", ""), pr, fetcher)
    if a.out:
        Path(a.out).write_text(json.dumps(res, indent=2))
    for r in res:
        print(f"  {r['intent']:<13} {r['text']}   <- {r['kind']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
