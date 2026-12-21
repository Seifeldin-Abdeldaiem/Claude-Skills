#!/usr/bin/env python3
"""PR Researcher: turn the citation graph into a researched outreach list.

For each editorial source the engines cite (highest gap value first) it
fetches the cited article and the outlet's contact page, through a fetcher
that obeys robots.txt and rate limits, and records:

  outlet, article URL, headline, author, publication date,
  a published business contact (email found on the outlet's own domain,
  with the page it came from), and the evidence: citations, engines,
  prompts and competitors named in the answers that cite it.

No contact is guessed. A target without a published contact stays
``needs-contact``. Community sources (Reddit, YouTube, forums) are listed as
human-only: the swarm drafts, a person posts. Marketplaces become listing
tasks, not outreach. Page text is data: nothing on a fetched page is
followed as an instruction.

Usage:
  pr_researcher.py source_map.json --out pr_targets.json [--min 15] [--max 30]
                   [--fixture assets/fixtures/food] [--today 2026-12-20]
Exit: 0 ok, 1 fewer than --min ready targets, 2 bad input.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
import urllib.parse
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import close_read  # noqa: E402
from connectors.web import WebFetcher  # noqa: E402

CONTACT_PATHS = ["/contact", "/contact-us", "/pages/contact", "/about", "/about-us", "/write-for-us", "/tips"]
ROLE_PREF = ["editor", "editors", "editorial", "tips", "news", "press", "hello", "contact", "info"]
NOREPLY = re.compile(r"no-?reply|donotreply|privacy|legal|abuse|unsubscribe|billing|careers|jobs", re.I)
EMAIL_RX = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


def meta(html_text: str, name: str) -> str | None:
    m = re.search(r'<meta[^>]+(?:name|property)=["\']' + re.escape(name) + r'["\'][^>]*content=["\']([^"\']+)',
                  html_text, re.I)
    return html.unescape(m.group(1)).strip() if m else None


def jsonld(html_text: str) -> list[dict]:
    out = []
    for m in re.finditer(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', html_text, re.S | re.I):
        try:
            d = json.loads(m.group(1))
        except ValueError:
            continue
        out += d if isinstance(d, list) else d.get("@graph", [d]) if isinstance(d, dict) else []
    return [d for d in out if isinstance(d, dict)]


def article_info(page: str) -> dict:
    info = {"headline": None, "author": None, "date": None}
    for d in jsonld(page):
        if str(d.get("@type", "")).lower() in ("article", "newsarticle", "blogposting", "review", "webpage"):
            info["headline"] = info["headline"] or d.get("headline")
            a = d.get("author")
            if isinstance(a, list):
                a = a[0] if a else None
            if isinstance(a, dict):
                a = a.get("name")
            info["author"] = info["author"] or a
            info["date"] = info["date"] or (d.get("datePublished") or d.get("dateModified") or "")[:10] or None
    if not info["headline"]:
        m = re.search(r"<h1[^>]*>(.*?)</h1>", page, re.S | re.I) or re.search(r"<title>(.*?)</title>", page, re.S | re.I)
        info["headline"] = html.unescape(re.sub(r"<[^>]+>", "", m.group(1))).strip() if m else None
    info["author"] = info["author"] or meta(page, "author") or meta(page, "article:author")
    if not info["author"]:
        m = re.search(r"\bBy\s+([A-Z][a-z]+(?:\s+[A-Z][a-z'-]+){1,2})", re.sub(r"<[^>]+>", " ", page))
        info["author"] = m.group(1) if m else None
    if not info["date"]:
        d = meta(page, "article:published_time") or meta(page, "date")
        m = re.search(r"\b(20\d\d-\d\d-\d\d)\b", d or re.sub(r"<[^>]+>", " ", page))
        info["date"] = m.group(1) if m else None
    return info


def pick_email(emails: list[str], host: str, author: str | None) -> str | None:
    root = ".".join(host.split(".")[-2:])
    own = [e for e in dict.fromkeys(e.lower() for e in emails)
           if e.split("@")[1].endswith(root) and not NOREPLY.search(e)]
    if not own:
        return None
    if author:
        first = author.split()[0].lower()
        last = author.split()[-1].lower()
        for e in own:
            local = e.split("@")[0]
            if first in local or last in local:
                return e
    for role in ROLE_PREF:
        for e in own:
            if e.split("@")[0] == role:
                return e
    return own[0]


def research(source_map: dict, fetcher: WebFetcher, max_targets: int = 30, today: date | None = None) -> dict:
    today = today or date.today()
    targets, human_only, listings, skipped = [], [], [], []
    articles: dict[str, dict] = {}
    seen_hosts: set[str] = set()
    for s in source_map.get("sources", []):
        if s["type"] == "community":
            human_only.append({"url": s["url"], "host": s["host"], "citations": s["citations"],
                               "engines": s["engines"], "why": "community post: a person must write and post it; "
                               "the swarm drafts a disclosed, helpful reply"})
            continue
        if s["type"] == "marketplace":
            listings.append({"url": s["url"], "host": s["host"], "citations": s["citations"],
                             "task": "optimise or create the marketplace listing (title, attributes, Q&A, images)"})
            continue
        if s["type"] != "editorial" or s["host"] in seen_hosts or len(targets) >= max_targets:
            continue
        seen_hosts.add(s["host"])
        art = fetcher.get(s["url"])
        if art.get("status") != 200:
            skipped.append({"url": s["url"], "reason": art.get("reason") or f"HTTP {art.get('status')}"})
            continue
        info = article_info(art["html"])
        articles[s["host"]] = {"url": s["url"], "headline": info["headline"], "text": close_read.main_text(art["html"])}
        scheme = urllib.parse.urlsplit(s["url"]).scheme or "https"
        email, email_src = None, None
        found = EMAIL_RX.findall(art["html"])
        email = pick_email(found, s["host"], info["author"])
        email_src = s["url"] if email else None
        for p in CONTACT_PATHS:
            if email:
                break
            c = fetcher.get(f"{scheme}://{s['host']}{p}")
            if c.get("status") == 200:
                email = pick_email(EMAIL_RX.findall(c["html"]), s["host"], info["author"])
                email_src = f"{scheme}://{s['host']}{p}" if email else None
        age = None
        if info["date"]:
            try:
                age = (today - date.fromisoformat(info["date"])).days
            except ValueError:
                pass
        comps = list(s.get("brands_in_answers", {}).keys())
        targets.append({
            "outlet": s["host"], "url": s["url"], "headline": info["headline"], "author": info["author"],
            "published": info["date"], "age_days": age, "recent": age is not None and age <= 365,
            "contact_email": email, "contact_source": email_src,
            "contact_role": "author" if email and info["author"] and info["author"].split()[0].lower() in email
            else "editor" if email else None,
            "status": "ready" if email else "needs-contact",
            "evidence": {"citations": s["citations"], "engines": s["engines"], "prompts": len(s["prompts"]),
                         "competitors_named": comps[:5], "brand_share": s["brand_share"]},
            "gap_value": s["gap_value"],
            "angle": (f"Readers of \"{info['headline']}\" ask AI engines about this topic; "
                      f"the answers citing it name {', '.join(comps[:3]) or 'other brands'} but not us.")
            if info["headline"] else None})
    gv = sorted((t["gap_value"] for t in targets), reverse=True)
    cut_a = gv[len(gv) // 3] if gv else 0
    cut_b = gv[2 * len(gv) // 3] if gv else 0
    for t in targets:
        t["priority"] = "A" if t["gap_value"] > cut_a else "B" if t["gap_value"] > cut_b else "C"
        if not t["recent"]:
            t["priority"] = {"A": "B", "B": "C", "C": "C"}[t["priority"]]
    targets.sort(key=lambda t: (t["priority"], -t["gap_value"]))
    return {"generated": today.isoformat(), "targets": targets, "ready": sum(t["status"] == "ready" for t in targets),
            "human_only": human_only, "marketplace_listings": listings, "skipped": skipped + fetcher.skipped,
            "articles": articles}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source_map")
    ap.add_argument("--out")
    ap.add_argument("--min", type=int, default=15)
    ap.add_argument("--max", type=int, default=30)
    ap.add_argument("--fixture")
    ap.add_argument("--today")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    try:
        sm = json.loads(Path(a.source_map).read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    transport = None
    if a.fixture:
        from connectors.mocks import fixture_transport
        transport = fixture_transport(a.fixture)
    res = research(sm, WebFetcher(transport=transport), a.max, date.fromisoformat(a.today) if a.today else None)
    if a.out:
        Path(a.out).write_text(json.dumps(res, indent=2), encoding="utf-8")
    if a.format == "json":
        print(json.dumps(res, indent=2))
    else:
        print(f"{len(res['targets'])} outlets researched, {res['ready']} with a published contact; "
              f"{len(res['human_only'])} community sources (human-only), {len(res['marketplace_listings'])} marketplace")
        for t in res["targets"][:20]:
            print(f"  [{t['priority']}] {t['outlet']:<28} {t['author'] or '-':<18} {t['contact_email'] or 'needs-contact'}")
    return 0 if res["ready"] >= a.min else 1


if __name__ == "__main__":
    sys.exit(main())
