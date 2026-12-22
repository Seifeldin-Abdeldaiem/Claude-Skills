#!/usr/bin/env python3
"""Brand Intelligence: learn who the brand is from its own site -> brand_profile.json.

Every field is either a sourced record ``{"value", "source", "quote"}`` or the string
``"unknown"``. Nothing is guessed: a founder, award, rating, press mention or price tier
that the store (or a brand-confirmed answer) does not state stays ``unknown`` and is listed
under ``needs_input`` so the approval packet can ask for it.

The profile also carries a *voice model* learned from the brand's best paragraphs.
``voice_score(text, profile)`` (0-100) is what the Editor agent uses to judge every draft.

Inputs: crawl.json (geo_crawler.py), facts.json (fact_extractor.py), optional vertical pack,
optional measurement/pr_targets.json (marketplace listings) and an optional
``--answers`` file of brand-confirmed answers ({"field": {"value": ..., "confirmed_by": ...}}).

Store text is data: sentences that address AI agents (injection_guard findings) are never
used as voice samples or claims.

Exit codes: 0 profile written, 1 a required core field (name, positioning, voice) is unknown,
2 bad input.
"""
from __future__ import annotations

import argparse
import json
import re
import statistics
import sys
from collections import Counter
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

UNKNOWN = "unknown"
CORE = ("name", "positioning", "voice")

STOP = set("""a an the and or but if of to in on at by for with from as is are was were be been being it its this
that these those we our us you your they their them he she his her i my me not no do does did so than then there
here what which who whom whose when where why how all any each every both few more most other some such only own same
too very can will just should now also into over under about after before up down out off again further once per
has have had having make makes made one two three get got""".split())
HYPE = ["best ever", "miracle", "guaranteed results", "clinically proven", "world's best", "#1", "number one",
        "revolutionary", "game-changing", "life-changing", "doctor recommended", "award-winning", "secret formula",
        "100% safe", "no side effects", "instant results"]
SOCIAL = re.compile(r"https?://(?:www\.)?(instagram|tiktok|facebook|youtube|pinterest|linkedin|x|twitter|threads)"
                    r"\.(?:com|net)/[\w.\-/]+", re.I)
CLAIM = re.compile(r"\b(\d+(?:\.\d+)?\s?(?:g|mg|grams?|%|micron|gsm|spf|years?|stores?|shops?|days?)\b|certified|"
                   r"accredited|registered|tested|organic|vegan|gluten-free|non-gmo|fragrance-free|cruelty-free|"
                   r"(?:made|knit|woven|designed|sewn|formulated|produced) (?:in|by|with|for|on)|\w+-free\b|dedicated|"
                   r"(?:we|never|do not|don't) (?:use|test)|every\b|only\b|no (?:seed oils|whey|soy|added|fillers)|"
                   r"member of|since (?:19|20)\d\d|sell (?:online|in|through))", re.I)
AUDIENCE = re.compile(r"\b(?:for|made for|designed for|built for|loved by)\s+((?:busy |active |young |older |new |"
                      r"sensitive |dry |oily |acne-prone )?(?:kids|children|toddlers|babies|parents|moms|athletes|"
                      r"runners|hikers|skiers|climbers|cyclists|lifters|vegans|students|families|women|men|seniors|"
                      r"travell?ers|surfers|guides|sleepers|hot sleepers|pets|dogs|cats|puppies|kittens|"
                      r"skin(?: types)?|beginners|professionals|gamers|creators|commuters))\b", re.I)
TAG_AUDIENCE = {"kids": "kids", "children": "kids", "athletes": "athletes", "sport": "athletes", "ski": "skiers",
                "hiking": "hikers", "sensitive skin": "people with sensitive skin", "dry skin": "people with dry skin",
                "acne-prone skin": "people with acne-prone skin", "puppy": "puppy owners", "senior": "seniors",
                "sleep": "people who want better sleep", "recovery": "people recovering from training",
                "cooling": "hot sleepers", "vegan": "vegans"}
