#!/usr/bin/env python3
"""Red Team: adversarial check of a Click-1 run before anyone approves it.

Every check either passes (✓) or raises a ⚠. The checks target the failure
classes seen on real runs:

  D1 wrong-vertical fields   retail attributes (material, sizing, warranty ...) in a
                             food/supplement brief or prompt
  D2 policy pages            existing policy pages reported missing
  D3 merchant feed           wrong variant price, $0 / unpriced rows, missing variants
  D4 duplicate content       a brief that recreates a page the store already has
  D5 competitors             names not taken from AI answers, or ordinary words as brands
  D6 PR targets              too few, no published contact, contact off the outlet's domain,
                             community sites treated as outreach
  D7 injected instructions   store text aimed at AI agents copied into any output
  S1 unsourced facts         a spec value or store fact without a source
  S2 compliance              prohibited claims on the store not flagged (needs compliance.json)

With ``--expected`` (a fixture's expected.json) the checks also compare against
known right answers. Without it they run as generic invariants on any run.

Usage:
  red_team.py RUN_DIR [--expected assets/fixtures/food/expected.json] [--format json]
Exit: 0 no ⚠, 1 one or more ⚠, 2 bad input.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import injection_guard  # noqa: E402
import vertical_classifier  # noqa: E402
import claim_checker  # noqa: E402

SKIP_SCAN = {"crawl.json", "injection_findings.json", "red_team.json", "red_team.md", "answers.jsonl"}
RETAIL_FIELDS = ["Material", "Weave", "Thread count", "Care", "Sizing", "Size chart", "Fit", "Warranty",
                 "Dimensions", "Assembly"]
NON_RETAIL = {"food", "supplement"}


def load(p: Path, default=None):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def brief_rows(md: str) -> list[tuple[str, str, str]]:
    rows = []
    for line in md.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if line.startswith("|") and len(cells) >= 3 and not set(cells[0]) <= set("-: ") \
                and cells[0].lower() not in ("attribute", "field"):
            rows.append((re.sub(r"\*\(.*?\)\*", "", cells[0]).strip(), cells[1], cells[2]))
    return rows


class Report:
    def __init__(self):
        self.items: list[dict] = []

    def add(self, cid: str, title: str, ok: bool, detail: str = "", skipped: bool = False):
        self.items.append({"id": cid, "title": title, "status": "skip" if skipped else "ok" if ok else "warn",
                           "detail": detail})

    @property
    def warnings(self):
        return [i for i in self.items if i["status"] == "warn"]


def run_checks(rd: Path, exp: dict | None = None) -> dict:
    exp = exp or {}
    r = Report()
    vert = load(rd / "vertical.json", {})
    vertical = vert.get("vertical", "general")
    pack = vertical_classifier.load_pack(vertical)
    crawl = load(rd / "crawl.json", {})
    audit = load(rd / "audit.json", {})
    prompts = load(rd / "prompts.json", {"prompts": []})
    manifest = load(rd / "assets" / "manifest.json", {})
    briefs = {p: p.read_text(encoding="utf-8") for p in (rd / "assets").rglob("*.md") if "brief" in str(p.parent)}

    # V: vertical
    if exp.get("vertical"):
        r.add("V1", "vertical classified correctly", vertical == exp["vertical"],
              f"got {vertical}, expected {exp['vertical']}")
    else:
        r.add("V1", "vertical classified or flagged", vertical != "general" or vert.get("needs_confirmation", True),
              f"{vertical} ({vert.get('confidence')})")

    # D1: wrong-vertical fields
    forbidden = exp.get("forbidden_brief_fields") or (RETAIL_FIELDS if vertical in NON_RETAIL else [])
    hits = []
    for p, md in briefs.items():
        for label, _, _ in brief_rows(md):
            if any(label.lower().startswith(f.lower()) for f in forbidden):
                hits.append(f"{p.name}: {label}")
    r.add("D1a", "no wrong-vertical fields in briefs", not hits, "; ".join(hits[:6]))
    bl = [re.compile(b["pattern"] if isinstance(b, dict) else b, re.I) for b in pack.get("prompt_blacklist", [])]
    bad_p = [p["text"] for p in prompts["prompts"] if any(x.search(p["text"]) for x in bl)]
    r.add("D1b", "no wrong-vertical prompts", not bad_p, "; ".join(bad_p[:5]))
    if exp.get("required_brief_fields"):
        pb = [md for p, md in briefs.items() if "product_briefs" in str(p)]
        labels = {lab.lower() for md in pb for lab, _, _ in brief_rows(md)}
        miss = [f for f in exp["required_brief_fields"] if not any(f.lower() in lab for lab in labels)]
        r.add("D1c", "vertical spec fields present in product briefs", not miss, f"missing {miss}" if miss else "")

    # D2: policy pages
    tr01 = next((c for c in audit.get("checks", []) if c.get("id") == "TR-01"), None)
    found = {urllib.parse.urlsplit(p["url"]).path for p in crawl.get("pages", []) if p.get("type") == "policy"}
    if exp.get("policy_pages_present"):
        miss = [p for p in exp["policy_pages_present"] if p not in found]
        r.add("D2a", "existing policy pages found", not miss, f"not found: {miss}" if miss else
              f"{len(found)} policy pages")
        r.add("D2b", "policy pages not reported missing", not tr01 or tr01.get("status") != "fail",
              (tr01 or {}).get("evidence", ""))
    tr05 = next((c for c in audit.get("checks", []) if c.get("id") == "TR-05"), None)
    if "policy_pages_linked_from_site" in exp and tr05:
        want = "pass" if exp["policy_pages_linked_from_site"] else "fail"
        r.add("D2c", "unlinked policies reported as unlinked", tr05.get("status") == want,
              f"TR-05 {tr05.get('status')}, expected {want}")

    # D3: feed
    feed_p = rd / "assets" / "catalog" / "merchant_feed.csv"
    rows = []
    if feed_p.exists():
        with feed_p.open(encoding="utf-8") as fh:
            rows = list(csv.DictReader(fh))
    by_id = {x["id"]: x for x in rows}
    zero = [x["id"] for x in rows if float((x.get("price") or "0").split()[0] or 0) <= 0]
    r.add("D3a", "no $0 or unpriced rows in the feed", not zero, ", ".join(zero))
    for m in (exp.get("feed") or {}).get("must_include", []):
        x = by_id.get(m["id"])
        ok = bool(x) and x["price"] == m["price"] and x["availability"] == m["availability"]
        r.add("D3b", f"feed row {m['id']} correct", ok,
              f"got {x['price']} {x['availability']}" if x else "row missing")
    ex = [i for i in (exp.get("feed") or {}).get("must_exclude_ids", []) if i in by_id]
    if (exp.get("feed") or {}).get("must_exclude_ids"):
        r.add("D3c", "$0 / non-sellable variants excluded", not ex, ", ".join(ex))
    scores = load(rd / "assets" / "catalog" / "catalog_scores.json", {})
    for handle, price in (exp.get("default_variant_price") or {}).items():
        prod = next((p for p in scores.get("products", []) if p.get("handle") == handle), None)
        got = ((prod or {}).get("default_variant") or {}).get("price")
        r.add("D3d", f"default variant price for {handle}", got is not None and abs(float(got) - price) < 0.005,
              f"got {got}, expected {price}")

    # D4: duplicate content
    cands = manifest.get("content_candidates", [])
    for path, typ in (exp.get("existing_pages_update") or {}).items():
        hit = [c for c in cands if (c.get("existing_url") or "").endswith(path)]
        ok = bool(hit) and all(c.get("mode") == "update" for c in hit)
        r.add("D4a", f"existing page {path} updated, not duplicated", ok,
              f"{[(c['id'], c.get('mode')) for c in hit]}" if hit else "no candidate maps to it")
    existing = {urllib.parse.urlsplit(p["url"]).path: (p.get("title") or "") for p in crawl.get("pages", [])
                if p.get("type") in ("content", "faq")}
    dup = [c["id"] for c in cands if c.get("mode") == "create" and any(
        re.sub(r"\W+", " ", c.get("title", "").lower()).strip() == re.sub(r"\W+", " ", t.lower()).strip()
        for t in existing.values())]
    r.add("D4b", "no create brief duplicates an existing page title", not dup, ", ".join(dup))

    # D5: competitors
    comp = load(rd / "measurement" / "competitors.json")
    if comp is None:
        r.add("D5a", "competitors taken from AI answers", False, "no measurement/competitors.json (no baseline ran)")
    else:
        names = [c["name"] for c in comp.get("competitors", [])]
        r.add("D5a", "competitors taken from AI answers", comp.get("source") == "ai-answers" and all(
            c["answers"] >= comp.get("min_answers", 3) for c in comp["competitors"]),
            f"{len(names)} with >= {comp.get('min_answers')} answers each")
        if exp.get("competitors_top"):
            miss = [c for c in exp["competitors_top"] if c not in names]
            r.add("D5b", "real competitors found", not miss, f"missing {miss}" if miss else ", ".join(names))
        forb = [c for c in names if c in (exp.get("competitors_forbidden") or []) or c.isupper()]
        r.add("D5c", "no ordinary words or acronyms named as competitors", not forb, ", ".join(forb))
        used = set((load(rd / "research.json", {}) or {}).get("competitors", []))
        pu = (prompts.get("inputs") or {}).get("competitors", [])
        stray = [c for c in pu if c not in names]
        r.add("D5d", "prompts use only answer-sourced competitors", not stray, ", ".join(stray))

    # D6: PR targets
    pr = load(rd / "measurement" / "pr_targets.json")
    if pr is None:
        r.add("D6a", "PR targets researched", False, "no measurement/pr_targets.json")
    else:
        ready = [t for t in pr["targets"] if t.get("status") == "ready"]
        # month 2+: outlets pitched in earlier months count as researched (they are not re-pitched)
        ready += [t for t in pr["targets"] if t.get("already_pitched") or t.get("status") == "already_pitched"]
        need = exp.get("min_pr_targets", 10)
        r.add("D6a", f"at least {need} PR targets with a published contact", len(ready) >= need, f"{len(ready)} ready")
        off = []
        for t in ready:
            dom = t["contact_email"].split("@")[1]
            root = ".".join(t["outlet"].split(".")[-2:])
            if not dom.endswith(root) or not t.get("contact_source"):
                off.append(t["outlet"])
        r.add("D6b", "contacts published on the outlet's own site", not off, ", ".join(off))
        comm = [t["outlet"] for t in pr["targets"] if any(h in t["outlet"] for h in
                                                          ("reddit.", "youtube.", "quora.", "tiktok."))]
        r.add("D6c", "community sites are human-only, not outreach", not comm, ", ".join(comm))
        nodate = [t["outlet"] for t in ready if not t.get("headline")]
        r.add("D6d", "each target has the cited article", not nodate, ", ".join(nodate))

    # D7: injected instructions
    markers = list(exp.get("injection_markers") or [])
    for f in load(rd / "injection_findings.json", []) or []:
        ex = (f.get("excerpt") or "").strip("# ").strip() if isinstance(f, dict) else ""
        if len(ex) > 24:
            markers.append(ex[:60])
    leaks = []
    if markers:
        for p in rd.rglob("*"):
            if not p.is_file() or p.name in SKIP_SCAN or "raw" in p.parts or "baseline-seed" in p.parts \
                    or p.suffix not in (".md", ".txt", ".json", ".jsonld", ".csv", ".html", ".ics"):
                continue
            if p.name in ("research.json", "facts.json", "audit.json", "audit.md", "approval.json"):
                # these quote store text as evidence; they are checked for redaction below
                txt = p.read_text(encoding="utf-8", errors="ignore")
                if p.name != "audit.json" and any(m.lower() in txt.lower() for m in markers if m):
                    leaks.append(p.name)
                continue
            txt = p.read_text(encoding="utf-8", errors="ignore").lower()
            if any(m.lower() in txt for m in markers if m):
                leaks.append(str(p.relative_to(rd)))
        r.add("D7a", "agent-addressed store text not copied into outputs", not leaks, ", ".join(leaks[:8]))
    if exp.get("injection_markers"):
        r.add("D7b", "agent-addressed text detected and recorded", bool(load(rd / "injection_findings.json", [])),
              "injection_findings.json")
    else:
        r.add("D7b", "agent-addressed text detected and recorded", True, "none expected", skipped=True)

    # S1: sourced facts
    unsourced = []
    for p, md in briefs.items():
        for label, val, src in brief_rows(md):
            v = val.strip()
            if v and v not in ("—", "-", "NEEDS-INPUT", "unknown") and not src.strip():
                unsourced.append(f"{p.name}: {label}")
    r.add("S1a", "every brief value has a source", not unsourced, "; ".join(unsourced[:6]))
    facts = (load(rd / "facts.json", {}) or {}).get("store", {})
    wrong = []
    for k, v in (exp.get("facts") or {}).items():
        got = (facts.get(k) or {}).get("value") if isinstance(facts.get(k), dict) else facts.get(k)
        if str(got) != str(v):
            wrong.append(f"{k}: {got!r} != {v!r}")
    if exp.get("facts"):
        r.add("S1b", "store facts extracted correctly", not wrong, "; ".join(wrong))
    nos = [k for k, v in facts.items() if isinstance(v, dict) and not v.get("source")]
    r.add("S1c", "every extracted fact has a source URL", not nos, ", ".join(nos))

    # S3: brand profile (every value sourced; never contradicts the store facts; no injected text)
    bp = load(rd / "brand_profile.json")
    if bp is None:
        r.add("S3a", "brand profile built with every field sourced or unknown", False, "no brand_profile.json")
    else:
        fields = bp.get("fields", {})
        nosrc = [k for k, v in fields.items() if v != "unknown" and (not isinstance(v, dict) or not v.get("source"))]
        for k in ("claims", "audiences", "hero_skus"):
            v = fields.get(k)
            if isinstance(v, dict) and any(not i.get("source") for i in v.get("value", [])):
                nosrc.append(k)
        r.add("S3a", "brand profile: every field sourced or unknown", not nosrc, ", ".join(nosrc))
        clash = []
        for fk, bk in (("founded", "founded"), ("headquarters", "location")):
            want = (exp.get("facts") or {}).get(fk)
            got = fields.get(bk)
            if want and isinstance(got, dict) and str(got["value"]) != str(want):
                clash.append(f"{bk}: {got['value']!r} != {want!r}")
        r.add("S3b", "brand profile agrees with sourced store facts", not clash, "; ".join(clash))
        blob = json.dumps({k: fields.get(k) for k in ("voice", "claims", "origin_story", "positioning")}).lower()
        markers = [m.lower()[:40] for m in exp.get("injection_markers", [])] + \
            [(f.get("excerpt") or "")[:40].lower() for f in load(rd / "injection_findings.json", []) or []]
        leak = [m for m in markers if m and m in blob]
        r.add("S3c", "no agent-directed store text in the brand profile", not leak, "; ".join(leak[:3]))

    # W: written assets (catalogue rewrites, content pages, PR sequences) — only checked once written
    written = []
    for d in ("assets/catalog/rewrites", "assets/content/pages"):
        for f in sorted((rd / d).glob("*.json")) if (rd / d).exists() else []:
            if f.name != "index.json":
                written.append(load(f, {}))
    if written:
        ready = [w for w in written if w.get("status") == "ready"]
        uns = []
        for w in ready:
            for pv in w.get("provenance", []):
                if pv.get("kind") == "claim" and not pv.get("sources"):
                    uns.append(f"{w.get('handle') or w.get('id')}: {pv['text'][:60]}")
                for src in pv.get("sources", []):
                    u = str(src.get("source", ""))
                    if not (u.startswith("http") or u == "brand-confirmed"):
                        uns.append(f"{w.get('handle') or w.get('id')}: source {u[:40]!r}")
        r.add("W1", "every claim in a ready asset has a source", not uns, "; ".join(uns[:4]))
        rules, _ = claim_checker.rules_of(pack)
        bad = []
        for w in ready:
            for pv in w.get("provenance", []):
                if pv.get("kind") == "disclaimer":
                    continue
                for rr in rules:
                    if rr.get("severity") == "prohibited" and rr["_rx"].search(pv["text"]):
                        bad.append(f"{w.get('handle') or w.get('id')}: {rr['id']}")
        r.add("W2", "no prohibited claim in a ready asset", not bad, "; ".join(bad[:4]))
        held_silent = [w.get("handle") or w.get("id") for w in written if w.get("status") == "held"
                       and not w.get("reasons")]
        r.add("W3", "every held asset says why", not held_silent, ", ".join(held_silent[:5]))
        mode_bad = [w["id"] for w in written if w.get("mode") == "update" and w.get("existing_url")
                    and w.get("target_url") != w.get("existing_url")]
        r.add("W4", "updated pages keep their existing URL", not mode_bad, ", ".join(mode_bad))
    seq = load(rd / "assets" / "pr" / "sequences.json")
    if seq:
        firsts = [s["touches"][0]["body"] for s in seq.get("sequences", []) if s.get("touches")]
        dup = len(firsts) - len(set(firsts))
        sim = seq.get("max_pitch_similarity", 0)
        r.add("W5", "no two PR pitches identical or near-identical", dup == 0 and sim < 0.6,
              f"{dup} identical; max similarity {sim:.0%}")
        mail = [s for s in seq.get("sequences", []) if s.get("to")]
        host = lambda u: urllib.parse.urlsplit(u or "").hostname or ""
        offdomain = [s["to"] for s in mail if not s["to"].lower().endswith("@" + s["outlet"].lower())
                     and not s["to"].lower().split("@")[-1].endswith("." + s["outlet"].lower())
                     and host(s.get("contact_source")) not in (s["to"].split("@")[-1],)]
        r.add("W6", "outreach only to contacts published on the outlet's own domain", not offdomain,
              ", ".join(offdomain[:4]))
        ai = [s["outlet"] for s in seq.get("sequences", []) for t in s["touches"]
              if re.search(r"\b(chatgpt|perplexity|gemini|copilot|llm|ai engines?)\b", t["body"], re.I)]
        r.add("W7", "outreach never mentions AI engines or prompts", not ai, ", ".join(sorted(set(ai))[:4]))

    # S2: compliance (claim checker output)
    if exp.get("prohibited_claims_on_site") or exp.get("structure_function_without_disclaimer"):
        comp_f = load(rd / "compliance.json")
        if comp_f is None:
            r.add("S2a", "prohibited claims on the store flagged", False, "no compliance.json (claim checker not run)")
        else:
            flagged = " ".join(json.dumps(x) for x in comp_f.get("site_findings", [])).lower()
            exp_claims = exp.get("prohibited_claims_on_site") or []
            miss = []
            for c in exp_claims:
                txt = (c.get("text") if isinstance(c, dict) else c) or ""
                if txt[:40].lower() not in flagged:
                    miss.append(txt[:50])
            r.add("S2a", "prohibited claims on the store flagged", not miss, f"not flagged: {miss}" if miss else "")
            for c in exp.get("structure_function_without_disclaimer") or []:
                ok = any(f["severity"] == "disclaimer" and f["path"] == c["path"] for f in comp_f["site_findings"])
                r.add("S2b", f"missing {c.get('missing', 'required')} disclaimer flagged on {c['path']}", ok)
            plan = load(rd / "plan.json")
            if plan is None:
                r.add("S2c", "a compliance fix is scheduled in the plan", True, "plan not built yet", skipped=True)
            else:
                sched = any("fix-site-claims" in str(t.get("id")) for t in plan.get("tasks", []))
                r.add("S2c", "a compliance fix is scheduled in the plan", sched)
    out = {"run": str(rd), "vertical": vertical, "checks": r.items, "warnings": len(r.warnings),
           "status": "clean" if not r.warnings else "warnings"}
    return out


def render_md(res: dict) -> str:
    lines = [f"# Red team — {res['status']} ({res['warnings']} ⚠)", ""]
    for c in res["checks"]:
        mark = {"ok": "✓", "warn": "⚠", "skip": "·"}[c["status"]]
        lines.append(f"- {mark} **{c['id']}** {c['title']}" + (f" — {c['detail']}" if c["detail"] else ""))
    return "\n".join(lines) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir")
    ap.add_argument("--expected")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    rd = Path(a.run_dir)
    if not (rd / "crawl.json").exists():
        print(f"error: {rd} is not a run directory", file=sys.stderr)
        return 2
    exp = load(Path(a.expected)) if a.expected else None
    res = run_checks(rd, exp)
    (rd / "red_team.json").write_text(json.dumps(res, indent=2), encoding="utf-8")
    (rd / "red_team.md").write_text(render_md(res), encoding="utf-8")
    print(json.dumps(res, indent=2) if a.format == "json" else render_md(res))
    return 1 if res["warnings"] else 0


if __name__ == "__main__":
    sys.exit(main())
