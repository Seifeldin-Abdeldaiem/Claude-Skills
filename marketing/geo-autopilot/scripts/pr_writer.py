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
import close_read  # noqa: E402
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


ADVICE = re.compile(r"(look for|choose|check|make sure|try|avoid|pick|find|shop|buy|add|use|get|discover|explore|"
                    r"learn|see|click|sign up|join|re-?apply|store|keep|wash)\b", re.I)
NOT_PITCH = re.compile(r"\b(out of 5|reviews?|stars?|ratings?|returns?|refunds?|shipping|ships|shipped|deliver(y|ed|s)?|"
                       r"sell online|checkout|discount|coupon|promo|code|subscribe|newsletter|cart)\b", re.I)


HUMAN = [(r"\s+where disclosed", ""), (r"^key actives and concentration:?\s*", "active: "),
         (r"^suits skin / hair type:?\s*", "suits "), (r"^supplement facts:\s*", ""), (r"^fiber content\s+", ""),
         (r"^form\s+", "format: "), (r"^spf value\s+", "SPF "), (r"^size range\s+", "size: ")]


def human(phrase: str) -> str:
    """Label-field wording as a person would write it ('fiber content 100% merino' -> '100% merino')."""
    for a, b in HUMAN:
        phrase = re.sub(a, b, phrase, flags=re.I)
    return phrase


PANEL = re.compile(r"^((supplement|nutrition) facts|amount per serving|ingredients:)|\bserving size\b|\bservings per\b", re.I)


def pitchable(t: str) -> bool:
    """A store sentence worth offering a journalist: about the product, not advice, policy, reviews or a spec dump."""
    if ADVICE.match(t) or NOT_PITCH.search(t) or PANEL.search(t) or not t[:1].isalpha():
        return False
    words = t.split()
    caps = sum(1 for w in words[1:] if w[:1].isupper())
    if len(words) > 8 and caps / max(1, len(words) - 1) > 0.35:  # a run of label headings, not a sentence
        return False
    return t.rstrip()[-1:] in ".!" or len(words) <= 14


def fact_pool(L: wc.Ledger, profile: dict, pack: dict) -> list[dict]:
    """Candidate pitch facts, each a sentence dict with sources."""
    pool = []
    certs = L.get("certifications", "store")
    cert_names = [x["name"] if isinstance(x, dict) else x for x in (certs["value"] if certs else [])]
    claims = (profile.get("fields", {}).get("claims") or {})
    for c in (claims.get("value", []) if isinstance(claims, dict) else []):
        t = c["claim"].strip()
        if len(brand_intel._words(t)) < 7 or len(brand_intel._words(t)) > 32 or t.endswith("?") or "@" in t or \
                re.match(r"(she|he|they|it|this|that|these|those|her|his|here)\b", t, re.I):  # needs context
            continue
        if not pitchable(t):
            continue
        e = L.add("store_copy", t, c["source"], t, "brand")
        extra = certs if certs and (any(n.lower() in t.lower() for n in cert_names) or (
            "organic" in t.lower() and any("organic" in n.lower() for n in cert_names))) else None
        pool.append(S(t, e, extra))
    for sc in content_writer.product_scopes(L):
        t = L.get("title", sc)
        hs = content_writer.headline_specs(pack, L, sc, 3)
        said = [(e, human(content_writer.fmt(pack, e))) for e in hs]
        said = [(e, x) for e, x in said if not PANEL.search(x) and not x.startswith("format:")]
        if t and len(said) >= 2:
            pool.append(S(f"{t['value']}: " + ", ".join(x for _, x in said) + ".", t, *(e for e, _ in said)))
        ppu = sorted((e for e in L.entries if e["scope"] == sc and e["key"].startswith("price_per_unit:")),
                     key=lambda e: e["value"])
        if t and ppu:
            size = ppu[0]["key"].split(":", 1)[1]
            unit = "a serving" if "serving" in size.lower() else "each"
            pool.append(S(f"{t['value']}: {catalog_writer.money(ppu[0]['value'], 'USD')} {unit} ({size}).", t, ppu[0]))
    keep = []
    for s in pool:  # only facts that pass the fact-checker on their own are ever offered
        if not [x for x in wc.fact_check([{"type": "ul", "items": [s]}], pack, []) if x["severity"] == "error"]:
            keep.append(s)
    return keep


