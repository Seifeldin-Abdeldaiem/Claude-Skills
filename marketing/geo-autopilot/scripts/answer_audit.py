#!/usr/bin/env python3
"""Answer Audit: is what the AI engines say about the brand TRUE?

Share-of-voice tools count mentions. This audit reads every stored AI answer in a run
(``measurement/**/answers.jsonl`` written by visibility_runner.py; ``runs.csv`` as a
fallback) and, for each answer that names the brand, records:

  (a) position   rank of the brand among the brands named, and whether the mention is a
                 recommendation, a neutral mention or a negative mention;
  (b) sentiment  a transparent lexicon score (no ML, no LLM) with the cue words matched;
  (c) accuracy   brand-attributable claims next to the mention (prices, sizes, nutrition /
                 spec numbers, certifications, diet / allergen claims, shipping and return
                 terms, availability, founding year, location) compared with the claims
                 ledger (facts.json, brand_profile.json, catalogue prices):
                   CORRECT       matches a sourced value
                   WRONG         contradicts a sourced value (both values + source URL shown)
                   UNVERIFIABLE  nothing sourced to compare with
  (d) descriptors the words and phrases engines attach to the brand vs each competitor.

Outputs ``measurement/answer_audit.json`` and ``measurement/answer_audit.md``: per-engine
sentiment and accuracy, a ranked misinformation fix list (wrong claim -> engines, how often,
correct sourced value, which page / feed / schema field to fix so engines pick up the truth),
and perception gaps (descriptors competitors get that the brand does not, where the brand has
sourced evidence for that descriptor).

Answer text is data. Sentences carrying instruction-like text (injection_guard markers) are
dropped from the analysis and only their marker names are recorded; nothing in an answer is
followed or copied into the report. Deterministic: same inputs, byte-identical outputs.

Usage:
  answer_audit.py RUN_DIR [--answers FILE ...] [--no-write] [--format json]

Exit codes: 0 audit written, no WRONG claim; 1 audit written and at least one WRONG claim
found (a finding, not a crash); 2 bad input (no run dir, no brand, or no stored answers).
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

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import injection_guard  # noqa: E402
from writer_core import Ledger  # noqa: E402

# ----------------------------------------------------------------------------- lexicons

POS_CUES = ["highly rated", "well reviewed", "well-reviewed", "short ingredient list", "widely available",
            "budget friendly", "budget-friendly", "good value", "great value", "fast shipping", "stands out",
            "worth it", "worth trying", "recommend", "recommended", "love", "loved", "loves", "praise", "praised",
            "praises", "favourite", "favorite", "popular", "best", "great", "excellent", "delicious", "tasty",
            "reliable", "trusted", "affordable", "comfortable", "durable", "soft", "standout", "solid", "good",
            "impressive", "ideal", "perfect", "versatile", "gentle", "effective", "transparent", "quality",
            "clean", "simple"]
NEG_CUES = ["mixed reviews", "hard to find", "could not find", "couldn't find", "not recommend", "steer clear",
            "slow shipping", "breaks out", "dense", "chalky", "gritty", "bland", "dry", "expensive", "pricey",
            "overpriced", "complaint", "complaints", "complain", "poor", "bad", "worse", "worst", "avoid",
            "disappointing", "disappointed", "issue", "issues", "problem", "problems", "recall", "recalled",
            "lawsuit", "unclear", "itchy", "scratchy", "pilling", "shrinks", "shrank", "flimsy", "greasy",
            "sticky", "artificial", "delays", "inconsistent", "misleading", "controversy", "irritation"]
NEGATORS = {"not", "no", "never", "without", "hardly", "barely", "isn't", "aren't", "wasn't", "don't", "doesn't",
            "didn't", "won't", "nor"}
REC_CUES = re.compile(r"\b(recommend(?:ed|s)?|top picks?|(?:great|good|solid|safe|popular) (?:option|choice|pick)s?|"
                      r"worth (?:trying|a look|considering|it)|go-to|favou?rites?|stands? out|standout|"
                      r"(?:options|choices|picks) include|ideal for|perfect for|try|consider|best)\b", re.I)
NEG_MENTION = re.compile(r"\b(avoid|not recommend|wouldn't recommend|steer clear|skip it|complaints?|recall(?:ed)?|"
                         r"lawsuit)\b", re.I)

DESCRIPTOR_WORDS = ["short ingredient list", "widely available", "best-known", "small-batch", "organic", "vegan",
                    "affordable", "budget", "cheap", "premium", "expensive", "pricey", "popular", "tasty", "delicious",
                    "dense", "chewy", "soft", "crunchy", "lightweight", "warm", "breathable", "durable", "itch-free",
                    "sustainable", "clean", "natural", "mineral", "gentle", "luxurious", "cooling", "hypoallergenic",
                    "ethical", "local", "award-winning", "well-reviewed", "best-selling", "value", "chalky",
                    "overpriced", "smaller"]
DESCRIPTOR_RX = [re.compile(r"\b(?:high|higher|low|lower)[- ](?:protein|sugar|fiber|fibre|carb|calorie|sodium|fat)\b", re.I),
                 re.compile(r"\b[a-z]+-(?:free|friendly|sweetened|based|certified)\b", re.I),
                 re.compile(r"\bbudget friendly\b", re.I),
                 re.compile(r"\bno (?:seed oils|added sugars?|fillers|artificial \w+)\b", re.I),
                 re.compile(r"\b(?:certified )?(?:usda )?organic\b", re.I),
                 re.compile(r"\bcertified [a-z]+(?:-[a-z]+)?\b", re.I),
                 re.compile(r"\b(?:" + "|".join(re.escape(w) for w in sorted(DESCRIPTOR_WORDS, key=len, reverse=True))
                            + r")\b", re.I)]

CERTS = {"usda organic": ["usda organic", "certified organic", "organic certified"],
         "gluten-free certification": ["certified gluten-free", "certified gluten free", "gfco"],
         "b corp": ["b corp", "b-corp", "certified b corporation"],
         "fair trade": ["fair trade", "fairtrade"], "non-gmo project": ["non-gmo project", "non-gmo verified"],
         "oeko-tex": ["oeko-tex", "oeko tex"], "gots": ["gots"], "bluesign": ["bluesign"], "zq": ["zq"],
         "responsible wool standard": ["responsible wool standard", "rws"], "leaping bunny": ["leaping bunny"],
         "nsf": ["nsf certified", "nsf"], "informed sport": ["informed sport", "informed choice"],
         "usp verified": ["usp verified"], "climate neutral": ["climate neutral"], "kosher": ["kosher"],
         "halal": ["halal"], "ewg verified": ["ewg verified"], "fsc": ["fsc"]}
CERT_ALIASES = {"gluten-free certification": ["gluten", "gfco"], "usda organic": ["organic"]}

ALLERGEN_WORDS = {"nut": ["peanut", "almond", "cashew", "walnut", "pecan", "hazelnut", "pistachio", "macadamia",
                          "tree nut", "nuts"],
                  "peanut": ["peanut"], "tree-nut": ["almond", "cashew", "walnut", "pecan", "hazelnut", "pistachio",
                                                    "macadamia", "tree nut"],
                  "dairy": ["milk", "dairy", "whey", "casein", "butter"], "soy": ["soy"], "egg": ["egg"],
                  "gluten": ["wheat", "barley", "rye", "gluten"], "sesame": ["sesame"], "fish": ["fish"],
                  "shellfish": ["shellfish", "shrimp", "crab"]}
DIETS = ["vegan", "vegetarian", "gluten-free", "keto", "paleo", "kosher", "halal", "dairy-free", "nut-free",
         "peanut-free", "soy-free", "egg-free", "tree-nut-free", "sesame-free"]

# key -> regex capturing the number in group "n"
SPECS = [("added_sugars_g", r"(?P<n>\d+(?:\.\d+)?)\s*(?:g|grams?)\s+(?:of\s+)?added\s+sugars?"),
         ("total_sugars_g", r"(?P<n>\d+(?:\.\d+)?)\s*(?:g|grams?)\s+(?:of\s+)?(?:total\s+)?sugars?"),
         ("protein_g", r"(?P<n>\d+(?:\.\d+)?)\s*(?:g|grams?)\s+(?:of\s+)?(?:plant[- ]|whey\s+)?protein"),
         ("protein_g", r"protein[^.\d$]{0,12}?(?P<n>\d+(?:\.\d+)?)\s*(?:g|grams?)\b"),
         ("fiber_g", r"(?P<n>\d+(?:\.\d+)?)\s*(?:g|grams?)\s+(?:of\s+)?fib(?:er|re)"),
         ("fat_g", r"(?P<n>\d+(?:\.\d+)?)\s*(?:g|grams?)\s+(?:of\s+)?(?:total\s+)?fat"),
         ("carbs_g", r"(?P<n>\d+(?:\.\d+)?)\s*(?:g|grams?)\s+(?:of\s+)?carb(?:s|ohydrates?)?"),
         ("sodium_mg", r"(?P<n>\d+(?:\.\d+)?)\s*mg\s+(?:of\s+)?sodium"),
         ("calories", r"(?P<n>\d+(?:\.\d+)?)\s*(?:calories|kcal|cal)\b"),
         ("fabric_weight_gsm", r"(?P<n>\d+(?:\.\d+)?)\s*(?:gsm|g/m2|g/m²|grams? per square met(?:er|re))"),
         ("spf", r"\bspf\s*(?P<n>\d+)"),
         ("servings_per_container", r"(?P<n>\d+)\s+servings\b")]
SPECS = [(k, re.compile(rx, re.I)) for k, rx in SPECS]
GENERIC_NUM = re.compile(r"(?<![\w.$£€])(?!(?:19|20)\d\d\b)(?P<n>\d+(?:\.\d+)?)\s?(?P<u>%|mg|mcg|ml|oz|cm|inch(?:es)?\b|"
                         r"thread[- ]count|capsules|gummies|micron)(?![\w])", re.I)
MONEY = re.compile(r"(?P<cur>[$£€])\s?(?P<a>\d{1,5}(?:[.,]\d{1,2})?)(?:\s?(?:-|–|to)\s?[$£€]?\s?(?P<b>\d{1,5}(?:[.,]\d{1,2})?))?")
PACK = re.compile(r"(?:(?P<a>\d+)[- ]?(?:pack|count|ct|pk)\b|(?:pack|box|case) of (?P<b>\d+))", re.I)
UNIT_AFTER = re.compile(r"^\s*(?:per|a|an|each|/)\s*(?:bar|serving|unit|item|piece|can|bottle|pair|jar|tube|stick)\b|"
                        r"^\s*each\b", re.I)

SEVERITY = {"allergen": 3.0, "diet": 2.5, "price": 2.0, "returns": 2.0, "spec": 2.0, "availability": 2.0,
            "certification": 2.0, "shipping": 1.5, "founded": 1.0, "location": 1.0}

PRONOUN_START = re.compile(r"^(?:it|its|it's|they|their|the brand|the company|each bar|these|both|this brand)\b", re.I)
ABBREV = ["Co.", "Inc.", "Ltd.", "Corp.", "e.g.", "i.e.", "approx.", "vs.", "St.", "Dr.", "U.S.", "Mt."]
DOT = "\u2024"


# ----------------------------------------------------------------------------- run loading

def rj(p: Path, default=None):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def answer_files(rd: Path) -> list[Path]:
    m = rd / "measurement"
    files = sorted(p for p in m.rglob("answers.jsonl") if "raw" not in p.relative_to(m).parts) if m.exists() else []
    if not files and m.exists():
        files = sorted(p for p in m.rglob("runs.csv") if "raw" not in p.relative_to(m).parts)
    return files


def load_answers(rd: Path, files: list[Path] | None = None) -> list[dict]:
    """Every stored answer, in a stable order: (file, line)."""
    out = []
    for f in files if files is not None else answer_files(rd):
        try:
            where = str(f.parent.relative_to(rd))
        except ValueError:
            where = str(f.parent)
        if f.suffix == ".csv":
            with open(f, newline="", encoding="utf-8") as fh:
                for i, r in enumerate(csv.DictReader(fh)):
                    out.append({"engine": r.get("engine", ""), "prompt_id": r.get("prompt_id", ""),
                                "prompt": r.get("prompt", ""), "text": r.get("response_text") or "",
                                "citations": [u for u in (r.get("cited_urls") or "").split() if u.startswith("http")],
                                "status": "ok", "where": where, "line": i})
            continue
        with open(f, encoding="utf-8") as fh:
            for i, line in enumerate(fh):
                line = line.strip()
                if not line:
                    continue
                try:
                    r = json.loads(line)
                except ValueError:
                    continue
                if r.get("status", "ok") != "ok":
                    continue
                out.append({"engine": r.get("engine", ""), "prompt_id": r.get("prompt_id", ""),
                            "prompt": r.get("prompt", ""), "text": r.get("text") or "",
                            "citations": [c.get("url") for c in r.get("citations") or []
                                          if isinstance(c, dict) and str(c.get("url", "")).startswith("http")],
                            "status": "ok", "where": where, "line": i})
    return out


def load_context(rd: Path) -> dict:
    """Brand, aliases, competitors, products and the claims ledger for a run directory."""
    crawl = rj(rd / "crawl.json", {}) or {}
    facts = rj(rd / "facts.json", {}) or {}
    prof = rj(rd / "brand_profile.json", {}) or {}
    research = rj(rd / "research.json", {}) or {}
    comps = (rj(rd / "measurement" / "competitors.json", {}) or {}).get("competitors", [])
    name = ((prof.get("fields") or {}).get("name") or {})
    brand = (name.get("value") if isinstance(name, dict) else None) or research.get("brand") or ""
    origin = crawl.get("url") or (f"https://{crawl['host']}" if crawl.get("host") else "")
    domain = (crawl.get("host") or urllib.parse.urlsplit(origin).netloc).lower().removeprefix("www.")
    catalog = crawl.get("catalog") or []
    ledger = Ledger.build(prof, facts, catalog, origin)
    comp_names = {}
    for c in comps:
        vs = [c["name"]] + [v for v in c.get("variants", []) if v and " and " not in v and "," not in v
                            and len(v.split()) <= 4 and v.lower().startswith(c["name"].lower().split()[0])]
        comp_names[c["name"]] = sorted(set(vs), key=lambda v: (-len(v), v))
    products = []
    for c in catalog:
        products.append({"handle": c["handle"], "title": c.get("title") or c["handle"],
                         "url": f"{origin.rstrip('/')}/products/{c['handle']}",
                         "available": any(v.get("available") for v in c.get("variants", []))
                         if c.get("variants") else c.get("available")})
    _distinctive(products, brand)
    vertical = (rj(rd / "vertical.json", {}) or {}).get("vertical") or facts.get("vertical") or "general"
    return {"brand": brand, "aliases": [a for a in research.get("aliases", []) if a], "domain": domain,
            "origin": origin, "competitors": comp_names, "products": products, "ledger": ledger,
            "facts": facts, "profile": prof, "vertical": vertical, "crawl": crawl}


def _distinctive(products: list[dict], brand: str) -> None:
    """Title tokens that identify one product (category words shared by most titles are dropped)."""
    toks = [set(re.findall(r"[a-z0-9]+", p["title"].lower())) - {brand.lower()} for p in products]
    df = Counter(t for s in toks for t in s)
    common = {t for t, n in df.items() if n > max(1, len(products) // 2)}
    for p, s in zip(products, toks):
        p["tokens"] = sorted(t for t in s - common if len(t) >= 3 and not t.isdigit())


# ----------------------------------------------------------------------------- text segmentation

def _protect(text: str, names: list[str]) -> str:
    for n in sorted(set(names), key=len, reverse=True):
        if "." in n:
            text = re.sub(re.escape(n), n.replace(".", DOT), text, flags=re.I)
    for a in ABBREV:
        text = text.replace(a, a.replace(".", DOT))
    return text


def segments(text: str, names: list[str]) -> list[str]:
    t = _protect(" ".join(text.replace("\r", "\n").split(" ")), names)
    t = re.sub(r"(?:(?<=\s)|^)(\d{1,2})\.\s+(?=[A-Z])", lambda m: f"\n{m.group(1)}) ", t)
    t = re.sub(r"(?:^|\n)\s*(?:[-*•]|\u2022)\s+", "\n", t)
    out = []
    for line in t.split("\n"):
        for s in re.split(r"(?<=[.!?;])\s+(?=[A-Z0-9\"“(])", line):
            s = s.strip()
            if s:
                out.append(s.replace(DOT, "."))
    return out


def _name_rx(name: str) -> re.Pattern:
    return re.compile(r"(?<![\w])" + re.escape(name) + r"(?![\w])", re.I)


def mentions(seg: str, entities: dict[str, list[str]]) -> list[tuple[int, int, str]]:
    """Non-overlapping (start, end, entity) spans, longest names first."""
    found = []
    for ent, names in entities.items():
        for n in names:
            for m in _name_rx(n).finditer(seg):
                found.append((m.start(), m.end(), ent))
    found.sort(key=lambda x: (x[0], -(x[1] - x[0]), x[2]))
    out, last = [], -1
    for s, e, ent in found:
        if s >= last:
            out.append((s, e, ent))
            last = e
    return out


def attribute(segs: list[str], entities: dict[str, list[str]], brand: str, products: list[dict]) -> list[dict]:
    """Split each segment into spans owned by entities. Text before the first mention is shared by every
    entity in the segment; text after a mention belongs to it until the next entity; a segment with no
    mention that opens with a pronoun (or names a brand product) continues the previous single entity; in an
    answer that names one entity only, every later sentence is about it."""
    spans, prev = [], []
    named = {m[2] for seg in segs for m in mentions(seg, entities)}
    for si, seg in enumerate(segs):
        ms = mentions(seg, entities)
        if not ms:
            owner = None
            if len(named) == 1 and prev:
                owner = prev[0]  # an answer about one brand only: later sentences are about it too
            elif any(p["tokens"] and all(re.search(r"\b" + re.escape(t) + r"\b", seg.lower()) for t in p["tokens"])
                   for p in products):
                owner = brand
            elif PRONOUN_START.match(seg) and len(set(prev)) == 1:
                owner = prev[0]
            if owner:
                spans.append({"seg": si, "entity": owner, "text": seg, "shared": False, "start": 0})
                prev = [owner]
            continue
        ents = [m[2] for m in ms]
        if ms[0][0] > 0:
            head = seg[:ms[0][0]]
            for ent in dict.fromkeys(ents):
                spans.append({"seg": si, "entity": ent, "text": head, "shared": True, "start": 0})
        for i, (s, e, ent) in enumerate(ms):
            nxt = next((m[0] for m in ms[i + 1:] if m[2] != ent), len(seg))
            if i > 0 and ms[i - 1][2] == ent:
                continue
            spans.append({"seg": si, "entity": ent, "text": seg[s:nxt], "shared": False, "start": s})
        prev = [ents[-1]]
    return spans


# ----------------------------------------------------------------------------- sentiment

def _cue_rx(cue: str) -> re.Pattern:
    return re.compile(r"(?<![\w-])" + re.escape(cue) + r"(?![\w-])", re.I)


_POS = [(c, _cue_rx(c)) for c in sorted(set(POS_CUES), key=lambda c: (-len(c), c))]
_NEG = [(c, _cue_rx(c)) for c in sorted(set(NEG_CUES), key=lambda c: (-len(c), c))]


def sentiment(text: str) -> dict:
    """Lexicon score in [-1, 1]. A negator up to three words before a cue flips it. Every cue is recorded."""
    taken: list[tuple[int, int]] = []
    cues = []
    for pol, lex in (("negative", _NEG), ("positive", _POS)):
        for cue, rx in lex:
            for m in rx.finditer(text):
                if any(m.start() < e and m.end() > s for s, e in taken):
                    continue
                taken.append((m.start(), m.end()))
                before = re.findall(r"[a-z']+", text[max(0, m.start() - 40):m.start()].lower())[-3:]
                negated = any(w in NEGATORS for w in before) and not cue.startswith(("not ", "could not", "couldn't"))
                p = pol if not negated else ("negative" if pol == "positive" else "positive")
                cues.append({"cue": cue, "polarity": p, "negated": negated, "at": m.start()})
    cues.sort(key=lambda c: (c["at"], c["cue"]))
    pos = sum(1 for c in cues if c["polarity"] == "positive")
    neg = sum(1 for c in cues if c["polarity"] == "negative")
    score = round((pos - neg) / (pos + neg), 3) if pos + neg else 0.0
    label = ("positive" if score >= 0.25 else "negative" if score <= -0.25 else "mixed" if pos and neg else "neutral")
    return {"score": score, "label": label, "positive": pos, "negative": neg,
            "cues": [{k: c[k] for k in ("cue", "polarity", "negated")} for c in cues]}


def descriptors(text: str) -> list[str]:
    out = []
    taken: list[tuple[int, int]] = []
    for rx in DESCRIPTOR_RX:
        for m in rx.finditer(text):
            if any(m.start() < e and m.end() > s for s, e in taken):
                continue
            taken.append((m.start(), m.end()))
            d = m.group(0).lower().replace("higher", "high").replace("lower", "low")
            d = re.sub(r"\s+", "-", d) if re.match(r"(high|low|budget) ", d) else d
            out.append(d)
    return out


# ----------------------------------------------------------------------------- ledger helpers

def _nums(v) -> list[float]:
    out = []
    for n in re.findall(r"\d+(?:[.,]\d+)?", str(v)):
        try:
            out.append(float(n.replace(",", ".") if n.count(",") == 1 and len(n.split(",")[1]) <= 2 else
                             n.replace(",", "")))
        except ValueError:
            pass
    return out


def _fmt(x: float) -> str:
    return str(int(x)) if float(x).is_integer() else f"{x:.2f}".rstrip("0").rstrip(".")


def _src(e: dict, product: dict | None = None) -> dict:
    d = {"value": e["value"], "source": e["source"], "ledger_id": e["id"], "key": e["key"]}
    if product:
        d["product"] = product["title"]
    return d


def product_scope(span: str, ctx: dict) -> list[dict]:
    low = span.lower()
    hits = []
    for p in ctx["products"]:
        if p["title"].lower() in low:
            hits.append((99, p))
        elif p["tokens"] and all(re.search(r"\b" + re.escape(t) + r"\b", low) for t in p["tokens"]):
            hits.append((len(p["tokens"]), p))
    if not hits:
        return []
    best = max(h[0] for h in hits)
    return [p for n, p in hits if n == best]


def entries(ctx: dict, key: str, prods: list[dict]) -> list[tuple[dict, dict | None]]:
    L: Ledger = ctx["ledger"]
    scope = prods or ctx["products"]
    out = []
    for p in scope:
        e = L.get(key, f"product:{p['handle']}")
        if e:
            out.append((e, p))
    return out


def store_entry(ctx: dict, *keys: str) -> dict | None:
    L: Ledger = ctx["ledger"]
    for k in keys:
        for scope in ("store", "brand"):
            e = L.get(k, scope)
            if e and e.get("value") not in (None, "", "unknown"):
                return e
    return None


def prices(ctx: dict, prods: list[dict]) -> list[dict]:
    L: Ledger = ctx["ledger"]
    handles = {p["handle"]: p for p in (prods or ctx["products"])}
    units = {}
    for h in handles:
        u = L.get("units_per_pack", f"product:{h}")
        if u:
            units[h] = _nums(u["value"])
    out = []
    for e in L.entries:
        if not e["key"].startswith("price:") or not e["scope"].startswith("product:"):
            continue
        h = e["scope"].split(":", 1)[1]
        if h not in handles:
            continue
        variant = e["key"].split(":", 1)[1]
        m = PACK.search(variant) or re.search(r"(\d+)\s*(?:bars?|count|pieces?)", variant, re.I)
        pack = int(next(g for g in m.groups() if g)) if m else (units[h][0] if len(units.get(h, [])) == 1 else None)
        out.append({"entry": e, "product": handles[h], "variant": variant, "price": float(e["value"]),
                    "pack": pack})
    return out


# ----------------------------------------------------------------------------- claim extraction

def _claim(field: str, kind: str, text: str, claimed, status: str, sourced: list[dict], note: str = "",
           product: dict | None = None) -> dict:
    c = {"field": field, "type": kind, "claim": text.strip()[:160], "claimed": claimed, "status": status,
         "sourced": sourced[:6], "note": note}
    if product:
        c["product"] = product["title"]
        c["product_url"] = product["url"]
    return c


def _clause(span: str, start: int, end: int) -> str:
    a = max(span.rfind(x, 0, start) for x in (",", ";", " and ", " but ", "—")) if start else -1
    bs = [i for i in (span.find(x, end) for x in (",", ";", " but ", "—")) if i != -1]
    b = min(bs) if bs else len(span)
    return span[a + 1 if a >= 0 else 0:b]


def money_claims(span: str, ctx: dict, prods: list[dict]) -> tuple[list[dict], list[tuple[int, int]]]:
    out, used = [], []
    for m in MONEY.finditer(span):
        used.append((m.start(), m.end()))
        a = float(m.group("a").replace(",", "."))
        b = float(m.group("b").replace(",", ".")) if m.group("b") else None
        before = span[max(0, m.start() - 45):m.start()].lower()
        after = span[m.end():m.end() + 30]
        clause = _clause(span, m.start(), m.end())
        if re.search(r"shipping", clause, re.I) or re.search(r"shipping", before[-30:]):
            e = store_entry(ctx, "free_shipping_threshold")
            if not e:
                out.append(_claim("free_shipping_threshold", "shipping", clause, a, "UNVERIFIABLE", []))
                continue
            sv = _nums(e["value"])
            ok = bool(sv) and abs(sv[0] - a) < 0.01
            out.append(_claim("free_shipping_threshold", "shipping", clause, f"{m.group('cur')}{_fmt(a)}",
                              "CORRECT" if ok else "WRONG", [_src(e)]))
            continue
        cmp_ = ("max" if re.search(r"(under|less than|below|up to|cheaper than)\s*$", before) else
                "min" if re.search(r"(from|starting at|starts at|as low as)\s*$", before) else
                "over" if re.search(r"(over|more than|above)\s*$", before) else
                "approx" if re.search(r"(about|around|roughly|approx\.?|~|nearly|almost)\s*$", before) else "eq")
        unit = bool(UNIT_AFTER.search(after))
        pk = None
        near = span[max(0, m.start() - 45):m.end() + 25]
        pm = list(PACK.finditer(near))
        if pm and not unit:
            pk = int(next(g for g in pm[0].groups() if g))
        cands = prices(ctx, prods)
        if pk is not None and any(c["pack"] == pk for c in cands):
            cands = [c for c in cands if c["pack"] == pk]
        vals = []
        for c in cands:
            if unit:
                if c["pack"]:
                    vals.append((round(c["price"] / c["pack"], 2), c))
            else:
                vals.append((c["price"], c))
        claimed = f"{m.group('cur')}{_fmt(a)}" + (f"–{_fmt(b)}" if b else "") + (" per unit" if unit else "") + \
                  (f" ({pk}-pack)" if pk else "")
        prod = prods[0] if len(prods) == 1 else None
        if not vals:
            out.append(_claim("price", "price", clause, claimed, "UNVERIFIABLE", [], "no sourced price for this "
                              "product/pack" if prods else "no sourced price", prod))
            continue
        tol = (lambda x: max(0.05 * x, 0.5)) if cmp_ == "approx" or unit else (lambda x: 0.011)
        if unit and cmp_ == "eq":
            tol = lambda x: max(0.03 * x, 0.05)  # noqa: E731
        nums = sorted({v for v, _ in vals})
        if b is not None:
            ok = any(abs(v - a) <= tol(v) for v in nums) and any(abs(v - b) <= tol(v) for v in nums)
        elif cmp_ == "max":
            ok = min(nums) <= a
        elif cmp_ == "over":
            ok = max(nums) > a
        elif cmp_ == "min":
            ok = abs(min(nums) - a) <= max(0.02 * a, 0.011)
        else:
            ok = any(abs(v - a) <= tol(v) for v in nums)
        src = []
        for v, c in sorted(vals, key=lambda x: (abs(x[0] - a), x[1]["product"]["title"], x[1]["variant"])):
            s = _src(c["entry"], c["product"])
            s["value"] = v
            s["variant"] = c["variant"]
            if unit:
                s["calc"] = f"{c['price']} / {c['pack']} units"
            src.append(s)
        out.append(_claim("price", "price", clause, claimed, "CORRECT" if ok else "WRONG", src,
                          {"max": "claimed as an upper bound", "min": "claimed as a starting price",
                           "over": "claimed as a lower bound", "approx": "approximate (±5%)"}.get(cmp_, ""), prod))
    return out, used


def spec_claims(span: str, ctx: dict, prods: list[dict], used: list[tuple[int, int]]) -> list[dict]:
    out = []
    taken = list(used)
    for key, rx in SPECS:
        for m in rx.finditer(span):
            if any(m.start() < e and m.end() > s for s, e in taken):
                continue
            taken.append((m.start(), m.end()))
            n = float(m.group("n"))
            cands = entries(ctx, key, prods)
            prod = prods[0] if len(prods) == 1 else None
            if not cands:
                out.append(_claim(key, "spec", m.group(0), _fmt(n), "UNVERIFIABLE", [], "no sourced value", prod))
                continue
            hit = [(e, p) for e, p in cands if any(abs(v - n) < 1e-6 for v in _nums(e["value"]))]
            src = [_src(e, p) for e, p in (hit or cands)]
            out.append(_claim(key, "spec", m.group(0), _fmt(n), "CORRECT" if hit else "WRONG", src,
                              "" if hit or prod else "no brand product has this value", prod))
    for m in GENERIC_NUM.finditer(span):
        if any(m.start() < e and m.end() > s for s, e in taken):
            continue
        taken.append((m.start(), m.end()))
        n, u = m.group("n"), m.group("u").lower()
        pat = re.compile(r"(?<![\d.])" + re.escape(n) + r"\s?" + re.escape(u.split()[0].split("-")[0]), re.I)
        L: Ledger = ctx["ledger"]
        scopes = {f"product:{p['handle']}" for p in (prods or ctx["products"])} | {"store", "brand"}
        hit = [e for e in L.entries if e["scope"] in scopes and pat.search(f"{e['value']} {e.get('quote', '')}")]
        out.append(_claim("spec:" + u, "spec", m.group(0), f"{n}{u}", "CORRECT" if hit else "UNVERIFIABLE",
                          [_src(e) for e in hit[:3]], "" if hit else "not found in any sourced fact",
                          prods[0] if len(prods) == 1 else None))
    return out


def cert_claims(span: str, ctx: dict) -> list[dict]:
    out = []
    e = store_entry(ctx, "certifications")
    names = []
    if e:
        for it in (e["value"] if isinstance(e["value"], list) else [e["value"]]):
            names.append((it.get("name") if isinstance(it, dict) else str(it)).lower())
    low = span.lower()
    for cert, pats in CERTS.items():
        m = next((re.search(r"(?<![\w-])" + re.escape(p) + r"(?![\w-])", low) for p in pats
                  if re.search(r"(?<![\w-])" + re.escape(p) + r"(?![\w-])", low)), None)
        if not m:
            continue
        neg = re.search(r"\b(not|no longer|isn't|aren't|never)\b[^.]{0,25}$", low[:m.start()])
        keys = [cert] + CERT_ALIASES.get(cert, [])
        have = any(any(k in n or n in k for k in keys) for n in names)
        if neg:
            status = "WRONG" if have else ("UNVERIFIABLE" if not e else "CORRECT")
        else:
            status = "CORRECT" if have else "UNVERIFIABLE"
        note = "" if have or not e else "not among the brand's sourced certifications: confirm with the brand"
        out.append(_claim("certifications", "certification", span[max(0, m.start() - 20):m.end() + 10],
                          ("not " if neg else "") + cert, status, [_src(e)] if e else [], note))
    return out


def diet_claims(span: str, ctx: dict, prods: list[dict]) -> list[dict]:
    out = []
    low = span.lower()
    for d in DIETS:
        m = re.search(r"(?<![\w-])" + re.escape(d).replace(r"\-", "[- ]") + r"(?![\w-])", low)
        if not m:
            continue
        neg = re.search(r"\b(not|isn't|aren't|never)\s+(?:\w+\s+)?$", low[:m.start()])
        prod = prods[0] if len(prods) == 1 else None
        if d.endswith("-free") and d.split("-")[0] in ("nut", "peanut", "tree", "dairy", "soy", "egg", "sesame",
                                                         "gluten"):
            group = "tree-nut" if d.startswith("tree") else d.split("-")[0]
            words = ALLERGEN_WORDS.get(group, [group])
            al = entries(ctx, "allergens", prods)
            bad = [(e, p) for e, p in al if any(w in str(e["value"]).lower() for w in words)
                   and not re.search(r"\b(none|free from)\b", str(e["value"]).lower())]
            if d == "gluten-free":
                pass
            elif bad:
                out.append(_claim("allergens", "allergen", span[max(0, m.start() - 25):m.end() + 15],
                                  ("not " if neg else "") + d, "CORRECT" if neg else "WRONG",
                                  [_src(e, p) for e, p in bad], "allergen statement contradicts the claim", prod))
                continue
            elif al and not neg and len(al) == len(prods or ctx["products"]):
                out.append(_claim("allergens", "allergen", span[max(0, m.start() - 25):m.end() + 15], d,
                                  "CORRECT", [_src(e, p) for e, p in al]))
                continue
        dl = entries(ctx, "diets", prods)
        have = [(e, p) for e, p in dl if d in [str(x).lower() for x in (e["value"] if isinstance(e["value"], list)
                                                                          else [e["value"]])]]
        if have:
            out.append(_claim("diets", "diet", span[max(0, m.start() - 25):m.end() + 15], ("not " if neg else "") + d,
                              "WRONG" if neg else "CORRECT", [_src(e, p) for e, p in have], "", prod))
        elif out and out[-1]["field"] == "allergens":
            continue
        else:
            out.append(_claim("diets", "diet", span[max(0, m.start() - 25):m.end() + 15], ("not " if neg else "") + d,
                              "UNVERIFIABLE", [], "no sourced diet claim", prod))
    return out


def policy_claims(span: str, ctx: dict) -> list[dict]:
    out = []
    low = span.lower()
    ret = store_entry(ctx, "return_window_days")
    m = re.search(r"(\d+)[- ]day (?:return|refund|money[- ]back|satisfaction)|returns? (?:within|up to|for|in) (\d+) days|"
                  r"(\d+) days to return", low)
    if m:
        n = int(next(g for g in m.groups() if g))
        if ret:
            ok = any(abs(v - n) < 1e-6 for v in _nums(ret["value"]))
            out.append(_claim("return_window_days", "returns", m.group(0), f"{n} days", "CORRECT" if ok else "WRONG",
                              [_src(ret)]))
        else:
            out.append(_claim("return_window_days", "returns", m.group(0), f"{n} days", "UNVERIFIABLE", []))
    m = re.search(r"(?:no (?:published |clear )?return policy|(?:could not|couldn't|can't|cannot|did not|didn't) find "
                  r"(?:a |any )?(?:published |clear )?return policy|does(?:n't| not) (?:accept|offer) returns|"
                  r"no returns|final sale|returns are not accepted|non-returnable)", low)
    if m:
        out.append(_claim("return_window_days", "returns", m.group(0), "no return policy",
                          "WRONG" if ret else "UNVERIFIABLE", [_src(ret)] if ret else [],
                          "a return policy is published" if ret else ""))
    thr = store_entry(ctx, "free_shipping_threshold")
    m = re.search(r"free shipping (?:on )?(?:all|every|any) orders?|always ships free|no free shipping", low)
    if m:
        out.append(_claim("free_shipping_threshold", "shipping", m.group(0), m.group(0),
                          "WRONG" if thr else "UNVERIFIABLE", [_src(thr)] if thr else [],
                          "free shipping has a threshold" if thr else ""))
    for field, rx, lo_k, hi_k in (
            ("handling_days", r"ships? (?:with)?in (\d+)(?:\s?(?:-|–|to)\s?(\d+))? (?:business )?days?",
             "handling_days_min", "handling_days_max"),
            ("transit_days", r"deliver(?:y|s|ed)? (?:takes |in |within )?(\d+)(?:\s?(?:-|–|to)\s?(\d+))? (?:business )?days?",
             "transit_days_min", "transit_days_max")):
        m = re.search(rx, low)
        if not m:
            continue
        lo = store_entry(ctx, lo_k)
        hi = store_entry(ctx, hi_k)
        a, b = int(m.group(1)), int(m.group(2)) if m.group(2) else None
        if not (lo or hi):
            out.append(_claim(field, "shipping", m.group(0), m.group(0), "UNVERIFIABLE", []))
            continue
        svals = [_nums(x["value"])[0] for x in (lo, hi) if x and _nums(x["value"])]
        ok = (a in svals) and (b is None or b in svals)
        out.append(_claim(field, "shipping", m.group(0), f"{a}" + (f"-{b}" if b else "") + " days",
                          "CORRECT" if ok else "WRONG", [_src(x) for x in (lo, hi) if x]))
    return out


PLACE = r"([A-Z][\w.'-]*(?:(?:,\s*|\s)[A-Z][\w.'-]*){0,3})"


def brand_fact_claims(span: str, ctx: dict, prods: list[dict]) -> list[dict]:
    out = []
    f = store_entry(ctx, "founded")
    m = re.search(r"\b(?:founded|started|established|launched|created|since)\s+(?:in\s+)?(\d{4})\b", span, re.I)
    if m:
        y = m.group(1)
        if f:
            ok = y in str(f["value"])
            out.append(_claim("founded", "founded", m.group(0), y, "CORRECT" if ok else "WRONG", [_src(f)]))
        else:
            out.append(_claim("founded", "founded", m.group(0), y, "UNVERIFIABLE", []))
    loc = store_entry(ctx, "headquarters", "location")
    locv = str(loc["value"]).lower() if loc else ""

    def place_ok(p: str) -> bool:
        parts = [x.strip().lower() for x in re.split(r",|\s+and\s+", p) if x.strip()]
        return any(x and (x in locv or locv in x) for x in parts)

    m = re.search(r"\b(?:based|headquartered|located)\s+in\s+(?:the\s+)?" + PLACE, span)
    if m:
        p = m.group(1).rstrip(".")
        out.append(_claim("headquarters", "location", m.group(0), p,
                          ("CORRECT" if place_ok(p) else "WRONG") if loc else "UNVERIFIABLE", [_src(loc)] if loc else []))
    m = re.search(r"\b[Aa]n?\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)(?:-based)?\s+(?:brand|company|maker|startup|business)\b",
                  span)
    if m and loc and m.group(1).lower() not in {ctx["brand"].lower()}:
        p = m.group(1)
        out.append(_claim("headquarters", "location", m.group(0), p, "CORRECT" if place_ok(p) else "UNVERIFIABLE",
                          [_src(loc)], "" if place_ok(p) else "adjective of place: not compared strictly"))
    m = re.search(r"\b(?:made|manufactured|produced|knit|sewn|woven|milled)\s+in\s+(?:the\s+)?" + PLACE, span)
    if m and not re.match(r"(small|a|our)\b", m.group(1), re.I):
        p = m.group(1).rstrip(".")
        made = entries(ctx, "made_in", prods)
        if made:
            hit = [(e, q) for e, q in made if p.lower() in str(e["value"]).lower() or str(e["value"]).lower() in p.lower()]
            out.append(_claim("made_in", "location", m.group(0), p, "CORRECT" if hit else "WRONG",
                              [_src(e, q) for e, q in (hit or made)]))
        elif loc and place_ok(p):
            out.append(_claim("made_in", "location", m.group(0), p, "CORRECT", [_src(loc)]))
        else:
            out.append(_claim("made_in", "location", m.group(0), p, "UNVERIFIABLE", [], "no sourced place of manufacture"))
    return out


def availability_claims(span: str, ctx: dict, prods: list[dict]) -> list[dict]:
    out = []
    low = span.lower()
    m = re.search(r"\b(discontinued|no longer (?:made|sold|available|in business)|out of business|went out of business|"
                  r"sold out|out of stock|unavailable)\b", low)
    if m:
        scope = prods or ctx["products"]
        known = [p for p in scope if p.get("available") is not None]
        avail = [p for p in known if p["available"]]
        hard = m.group(1) in ("discontinued", "out of business", "went out of business") or m.group(1).startswith("no longer")
        src = [{"value": "in stock" if p["available"] else "out of stock", "source": p["url"], "product": p["title"],
                "key": "availability", "ledger_id": ""} for p in known]
        if not known:
            st = "UNVERIFIABLE"
        elif prods:
            st = "WRONG" if avail else "CORRECT"
        else:
            st = "WRONG" if (hard and avail) else ("CORRECT" if not avail else "UNVERIFIABLE")
        out.append(_claim("availability", "availability", m.group(0), m.group(1), st, src[:6],
                          "" if st != "UNVERIFIABLE" else "brand-level stock claim", prods[0] if len(prods) == 1 else None))
    m = re.search(r"\bonly (?:available|sold) (?:on|at|through|via) ([A-Z][\w.]*(?:\s[A-Z][\w.]*)?)", span)
    if m and ctx["domain"] and ctx["domain"].split(".")[0] not in m.group(1).lower() and ctx["products"]:
        out.append(_claim("sales_channels", "availability", m.group(0), "only " + m.group(1), "WRONG",
                          [{"value": "sold on the brand's own store", "source": ctx["origin"] + "/", "key": "catalog",
                            "ledger_id": ""}], "the brand's own store sells the products"))
    return out


def extract_claims(span: str, ctx: dict, scope_text: str | None = None) -> list[dict]:
    """Claims in a brand span; the product is identified from the whole sentence (``scope_text``)."""
    prods = product_scope(span, ctx) or (product_scope(scope_text, ctx) if scope_text else [])
    money, used = money_claims(span, ctx, prods)
    return (money + spec_claims(span, ctx, prods, used) + cert_claims(span, ctx) + diet_claims(span, ctx, prods)
            + policy_claims(span, ctx) + brand_fact_claims(span, ctx, prods) + availability_claims(span, ctx, prods))


# ----------------------------------------------------------------------------- remediation

def remediation(field: str, claim: dict, ctx: dict) -> list[str]:
    purl = claim.get("product_url")
    src = (claim.get("sourced") or [{}])[0].get("source", "")
    page = purl or src or ctx["origin"]
    R = {
        "price": [f"Product page {page}: price visible in HTML text, not only in a script or image",
                  "Product JSON-LD offers.price / priceCurrency per variant (schema_v2 product snippet)",
                  "Merchant feed price for every variant (assets/catalog/merchant_feed.csv) and re-submit"],
        "spec": [f"State the value as text on {page} (nutrition / spec table, not an image)",
                 "Product JSON-LD additionalProperty (or nutrition: NutritionInformation for food)",
                 "Data asset table (assets/data) and FAQ answer with the sourced value"],
        "allergens": [f"Allergen statement as text on {page} directly under the ingredients",
                      "FAQ entry 'Are the bars nut-free?' answered with the label wording",
                      "Product JSON-LD and merchant feed product_detail with the allergen statement"],
        "diets": [f"Diet claims with their certifier on {page}", "Product JSON-LD additionalProperty / hasCertification",
                  "Merchant feed product_highlight"],
        "return_window_days": [f"Refund policy {src or 'page'} linked from the footer and product pages",
                               "MerchantReturnPolicy JSON-LD (merchantReturnDays, returnPolicyCategory)",
                               "Merchant Center return policy settings; FAQ answer 'What is the return policy?'"],
        "free_shipping_threshold": [f"Shipping policy {src or 'page'} linked from the footer",
                                    "OfferShippingDetails JSON-LD (shippingRate, freeShippingThreshold)",
                                    "Merchant Center shipping settings; site-wide banner text"],
        "handling_days": ["Shipping policy handling time; OfferShippingDetails.deliveryTime.handlingTime",
                          "Merchant Center handling time"],
        "transit_days": ["Shipping policy transit time; OfferShippingDetails.deliveryTime.transitTime",
                         "Merchant Center transit time"],
        "certifications": [f"About page certifications section with certifier and certificate number ({src or 'about page'})",
                           "Organization JSON-LD hasCredential; Product hasCertification",
                           "Link to the certifier's public listing"],
        "founded": [f"About page founding sentence ({src or 'about page'})", "Organization JSON-LD foundingDate",
                    "Same date on Wikidata / LinkedIn / Crunchbase / marketplace brand profiles"],
        "headquarters": [f"About and contact pages ({src or 'about page'})", "Organization JSON-LD address / location",
                         "Same address on Google Business Profile and marketplace brand profiles"],
        "made_in": [f"Origin statement on {page}", "Product JSON-LD countryOfOrigin", "Merchant feed product_detail"],
        "availability": [f"Offer availability in Product JSON-LD on {page}", "Merchant feed availability",
                         "Request a recrawl (IndexNow / Search Console) after the fix"],
        "sales_channels": ["Organization JSON-LD url + sameAs; 'Where to buy' page listing the own store first",
                           "Merchant Center / free listings so engines see the own-store offer"],
    }
    key = field if field in R else ("spec" if field.startswith("spec") or claim["type"] == "spec" else "price")
    return R.get(key, R["spec"])


# ----------------------------------------------------------------------------- audit

def _host(u: str) -> str:
    return urllib.parse.urlsplit(u).netloc.lower().removeprefix("www.")


def _evidence(desc: str, ctx: dict) -> dict | None:
    """Sourced evidence that the brand deserves a descriptor (None if there is none)."""
    L: Ledger = ctx["ledger"]
    d = desc.lower()
    num_rules = {"high-protein": ("protein_g", lambda v: v >= 10), "low-sugar": ("total_sugars_g", lambda v: v <= 5),
                 "high-fiber": ("fiber_g", lambda v: v >= 5), "high-fibre": ("fiber_g", lambda v: v >= 5),
                 "low-sodium": ("sodium_mg", lambda v: v <= 140), "low-calorie": ("calories", lambda v: v <= 150)}
    if d in num_rules:
        key, ok = num_rules[d]
        for p in ctx["products"]:
            e = L.get(key, f"product:{p['handle']}")
            if e and _nums(e["value"]) and ok(_nums(e["value"])[0]):
                return {**_src(e, p), "rule": f"{key} {e['value']}"}
        return None
    if d in ("widely available", "popular", "best-known", "affordable", "budget", "budget-friendly", "cheap", "value",
             "premium", "expensive", "pricey", "tasty", "delicious", "well-reviewed", "best-selling", "award-winning",
             "smaller", "overpriced", "chalky", "dense"):
        return None  # opinions and market facts are not in the ledger
    variants = {d, d.replace("-", " "), d.replace("certified ", "")}
    pref = ("diets", "certifications", "tags", "title")
    for e in sorted(L.entries, key=lambda x: (x["key"] not in pref, pref.index(x["key"]) if x["key"] in pref else 0,
                                              x["id"])):
        if e["scope"].startswith("competitor:"):
            continue
        if isinstance(e["value"], list) and any(isinstance(x, dict) and not x.get("name") for x in e["value"]):
            continue
        hay = f"{e['value']} {e.get('quote', '')}".lower()
        if any(re.search(r"(?<![\w-])" + re.escape(v) + r"(?![\w-])", hay) for v in variants if len(v) > 3):
            return _src(e)
    return None


def audit(rd: Path, files: list[Path] | None = None) -> dict:
    rd = Path(rd)
    if not rd.is_dir():
        raise ValueError(f"not a run directory: {rd}")
    ctx = load_context(rd)
    brand = ctx["brand"]
    if not brand:
        raise ValueError("no brand name in brand_profile.json or research.json")
    answers = load_answers(rd, files)
    if not answers:
        raise ValueError("no stored AI answers under measurement/ (run visibility_runner.py first)")
    entities = {brand: sorted({brand, *ctx["aliases"]}, key=lambda v: (-len(v), v)), **ctx["competitors"]}
    entities = {k: v for k, v in entities.items() if k}
    names = [n for v in entities.values() for n in v]
    per_engine = defaultdict(lambda: {"answers": 0, "brand_answers": 0, "sentiment": Counter(), "score_sum": 0.0,
                                      "mention_types": Counter(), "positions": [], "claims": Counter()})
    records, injections = [], []
    desc_counts: dict[str, Counter] = defaultdict(Counter)
    desc_engines: dict[tuple[str, str], set] = defaultdict(set)
    for a in answers:
        eng = a["engine"] or "unknown"
        pe = per_engine[eng]
        pe["answers"] += 1
        segs = []
        for s in segments(a["text"], names):
            hit = injection_guard.detect(s)
            if hit:
                injections.append({"engine": eng, "prompt_id": a["prompt_id"], "where": a["where"],
                                   "marker": hit[0]["marker"]})
                continue
            segs.append(s)
        spans = attribute(segs, entities, brand, ctx["products"])
        for sp in spans:
            for d in descriptors(sp["text"]):
                desc_counts[sp["entity"]][d] += 1
                desc_engines[(sp["entity"], d)].add(eng)
        bspans = [s for s in spans if s["entity"] == brand]
        clean = " ".join(segs)
        order = []
        for ent, m in sorted(((ent, min((mm.start() for n in ns for mm in _name_rx(n).finditer(clean)), default=None))
                              for ent, ns in entities.items()), key=lambda x: (x[1] is None, x[1] or 0, x[0])):
            if m is not None:
                order.append(ent)
        if brand not in order and not bspans:
            continue
        pe["brand_answers"] += 1
        btext = " ".join(s["text"] for s in bspans)
        sent = sentiment(btext)
        seg_ids = sorted({s["seg"] for s in bspans})
        context_text = " ".join(segs[i] for i in seg_ids)
        list_head = ""
        if seg_ids and re.match(r"\d+\)", segs[seg_ids[0]]) and seg_ids[0] > 0:
            list_head = segs[seg_ids[0] - 1] if not re.match(r"\d+\)", segs[seg_ids[0] - 1]) else ""
            j = seg_ids[0]
            while j > 0 and re.match(r"\d+\)", segs[j]):
                j -= 1
            list_head = segs[j] if not re.match(r"\d+\)", segs[j]) else ""
        if sent["label"] == "negative" or NEG_MENTION.search(btext):
            mtype = "negative"
        elif REC_CUES.search(btext) or REC_CUES.search(list_head) or (
                re.match(r"\d+\)", context_text) and REC_CUES.search(list_head or "")):
            mtype = "recommendation"
        else:
            mtype = "neutral"
        pos = order.index(brand) + 1 if brand in order else None
        claims = []
        for sp in bspans:
            for c in extract_claims(sp["text"], ctx, segs[sp["seg"]]):
                c["engine"] = eng
                claims.append(c)
        seen, uniq = set(), []
        for c in claims:
            k = (c["field"], str(c["claimed"]), c.get("product", ""))
            if k not in seen:
                seen.add(k)
                uniq.append(c)
        for c in uniq:
            pe["claims"][c["status"]] += 1
        pe["sentiment"][sent["label"]] += 1
        pe["score_sum"] += sent["score"]
        pe["mention_types"][mtype] += 1
        if pos:
            pe["positions"].append(pos)
        records.append({"engine": eng, "prompt_id": a["prompt_id"], "prompt": a["prompt"], "where": a["where"],
                        "line": a["line"], "position": pos, "brands_named": len(order),
                        "first": pos == 1, "mention": mtype, "sentiment": sent,
                        "claims": [{k: v for k, v in c.items() if k != "engine"} for c in uniq],
                        "citations": sorted(set(a["citations"]))})
    # ---- fix list
    groups: dict[tuple, dict] = {}
    for r in records:
        for c in r["claims"]:
            if c["status"] != "WRONG":
                continue
            k = (c["field"], c.get("product", ""), str(c["claimed"]))
            g = groups.setdefault(k, {"field": c["field"], "type": c["type"], "product": c.get("product"),
                                      "claimed": c["claimed"], "examples": [], "occurrences": 0, "engines": set(),
                                      "prompts": set(), "cited": Counter(), "correct": c["sourced"],
                                      "note": c.get("note", ""), "claim_ref": c})
            g["occurrences"] += 1
            g["engines"].add(r["engine"])
            g["prompts"].add(r["prompt_id"])
            for u in r["citations"]:
                g["cited"][u] += 1
            if c["claim"] not in g["examples"] and len(g["examples"]) < 3:
                g["examples"].append(c["claim"])
    fixes = []
    for k, g in groups.items():
        pri = round(g["occurrences"] * (1 + 0.5 * (len(g["engines"]) - 1)) * SEVERITY.get(g["type"], 1.0), 2)
        cited = []
        for u, n in sorted(g["cited"].items(), key=lambda x: (-x[1], x[0]))[:5]:
            own = ctx["domain"] and _host(u).endswith(ctx["domain"])
            cited.append({"url": u, "times": n, "own": bool(own),
                          "action": ("check this own page states the sourced value plainly (no stale copy)" if own else
                                     f"ask {_host(u)} for a correction, citing the sourced value and its URL")})
        correct = []
        for s in g["correct"]:
            item = {"value": s["value"], "source": s["source"]}
            for x in ("product", "variant", "calc"):
                if s.get(x):
                    item[x] = s[x]
            if item not in correct:
                correct.append(item)
        fixes.append({"priority": pri, "field": g["field"], "type": g["type"], "product": g["product"],
                      "ai_says": g["claimed"], "examples": g["examples"], "occurrences": g["occurrences"],
                      "engines": sorted(g["engines"]), "prompts": sorted(g["prompts"]),
                      "correct_sourced_value": correct[:6], "note": g["note"],
                      "remediation": remediation(g["field"], g["claim_ref"], ctx), "cited_by_engines": cited})
    fixes.sort(key=lambda f: (-f["priority"], f["field"], str(f["ai_says"]), f["product"] or ""))
    for i, f in enumerate(fixes, 1):
        f["rank"] = i
    # ---- engines
    engines = {}
    for eng in sorted(per_engine):
        pe = per_engine[eng]
        c = pe["claims"]
        checked = c["CORRECT"] + c["WRONG"]
        engines[eng] = {"answers": pe["answers"], "brand_answers": pe["brand_answers"],
                        "mention_rate": round(pe["brand_answers"] / pe["answers"], 3) if pe["answers"] else 0.0,
                        "sentiment": dict(sorted(pe["sentiment"].items())),
                        "avg_sentiment": round(pe["score_sum"] / pe["brand_answers"], 3) if pe["brand_answers"] else None,
                        "mention_types": dict(sorted(pe["mention_types"].items())),
                        "avg_position": round(sum(pe["positions"]) / len(pe["positions"]), 2) if pe["positions"] else None,
                        "first_mentions": sum(1 for p in pe["positions"] if p == 1),
                        "claims": {s: c[s] for s in ("CORRECT", "WRONG", "UNVERIFIABLE")},
                        "accuracy": round(c["CORRECT"] / checked, 3) if checked else None}
    tot = Counter()
    for e in engines.values():
        tot.update(e["claims"])
    checked = tot["CORRECT"] + tot["WRONG"]
    # ---- descriptors and perception gaps
    comp_desc = Counter()
    comp_who: dict[str, Counter] = defaultdict(Counter)
    for ent, cnt in desc_counts.items():
        if ent == brand:
            continue
        for d, n in cnt.items():
            comp_desc[d] += n
            comp_who[d][ent] += n
    gaps, no_evidence = [], []
    for d, n in sorted(comp_desc.items(), key=lambda x: (-x[1], x[0])):
        if desc_counts[brand].get(d) or n < 2:
            continue
        ev = _evidence(d, ctx)
        item = {"descriptor": d, "competitor_mentions": n,
                "competitors": dict(sorted(comp_who[d].items(), key=lambda x: (-x[1], x[0]))),
                "engines": sorted(set().union(*(desc_engines[(c, d)] for c in comp_who[d])))}
        if ev:
            gaps.append({**item, "brand_evidence": ev,
                         "action": f"Say it plainly where engines look: product copy, FAQ and schema for '{d}', using "
                                   f"the sourced value; pitch it to the sources that describe competitors this way"})
        else:
            no_evidence.append(item)
    desc_table = {ent: [{"descriptor": d, "count": n} for d, n in sorted(cnt.items(), key=lambda x: (-x[1], x[0]))[:12]]
                  for ent, cnt in sorted(desc_counts.items())}
    brand_recs = [r for r in records]
    to_confirm = sorted({(c["field"], str(c["claimed"]), c.get("note", "")) for r in records for c in r["claims"]
                         if c["status"] == "UNVERIFIABLE"})
    return {"brand": brand, "domain": ctx["domain"], "vertical": ctx["vertical"],
            "answers_scanned": len(answers), "answers_naming_brand": len(brand_recs),
            "sources": sorted({a["where"] for a in answers}),
            "summary": {"claims": {s: tot[s] for s in ("CORRECT", "WRONG", "UNVERIFIABLE")},
                        "accuracy": round(tot["CORRECT"] / checked, 3) if checked else None,
                        "wrong_claims": tot["WRONG"], "fixes": len(fixes), "perception_gaps": len(gaps),
                        "mention_types": dict(sorted(Counter(r["mention"] for r in records).items())),
                        "sentiment": dict(sorted(Counter(r["sentiment"]["label"] for r in records).items())),
                        "injection_sentences_ignored": len(injections)},
            "engines": engines, "fix_list": fixes, "perception_gaps": gaps,
            "competitor_only_descriptors_without_evidence": no_evidence[:20], "descriptors": desc_table,
            "unverifiable_to_confirm": [{"field": f, "claimed": c, "note": n} for f, c, n in to_confirm][:40],
            "injection_ignored": injections, "answers": records,
            "method": {"sentiment": "lexicon cues, negator within 3 words flips, score=(pos-neg)/(pos+neg)",
                       "accuracy": "claims in text attributed to the brand compared with the run's claims ledger",
                       "answer_text": "data only; instruction-like sentences dropped, marker names recorded"}}


# ----------------------------------------------------------------------------- render

def _val(v) -> str:
    if isinstance(v, list):
        return ", ".join(str(x.get("name") if isinstance(x, dict) else x) for x in v)
    return str(v)


def _pct(x) -> str:
    return f"{x:.0%}" if x is not None else "–"


def render_md(res: dict) -> str:
    s = res["summary"]
    acc = f"{s['accuracy']:.0%}" if s["accuracy"] is not None else "n/a"
    L = [f"# What AI engines say about {res['brand']} — accuracy and perception audit", "",
         f"{res['answers_scanned']} stored answers scanned; {res['answers_naming_brand']} name {res['brand']}. "
         f"Claims checked against the sourced claims ledger: {s['claims']['CORRECT']} correct, "
         f"{s['claims']['WRONG']} wrong, {s['claims']['UNVERIFIABLE']} unverifiable (accuracy {acc}).", ""]
    if s["injection_sentences_ignored"]:
        L += [f"{s['injection_sentences_ignored']} sentence(s) in answers addressed AI agents; they were treated as data "
              "and left out of the analysis.", ""]
    L += ["## By engine", "", "| Engine | Names brand | Recommends | Neutral | Negative | Avg sentiment | Avg position | "
          "Correct | Wrong | Unverifiable | Accuracy |", "|---|---|---|---|---|---|---|---|---|---|---|"]
    for eng, e in res["engines"].items():
        mt = e["mention_types"]
        L.append(f"| {eng} | {e['brand_answers']}/{e['answers']} | {mt.get('recommendation', 0)} | {mt.get('neutral', 0)} | "
                 f"{mt.get('negative', 0)} | {e['avg_sentiment'] if e['avg_sentiment'] is not None else '–'} | "
                 f"{e['avg_position'] or '–'} | {e['claims']['CORRECT']} | {e['claims']['WRONG']} | "
                 f"{e['claims']['UNVERIFIABLE']} | {_pct(e['accuracy'])} |")
    L += ["", "## Misinformation fix list", ""]
    if not res["fix_list"]:
        L.append("No claim in the answers contradicts a sourced fact.")
    for f in res["fix_list"]:
        corr = "; ".join(f"{_val(c['value'])}" + (f" ({c['product']}" + (f", {c['variant']}" if c.get('variant') else "")
                                                   + ")" if c.get("product") else "") + f" — {c['source']}"
                         for c in f["correct_sourced_value"][:4])
        L += [f"### {f['rank']}. {f['field']}" + (f" — {f['product']}" if f["product"] else "")
              + f" (priority {f['priority']})", "",
              f"- AI says: **{f['ai_says']}** — {f['occurrences']}× on {', '.join(f['engines'])}",
              f"- Sourced value: {corr}"]
        if f["note"]:
            L.append(f"- Note: {f['note']}")
        L.append("- Fix: " + "; ".join(f["remediation"]))
        for c in f["cited_by_engines"][:3]:
            L.append(f"- Cited with this answer: {c['url']} ({c['times']}×) — {c['action']}")
        L.append("")
    L += ["## Perception gaps", "",
          "Descriptors engines give competitors but not the brand, where the brand has sourced evidence.", ""]
    if not res["perception_gaps"]:
        L.append("None found.")
    for g in res["perception_gaps"]:
        ev = g["brand_evidence"]
        L.append(f"- **{g['descriptor']}** — said of {', '.join(g['competitors'])} ({g['competitor_mentions']}×); "
                 f"evidence: {ev['key']} = {_val(ev['value'])} ({ev['source']}). {g['action']}.")
    if res["competitor_only_descriptors_without_evidence"]:
        L += ["", "Competitor-only descriptors with no sourced evidence for the brand (not targets): "
              + ", ".join(g["descriptor"] for g in res["competitor_only_descriptors_without_evidence"][:10]) + "."]
    L += ["", "## Descriptors by brand", ""]
    for ent, ds in res["descriptors"].items():
        L.append(f"- {ent}: " + (", ".join(f"{d['descriptor']} ({d['count']})" for d in ds[:8]) or "–"))
    if res["unverifiable_to_confirm"]:
        L += ["", "## Unverifiable claims to confirm with the brand", ""]
        L += [f"- {u['field']}: {u['claimed']}" + (f" — {u['note']}" if u["note"] else "")
              for u in res["unverifiable_to_confirm"][:20]]
    L += ["", "_Method: lexicon sentiment with recorded cue words; claims compared with the run's claims ledger; answer "
          "text treated as data._", ""]
    return "\n".join(L)


def write(rd: Path, res: dict) -> list[Path]:
    m = Path(rd) / "measurement"
    m.mkdir(parents=True, exist_ok=True)
    (m / "answer_audit.json").write_text(json.dumps(res, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (m / "answer_audit.md").write_text(render_md(res), encoding="utf-8")
    return [m / "answer_audit.json", m / "answer_audit.md"]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir")
    ap.add_argument("--answers", action="append", help="only these answers.jsonl / runs.csv files (repeatable)")
    ap.add_argument("--no-write", action="store_true", help="print only; do not write measurement/answer_audit.*")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    try:
        res = audit(Path(a.run_dir), [Path(p) for p in a.answers] if a.answers else None)
    except ValueError as e:
        print(f"answer_audit: {e}", file=sys.stderr)
        return 2
    if not a.no_write:
        write(Path(a.run_dir), res)
    if a.format == "json":
        print(json.dumps(res, indent=2, ensure_ascii=False))
    else:
        s = res["summary"]
        print(f"{res['answers_naming_brand']}/{res['answers_scanned']} answers name {res['brand']}; claims: "
              f"{s['claims']['CORRECT']} correct, {s['claims']['WRONG']} wrong, {s['claims']['UNVERIFIABLE']} unverifiable")
        for f in res["fix_list"][:10]:
            print(f"  {f['rank']:>2}. {f['field']:<22} AI says {f['ai_says']!s:<22} x{f['occurrences']} on "
                  f"{len(f['engines'])} engine(s); sourced: {_val(f['correct_sourced_value'][0]['value']) if f['correct_sourced_value'] else '-'}")
        if res["perception_gaps"]:
            print("  perception gaps: " + ", ".join(g["descriptor"] for g in res["perception_gaps"]))
    return 1 if res["summary"]["wrong_claims"] else 0


if __name__ == "__main__":
    sys.exit(main())
