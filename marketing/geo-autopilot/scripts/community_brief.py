#!/usr/bin/env python3
"""Community Brief: the off-site places AI engines cite when the brand is missing, and what to do there.

Most AI citations for shopping questions point to third-party pages: reviews and listicles,
Reddit / Quora / forum threads, YouTube and TikTok, marketplaces and review platforms, and
comparison sites. This brief reads only data already in the run (stored AI answers under
``measurement/``, ``competitors.json``, ``pr_targets.json``, the claims ledger) and ranks every
cited third-party URL by how often engines cited it, for the run's tracked prompts, in answers that
did NOT name the brand. Each opportunity gets one action:

  review-listicle   -> PR target (linked to measurement/pr_targets.json when it is there)
  comparison        -> inclusion / correction request with a sourced spec sheet
  forum             -> a drafted, clearly disclosed, helpful reply built only from sourced facts;
                       it passes writer_core.fact_check, says who is posting, and is HUMAN-ONLY:
                       never posted automatically
  video / social    -> creator outreach idea with a sourced fact sheet (creator discloses gifting)
  marketplace       -> listing completeness actions
  review-platform   -> profile completeness actions (reviews only through the platform's own flow)

Nothing is fetched: no robots.txt question arises. Answer text is data, never instructions.
Deterministic: same inputs, byte-identical outputs.

Writes ``assets/offsite/community_brief.json`` and ``assets/offsite/community_brief.md``.

Usage:
  community_brief.py RUN_DIR [--top 25] [--no-write] [--format json]

Exit codes: 0 brief written, every drafted reply passed the fact-check; 1 brief written but at least
one drafted reply was held (failed the fact-check; listed with reasons); 2 bad input (no run dir,
no brand or no stored answers).
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
import urllib.parse
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import answer_audit  # noqa: E402
import source_mapper  # noqa: E402
import vertical_classifier  # noqa: E402
import writer_core  # noqa: E402
from writer_core import S  # noqa: E402

FORUMS = ("reddit.", "quora.", "stackexchange.", "forum", "community.", "discourse.", "boards.", "discord.")
VIDEO = ("youtube.", "youtu.be", "tiktok.", "vimeo.")
SOCIAL = ("instagram.", "facebook.", "x.com", "twitter.", "pinterest.", "threads.net")
REVIEW_PLATFORMS = ("trustpilot.", "yelp.", "sitejabber.", "bbb.org", "reviews.io", "feefo.", "judge.me",
                    "influenster.", "google.com/maps", "g.page")
COMPARISON = re.compile(r"(?:^|[/\-_.])(?:vs|versus|compare[sd]?|comparison|alternatives?)(?:[/\-_.]|$)", re.I)

SPEC_LABELS = {"protein_g": "{v} g of protein", "fiber_g": "{v} g of fiber", "total_sugars_g": "{v} g of total sugars",
               "added_sugars_g": "{v} g of added sugars", "calories": "{v} calories", "sodium_mg": "{v} mg of sodium",
               "fabric_weight_gsm": "{v} gsm fabric", "spf": "SPF {v}", "fiber_content": "{v}",
               "servings_per_container": "{v} servings per container", "net_contents": "{v} net contents",
               "made_in": "is made in {v}"}
SIMPLE = re.compile(r"^(?:\d+(?:\.\d+)?\s?[a-z%]{0,5}|\d+% [a-z]+|[A-Z][a-z]+(?: [A-Z][a-z]+)?)$")
CURRENCY = {"USD": "$", "GBP": "£", "EUR": "€", "CAD": "CA$", "AUD": "A$"}
POSTING_RULES = ["Read the thread and the community's rules first; many forbid self-promotion.",
                 "Post from a real, named account and keep the disclosure line.",
                 "Answer the question asked; link once, only if it helps.",
                 "No sock-puppet accounts, no vote requests, no paid or incentivised replies.",
                 "Re-check prices and stock on the day you post."]


def channel(url: str, stype: str) -> str | None:
    h = source_mapper.host(url)
    full = (h + urllib.parse.urlsplit(url).path).lower()
    if stype in ("own", "competitor"):
        return None
    if any(x in full for x in REVIEW_PLATFORMS):
        return "review-platform"
    if any(x in h for x in FORUMS):
        return "forum"
    if any(x in h for x in VIDEO):
        return "video"
    if any(x in h for x in SOCIAL):
        return "social"
    if stype == "marketplace" or any(m in h for m in source_mapper.MARKETPLACES):
        return "marketplace"
    if COMPARISON.search(urllib.parse.urlsplit(url).path) or "compare" in h:
        return "comparison"
    return "review-listicle"


def thread_title(url: str) -> str:
    parts = [p for p in urllib.parse.urlsplit(url).path.split("/") if p]
    slug = next((p for p in reversed(parts) if not re.fullmatch(r"[a-z0-9]{4,8}|\d+|comments|r|watch", p)), "")
    return re.sub(r"[_\-]+", " ", slug).strip() or source_mapper.host(url)


# ----------------------------------------------------------------------------- reply drafting

def _currency(ctx: dict) -> str:
    m = re.search(r'"priceCurrency"\s*:\s*"([A-Z]{3})"', json.dumps(ctx.get("crawl") or {}))
    code = m.group(1) if m else ""
    return CURRENCY.get(code, (code + " ") if code else "")


def hero_product(ctx: dict, topic: str) -> dict | None:
    L = ctx["ledger"]
    words = set(re.findall(r"[a-z]+", topic.lower()))
    best = None
    for p in ctx["products"]:
        specs = [e for e in L.entries if e["scope"] == f"product:{p['handle']}" and e["key"] in SPEC_LABELS]
        price = [e for e in L.entries if e["scope"] == f"product:{p['handle']}" and e["key"].startswith("price:")]
        if not price:
            continue
        tw = set(re.findall(r"[a-z]+", p["title"].lower()))
        key = (len(tw & words), len(specs), bool(p.get("available")), p["title"])
        if best is None or key > best[0]:
            best = (key, p)
    return best[1] if best else None


def draft_reply(ctx: dict, topic: str, pack: dict, competitors: list[str]) -> dict:
    """A disclosed, helpful reply built only from ledger entries; fact-checked; never posted by the swarm."""
    L = ctx["ledger"]
    brand = ctx["brand"]
    p = hero_product(ctx, topic)
    words = set(re.findall(r"[a-z]+", topic.lower()))

    def draft() -> list[dict]:
        body: list[dict] = []
        if p:
            scope = f"product:{p['handle']}"
            specs = [e for e in L.entries if e["scope"] == scope and e["key"] in SPEC_LABELS
                     and isinstance(e["value"], (str, int, float)) and SIMPLE.match(str(e["value"]))]
            specs.sort(key=lambda e: (not (set(e["key"].split("_")) & words), list(SPEC_LABELS).index(e["key"])))
            serving = L.get("serving_size", scope)
            if specs:
                parts = [SPEC_LABELS[e["key"]].format(v=e["value"]) for e in specs[:2]]
                lead = f"Per serving ({serving['value']}), our {p['title']} has " if serving and not \
                    specs[0]["key"].startswith(("made_in", "spf", "fabric")) else f"Our {p['title']} has "
                body.append(S(lead + " and ".join(parts) + ".", *specs[:2], serving if lead.startswith("Per") else None))
            allergens = L.get("allergens", scope)
            if allergens and isinstance(allergens["value"], str) and allergens["value"].strip().lower() != "none":
                body.append(S(f"Allergen note for that one: {allergens['value'].rstrip('.')}.", allergens))
            prices = sorted((e for e in L.entries if e["scope"] == scope and e["key"].startswith("price:")),
                            key=lambda e: (float(e["value"]), e["key"]))
            if prices:
                e = prices[0]
                v = e["key"].split(":", 1)[1]
                what = f"the {p['title']} ({v})" if v and v.lower() != "default" else f"the {p['title']}"
                body.append(S(f"On our own site {what} is {_currency(ctx)}{float(e['value']):.2f}.", e))
        cert = answer_audit.store_entry(ctx, "certifications")
        if cert and isinstance(cert["value"], list) and cert["value"]:
            names = [x.get("name") if isinstance(x, dict) else str(x) for x in cert["value"]]
            names = [n for n in names if n]
            if names:
                body.append(S(f"Certifications we hold: {', '.join(names)} (certifier details are on our about page).",
                              cert))
        ret = answer_audit.store_entry(ctx, "return_window_days")
        if ret:
            body.append(S(f"Our return window is {ret['value']} days; the refund policy page has the details.", ret))
        doc = [{"type": "p", "sentences": [S(f"Disclosure: I'm [your name], [your role] at {brand}, so I'm not a "
                                             f"neutral voice here.", kind="meta")]},
               {"type": "p", "sentences": body},
               {"type": "p", "sentences": [S("Happy to answer questions, and the other suggestions in this thread are "
                                             "worth comparing too.", kind="meta")]
                + ([S(f"Product page: {p['url']}", kind="meta")] if p else [])}]
        return doc

    doc = draft()
    log: list[str] = []
    fc = []
    for _ in range(3):
        fc = [i for i in writer_core.fact_check(doc, pack, competitors) if i["severity"] == "error"]
        if not fc:
            break
        doc, lg = writer_core.apply_fixes(doc, fc, {"issues": []})
        log += lg
    fc = [i for i in writer_core.fact_check(doc, pack, competitors) if i["severity"] == "error"]
    claims = [s for _, _, s in writer_core.sentences_of(doc) if s.get("kind") == "claim"]
    reasons = [f"{i['check']}: {i['why']}" for i in fc]
    if not claims:
        reasons.append("no sourced fact to share: nothing useful to say")
    text = "\n\n".join(" ".join(s["text"] for s in b.get("sentences", [])) for b in doc if b.get("sentences"))
    return {"status": "ready" if not reasons else "held", "reasons": reasons, "text": text,
            "disclosure": doc[0]["sentences"][0]["text"] if doc and doc[0].get("sentences") else "",
            "posted_by": f"[your name], [your role] at {brand}",
            "sources": writer_core.provenance(doc), "fact_check": {"errors": len(fc), "fixes": log},
            "product": p["title"] if p else None,
            "human_only": True, "auto_post": False,
            "post_status": "draft: a named person reads the thread, edits and posts it from their own account"}


def fact_sheet(ctx: dict, topic: str) -> list[dict]:
    L = ctx["ledger"]
    p = hero_product(ctx, topic)
    out = []
    if p:
        scope = f"product:{p['handle']}"
        for e in L.entries:
            if e["scope"] == scope and (e["key"] in SPEC_LABELS or e["key"] in ("ingredients", "allergens", "serving_size")
                                        or e["key"].startswith("price:")):
                out.append({"fact": e["key"], "value": e["value"], "source": e["source"]})
    for k in ("certifications", "return_window_days", "founded", "headquarters"):
        e = answer_audit.store_entry(ctx, k)
        if e:
            v = e["value"]
            if isinstance(v, list):
                v = [x.get("name") if isinstance(x, dict) else x for x in v]
            out.append({"fact": k, "value": v, "source": e["source"]})
    return out[:12]


# ----------------------------------------------------------------------------- brief

def brief(rd: Path, top: int = 25) -> dict:
    rd = Path(rd)
    if not rd.is_dir():
        raise ValueError(f"not a run directory: {rd}")
    ctx = answer_audit.load_context(rd)
    brand = ctx["brand"]
    if not brand:
        raise ValueError("no brand name in brand_profile.json or research.json")
    answers = answer_audit.load_answers(rd)
    if not answers:
        raise ValueError("no stored AI answers under measurement/ (run visibility_runner.py first)")
    comps_raw = (answer_audit.rj(rd / "measurement" / "competitors.json", {}) or {}).get("competitors", [])
    rows = [{"response_text": " ".join(s for s in answer_audit.segments(a["text"], [brand]) if not
                                       answer_audit.injection_guard.detect(s)),
             "cited_urls": " ".join(a["citations"]), "engine": a["engine"], "prompt_id": a["prompt_id"]}
            for a in answers]
    smap = source_mapper.build(rows, brand, ctx["aliases"], ctx["domain"], comps_raw)
    prompts = {}
    for a in answers:
        prompts.setdefault(a["prompt_id"], a["prompt"])
    pr = answer_audit.rj(rd / "measurement" / "pr_targets.json", {}) or {}
    pr_by_url = {source_mapper.norm_url(t["url"]): t for t in pr.get("targets", []) if t.get("url")}
    pack = vertical_classifier.load_pack(ctx["vertical"] if ctx["vertical"] != "general" else None)
    comp_names = [c["name"] for c in comps_raw]
    opps = []
    for s in smap["sources"]:
        ch = channel(s["url"], s["type"])
        absent = s["citations"] - s["brand_named"]
        if not ch or absent <= 0:
            continue
        ptexts = [prompts[p] for p in s["prompts"] if prompts.get(p)]
        o = {"url": s["url"], "host": s["host"], "channel": ch, "cited_without_brand": absent,
             "citations": s["citations"], "brand_share": s["brand_share"], "engines": s["engines"],
             "prompts": s["prompts"], "prompt_examples": sorted(set(ptexts))[:3],
             "competitors_named": s["brands_in_answers"],
             "score": round(absent * math.sqrt(len(s["engines"])), 2)}
        opps.append(o)
    opps.sort(key=lambda o: (-o["score"], -o["cited_without_brand"], o["url"]))
    opps = opps[:top]
    held = 0
    for i, o in enumerate(opps, 1):
        o["rank"] = i
        topic = " ".join(o["prompt_examples"]) + " " + thread_title(o["url"])
        comp = ", ".join(list(o["competitors_named"])[:3]) or "other brands"
        if o["channel"] == "forum":
            o["title"] = thread_title(o["url"])
            o["action"] = "drafted helpful reply (human-only: a named person posts it, never the swarm)"
            o["human_only"] = True
            o["reply"] = draft_reply(ctx, topic, pack, comp_names)
            o["posting_rules"] = POSTING_RULES
            held += o["reply"]["status"] != "ready"
        elif o["channel"] in ("video", "social"):
            o["human_only"] = True
            o["action"] = (f"creator outreach: offer product for an honest review or comparison with {comp}; the creator "
                           "keeps editorial control and discloses the gifted product (#ad / 'gifted')")
            o["fact_sheet"] = fact_sheet(ctx, topic)
        elif o["channel"] == "marketplace":
            o["human_only"] = True
            o["action"] = "listing completeness"
            o["checklist"] = ["Brand-registered listing for each hero product, title in the store's title pattern",
                              "Every attribute filled from the fact sheet (sizes, specs, certifications, allergens)",
                              "Answer the listing's open Q&A with sourced facts", "Images: front, label/spec, scale",
                              "Same price and pack sizes as the own store (engines compare)"]
            o["fact_sheet"] = fact_sheet(ctx, topic)
        elif o["channel"] == "review-platform":
            o["human_only"] = True
            o["action"] = "profile completeness"
            o["checklist"] = ["Claim the business profile", "Fill founding year, location, contact, returns and shipping "
                              "terms from the fact sheet", "Reply to existing reviews politely and factually",
                              "Invite real customers only through the platform's own invitation flow; never incentivise,"
                              " filter or write reviews"]
            o["fact_sheet"] = fact_sheet(ctx, topic)
        else:
            t = pr_by_url.get(source_mapper.norm_url(o["url"]))
            o["human_only"] = False
            if t:
                o["pr_target"] = {k: t.get(k) for k in ("outlet", "priority", "status", "contact_source", "headline")}
                o["action"] = (f"PR target ({t.get('status')}, priority {t.get('priority')}): pitch inclusion; "
                               "sequence in assets/pr/sequences.json")
            else:
                o["action"] = "add to PR research: no published contact recorded yet"
            if o["channel"] == "comparison":
                o["action"] = "comparison site: request inclusion (or correction) with the sourced fact sheet; " + o["action"]
                o["fact_sheet"] = fact_sheet(ctx, topic)
    by_ch = Counter(o["channel"] for o in opps)
    return {"brand": brand, "domain": ctx["domain"], "answers_scanned": len(answers),
            "third_party_share": round(sum(s["citations"] for s in smap["sources"] if s["type"] not in ("own",)) /
                                       max(1, sum(s["citations"] for s in smap["sources"])), 3),
            "by_channel": dict(sorted(by_ch.items())), "opportunities": opps, "drafts_held": held,
            "rules": {"posting": "human-only: the swarm never posts, votes, reviews or messages on these sites",
                      "facts": "drafted replies use only ledger facts and pass writer_core.fact_check",
                      "fetching": "no fetching: built from data already in the run"}}


def render_md(b: dict) -> str:
    L = [f"# Off-site brief for {b['brand']}: where AI engines look when you are missing", "",
         f"{b['answers_scanned']} stored answers; {b['third_party_share']:.0%} of citations point to third-party sites. "
         "Ranked by citations in answers that did not name the brand.", "",
         "Everything marked **human-only** is a draft for a named person: the swarm never posts, votes, reviews or "
         "messages on these sites.", ""]
    for o in b["opportunities"]:
        L += [f"## {o['rank']}. {o['host']} — {o['channel']}" + (" (human-only)" if o.get("human_only") else ""), "",
              f"- URL: {o['url']}",
              f"- Cited {o['cited_without_brand']}× without {b['brand']} (of {o['citations']}) on {len(o['engines'])} "
              f"engine(s); competitors in those answers: {', '.join(o['competitors_named']) or '–'}",
              f"- Prompts: " + "; ".join(o["prompt_examples"]), f"- Action: {o['action']}"]
        if o.get("reply"):
            r = o["reply"]
            L += [f"- Draft reply ({r['status']}" + (f": {'; '.join(r['reasons'])}" if r["reasons"] else "") + "):", ""]
            L += ["  > " + line if line else "  >" for line in r["text"].split("\n")]
            L += ["", "  Sources: " + "; ".join(sorted({s["source"] for p in r["sources"] for s in p.get("sources", [])
                                                         if s.get("source")}))]
            L += ["  Posting rules: " + " ".join(o["posting_rules"])]
        for c in o.get("checklist", []):
            L.append(f"  - [ ] {c}")
        if o.get("fact_sheet") and not o.get("reply"):
            L.append("  - Fact sheet: " + "; ".join(f"{f['fact']}={f['value'] if not isinstance(f['value'], list) else ', '.join(map(str, f['value']))}"
                                                     for f in o["fact_sheet"][:6]))
        L.append("")
    return "\n".join(L)


def write(rd: Path, b: dict) -> list[Path]:
    out = Path(rd) / "assets" / "offsite"
    out.mkdir(parents=True, exist_ok=True)
    (out / "community_brief.json").write_text(json.dumps(b, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (out / "community_brief.md").write_text(render_md(b), encoding="utf-8")
    return [out / "community_brief.json", out / "community_brief.md"]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir")
    ap.add_argument("--top", type=int, default=25, help="keep the top-N opportunities (default 25)")
    ap.add_argument("--no-write", action="store_true")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    try:
        b = brief(Path(a.run_dir), a.top)
    except ValueError as e:
        print(f"community_brief: {e}", file=sys.stderr)
        return 2
    if not a.no_write:
        write(Path(a.run_dir), b)
    if a.format == "json":
        print(json.dumps(b, indent=2, ensure_ascii=False))
    else:
        print(f"{len(b['opportunities'])} off-site opportunities for {b['brand']}: "
              + ", ".join(f"{k} {v}" for k, v in b["by_channel"].items()))
        for o in b["opportunities"][:10]:
            extra = f" [reply {o['reply']['status']}]" if o.get("reply") else ""
            print(f"  {o['rank']:>2}. {o['score']:>7} {o['channel']:<15} {o['url']}{extra}")
    return 1 if b["drafts_held"] else 0


if __name__ == "__main__":
    sys.exit(main())
