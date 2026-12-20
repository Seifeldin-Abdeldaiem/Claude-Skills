#!/usr/bin/env python3
"""Source Mapper: build the citation graph behind the AI answers.

For every URL the engines cited it records which engines and prompts cited
it, which brands the citing answers named, and whether your brand was named.
Sources are typed (own, competitor, marketplace, community, editorial) and
ranked by "gap value": cited often in answers that name competitors but not
you. Those are the pages to earn a place on.

Inputs: runs.csv (visibility_runner.py) + competitors.json (competitor_scout.py).
Output: source_map.json {nodes, edges, sources, gaps, by_type}.

Usage:
  source_mapper.py runs.csv --brand Tallgrass --domain tallgrass-bar.example \
                   --competitors competitors.json [--out source_map.json] [--format json]
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import urllib.parse
from collections import Counter, defaultdict
from pathlib import Path

MARKETPLACES = ("amazon.", "walmart.", "target.com", "etsy.", "ebay.", "costco.", "kroger.", "thrive",
                "iherb.", "chewy.", "sephora.", "ulta.", "wayfair.", "bestbuy.", "zalando.", "asos.")
COMMUNITY = ("reddit.", "youtube.", "youtu.be", "quora.", "tiktok.", "facebook.", "instagram.", "x.com",
             "twitter.", "pinterest.", "medium.com", "substack.com", "forum", "community.")


def host(url: str) -> str:
    return urllib.parse.urlsplit(url).netloc.lower().removeprefix("www.")


def norm_url(url: str) -> str:
    u = urllib.parse.urlsplit(url.strip())
    q = [(k, v) for k, v in urllib.parse.parse_qsl(u.query) if not k.lower().startswith(("utm_", "srsltid"))]
    return urllib.parse.urlunsplit((u.scheme or "https", u.netloc.lower(), u.path.rstrip("/") or "/",
                                    urllib.parse.urlencode(q), ""))


def source_type(h: str, own: str, comp_hosts: set[str]) -> str:
    if own and (h == own or h.endswith("." + own)):
        return "own"
    if h in comp_hosts:
        return "competitor"
    if any(m in h for m in MARKETPLACES):
        return "marketplace"
    if any(c in h for c in COMMUNITY):
        return "community"
    return "editorial"


def name_in(text: str, name: str) -> bool:
    return re.search(r"(?<![\w])" + re.escape(name.lower()) + r"(?![\w])", text.lower()) is not None


def build(rows: list[dict], brand: str, aliases: list[str], domain: str, competitors: list[dict]) -> dict:
    own = (domain or "").lower().removeprefix("www.")
    comp_names = [c["name"] for c in competitors]
    comp_hosts = {h for c in competitors for h in c.get("site_candidates", [])}
    src: dict[str, dict] = {}
    edges = Counter()
    for r in rows:
        text = r.get("response_text") or ""
        named = [c for c in comp_names if any(name_in(text, v) for v in [c])]
        ours = any(name_in(text, n) for n in [brand, *aliases])
        for u in (r.get("cited_urls") or "").split():
            if not u.startswith("http"):
                continue
            nu = norm_url(u)
            h = host(nu)
            s = src.setdefault(nu, {"url": nu, "host": h, "type": source_type(h, own, comp_hosts),
                                    "citations": 0, "engines": set(), "prompts": set(),
                                    "brands_in_answers": Counter(), "brand_named": 0})
            s["citations"] += 1
            s["engines"].add(r.get("engine", ""))
            s["prompts"].add(r.get("prompt_id", ""))
            s["brands_in_answers"].update(named)
            s["brand_named"] += int(ours)
            for c in named:
                edges[(nu, c)] += 1
            if ours:
                edges[(nu, brand)] += 1
    sources = []
    for s in src.values():
        comp_hits = sum(s["brands_in_answers"].values())
        gap = 0.0
        if s["type"] in ("editorial", "community", "marketplace"):
            gap = round(s["citations"] * (1 - s["brand_named"] / max(s["citations"], 1))
                        * (1 + min(comp_hits, 10) / 10) * len(s["engines"]) ** 0.5, 2)
        sources.append({**s, "engines": sorted(s["engines"]), "prompts": sorted(s["prompts"]),
                        "brands_in_answers": dict(s["brands_in_answers"].most_common()),
                        "brand_share": round(s["brand_named"] / max(s["citations"], 1), 3), "gap_value": gap})
    sources.sort(key=lambda s: (-s["gap_value"], -s["citations"], s["url"]))
    by_type = Counter(s["type"] for s in sources)
    hosts = Counter()
    for s in sources:
        hosts[s["host"]] += s["citations"]
    nodes = ([{"id": brand, "kind": "brand", "own": True}] +
             [{"id": c, "kind": "brand", "own": False} for c in comp_names] +
             [{"id": s["url"], "kind": "source", "type": s["type"], "host": s["host"]} for s in sources])
    return {"brand": brand, "answers": len(rows), "unique_sources": len(sources),
            "by_type": dict(by_type), "top_hosts": hosts.most_common(25),
            "nodes": nodes, "edges": [{"source": u, "brand": b, "weight": w} for (u, b), w in edges.most_common()],
            "sources": sources,
            "gaps": [s for s in sources if s["gap_value"] > 0 and s["brand_share"] < 0.5][:40]}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("runs")
    ap.add_argument("--brand", required=True)
    ap.add_argument("--alias", action="append", default=[])
    ap.add_argument("--domain", default="")
    ap.add_argument("--competitors", help="competitors.json from competitor_scout.py")
    ap.add_argument("--out")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    with open(a.runs, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    comps = json.loads(Path(a.competitors).read_text())["competitors"] if a.competitors else []
    res = build(rows, a.brand, a.alias, a.domain, comps)
    if a.out:
        Path(a.out).write_text(json.dumps(res, indent=2), encoding="utf-8")
    if a.format == "json":
        print(json.dumps(res, indent=2))
    else:
        print(f"{res['unique_sources']} cited sources in {res['answers']} answers: "
              + ", ".join(f"{k} {v}" for k, v in sorted(res["by_type"].items())))
        print("Top gap sources (cited where competitors are named and you are not):")
        for s in res["gaps"][:15]:
            print(f"  {s['gap_value']:>6}  {s['type']:<11} {s['url']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