# Warm, human wording. The sender's own sentences (enjoying the article, thanks) are kind="meta":
# they are the sender's voice, not product claims. Product facts in the list stay ledger-sourced.
# Several variants per line so no two pitches read alike; each line picks its own variant.
OPENER = ["I read your article on {subj} and really enjoyed it! It's one of the most useful guides on the subject "
          "I've come across{cmp}.",
          "I just read your piece on {subj} and really enjoyed it! It's one of the most helpful reads on the topic "
          "I've found{cmp}.",
          "I came across your article on {subj} and really enjoyed it! It's clear, practical and genuinely "
          "useful{cmp}.",
          "Your article on {subj} was a great read, and I really enjoyed it! It's one of the most useful pieces on the "
          "subject I've seen{cmp}.",
          "I really enjoyed your article on {subj}! It's thoughtful and easy to follow, and the kind of guide people "
          "actually use{cmp}."]
READ_OPENER = ["I read your article on {subj} and really enjoyed it!",
               "I just read your piece on {subj} and really enjoyed it!",
               "I came across your article on {subj} and really enjoyed it!"]
CMP = ", and it made the differences between them easy to see"
# The approver confirms the team line with the emails (they say so on the approval page). Never add a story
# around it ("it went round the office"): nobody told us that.
WHO = ["I'm {first} from {brand}, and our whole team really enjoyed it too.",
       "I'm {first} from {brand}, and the whole team here really enjoyed it too."]
WHO_TEAM = ["I'm writing from {brand}, and our whole team really enjoyed it."]
WHO_SOLO, WHO_SOLO_TEAM = "I'm {first} from {brand}.", "I'm writing from {brand}."
KNOWN = ["Thank you so much for mentioning {brand}! If you ever refresh the piece, it would be amazing if you'd "
         "consider adding a little more",
         "Thank you so much for mentioning {brand}! The next time you update it, it would be amazing if you'd "
         "consider a few more details"]
ASK = ["It would be amazing if, the next time you refresh the piece, you'd consider {brand}",
       "It would be amazing if you'd consider {brand} the next time you update it",
       "If you ever refresh it, it would be amazing if you'd take a look at {brand}"]
LINK = ["Everything above, with sources, is here: {url}",
        "You'll find all of this, with sources, here: {url}",
        "All the details and sources are here: {url}"]
OFFER = ["I'd be happy to send a sample, photos of the labels, or answer any questions, whatever is most helpful.",
         "Happy to send a sample or label photos, or to answer any questions, whatever helps most.",
         "If it helps, I can send a sample or photos of the labels, or answer any questions you have."]
THANKS = ["Thanks so much for your time, and keep up the great work!",
          "Thanks so much for reading, and keep up the great work!",
          "Thanks so much for your time, and I look forward to your next piece!",
          "Thank you for reading, and I really look forward to what you write next!"]
SIGNOFF = ["Warmly,", "Best wishes,", "All the best,"]
SUBJECT = ["Loved your piece on {subj}", "Your article on {subj}", "Enjoyed your article on {subj}"]
BUMP = ["Just bumping this up in case it got buried, I know inboxes get busy.",
        "Just floating this back to the top of your inbox in case it slipped past.",
        "Just a quick follow-up in case my last note got lost in the shuffle."]
MORE = ["One more thing that might be useful for the piece:", "One more detail that could help:"]
OFFER2 = ["Happy to send a sample or label photos whenever suits.",
          "Just say the word and I'll send a sample over."]
LAST = ["I don't want to crowd your inbox, so this is my last note about your article on {subj}.",
        "I'll leave it here so I don't crowd your inbox; this is my last note about your article on {subj}."]
LATER = ["If you do update it down the line, I'd love to help, just reply here anytime.",
         "If an update is ever on the cards, I'd love to help, just reply here."]
BYE = ["Thanks again, and have a great week!", "Thanks again, and all the best with your next pieces!"]
PS = "P.S. If you'd rather not hear from us, just reply \"no thanks\" and we won't email again."
OPT_OUT = PS
KEEP_CASE = {"european", "french", "italian", "japanese", "korean", "american", "british", "portuguese", "turkish",
             "egyptian", "irish", "belgian", "swiss", "german", "spanish", "greek", "indian", "mexican", "australian",
             "canadian", "scandinavian", "nordic", "mediterranean", "christmas", "i"}
