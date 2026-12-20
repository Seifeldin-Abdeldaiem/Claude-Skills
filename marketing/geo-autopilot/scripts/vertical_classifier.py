#!/usr/bin/env python3
"""
vertical_classifier.py — Decide which vertical pack a store belongs to, and load it.

A protein-bar brand must not get "care instructions" and "sizing" in its
product briefs, nor "how long do protein bars last" in its tracked prompts.
Every vertical-sensitive tool (prompt universe, catalogue optimiser, asset
builder, compliance checker, red team) reads the pack this tool selects.

Packs live in ../assets/verticals/<vertical>.json (spec fields, prompt
templates + blacklist, content types, compliance rules, PR outlet types,
schema extras). Human-readable notes: ../references/verticals/<vertical>.md.

Classification is keyword evidence over the catalogue (titles, product types,
tags, body text) and the homepage. Confidence = top / (top + runner-up).
Below --min-confidence (0.8) the result is flagged for confirmation in the
approval packet; with no evidence at all the store falls back to "general",
also flagged. Stdlib only, deterministic.

Usage:
    python3 vertical_classifier.py crawl.json
    python3 vertical_classifier.py crawl.json --format json --out vertical.json
    python3 vertical_classifier.py --list
    python3 vertical_classifier.py --show food

Exit codes: 0 classified with confidence >= threshold, 1 low confidence / fallback (needs confirmation), 2 bad input.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from functools import lru_cache
from pathlib import Path
from typing import Any

PACK_DIR = Path(__file__).resolve().parent.parent / "assets" / "verticals"
MIN_EVIDENCE = 6.0


def list_packs() -> list[str]:
    return sorted(p.stem for p in PACK_DIR.glob("*.json"))


@lru_cache(maxsize=None)
def _load(name: str) -> str:
    return (PACK_DIR / f"{name}.json").read_text(encoding="utf-8")


def load_pack(name: str | None) -> dict[str, Any]:
    """Return the pack for `name`; unknown or empty names fall back to general (flagged)."""
    name = (name or "general").lower()
    if name not in list_packs():
        pack = json.loads(_load("general"))
        pack["_fallback_from"] = name
        return pack
    return json.loads(_load(name))


def corpus(crawl: dict) -> str:
    parts: list[str] = []
    for c in crawl.get("catalog", []):
        parts += [str(c.get("title", "")), str(c.get("product_type", "")), " ".join(c.get("tags", []) or []),
                  str(c.get("body_text", ""))[:1500]]
        parts += [str(v.get("title", "")) for v in c.get("variants", []) or []]
    for p in crawl.get("pages", []):
        if p.get("type") in ("home", "product", "collection", "about"):
            parts += [p.get("title", ""), p.get("meta_description", ""), p.get("text_excerpt", "")[:1500]]
    return " ".join(parts).lower()


def count(text: str, kw: str) -> int:
    return len(re.findall(r"(?<![a-z0-9])" + re.escape(kw.lower()) + r"(?![a-z0-9])", text))


def classify(crawl: dict, min_confidence: float = 0.8, override: str | None = None) -> dict[str, Any]:
    if override:
        return {"vertical": override if override in list_packs() else "general", "confidence": 1.0, "scores": {},
                "evidence": {}, "needs_confirmation": override not in list_packs(), "source": "override"}
    text = corpus(crawl)
    scores: dict[str, float] = {}
    evidence: dict[str, list[str]] = {}
    for name in list_packs():
        if name == "general":
            continue
        kws = load_pack(name).get("keywords", {})
        s, hits = 0.0, []
        for kw in kws.get("strong", []):
            n = min(count(text, kw), 5)
            if n:
                s += 3 * n
                hits.append(f"{kw}×{n}")
        for kw in kws.get("weak", []):
            n = min(count(text, kw), 5)
            if n:
                s += n
                hits.append(f"{kw}×{n}")
        scores[name] = s
        evidence[name] = hits[:12]
    ranked = sorted(scores.items(), key=lambda kv: -kv[1])
    if not ranked or ranked[0][1] < MIN_EVIDENCE:
        return {"vertical": "general", "confidence": 0.0, "scores": scores, "evidence": {},
                "needs_confirmation": True, "source": "fallback: no vertical evidence",
                "runner_up": ranked[0][0] if ranked else None}
    top, ts = ranked[0]
    # confidence = share against the nearest alternative (diffuse noise across many packs
    # should not lower it; a close runner-up should)
    second = ranked[1][1] if len(ranked) > 1 else 0.0
    conf = round(ts / (ts + second), 3) if ts + second else 0.0
    return {"vertical": top, "confidence": conf, "scores": {k: round(v, 1) for k, v in ranked},
            "evidence": {top: evidence[top]}, "needs_confirmation": conf < min_confidence,
            "runner_up": ranked[1][0] if len(ranked) > 1 else None, "source": "keyword evidence"}


def off_vertical(product: dict, vertical: str) -> str | None:
    """The other vertical a single product clearly belongs to (merch tees in a food store), else None."""
    if vertical in (None, "general"):
        return None
    keep = ("title", "product_type", "tags", "variants", "body_text")
    v = classify({"catalog": [{k: product.get(k) for k in keep}], "pages": []})
    top, scores = v.get("vertical"), v.get("scores") or {}
    if top in (None, "general", vertical):
        return None
    return top if scores.get(vertical, 0) * 2 < scores.get(top, 0) else None


def main() -> int:
    ap = argparse.ArgumentParser(description="Classify a store's vertical and load its pack.")
    ap.add_argument("crawl", nargs="?", help="crawl.json from geo_crawler.py")
    ap.add_argument("--min-confidence", type=float, default=0.8)
    ap.add_argument("--list", action="store_true", help="List available packs")
    ap.add_argument("--show", help="Print a pack as JSON")
    ap.add_argument("--format", choices=["md", "json"], default="md")
    ap.add_argument("--out")
    args = ap.parse_args()
    if args.list:
        print("\n".join(list_packs()))
        return 0
    if args.show:
        print(json.dumps(load_pack(args.show), indent=2))
        return 0
    if not args.crawl:
        ap.error("crawl.json required (or --list / --show)")
    try:
        crawl = json.loads(Path(args.crawl).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    r = classify(crawl, args.min_confidence)
    if args.out:
        Path(args.out).write_text(json.dumps(r, indent=2), encoding="utf-8")
    if args.format == "json":
        print(json.dumps(r, indent=2))
    else:
        flag = " — NEEDS CONFIRMATION" if r["needs_confirmation"] else ""
        print(f"Vertical: {r['vertical']} (confidence {r['confidence']:.2f}){flag}")
        print("Scores: " + ", ".join(f"{k} {v}" for k, v in r["scores"].items()))
        for k, v in r.get("evidence", {}).items():
            print(f"Evidence ({k}): {', '.join(v)}")
    return 1 if r["needs_confirmation"] else 0


if __name__ == "__main__":
    sys.exit(main())
