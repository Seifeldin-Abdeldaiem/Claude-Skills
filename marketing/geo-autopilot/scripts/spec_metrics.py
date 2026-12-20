#!/usr/bin/env python3
"""spec_metrics.py — Numeric, sourced product metrics per vertical (shared helper).

Used by head_to_head.py (competitor pages) and data_asset_builder.py (own
catalogue). Every metric is a ``{value, source, quote}`` record copied from the
page text: the quote is the sentence the number came from. Nothing is
estimated; a metric that is not on the page is simply absent.

Metrics per vertical
  food        calories, protein_g, total_sugars_g, fiber_g, units_per_pack
  supplement  dose_mg (+ dose_label), serving_units, servings_per_container, units_per_pack
  apparel     fabric_weight_gsm, micron, merino_pct, units_per_pack
  beauty      spf, active_ingredient, active_pct, size_ml
  home        thread_count, fabric_weight_gsm, material
  general     units_per_pack

Usage:
    python3 spec_metrics.py --vertical food --url https://x.example/p --text "12 g protein ..." [--title T]
    python3 spec_metrics.py --vertical food --text-file page.txt --url URL --format json

Exit codes: 0 metrics printed (possibly none), 2 bad input.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fact_extractor import LABEL_RX, rec, sentences  # noqa: E402

UNITS_RX = re.compile(r"\b(\d{1,4})\s*[- ]?(pack|count|ct|bars?|pcs|pieces|capsules|softgels|tablets|gummies|"
                      r"servings|pairs?)\b", re.I)
COUNTABLE = ("capsule", "softgel", "tablet", "gummy", "gummies", "bar", "piece", "chew", "lozenge")

PATTERNS: dict[str, dict[str, str]] = {
    "food": {k: LABEL_RX[k] for k in ("calories", "protein_g", "total_sugars_g", "fiber_g")},
    "supplement": {
        "serving_units": r"\bserving size\s*:?\s*(\d{1,2})\s+(?:capsules?|softgels?|tablets?|gummies|gummy|chews?)\b",
        "servings_per_container": r"\bservings per container\s*:?\s*(\d{1,4})\b(?!\s*\()",
    },
    "apparel": {
        "fabric_weight_gsm": LABEL_RX["fabric_weight_gsm"],
        "micron": r"\b(\d{2}(?:\.\d)?)\s*(?:micron|µm)\b",
        "merino_pct": r"\b(\d{1,3})%\s*merino\b",
    },
    "beauty": {
        "spf": LABEL_RX["spf"],
        "size_ml": r"\b(?:size|net contents?|volume)\s*:?\s*(\d{1,4})\s*ml\b",
    },
    "home": {
        "thread_count": LABEL_RX["thread_count"],
        "fabric_weight_gsm": LABEL_RX["fabric_weight_gsm"],
        "material": r"\b(100%\s*(?:linen|cotton|wool|silk|bamboo|lyocell|hemp)|(?:pure|stonewashed|french|belgian) linen)\b",
    },
}
NUMERIC = {"calories", "protein_g", "total_sugars_g", "fiber_g", "units_per_pack", "dose_mg", "serving_units",
           "servings_per_container", "fabric_weight_gsm", "micron", "merino_pct", "spf", "active_pct", "size_ml",
           "thread_count"}
DOSE_RX = re.compile(r"\b([A-Z][a-z]+(?:[- ][A-Za-z]+)?)\s*\(as ([^)]{3,60})\)\s*(\d{1,5}(?:\.\d+)?)\s*(mg|mcg|µg|g)\b")
ACTIVE_RX = re.compile(r"\b(?i:active ingredients?)\s*:\s*([A-Z][A-Za-z ]{2,40}?)\s+(\d{1,2}(?:\.\d+)?)\s*%")


def num(v) -> float | None:
    try:
        return float(str(v).replace(",", ""))
    except (TypeError, ValueError):
        return None


def units(text: str) -> tuple[int, str] | None:
    """(count, unit word) from a title or variant title such as '12-pack' or '60 count'."""
    m = UNITS_RX.search(text or "")
    return (int(m.group(1)), m.group(2).lower()) if m else None


def extract(vertical: str, text: str, url: str, title: str = "", variant_title: str = "") -> dict[str, dict]:
    """Return {metric: {value, source, quote}} found in ``text`` (and the titles, for pack counts)."""
    out: dict[str, dict] = {}
    sents = sentences(text)
    for key, rx in PATTERNS.get(vertical, {}).items():
        for s in sents:
            m = re.search(rx, s, re.I)
            if m:
                val = next((g for g in m.groups() if g), m.group(0)).strip()
                out[key] = rec(num(val) if key in NUMERIC and num(val) is not None else val, url, s)
                break
    if vertical == "supplement":
        for s in sents:
            m = DOSE_RX.search(s)
            if m:
                amt = float(m.group(3)) * {"mg": 1, "g": 1000, "mcg": 0.001, "µg": 0.001}[m.group(4)]
                out["dose_mg"] = rec(round(amt, 3), url, s)
                out["dose_label"] = rec(f"{m.group(1)} (as {m.group(2)})", url, s)
                break
    if vertical == "beauty":
        for s in sents:
            m = ACTIVE_RX.search(s)
            if m:
                out["active_ingredient"] = rec(m.group(1).strip(), url, s)
                out["active_pct"] = rec(float(m.group(2)), url, s)
                break
        # the priced variant's own size wins over a generic "Size:" line
        m = re.search(r"\b(\d{1,4})\s*ml\b", variant_title or "", re.I)
        if m:
            out["size_ml"] = rec(float(m.group(1)), url, f"variant/title: {variant_title}")
        if "size_ml" not in out:
            for t in (title,):
                m = re.search(r"\b(\d{1,4})\s*ml\b", t or "", re.I)
                if m:
                    out["size_ml"] = rec(float(m.group(1)), url, f"variant/title: {t}")
                    break
    for t in (variant_title, title):
        u = units(t)
        if u:
            out["units_per_pack"] = rec(u[0], url, f"variant/title: {t}")
            out["units_word"] = rec(u[1], url, f"variant/title: {t}")
            break
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--vertical", required=True)
    ap.add_argument("--url", required=True)
    ap.add_argument("--text")
    ap.add_argument("--text-file")
    ap.add_argument("--title", default="")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    try:
        text = Path(a.text_file).read_text(encoding="utf-8") if a.text_file else (a.text or "")
    except OSError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    res = extract(a.vertical, text, a.url, a.title)
    if a.format == "json":
        print(json.dumps(res, indent=2))
    else:
        for k, v in res.items():
            print(f"{k}: {v['value']}  <- {v['quote']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