ING = {"tested": "testing", "tried": "trying", "reviewed": "reviewing", "compared": "comparing",
       "ranked": "ranking", "rated": "rating"}
NEWS = re.compile(r"\d+\s*%|\b(grows?|rises?|falls?|launch(es)?|raises?|hits?|announces?|acquires?|surges?|"
                  r"drops?|expands?|opens?|closes?)\b", re.I)
CMP_RX = re.compile(r"\b(tested|tried|compared|vs\.?|versus|best|ranked|rated|review)", re.I)


def subject_of(headline: str, keep: tuple = ()) -> str:
    """The article's subject in a sentence: 'We Tested 14 Linen Sheet Sets (2026)' -> 'testing 14 linen sheet sets'.
    Question headlines and ones that do not fit a pattern stay quoted, so nothing reads mangled."""
    h = re.sub(r"\s*[\(\[]\s*(19|20)\d\d\s*[\)\]]", "", (headline or "").strip())
    h = re.sub(r"\s+(in|for|of)\s+(19|20)\d\d\b", "", h)
    h = re.sub(r"\s*[|\u2013\u2014-]\s*[^|\u2013\u2014-]{0,40}$", "", h) if re.search(r"\s[|\u2013\u2014-]\s", h) else h
    if ":" in h and len(h.split(":")[0].split()) >= 3:
        h = h.split(":")[0]
    h = h.strip().rstrip(".!")
    if not h:
        return f"\"{headline}\""
    if h.endswith("?") or NEWS.search(h):
        return f"\"{h}\""  # a question or a news headline reads best quoted as-is
    h = re.sub(r",\s*(tested|ranked|compared|reviewed|rated)\b.*$", "", h, flags=re.I)
    h = re.sub(r",\s*(explained|a shortlist|a review)\s*$", "", h, flags=re.I)
    h = re.sub(r"\s+(buyer'?s guide|guide)$", "", h, flags=re.I)
    if re.search(r"\b(vs\.?|versus)\b", h, re.I):
        return h  # names on both sides: keep the headline's own case
    keep_l = {k.lower() for k in keep if k}

    def case(w: str) -> str:
        bare = re.sub(r"[^A-Za-z]", "", w)
        if (bare.isupper() and len(bare) > 1) or bare.lower() in KEEP_CASE or bare.lower() in keep_l \
                or any(c.isdigit() for c in w):
            return w
        if "-" in w:
            return "-".join(case(x) for x in w.split("-"))
        return w.lower() if w[:1].isupper() and w[1:] == w[1:].lower() else w
    m = re.match(r"(?:we|i)\s+(tested|tried|reviewed|compared|ranked|rated)\s+(.+)", h, re.I)
    if m:
        return ING[m.group(1).lower()] + " " + " ".join(case(w) for w in m.group(2).split())
    m = re.match(r"(?:the\s+)?(?:\d+\s+)?best\s+(.+)", h, re.I)
    if m:
        return "the best " + " ".join(case(w) for w in m.group(1).split())
    return " ".join(case(w) for w in h.split())


HOLIDAYS = {(1, 1), (7, 4), (12, 24), (12, 25), (12, 26), (12, 31)}


