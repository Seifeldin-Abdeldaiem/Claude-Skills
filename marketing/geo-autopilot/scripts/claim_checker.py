#!/usr/bin/env python3
"""Claim checker: vertical compliance rules applied to store copy and to every generated asset.

Rules come from the vertical pack (``compliance.rules`` and
``compliance.required_disclaimers``):
  prohibited    must not appear anywhere (disease claims, "FDA approved", "detox" ...)
  needs_source  may appear only with a source (certification listing, study, award page)
  disclaimer    a trigger phrase (e.g. "supports sleep") requires the disclaimer text on the same page

Store findings become a compliance task in the plan (the swarm never edits a
claim on its own judgement: the fix is drafted, a person approves it).
Findings in generated assets block the gate.

Usage:
  claim_checker.py --crawl crawl.json --vertical supplement [--assets RUN/assets] [--sourced facts.json]
                   [--out compliance.json] [--format json]
Exit: 0 clean, 1 findings in generated assets or prohibited claims on the store, 2 bad input.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vertical_classifier  # noqa: E402

SENT = re.compile(r"[^.!?\n]+[.!?]?")
# "not intended to diagnose, treat, cure or prevent any disease": the disclaimer the law asks for, not a claim.
LEGAL_NOTICE = re.compile(r"\bnot intended (?:to|for)\b[^.!?]{0,80}\b(?:diagnos|treat|cure|prevent)[^.!?]*|"
                          r"\bnot been evaluated by the (?:FDA|food and drug)[^.!?]*", re.I)
ASSET_EXT = {".md", ".txt", ".html", ".jsonld", ".json", ".csv"}
SKIP_ASSETS = {"manifest.json", "needs_input.json", "catalog_scores.json", "feed_exclusions.json"}


def rules_of(pack: dict) -> tuple[list[dict], list[dict]]:
    comp = pack.get("compliance", {})
    rules = []
    for r in comp.get("rules", []):
        try:
            rules.append({**r, "_rx": re.compile(r["pattern"], re.I)})
        except re.error:
            continue
    discl = []
    for d in comp.get("required_disclaimers", []):
        try:
            discl.append({**d, "_rx": re.compile(d["trigger_pattern"], re.I)})
        except (re.error, KeyError):
            continue
    return rules, discl


def disclaimer_present(text: str, d: dict) -> bool:
    words = re.findall(r"[a-z]+", d["text"].lower())
    key = " ".join(words[:8])
    return key in " ".join(re.findall(r"[a-z]+", text.lower()))


def check_text(text: str, rules: list[dict], discl: list[dict], sourced: set[str] | None = None) -> list[dict]:
    sourced = {s.lower() for s in (sourced or set())}
    out = []
    for m in SENT.finditer(text or ""):
        sent = m.group(0).strip()
        if not sent:
            continue
        for r in rules:
            hit = r["_rx"].search(LEGAL_NOTICE.sub(" ", sent))
            if not hit:
                continue
            if r.get("severity") == "needs_source" and any(
                    (len(s) > 3 and s in sent.lower()) or hit.group(0).lower() in s for s in sourced):
                continue  # the store already gives a source for this claim (e.g. its certifier)
            out.append({"rule": r["id"], "severity": r.get("severity", "needs_source"), "match": hit.group(0),
                        "text": sent[:240], "why": r.get("why", ""), "fix": r.get("fix", "")})
    for d in discl:
        hit = d["_rx"].search(text or "")
        if hit and not disclaimer_present(text, d):
            sent = next((m.group(0).strip() for m in SENT.finditer(text) if d["_rx"].search(m.group(0))), hit.group(0))
            out.append({"rule": d["id"], "severity": "disclaimer", "match": hit.group(0), "text": sent[:240],
                        "why": f"'{hit.group(0)}' is a structure/function-type claim; the {d['id']} disclaimer must "
                               "appear on the same page", "fix": f"Add: {d['text']}"})
    return out


def check_site(crawl: dict, pack: dict, sourced: set[str] | None = None) -> list[dict]:
    rules, discl = rules_of(pack)
    out = []
    for p in crawl.get("pages", []):
        if p.get("type") in ("policy", "contact"):
            continue
        text = " ".join(filter(None, [p.get("title"), p.get("meta_description"), p.get("text_excerpt")]))
        for f in check_text(text, rules, discl, sourced):
            out.append({"path": urllib.parse.urlsplit(p["url"]).path, "url": p["url"], **f})
    # prohibited / disclaimer findings are kept per sentence; needs_source once per page and rule
    seen: dict[tuple, dict] = {}
    for f in out:
        k = (f["path"], f["rule"]) if f["severity"] == "needs_source" else (f["path"], f["rule"], f["text"])
        if k in seen:
            seen[k]["occurrences"] += 1
            if len(seen[k]["examples"]) < 5 and f["text"] not in seen[k]["examples"]:
                seen[k]["examples"].append(f["text"])
        else:
            seen[k] = {**f, "occurrences": 1, "examples": [f["text"]]}
    return list(seen.values())


def check_assets(assets_dir: Path, pack: dict, sourced: set[str] | None = None) -> list[dict]:
    rules, _ = rules_of(pack)
    out = []
    for f in sorted(assets_dir.rglob("*")):
        if not f.is_file() or f.suffix not in ASSET_EXT or f.name in SKIP_ASSETS:
            continue
        text = f.read_text(encoding="utf-8", errors="ignore")
        # compliance lists inside briefs quote the rules themselves; skip those sections
        text = re.split(r"\n## Compliance", text)[0]
        for x in check_text(text, rules, [], sourced):
            if x["severity"] == "prohibited":
                out.append({"file": str(f.relative_to(assets_dir)), **x})
    return out


def sourced_claims(facts: dict | None) -> set[str]:
    s = set()
    for v in ((facts or {}).get("store") or {}).values():
        if isinstance(v, dict) and v.get("source") and isinstance(v.get("value"), (list, str)):
            vals = v["value"] if isinstance(v["value"], list) else [v["value"]]
            s.update(str(x) for x in vals)
    return s


def run(crawl: dict, vertical: str, assets: Path | None = None, facts: dict | None = None) -> dict:
    pack = vertical_classifier.load_pack(vertical)
    src = sourced_claims(facts)
    site = check_site(crawl, pack, src)
    asset = check_assets(assets, pack, src) if assets and assets.exists() else []
    return {"vertical": pack["vertical"], "site_findings": site, "asset_findings": asset,
            "counts": {"site_prohibited": sum(f["severity"] == "prohibited" for f in site),
                       "site_needs_source": sum(f["severity"] == "needs_source" for f in site),
                       "site_disclaimer": sum(f["severity"] == "disclaimer" for f in site),
                       "asset_prohibited": len(asset)}}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--crawl", required=True)
    ap.add_argument("--vertical", required=True)
    ap.add_argument("--assets")
    ap.add_argument("--sourced", help="facts.json: sourced certifications are not flagged as unsourced")
    ap.add_argument("--out")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    try:
        crawl = json.loads(Path(a.crawl).read_text())
        facts = json.loads(Path(a.sourced).read_text()) if a.sourced else None
    except (OSError, ValueError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    res = run(crawl, a.vertical, Path(a.assets) if a.assets else None, facts)
    if a.out:
        Path(a.out).write_text(json.dumps(res, indent=2))
    if a.format == "json":
        print(json.dumps(res, indent=2))
    else:
        c = res["counts"]
        print(f"store: {c['site_prohibited']} prohibited, {c['site_needs_source']} need a source, "
              f"{c['site_disclaimer']} missing disclaimer; generated assets: {c['asset_prohibited']} prohibited")
        for f in res["site_findings"][:20]:
            print(f"  [{f['severity']}] {f['rule']} {f['path']}: {f['text'][:90]}")
        for f in res["asset_findings"][:20]:
            print(f"  [ASSET] {f['rule']} {f['file']}: {f['text'][:90]}")
    return 1 if res["counts"]["asset_prohibited"] or res["counts"]["site_prohibited"] else 0


if __name__ == "__main__":
    sys.exit(main())