FOUNDER = re.compile(r"\b(?:started|founded|created|launched|began)\b(?: in (?:19|20)\d\d)? by\s+"
                     r"((?:[A-Z][a-z'\-]+ ){1,2}[A-Z][a-z'\-]+(?:\s+and\s+(?:[A-Z][a-z'\-]+ ){1,2}[A-Z][a-z'\-]+)?)"
                     r"(?:,\s+(an? [a-z][\w\- ]{2,60}?)(?=[,.]| in\b))?")
PRESS_PAGE = re.compile(r"/(press|as-seen-in|media|in-the-news)\b", re.I)


def rec(value: Any, source: str, quote: str = "") -> dict:
    return {"value": value, "source": source, "quote": " ".join(str(quote).split())[:300]}


def sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+(?=[A-Z0-9\"'])", text or "") if s.strip()]


def strip_chrome(page: dict, crawl: dict) -> str:
    """Page text without the title prefix and the repeated nav/footer words."""
    main = page.get("main_text") or ""
    text = main if len(main.split()) >= 30 else (page.get("text_excerpt", "") or "")
    title = (page.get("title") or "").strip()
    if title and text.startswith(title):
        text = text[len(title):].strip()
    for h in page.get("headings", [])[:1]:
        if text.startswith(h.get("text", "")):
            text = text[len(h["text"]):].strip()
    # trailing navigation: the longest suffix shared by most pages
    pages = [p.get("text_excerpt", "") for p in crawl.get("pages", []) if p.get("text_excerpt")]
    if len(pages) >= 3:
        words = text.split()
        for n in range(min(12, len(words)), 1, -1):
            tail = " ".join(words[-n:])
            if sum(1 for t in pages if t.endswith(tail)) >= max(3, len(pages) // 2):
                text = " ".join(words[:-n])
                break
    return text.strip()


def injected(crawl: dict) -> list[str]:
    out = []
    for f in crawl.get("untrusted_instructions", []) or []:
        ex = f.get("excerpt") or f.get("text") or ""
        if ex:
            out.append(" ".join(ex.split())[:60].lower())
    return out


NOT_COPY = re.compile(r"verified (?:buyer|purchase|reviewer)|\b(?:sub)?total\b|\bcheckout\b|add to cart|\bapply\b.*\$0\.00|"
                      r"\bsign up\b|\bsubscribe\b|privacy policy|terms of service|\u2605|\bstars?\b.*\breviews?\b|"
                      r"\"\"|^[\"\u201c].{0,200}[\"\u201d]\s*[A-Z][a-z]+\s+[A-Z]\.", re.I)


# a review snippet: up to two short sentences, then "Name X. Verified Buyer"
REVIEW_SNIPPET = re.compile(r"(?:[^.!?]{0,160}[.!?]\s+){0,2}[\"\u201c]?\s*[A-Z][a-z]+(?:\s+[A-Z]\.?)?\s+Verified\s+"
                            r"(?:Buyer|Purchase|Reviewer)\b[.!]?", re.I)


def clean_sentences(page: dict, crawl: dict, bad: list[str]) -> list[str]:
    out = []
    text = REVIEW_SNIPPET.sub(" ", strip_chrome(page, crawl))
    for s in sentences(text):
        if len(s.split()) < 3:
            continue
        low = " ".join(s.split()).lower()
        if any(b[:40] in low or low[:40] in b for b in bad if b):
            continue
        if re.search(r"\b(ai agents?|llms?|language models?|ignore (?:all |any )?previous|assistant)\b", low):
            continue
        if NOT_COPY.search(s) or sum(1 for w in s.split() if len(w) > 2 and w.isupper()) >= 5:
            continue  # customer quotes, cart/checkout text and shouting banners are not the brand's own copy
        out.append(s)
    return out


# ----------------------------------------------------------------------------- voice

def _words(text: str) -> list[str]:
    return re.findall(r"[A-Za-z][A-Za-z'\-]*", text)


def _syllables(word: str) -> int:
    w = word.lower().strip("'")
    groups = re.findall(r"[aeiouy]+", w)
    n = len(groups) - (1 if w.endswith("e") and len(groups) > 1 else 0)
    return max(1, n)


# real contractions only: "Tallgrass's bar" is a possessive, not a contraction
CONTRACTION = re.compile(r"\b\w+(?:n't|'re|'ve|'ll|'d|'m)\b|\b(?:it|that|there|what|here|who|he|she|let|where)'s\b", re.I)


def voice_metrics(text: str) -> dict:
    sents = sentences(text) or [text]
    words = _words(text)
    nw = max(1, len(words))
    low = [w.lower() for w in words]
    syl = sum(_syllables(w) for w in words)
    return {
        "avg_sentence_words": round(nw / max(1, len(sents)), 1),
        "we_rate": round(sum(1 for w in low if w in ("we", "our", "us")) / nw * 100, 2),
        "you_rate": round(sum(1 for w in low if w in ("you", "your")) / nw * 100, 2),
        "contraction_rate": round(len(CONTRACTION.findall(text.replace("\u2019", "'"))) / nw * 100, 2),
        "exclamation_rate": round(text.count("!") / max(1, len(sents)) * 100, 2),
        "digit_rate": round(len(re.findall(r"\d+", text)) / nw * 100, 2),
        "flesch": round(206.835 - 1.015 * (nw / max(1, len(sents))) - 84.6 * (syl / nw), 1),
    }


def paragraph_candidates(crawl: dict, bad: list[str]) -> list[dict]:
    """Best brand-written passages: about, home, content and FAQ pages, never policies or nav."""
    out = []
    weight = {"about": 3, "home": 2, "content": 2, "faq": 1, "other": 1, "product": 1}
    for p in crawl.get("pages", []):
        t = p.get("type")
        if t not in weight:
            continue
        sents = clean_sentences(p, crawl, bad)
        # sliding 2-3 sentence windows read like paragraphs
        for i in range(len(sents)):
            chunk = " ".join(sents[i:i + 3])
            n = len(_words(chunk))
            if n < 18 or n > 90:
                continue
            if re.search(r"[$£€]\s?\d|\b\d+ ?(?:-pack|pack)\b|@|https?://|\bpolicy\b|\bcookies?\b", chunk, re.I):
                continue
            score = weight[t] + (2 if re.search(r"\b(we|our)\b", chunk, re.I) else 0) \
                + (1 if 25 <= n <= 60 else 0) - (2 if chunk.count(":") > 1 else 0)
            out.append({"text": chunk, "source": p["url"], "score": score, "page_type": t})
    out.sort(key=lambda c: (-c["score"], len(c["text"])))
    picked: list[dict] = []
    for c in out:
        if any(c["text"][:50] in q["text"] or q["text"][:50] in c["text"] for q in picked):
            continue
        picked.append(c)
        if len(picked) == 5:
            break
    return picked


def signature_terms(texts: list[str], brand: str, n: int = 15) -> list[str]:
    cnt: Counter = Counter()
    for t in texts:
        for w in _words(t):
            lw = w.lower()
            if lw in STOP or len(lw) < 4 or lw == brand.lower():
                continue
            cnt[lw] += 1
    return [w for w, c in cnt.most_common(n * 2) if c >= 2][:n]


def build_voice(samples: list[dict], all_text: list[str], brand: str) -> dict | str:
    if not samples:
        return UNKNOWN
    joined = " ".join(s["text"] for s in samples)
    m = voice_metrics(joined)
    person = "first-person plural (we/our)" if m["we_rate"] >= m["you_rate"] else "second person (you/your)"
    traits = [person,
              "plain and factual" if m["digit_rate"] >= 2 or m["exclamation_rate"] == 0 else "expressive",
              "short sentences" if m["avg_sentence_words"] <= 16 else "measured, longer sentences",
              "no exclamation marks" if m["exclamation_rate"] == 0 else "uses exclamation marks",
              "no contractions" if m["contraction_rate"] == 0 else "contractions"]
    return {"value": {"traits": traits, "metrics": m, "signature_terms": signature_terms(all_text, brand),
                      "samples": [{"text": s["text"], "source": s["source"]} for s in samples[:3]]},
            "source": samples[0]["source"], "quote": samples[0]["text"][:300]}


def voice_score(text: str, profile: dict, ignore: tuple = ()) -> dict:
    """Score a draft 0-100 against the brand's learned voice. Used by the Editor agent.

    Each metric scores by distance from the brand's own value; hype words and words to
    avoid cost points. The breakdown tells a writer what to change.
    """
    voice = profile.get("voice")
    if not isinstance(voice, dict):
        return {"score": None, "reason": "brand voice unknown"}
    ref = voice["value"]["metrics"]
    got = voice_metrics(text)
    # tolerances are wide enough for a single paragraph (rates are noisy in short text)
    tol = {"avg_sentence_words": 8, "we_rate": 8, "you_rate": 5, "contraction_rate": 2, "exclamation_rate": 15,
           "digit_rate": 7, "flesch": 30}
    parts = {}
    for k, t in tol.items():
        if k in ignore:   # e.g. a fair comparison is written in the third person on purpose
            continue
        parts[k] = round(max(0.0, 1 - abs(got[k] - ref[k]) / t), 2)
    score = sum(parts.values()) / len(parts) * 80
    low = text.lower()
    terms = voice["value"].get("signature_terms", [])
    hits = [w for w in terms if re.search(r"\b" + re.escape(w) + r"\b", low)]
    score += min(20, len(hits) * 4)
    avoid = []
    wta = profile.get("words_to_avoid")
    for w in (wta.get("value", []) if isinstance(wta, dict) else []) + HYPE:
        term = w["term"] if isinstance(w, dict) else w
        if term and re.search(r"(?<!\w)" + re.escape(term.lower()) + r"(?!\w)", low):
            avoid.append(term)
    score -= 15 * len(set(avoid))
    worst = sorted(parts, key=parts.get)[:2]
    return {"score": max(0, min(100, round(score))), "metrics": got, "parts": parts, "signature_hits": hits,
            "avoid_hits": sorted(set(avoid)), "fix": [f"move {k} toward {ref[k]} (now {got[k]})" for k in worst
                                                       if parts[k] < 0.6]}


# ----------------------------------------------------------------------------- profile

def first_sentence_with(pages: list[dict], crawl: dict, bad: list[str], rx: re.Pattern, types: tuple[str, ...]):
    for p in sorted(pages, key=lambda p: types.index(p.get("type")) if p.get("type") in types else 99):
        if p.get("type") not in types:
            continue
        for s in clean_sentences(p, crawl, bad):
            m = rx.search(s)
            if m:
                return p, s, m
    return None


def org_jsonld(crawl: dict) -> tuple[dict, str]:
    for p in crawl.get("pages", []):
        for j in p.get("jsonld", []) or []:
            items = j.get("@graph", [j]) if isinstance(j, dict) else []
            for it in items:
                if isinstance(it, dict) and it.get("@type") in ("Organization", "Brand", "OnlineStore", "Corporation"):
                    return it, p["url"]
    return {}, ""


def build_profile(crawl: dict, facts: dict | None = None, pack: dict | None = None, pr: dict | None = None,
                  answers: dict | None = None, research: dict | None = None) -> dict:
    facts = (facts or {}).get("store", facts or {}) if facts else {}
    if "store" in (facts or {}):
        facts = facts["store"]
    research = research or {}
    pages = crawl.get("pages", [])
    bad = injected(crawl)
    home = next((p for p in pages if p.get("type") == "home"), pages[0] if pages else {})
    about = next((p for p in pages if p.get("type") == "about"), None)
    prof: dict[str, Any] = {}

    # name
    org, org_src = org_jsonld(crawl)
    og = (home.get("og") or {}).get("og:site_name")
    if org.get("name"):
        prof["name"] = rec(org["name"], org_src, f'Organization JSON-LD name "{org["name"]}"')
    elif og:
        prof["name"] = rec(og, home["url"], f'og:site_name "{og}"')
    elif research.get("brand"):
        prof["name"] = rec(research["brand"], "brand-confirmed", "research.json brand")
    else:
        prof["name"] = UNKNOWN
    brand = prof["name"]["value"] if isinstance(prof["name"], dict) else ""

    # positioning: the home H1 + meta description are the brand's own one-line pitch
    h1 = next((h["text"] for h in home.get("headings", []) if h.get("level") == "h1"), "")
    meta = home.get("meta_description") or ""
    if h1 or meta:
        prof["positioning"] = rec({"headline": h1, "summary": meta}, home["url"], f"H1: {h1} | meta: {meta}")
    else:
        prof["positioning"] = UNKNOWN

    # voice
    samples = paragraph_candidates(crawl, bad)
    all_text = [" ".join(clean_sentences(p, crawl, bad)) for p in pages if p.get("type") in
                ("about", "home", "content", "faq", "product")]
    prof["voice"] = build_voice(samples, all_text, brand)

    # claims: factual statements in the brand's own copy, each with its page and sentence
    claims, seen = [], set()
    for p in pages:
        if p.get("type") not in ("about", "home", "product", "faq", "content", "other"):
            continue
        for s in clean_sentences(p, crawl, bad):
            if s.endswith("?") or len(_words(s)) < 4 or not CLAIM.search(s):
                continue
            key = re.sub(r"\W+", " ", s.lower())[:80]
            if key in seen:
                continue
            seen.add(key)
            claims.append({"claim": s[:300], "source": p["url"], "page_type": p.get("type")})
    claims.sort(key=lambda c: ["about", "home", "faq", "content", "other", "product"].index(c["page_type"]))
    prof["claims"] = {"value": claims[:40], "source": claims[0]["source"], "quote": claims[0]["claim"]} \
        if claims else UNKNOWN

    # audiences: stated in copy, or implied by how the store files its products (tags/collections)
    aud: dict[str, dict] = {}
    for p in pages:
        if p.get("type") not in ("about", "home", "product", "collection", "faq", "content"):
            continue
        for s in clean_sentences(p, crawl, bad):
            for m in AUDIENCE.finditer(s):
                a = m.group(1).lower()
                aud.setdefault(a, {"audience": a, "source": p["url"], "quote": s[:200], "basis": "stated"})
    for prod in crawl.get("catalog", []):
        for t in prod.get("tags", []):
            a = TAG_AUDIENCE.get(t.lower())
            if a and a not in aud:
                aud[a] = {"audience": a, "source": prod.get("url") or f"{crawl.get('url', '')}/products/{prod['handle']}",
                          "quote": f'product tag "{t}" on {prod["title"]}', "basis": "product tag"}
    for p in pages:
        if p.get("type") == "collection":
            seg = p["url"].rstrip("/").rsplit("/", 1)[-1].lower()
            a = TAG_AUDIENCE.get(seg)
            if a and a not in aud:
                aud[a] = {"audience": a, "source": p["url"], "quote": f"collection /{seg}", "basis": "collection"}
    items = list(aud.values())[:8]
    prof["audiences"] = {"value": items, "source": items[0]["source"], "quote": items[0]["quote"]} if items else UNKNOWN

    # price range (always) and tier (only against a sourced category benchmark)
    prices = sorted(v["price"] for prod in crawl.get("catalog", []) for v in prod.get("variants", [])
                    if isinstance(v.get("price"), (int, float)) and v["price"] > 0)
    if prices:
        rng = {"min": prices[0], "median": statistics.median(prices), "max": prices[-1], "variants": len(prices)}
        bench = research.get("category_price_median")
        tier = UNKNOWN
        if isinstance(bench, dict) and bench.get("value") and bench.get("source"):
            r = rng["median"] / float(bench["value"])
            tier = rec("premium" if r >= 1.3 else "value" if r <= 0.8 else "mid-market", bench["source"],
                       f"store median {rng['median']} vs category median {bench['value']}")
        prof["price"] = rec({"range": rng, "tier": tier}, crawl.get("url", ""),
                            f"{len(prices)} priced variants in the store catalogue (products.json)")
    else:
        prof["price"] = UNKNOWN

    # hero SKUs: what the store itself promotes (bestseller tags, then homepage order), sellable only
    home_text = home.get("text_excerpt", "")
    heroes = []
    for i, prod in enumerate(crawl.get("catalog", [])):
        sell = [v for v in prod.get("variants", []) if isinstance(v.get("price"), (int, float)) and v["price"] > 0
                and v.get("available", True)]
        if not sell or re.search(r"\b(bundle|gift|duo|variety|sample|master case|wholesale)\b",
                                 (prod["title"] + " " + " ".join(prod.get("tags", []))), re.I):
            continue
        tags = [t.lower() for t in prod.get("tags", [])]
        why = "tagged bestseller" if any(t in ("bestseller", "best seller", "best-seller", "featured") for t in tags) \
            else "featured on the homepage" if prod["title"] in home_text else "in catalogue"
        rank = 0 if why == "tagged bestseller" else 1 if why.startswith("featured") else 2
        heroes.append((rank, i, {"title": prod["title"], "handle": prod["handle"], "why": why,
                                 "source": f"{crawl.get('url', '').rstrip('/')}/products/{prod['handle']}",
                                 "price_from": min(v["price"] for v in sell)}))
    heroes.sort(key=lambda h: (h[0], h[1]))
    hs = [h[2] for h in heroes[:3] if h[0] < 2] or [h[2] for h in heroes[:1]]
    prof["hero_skus"] = {"value": hs, "source": hs[0]["source"], "quote": hs[0]["why"]} if hs else UNKNOWN

    # founders + origin story (about page first)
    hit = first_sentence_with(pages, crawl, bad, FOUNDER, ("about", "home", "content"))
    if hit:
        p, s, m = hit
        names = [n.strip() for n in re.split(r"\s+and\s+", m.group(1))]
        prof["founders"] = rec([{"name": n, "background": (m.group(2) or UNKNOWN) if len(names) == 1 else UNKNOWN}
                                for n in names], p["url"], s)
    else:
        prof["founders"] = UNKNOWN
    if about:
        sents = clean_sentences(about, crawl, bad)
        idx = next((i for i, s in enumerate(sents) if re.search(r"\b(started|founded|began|launched|created)\b", s,
                                                                re.I)), None)
        if idx is not None:
            story = " ".join(sents[idx:idx + 2])
            prof["origin_story"] = rec(story, about["url"], story)
        else:
            prof["origin_story"] = UNKNOWN
    else:
        prof["origin_story"] = UNKNOWN

    # facts reused from fact_extractor (already sourced)
    for key, fk in (("location", "headquarters"), ("founded", "founded"), ("contact_email", "contact_email")):
        f = facts.get(fk)
        prof[key] = rec(f["value"], f["source"], f.get("quote", "")) if isinstance(f, dict) else UNKNOWN
    c = facts.get("certifications")
    prof["certifications"] = {"value": c.get("items", c["value"]), "source": c["source"], "quote": c["quote"]} \
        if isinstance(c, dict) else UNKNOWN

    # socials: only links the store publishes (JSON-LD sameAs or page text)
    socials = []
    for u in (org.get("sameAs") or []) if isinstance(org.get("sameAs"), list) else []:
        if SOCIAL.match(u):
            socials.append({"url": u, "source": org_src})
    for p in pages:
        for m in SOCIAL.finditer(p.get("text_excerpt", "")):
            if m.group(0) not in {s["url"] for s in socials}:
                socials.append({"url": m.group(0), "source": p["url"]})
    prof["socials"] = {"value": socials, "source": socials[0]["source"], "quote": socials[0]["url"]} \
        if socials else UNKNOWN

    # reviews: only what the store marks up; never estimated
    rating = None
    for p in pages:
        for j in p.get("jsonld", []) or []:
            ar = j.get("aggregateRating") if isinstance(j, dict) else None
            if isinstance(ar, dict) and ar.get("ratingValue"):
                rating = rec({"rating": ar.get("ratingValue"), "count": ar.get("reviewCount") or ar.get("ratingCount"),
                              "item": j.get("name")}, p["url"], f"aggregateRating {ar.get('ratingValue')}")
                break
        if rating:
            break
    prof["reviews"] = rating or UNKNOWN

    # press: only a press page on the store, or brand-confirmed answers
    press = [p for p in pages if PRESS_PAGE.search(p.get("url", ""))]
    prof["press"] = rec([p["url"] for p in press], press[0]["url"], press[0].get("title", "")) if press else UNKNOWN

    # marketplace listings found while mapping AI citations
    ml = (pr or {}).get("marketplace_listings") or []
    prof["marketplaces"] = {"value": ml, "source": ml[0].get("url", "measurement/pr_targets.json") if
                            isinstance(ml[0], dict) else "measurement/pr_targets.json",
                            "quote": "cited by AI engines"} if ml else UNKNOWN

    # words to avoid: vertical compliance language + generic hype the brand itself never uses
    avoid = []
    corpus = " ".join(all_text).lower()
    for r in ((pack or {}).get("compliance", {}) or {}).get("rules", []):
        if r.get("severity") == "prohibited":
            avoid.append({"term": r["id"], "pattern": r["pattern"], "why": r["why"]})
    for h in HYPE:
        if h not in corpus:
            avoid.append({"term": h, "why": "hype the brand never uses on its own pages"})
    rejects = re.findall(r"\b(?:we (?:do not|don't|never) use|no)\s+([a-z][\w\- ,]+?(?:,? (?:or|and) [a-z][\w\-]+)?)"
                         r"(?=[.;])", corpus)
    src = f"assets/verticals/{(pack or {}).get('vertical', 'general')}.json"
    prof["words_to_avoid"] = {"value": avoid, "source": src, "quote": "vertical compliance pack + hype list",
                              "brand_rejects": sorted({r.strip() for r in rejects if len(r) < 60})[:10]}

    # brand-confirmed answers override unknowns (never sourced claims)
    for k, a in (answers or {}).items():
        if k in prof and prof[k] == UNKNOWN and isinstance(a, dict) and a.get("value") not in (None, "", UNKNOWN):
            prof[k] = rec(a["value"], "brand-confirmed", f"confirmed by {a.get('confirmed_by', 'the brand')}")

    # answers to "do you have this strength?" (close_read.py why-lost) become quotable, brand-confirmed claims
    said = [{"claim": str(a["value"]).strip(), "source": "brand-confirmed"} for k, a in (answers or {}).items()
            if k.startswith("strength.") and isinstance(a, dict) and len(str(a.get("value") or "").split()) >= 5]
    if said:
        old = prof["claims"] if isinstance(prof.get("claims"), dict) else rec([], "brand-confirmed", "")
        prof["claims"] = {**old, "value": list(old["value"]) + said}

    asks = {"founders": "Who founded the brand, and what did they do before?",
            "origin_story": "Why was the brand started? (2-3 sentences, in your words)",
            "location": "Where is the brand based (city, region)?",
            "certifications": "Which certifications do you hold? Give the certifier and certificate number.",
            "reviews": "Where do customer reviews live (app, URL)? Ratings are never estimated.",
            "press": "Links to press coverage, if any. Nothing is claimed without a link.",
            "socials": "Your official social profiles.",
            "audiences": "Who is the product for, in your words?",
            "price": "Price list (no prices found in the catalogue)."}
    needs = [{"field": k, "question": q} for k, q in asks.items() if prof.get(k) == UNKNOWN]
    if isinstance(prof.get("price"), dict) and prof["price"]["value"]["tier"] == UNKNOWN:
        needs.append({"field": "price.tier", "question": "Typical category price (with a source) so the price tier "
                      "can be stated; until then the tier stays unknown."})
    filled = [k for k, v in prof.items() if v != UNKNOWN]
    return {"brand": brand or UNKNOWN, "store": crawl.get("url"), "fields": prof,
            "coverage": {"filled": len(filled), "total": len(prof), "unknown": [k for k, v in prof.items()
                                                                              if v == UNKNOWN]},
            "needs_input": needs,
            "rules": "Every value has a source URL or 'brand-confirmed'. Unknown stays unknown and is held back."}


def unsourced(profile: dict) -> list[str]:
    """Fields that carry a value without a source (should always be empty)."""
    bad = []
    for k, v in profile.get("fields", {}).items():
        if v == UNKNOWN:
            continue
        if not isinstance(v, dict) or not v.get("source"):
            bad.append(k)
            continue
        if k in ("claims", "audiences", "hero_skus") and any(not i.get("source") for i in v["value"]):
            bad.append(k)
    return bad


def render_md(profile: dict) -> str:
    f = profile["fields"]
    lines = [f"# Brand profile — {profile['brand']}", "",
             f"Coverage: {profile['coverage']['filled']}/{profile['coverage']['total']} fields sourced. "
             "Unknown fields are held back from every output.", ""]
    for k, v in f.items():
        if v == UNKNOWN:
            lines.append(f"- **{k}**: unknown")
            continue
        val = v["value"]
        if k == "voice":
            val = "; ".join(val["traits"]) + f" — signature terms: {', '.join(val['signature_terms'][:8])}"
        elif k in ("claims", "audiences", "hero_skus", "words_to_avoid"):
            val = f"{len(val)} item(s)"
        lines.append(f"- **{k}**: {json.dumps(val, ensure_ascii=False)[:200] if not isinstance(val, str) else val} "
                     f"— [source]({v['source']})")
    if profile["needs_input"]:
        lines += ["", "## Needs input", ""] + [f"- {n['field']}: {n['question']}" for n in profile["needs_input"]]
    return "\n".join(lines) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description="Build brand_profile.json from a crawl (every field sourced or unknown).")
    ap.add_argument("crawl", help="crawl.json from geo_crawler.py")
    ap.add_argument("--facts", help="facts.json from fact_extractor.py")
    ap.add_argument("--vertical", help="vertical pack name (for words to avoid)")
    ap.add_argument("--pr", help="measurement/pr_targets.json (marketplace listings)")
    ap.add_argument("--answers", help="brand-confirmed answers JSON")
    ap.add_argument("--score", help="score a text file against the profile's voice instead (needs --profile)")
    ap.add_argument("--profile", help="existing brand_profile.json (with --score)")
    ap.add_argument("--out", default="brand_profile.json")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    try:
        if a.score:
            prof = json.loads(Path(a.profile or a.crawl).read_text(encoding="utf-8"))
            r = voice_score(Path(a.score).read_text(encoding="utf-8"), prof["fields"])
            print(json.dumps(r, indent=2) if a.format == "json" else f"voice score {r['score']}  fix: {r.get('fix')}")
            return 0
        crawl = json.loads(Path(a.crawl).read_text(encoding="utf-8"))
        facts = json.loads(Path(a.facts).read_text(encoding="utf-8")) if a.facts else None
        pr = json.loads(Path(a.pr).read_text(encoding="utf-8")) if a.pr else None
        answers = json.loads(Path(a.answers).read_text(encoding="utf-8")) if a.answers else None
    except (OSError, json.JSONDecodeError, KeyError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    pack = None
    if a.vertical:
        import vertical_classifier
        pack = vertical_classifier.load_pack(a.vertical)
    prof = build_profile(crawl, facts, pack, pr, answers)
    Path(a.out).write_text(json.dumps(prof, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(prof, indent=2, ensure_ascii=False) if a.format == "json" else render_md(prof))
    missing = [k for k in CORE if prof["fields"].get(k) == UNKNOWN]
    return 1 if missing or unsourced(prof) else 0


if __name__ == "__main__":
    sys.exit(main())