def variant(xs: list[str], key: str) -> str:
    import hashlib
    return xs[int(hashlib.sha256(key.encode()).hexdigest(), 16) % len(xs)]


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
    """What makes a pitch personal: the opener naming the article and the facts offered. The greeting,
    the warm sender lines, signature and opt-out come from shared wording by design and are left out."""
    paras = body.split("\n\n")
    if len(paras) <= 3:
        return body
    facts = [ln for ln in body.splitlines() if ln.startswith("- ")]
    return "\n".join([paras[1]] + facts)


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
                   start: date, facts: list[dict | None] | None = None, reading: dict | None = None,
                   mentions_us: bool = False, team_line: bool = True) -> list[dict]:
    first = (t.get("author") or "").split()[0] if t.get("author") else ""
    greet = f"Hi {first}," if first else "Hello,"
    if facts is None:
        facts = pick_facts(t.get("headline") or t["outlet"], pool, used)
    lead = [f for f in facts[:2] if f is not None]
    head = (t.get("headline") or "").strip()
    subj = subject_of(head, (brand, t.get("outlet", ""))) if head else f"{t['outlet']}"
    key = t["outlet"] + "|" + head

    def v(xs: list[str], salt: str) -> str:
        return variant(xs, key + salt)
    me = sender.split()[0] if sender and sender != brand else ""
    sig = [S(v(SIGNOFF, "s"), kind="meta"), S(sender, founder_e, kind="meta")]
    if sender != brand:
        sig.append(S(brand, kind="meta"))
    if reply_to:
        sig.append(S(reply_to, kind="meta"))
    ps = {"type": "note", "sentences": [S(PS, kind="meta")]}
    sign = {"type": "p", "sentences": sig, "lines": True}
    cmp = CMP if CMP_RX.search(head) else ""
    if team_line:
        who = v(WHO, "w").format(first=me, brand=brand) if me else v(WHO_TEAM, "w").format(brand=brand)
    else:
        who = (WHO_SOLO if me else WHO_SOLO_TEAM).format(first=me, brand=brand)
    ask = v(KNOWN if mentions_us else ASK, "a").format(brand=brand) + (":" if lead else ".")
    opener = v(OPENER, "o").format(subj=subj, cmp=cmp)
    if (reading or {}).get("opening"):  # someone read it: say what stood out instead of a general compliment
        opener = v(READ_OPENER, "o").format(subj=subj) + " " + reading["opening"]
    p1 = [{"type": "p", "sentences": [S(greet, kind="meta")]},
          {"type": "p", "sentences": [S(opener, kind="meta")]},
          {"type": "p", "sentences": [S(who, kind="meta"), S(ask, kind="meta")]}]
    if lead:
        p1.append({"type": "ul", "items": lead})
    if link:
        p1.append({"type": "p", "sentences": [S(v(LINK, "l").format(url=link[1]), kind="meta")]})
    p1 += [{"type": "p", "sentences": [S(v(OFFER, "f"), kind="meta")]},
           {"type": "p", "sentences": [S(v(THANKS, "t"), kind="meta")]}, sign, ps]
    extra = [f for f in facts[2:3] if f is not None]
    p2 = [{"type": "p", "sentences": [S(greet, kind="meta")]},
          {"type": "p", "sentences": [S(v(BUMP, "b"), kind="meta")]}]
    if extra:
        p2 += [{"type": "p", "sentences": [S(v(MORE, "m"), kind="meta")]}, {"type": "ul", "items": extra}]
    p2 += [{"type": "p", "sentences": [S(v(OFFER2, "g"), kind="meta")]}, sign, ps]
    p3 = [{"type": "p", "sentences": [S(greet, kind="meta")]},
          {"type": "p", "sentences": [S(v(LAST, "x").format(subj=subj), kind="meta"), S(v(LATER, "y"), kind="meta")]},
          {"type": "p", "sentences": [S(v(BYE, "z"), kind="meta")]}, sign, ps]
    s1 = v(SUBJECT, "j").format(subj=subj)
    if len(s1) > 90:
        s1 = s1[:87].rsplit(" ", 1)[0] + "…"
    d2 = add_business_days(start, 4)
    return [{"touch": 1, "send_after": start.isoformat(), "subject": s1, "doc": p1},
            {"touch": 2, "send_after": d2.isoformat(), "subject": "Re: " + s1, "doc": p2},
            {"touch": 3, "send_after": add_business_days(d2, 5).isoformat(), "subject": "Re: " + s1, "doc": p3}]


def context(run_dir: Path) -> dict:
    """Everything a pitch can draw on: the brand, its sourced facts, who signs."""
    crawl = json.loads((run_dir / "crawl.json").read_text(encoding="utf-8"))
    facts = json.loads((run_dir / "facts.json").read_text(encoding="utf-8"))
    profile = json.loads((run_dir / "brand_profile.json").read_text(encoding="utf-8"))
    vertical = json.loads((run_dir / "vertical.json").read_text(encoding="utf-8"))["vertical"]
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
    return {"brand": brand, "pool": pool, "founders": fo, "sender": sender, "bg": bg, "pack": pack,
            "reply_to": L.get("contact_email", "store")}


