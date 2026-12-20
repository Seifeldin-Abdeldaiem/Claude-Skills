#!/usr/bin/env python3
"""PR Writer: an individual 3-touch email sequence for every researched PR target.

Each sequence is built for one article (the target's headline, author and date come from
pr_researcher.py) and offers facts chosen for that article's topic from the claims ledger:
the brand's own sourced statements, label facts and prices. Every sentence goes through the
writer_core fact-checker, so nothing unsourced, prohibited or disparaging reaches an inbox.

Touches: 1 pitch (day 0), 2 follow-up with one new fact (+4 business days), 3 close-the-loop
(+7 more days). Each email carries a plain opt-out line; the sender (executor) adds the
List-Unsubscribe header, suppression check and stop-on-reply.

Rules enforced here:
  * only targets with a published business contact get a recipient (``status: ready``);
    the rest are drafted for a human to send once a contact is found;
  * no two pitches are identical, and no two are near-duplicates (word-shingle Jaccard
    of the pitch bodies >= --max-similarity, default 0.6). When a pitch would come too close to
    an earlier one (small fact pools pick the same facts), other fact sets are tried - different
    facts, the other order, one fact instead of two; if none is distinct enough the lower-priority
    pitch is held (``status: held``, reason "not enough distinct facts for a personal pitch") and
    never emailed;
  * month 2+: targets marked ``already_pitched`` (geo_autopilot.py --previous-run) get no sequence;
    targets ``carried_over`` from last month's deferred wave are written first;
  * the outreach never mentions AI engines, citations or prompts: it is about the reader.

Outputs: assets/pr/sequences.json (machine-readable, used for the changeset and the approval
packet) and assets/pr/pitches.md (every email verbatim with its recipient).
Exit codes: 0 ok, 1 duplicate/near-duplicate pitch or a fact-check error left, 2 bad input.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import date, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import brand_intel  # noqa: E402
import catalog_writer  # noqa: E402
import content_writer  # noqa: E402
import vertical_classifier  # noqa: E402
import writer_core as wc  # noqa: E402
from writer_core import S  # noqa: E402

STOP = brand_intel.STOP | {"best", "guide", "tested", "compared", "really", "actually", "know", "what", "which",
                           "your", "you", "vs", "new", "top", "great", "good", "taste"}
OPT_OUT = "If you'd rather not hear from us, reply \"no thanks\" and we won't email you again."


def stem(w: str) -> str:
    return content_writer._stem(re.sub(r"[^a-z\-]", "", w.lower()))


def toks(text: str) -> set[str]:
    out = set()
    for w in re.findall(r"[A-Za-z][A-Za-z\-]+", text):
        s = stem(w)
        if s and s not in STOP and len(s) > 2:
            out.add(s)  # compounds stay whole: "nut-free" must not match "nut butters"
    return out


def fact_pool(L: wc.Ledger, profile: dict, pack: dict) -> list[dict]:
    """Candidate pitch facts, each a sentence dict with sources."""
    pool = []
    certs = L.get("certifications", "store")
    cert_names = [x["name"] if isinstance(x, dict) else x for x in (certs["value"] if certs else [])]
    claims = (profile.get("fields", {}).get("claims") or {})
    for c in (claims.get("value", []) if isinstance(claims, dict) else []):
        t = c["claim"].strip()
        if len(brand_intel._words(t)) < 5 or len(brand_intel._words(t)) > 32 or t.endswith("?") or "@" in t or \
                re.match(r"(she|he|they|it|this|that|these|those|her|his|here)\b", t, re.I):  # needs context
            continue
        e = L.add("store_copy", t, c["source"], t, "brand")
        extra = certs if certs and (any(n.lower() in t.lower() for n in cert_names) or (
            "organic" in t.lower() and any("organic" in n.lower() for n in cert_names))) else None
        pool.append(S(t, e, extra))
    for sc in content_writer.product_scopes(L):
        t = L.get("title", sc)
        hs = content_writer.headline_specs(pack, L, sc, 3)
        if t and len(hs) >= 2:
            pool.append(S(f"{t['value']}: " + ", ".join(content_writer.fmt(pack, e) for e in hs) + ".", t, *hs))
        ppu = sorted((e for e in L.entries if e["scope"] == sc and e["key"].startswith("price_per_unit:")),
                     key=lambda e: e["value"])
        if t and ppu:
            pool.append(S(f"{t['value']} costs {catalog_writer.money(ppu[0]['value'], 'USD')} per unit in the "
                          f"{ppu[0]['key'].split(':', 1)[1]}.", t, ppu[0]))
    keep = []
    for s in pool:  # only facts that pass the fact-checker on their own are ever offered
        if not [x for x in wc.fact_check([{"type": "ul", "items": [s]}], pack, []) if x["severity"] == "error"]:
            keep.append(s)
    return keep


INTRO = ["I'm with {brand}, and a few facts from our labels may be useful if you update the piece.",
         "Writing from {brand}: if the piece gets a refresh, these label facts may help.",
         "I work on {brand}. Here is what our labels say, in case it is useful for an update.",
         "From {brand}: a few label facts below, in case you revisit the topic.",
         "Writing from {brand}. A couple of label facts that fit the topic, if you update it:",
         "I'm at {brand}. Below are facts straight from our labels, should the piece be refreshed."]
OFFER = ["Happy to send full label panels or samples, or to answer questions for the piece.",
         "I can send label photos, samples or answers to any questions.",
         "If it helps, I can share label panels or send samples for testing.",
         "Label panels, samples or quick answers: whichever is useful.",
         "Glad to send samples or the full label panels if you want to check anything.",
         "Anything you want to verify, I can send the label or a sample."]
HOLIDAYS = {(1, 1), (7, 4), (12, 24), (12, 25), (12, 26), (12, 31)}


def variant(xs: list[str], key: str) -> str:
    import hashlib
    return xs[int(hashlib.sha256(key.encode()).hexdigest(), 16) % len(xs)]


def topic_line(headline: str, facts: list[dict]) -> dict | None:
    """Say why these facts fit the article: the words they share with its headline (no claim)."""
    ht = toks(headline)
    shared = []
    for f in facts:
        for w in re.findall(r"[A-Za-z][A-Za-z\-]+", f["text"]):
            sw = stem(w)
            if sw in ht and len(w) >= 4 and w.lower() not in [x.lower() for x in shared] and sw not in STOP:
                shared.append(w.lower())
    if not shared:
        return None
    return S(f"Your piece covers {catalog_writer.list_phrase(shared[:3])}, so these seemed relevant:",
             kind="connective")


def rank_facts(headline: str, pool: list[dict], used: dict[str, int]) -> list[dict]:
    """Pool ordered by fit to the headline, penalising facts already used in other pitches."""
    ht = toks(headline)
    scored = []
    for i, s in enumerate(pool):
        ov = len(ht & toks(s["text"]))
        scored.append((-(ov - 0.6 * used.get(s["text"], 0)) if ov else 99, used.get(s["text"], 0), i, s))
    scored.sort(key=lambda x: x[:3])
    out = []
    for _, _, _, s in scored:
        if s["text"] not in {x["text"] for x in out}:
            out.append(s)
    return out


def pick_facts(headline: str, pool: list[dict], used: dict[str, int], n: int = 3) -> list[dict]:
    out = rank_facts(headline, pool, used)[:n]
    for s in out:
        used[s["text"]] = used.get(s["text"], 0) + 1
    return out


def fact_options(ranked: list[dict], width: int = 6):
    """Fact sets to try, best first: the default top 3, then other pairs / orders, then single facts."""
    top = ranked[:width]
    yield ranked[:3]
    seen = {tuple(x["text"] for x in ranked[:2])}
    for a in top:
        for b in top:
            if a is b or (a["text"], b["text"]) in seen:
                continue
            seen.add((a["text"], b["text"]))
            rest = [x for x in ranked if x is not a and x is not b][:1]
            yield [a, b] + rest
    for a in top:
        rest = [x for x in ranked if x is not a][:1]
        yield [a, None] + rest  # one fact in the pitch, one kept for the follow-up


def add_business_days(d: date, n: int) -> date:
    while n > 0:
        d += timedelta(days=1)
        if d.weekday() < 5 and (d.month, d.day) not in HOLIDAYS:
            n -= 1
    return d


def shingles(text: str, k: int = 3) -> set[tuple]:
    w = re.findall(r"[a-z0-9]+", text.lower())
    return {tuple(w[i:i + k]) for i in range(max(0, len(w) - k + 1))}


def personal(body: str) -> str:
    """The pitch without greeting, signature and opt-out (constant by design)."""
    paras = body.split("\n\n")
    return "\n\n".join(paras[1:-2]) if len(paras) > 3 else body


def jaccard(a: str, b: str) -> float:
    x, y = shingles(a), shingles(b)
    return len(x & y) / len(x | y) if x | y else 0.0


def text_of(doc: list[dict]) -> str:
    paras = []
    for b in doc:
        if b.get("type") == "p":
            paras.append(("\n" if b.get("lines") else " ").join(s["text"] for s in b["sentences"]))
        elif b.get("type") == "ul":
            paras.append("\n".join("- " + s["text"] for s in b["items"]))
        elif b.get("type") == "note":
            paras.append(" ".join(s["text"] for s in b["sentences"]))
    return "\n\n".join(paras)


def build_sequence(t: dict, pool: list[dict], used: dict, brand: str, sender: str, sender_bg: str | None,
                   founder_e: dict | None, reply_to: str | None, link: tuple[str, str] | None,
                   start: date, facts: list[dict | None] | None = None) -> list[dict]:
    first = (t.get("author") or "").split()[0] if t.get("author") else ""
    greet = f"Hi {first}," if first else "Hello,"
    when = ""
    if t.get("published"):
        try:
            when = f" ({date.fromisoformat(t['published']).strftime('%B %Y')})"
        except ValueError:
            when = ""
    if facts is None:
        facts = pick_facts(t.get("headline") or t["outlet"], pool, used)
    lead = [f for f in facts[:2] if f is not None]
    topic = (t.get("headline") or "").strip().rstrip(".")
    sig = [S(f"{sender}" + (f", {sender_bg}" if sender_bg else "") + f" — {brand}", founder_e, kind="meta")]
    if reply_to:
        sig.append(S(reply_to, kind="meta"))
    off = {"type": "note", "sentences": [S(OPT_OUT, kind="meta")]}
    p1 = [{"type": "p", "sentences": [S(greet, kind="meta")]},
          {"type": "p", "sentences": [S(f"I read \"{topic}\"{when} on {t['outlet']}.", kind="meta"),
                                      S(variant(INTRO, t["outlet"]).format(brand=brand), kind="connective")]}]
    tl = topic_line(topic, lead)
    if tl:
        p1.append({"type": "p", "sentences": [tl]})
    if lead:
        p1.append({"type": "ul", "items": lead})
    if link:
        p1.append({"type": "p", "sentences": [S(f"Full label data and sources: {link[1]}", kind="meta")]})
    p1 += [{"type": "p", "sentences": [S(variant(OFFER, t["outlet"] + "o"), kind="connective")]},
           {"type": "p", "sentences": sig, "lines": True}, off]
    extra = [f for f in facts[2:3] if f is not None]
    p2 = [{"type": "p", "sentences": [S(greet, kind="meta")]},
          {"type": "p", "sentences": [S(f"A short follow-up on my note about \"{topic}\".", kind="meta")]}]
    if extra:
        p2 += [{"type": "p", "sentences": [S("One more fact that may help:", kind="connective")]},
               {"type": "ul", "items": extra}]
    p2 += [{"type": "p", "sentences": [S("If it is useful, I can send the label panels today.", kind="connective")]},
           {"type": "p", "sentences": sig, "lines": True}, off]
    p3 = [{"type": "p", "sentences": [S(greet, kind="meta")]},
          {"type": "p", "sentences": [S(f"Last note from me about \"{topic}\".", kind="meta"),
                                      S("If an update is planned later, I'm glad to help with label data then.",
                                        kind="connective")]},
          {"type": "p", "sentences": [S("Thanks for reading.", kind="connective")]},
          {"type": "p", "sentences": sig, "lines": True}, off]
    subj = [f"For your piece \"{topic[:70]}\": label data from {brand}",
            f"Re: For your piece \"{topic[:70]}\": label data from {brand}",
            f"Re: For your piece \"{topic[:70]}\": label data from {brand}"]
    d2 = add_business_days(start, 4)
    return [{"touch": 1, "send_after": start.isoformat(), "subject": subj[0], "doc": p1},
            {"touch": 2, "send_after": d2.isoformat(), "subject": subj[1], "doc": p2},
            {"touch": 3, "send_after": add_business_days(d2, 5).isoformat(), "subject": subj[2], "doc": p3}]


def write(run_dir: Path, start: date | None = None, max_similarity: float = 0.6) -> dict:
    crawl = json.loads((run_dir / "crawl.json").read_text(encoding="utf-8"))
    facts = json.loads((run_dir / "facts.json").read_text(encoding="utf-8"))
    profile = json.loads((run_dir / "brand_profile.json").read_text(encoding="utf-8"))
    vertical = json.loads((run_dir / "vertical.json").read_text(encoding="utf-8"))["vertical"]
    pr = json.loads((run_dir / "measurement" / "pr_targets.json").read_text(encoding="utf-8"))
    pack = vertical_classifier.load_pack(vertical)
    brand = profile.get("brand") or ""
    L = wc.Ledger.build(profile, facts, crawl.get("catalog"), crawl.get("url", ""))
    for prod in crawl.get("catalog", []):
        sc = f"product:{prod['handle']}"
        for v in prod.get("variants", []):
            pe = L.get(f"price:{v.get('title') or 'Default'}", sc)
            n = catalog_writer.catalog_optimizer.unit_count(v.get("title") or "")
            if pe and n and n > 1:
                L.derive(f"price_per_unit:{v['title']}", round(pe["value"] / n, 2), [pe], f"{pe['value']} / {n} units",
                         sc)
    pool = fact_pool(L, profile, pack)
    fo = L.get("founders", "brand")
    sender, bg = (fo["value"][0]["name"], fo["value"][0].get("background")) if fo and fo["value"] else (brand, None)
    bg = None if bg in (None, "unknown") else bg
    rt = L.get("contact_email", "store")
    link = None
    idx = run_dir / "assets" / "content" / "pages" / "index.json"
    if idx.exists():
        ready = [a for a in json.loads(idx.read_text())["assets"] if a["status"] == "ready"
                 and a["type"] in ("buying-guide", "label-study")]
        if ready:
            link = (ready[0]["id"], ready[0]["target_url"])
    comps = [c["name"] for c in json.loads((run_dir / "measurement" / "competitors.json").read_text())
             .get("competitors", [])] if (run_dir / "measurement" / "competitors.json").exists() else []
    start = start or add_business_days(date.today(), 1)
    used: dict[str, int] = {}
    seqs, problems = [], []

    def render(t: dict, touches: list[dict]) -> tuple[list[dict], list[str]]:
        out_t, probs = [], []
        for tc in touches:
            doc = tc["doc"]
            fc = wc.fact_check(doc, pack, comps)
            errs = [x for x in fc if x["severity"] == "error"]
            if errs:
                doc, _ = wc.apply_fixes(doc, errs, {"issues": []})
                fc = [x for x in wc.fact_check(doc, pack, comps) if x["severity"] == "error"]
                if fc:
                    probs.append(f"{t['outlet']} touch {tc['touch']}: {fc[0]['check']} {fc[0]['text'][:60]}")
            body = text_of(doc)
            if re.search(r"\b(ai|chatgpt|perplexity|gemini|copilot|llm|engine|citation|prompt)s?\b", body, re.I):
                probs.append(f"{t['outlet']} touch {tc['touch']}: mentions AI engines or prompts")
            out_t.append({"touch": tc["touch"], "send_after": tc["send_after"], "subject": tc["subject"],
                          "body": body, "provenance": wc.provenance(doc)})
        return out_t, probs

    targets = [t for t in pr.get("targets", []) if not t.get("already_pitched")]  # month 2+: never re-pitch
    for i, t in enumerate(sorted(targets, key=lambda x: (not x.get("carried_over"), x.get("priority", "C"),
                                                         -x.get("gap_value", 0)))):
        args = (t, pool, used, brand, sender, bg, fo, rt["value"] if rt else None, link,
                start + timedelta(days=i // 5))  # at most 5 first touches a day
        earlier = [personal(s["touches"][0]["body"]) for s in seqs if s.get("touches")]
        chosen = None
        for facts in fact_options(rank_facts(t.get("headline") or t["outlet"], pool, used)):
            out_t, probs = render(t, build_sequence(*args, facts=facts))
            mine = personal(out_t[0]["body"])
            if all(mine != e and jaccard(mine, e) < max_similarity for e in earlier):
                chosen = (facts, out_t, probs)
                break
        sid = f"pr-{i + 1:02d}-{re.sub(r'[^a-z0-9]+', '-', t['outlet'].lower()).strip('-')}"
        base = {"sequence_id": sid, "outlet": t["outlet"], "article": t.get("url"), "headline": t.get("headline"),
                "to_name": t.get("author"), "contact_source": t.get("contact_source"), "priority": t.get("priority")}
        if chosen is None:  # lower priority than every earlier pitch: hold it rather than send a near-copy
            seqs.append({**base, "to": None, "status": "held",
                         "reason": "not enough distinct facts for a personal pitch", "touches": []})
            continue
        facts, out_t, probs = chosen
        for f in facts:
            if f is not None:
                used[f["text"]] = used.get(f["text"], 0) + 1
        problems += probs
        seqs.append({**base, "to": t.get("contact_email") if t.get("status") == "ready" else None,
                     "status": "ready" if t.get("status") == "ready" and t.get("contact_email") else "needs-contact",
                     **({"carried_over": True} if t.get("carried_over") else {}), "touches": out_t})
    # no two pitches identical or near-identical (compare touch-1 bodies)
    sims = []
    live = [s for s in seqs if s.get("touches")]
    for a in range(len(live)):
        for b in range(a + 1, len(live)):
            j = jaccard(personal(live[a]["touches"][0]["body"]), personal(live[b]["touches"][0]["body"]))
            sims.append(j)
            if j >= max_similarity:
                problems.append(f"pitches to {live[a]['outlet']} and {live[b]['outlet']} are {j:.0%} alike")
    out = run_dir / "assets" / "pr"
    out.mkdir(parents=True, exist_ok=True)
    res = {"generated": date.today().isoformat(), "sender": sender, "reply_to": rt["value"] if rt else None,
           "sequences": seqs, "ready": sum(1 for s in seqs if s["status"] == "ready"),
           "needs_contact": sum(1 for s in seqs if s["status"] == "needs-contact"),
           "held": sum(1 for s in seqs if s["status"] == "held"),
           "max_pitch_similarity": round(max(sims), 3) if sims else 0.0, "problems": problems,
           "rules": "Published business contacts only. Opt-out honoured. Sequence stops on any reply."}
    (out / "sequences.json").write_text(json.dumps(res, indent=2, ensure_ascii=False), encoding="utf-8")
    md = [f"# PR outreach — {brand}", "",
          f"{res['ready']} sequences ready to send, {res['needs_contact']} need a contact"
          + (f", {res['held']} held (not enough distinct facts for a personal pitch)" if res["held"] else "")
          + ". Every email below is sent "
          "exactly as written, only after approval. A reply from the recipient stops their sequence.", ""]
    for s in seqs:
        if s["status"] == "held":
            md += [f"## {s['outlet']} — \"{s['headline']}\"", "", f"- **HELD:** {s['reason']}; not sent.", ""]
            continue
        md += [f"## {s['outlet']} — \"{s['headline']}\"", "",
               f"- **To:** {s['to'] or 'NEEDS CONTACT (draft only; a human sends it once a published contact is found)'}"
               + (f" ({s['to_name']}; published at {s['contact_source']})" if s["to"] else ""),
               f"- **Article:** {s['article']}", ""]
        for tc in s["touches"]:
            md += [f"### Touch {tc['touch']} — send on or after {tc['send_after']}", "",
                   f"**Subject:** {tc['subject']}", "", "```", tc["body"], "```", ""]
    (out / "pitches.md").write_text("\n".join(md), encoding="utf-8")
    return res


def main() -> int:
    ap = argparse.ArgumentParser(description="Write individual 3-touch PR sequences for researched targets.")
    ap.add_argument("run_dir", help="Click 1 run directory (needs measurement/pr_targets.json)")
    ap.add_argument("--start", help="first send date YYYY-MM-DD (default: next business day)")
    ap.add_argument("--max-similarity", type=float, default=0.6)
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    try:
        res = write(Path(a.run_dir), date.fromisoformat(a.start) if a.start else None, a.max_similarity)
    except (OSError, json.JSONDecodeError, KeyError, ValueError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    if a.format == "json":
        print(json.dumps({k: v for k, v in res.items() if k != "sequences"}, indent=2))
    else:
        print(f"{res['ready']} ready, {res['needs_contact']} need a contact; max pitch similarity "
              f"{res['max_pitch_similarity']:.0%}")
        for p in res["problems"]:
            print("PROBLEM", p)
    return 1 if res["problems"] else 0


if __name__ == "__main__":
    sys.exit(main())
