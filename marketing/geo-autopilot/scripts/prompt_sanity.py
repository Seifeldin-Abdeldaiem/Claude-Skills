#!/usr/bin/env python3
"""Prompt sanity checker: would a real shopper type this?

Deterministic checks on every prompt in prompts.json:
  placeholder   an unfilled {placeholder} remains
  doubled       a word repeats back-to-back ("protein protein")
  article       "a/an" before a plural category ("a protein bars")
  length        fewer than 2 or more than 18 words
  blacklist     matches the vertical pack's prompt blacklist (wrong-vertical
                attributes such as warranty or sizing on a food store)
  off-topic     names no category, product, brand, competitor, attribute,
                audience or use case from the inputs and has no buying word
  news          reads like a news headline (percentages, "launches", "raises")
  dangling      ends on a preposition or conjunction ("best bars for")

Score = share of prompts with no issue. Phase-2 acceptance is >= 95%.

Usage:
  prompt_sanity.py prompts.json [--threshold 0.95] [--format json]
Exit: 0 at or above threshold, 1 below, 2 bad input.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

BUY = re.compile(r"\b(best|buy|top|cheap|cheapest|worth|review|reviews|vs|alternatives?|compare|price|"
                 r"recommend|good|which|where|how|what|is|are|do|does|can)\b")
DANGLING = re.compile(r"\b(for|with|of|and|or|to|in|on|at|the|a|an|vs|than|like|without)$")
NEWS = re.compile(r"\d+(\.\d+)?%|\b(launches|raises|acquires|announces|unveils|reports)\b")


def check(prompts: list[dict], inputs: dict, pack: dict | None = None) -> dict:
    blacklist = [(re.compile(b["pattern"] if isinstance(b, dict) else b, re.I),
                  b.get("why", "blacklist") if isinstance(b, dict) else "blacklist")
                 for b in (pack or {}).get("prompt_blacklist", [])]
    vocab = set()
    for k in ("categories", "products", "competitors", "attributes", "audiences", "use_cases"):
        for v in inputs.get(k, []) or []:
            vocab.update(w for w in re.findall(r"[a-z0-9][a-z0-9'-]+", str(v).lower()) if len(w) > 3)
    if inputs.get("brand"):   # "linear bar return policy" is on topic: the brand's own words count
        vocab.add(inputs["brand"].lower())
        vocab.update(w for w in re.findall(r"[a-z0-9][a-z0-9'-]+", inputs["brand"].lower()) if len(w) > 2)
    plural_cats = [c.lower() for c in inputs.get("categories", []) if c.lower().endswith("s")]
    results, bad = [], 0
    for p in prompts:
        t = p["text"].lower().strip()
        issues = []
        if "{" in t or "}" in t:
            issues.append("placeholder")
        if re.search(r"\b(\w{3,}) \1\b", t):
            issues.append("doubled")
        if any(re.search(rf"\ban? {re.escape(c)}\b", t) for c in plural_cats):
            issues.append("article")
        n = len(t.split())
        if n < 2 or n > 18:
            issues.append("length")
        hit = next((why for rx, why in blacklist if rx.search(t)), None)
        if hit:
            issues.append(f"blacklist: {hit}")
        words = set(re.findall(r"[a-z0-9][a-z0-9'-]+", t))
        if not (words & vocab) and not BUY.search(t):
            issues.append("off-topic")
        if NEWS.search(t):
            issues.append("news")
        if DANGLING.search(t):
            issues.append("dangling")
        if issues:
            bad += 1
            results.append({"id": p.get("id"), "text": p["text"], "issues": issues})
    total = max(len(prompts), 1)
    return {"prompts": len(prompts), "passed": len(prompts) - bad, "score": round((len(prompts) - bad) / total, 4),
            "failures": results}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("prompts")
    ap.add_argument("--threshold", type=float, default=0.95)
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    try:
        doc = json.loads(Path(a.prompts).read_text())
    except (OSError, ValueError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    import vertical_classifier
    pack = vertical_classifier.load_pack(doc.get("vertical", "general"))
    res = check(doc["prompts"], doc.get("inputs", {}), pack)
    if a.format == "json":
        print(json.dumps(res, indent=2))
    else:
        print(f"prompt sanity {res['score']:.1%} ({res['passed']}/{res['prompts']})")
        for f in res["failures"][:30]:
            print(f"  {f['id']}: {f['text']}  [{', '.join(f['issues'])}]")
    return 0 if res["score"] >= a.threshold else 1


if __name__ == "__main__":
    sys.exit(main())