def write(run_dir: Path, start: date | None = None, max_similarity: float = 0.6) -> dict:
    pr = json.loads((run_dir / "measurement" / "pr_targets.json").read_text(encoding="utf-8"))
    ctx = context(run_dir)
    brand, pool, fo, sender, bg, pack, rt = (ctx[k] for k in ("brand", "pool", "founders", "sender", "bg", "pack",
                                                              "reply_to"))
    checked = close_read.rj(run_dir / "reading" / "checked.json", {})
    articles = close_read.rj(run_dir / "measurement" / "articles.json", {}) or {}
    research = close_read.rj(run_dir / "research.json", {}) or {}
    team_line = research.get("pitch_team_line", True) is not False
    names = [n for n in (brand, *research.get("aliases", [])) if n]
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
    fit, why_not = {}, {}
    for t in targets:
        r = close_read.article(checked, t["outlet"]) or {}
        f = fit[t["outlet"]] = r.get("fit", "strong")
        if f == "none":
            why_not[t["outlet"]] = "not a fit for this article: " + r["fit_reason"]
        elif f == "weak" and not r.get("facts"):  # a stretch, with nothing that helps this article's readers
            why_not[t["outlet"]] = "nothing relevant to offer this article yet: " + r["fit_reason"]
    for i, t in enumerate(sorted(targets, key=lambda x: (fit[x["outlet"]] != "strong", not x.get("carried_over"),
                                                         x.get("priority", "C"), -x.get("gap_value", 0)))):
        reading = close_read.article(checked, t["outlet"])
        text = (articles.get(t["outlet"]) or {}).get("text", "")
        ours = any(re.search(r"(?<!\w)" + re.escape(n) + r"(?!\w)", text, re.I) for n in names)
        args = (t, pool, used, brand, sender, bg, fo, rt["value"] if rt else None, link,
                start + timedelta(days=i // 5))  # at most 5 first touches a day
        earlier = [personal(s["touches"][0]["body"]) for s in seqs if s.get("touches")]
        chosen = None
        ranked = rank_facts(t.get("headline") or t["outlet"], pool, used)
        if reading:  # the reader's pick for this article's audience goes first
            ranked.sort(key=lambda s: reading["facts"].index(s["text"]) if s["text"] in reading["facts"] else 9)
        for facts in fact_options(ranked) if t["outlet"] not in why_not else ():
            out_t, probs = render(t, build_sequence(*args, facts=facts, reading=reading, mentions_us=ours,
                                                    team_line=team_line))
            mine = personal(out_t[0]["body"])
            if all(mine != e and jaccard(mine, e) < max_similarity for e in earlier):
                chosen = (facts, out_t, probs)
                break
        sid = f"pr-{i + 1:02d}-{re.sub(r'[^a-z0-9]+', '-', t['outlet'].lower()).strip('-')}"
        base = {"sequence_id": sid, "outlet": t["outlet"], "article": t.get("url"), "headline": t.get("headline"),
                "to_name": t.get("author"), "contact_source": t.get("contact_source"), "priority": t.get("priority"),
                "mentions_us": ours, **({"reading": {k: reading[k] for k in ("about", "quote", "fit", "fit_reason")}}
                                        if reading else {})}
        if chosen is None:  # lower priority than every earlier pitch: hold it rather than send a near-copy
            seqs.append({**base, "to": None, "status": "held",
                         "reason": why_not.get(t["outlet"], "not enough distinct facts for a personal pitch"),
                         "touches": []})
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
           "team_line": team_line, "sequences": seqs, "ready": sum(1 for s in seqs if s["status"] == "ready"),
           "needs_contact": sum(1 for s in seqs if s["status"] == "needs-contact"),
           "held": sum(1 for s in seqs if s["status"] == "held"),
           "max_pitch_similarity": round(max(sims), 3) if sims else 0.0, "problems": problems,
           "rules": "Published business contacts only. Opt-out honoured. Sequence stops on any reply."}
    (out / "sequences.json").write_text(json.dumps(res, indent=2, ensure_ascii=False), encoding="utf-8")
    md = [f"# PR outreach — {brand}", "",
          f"{res['ready']} sequences ready to send, {res['needs_contact']} need a contact"
          + (f", {res['held']} held" if res["held"] else "")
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
