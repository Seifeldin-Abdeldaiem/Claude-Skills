#!/usr/bin/env python3
"""Content Writer: publish-ready HTML for the scheduled content assets, from sourced facts only.

Asset types (from the content candidates in assets/manifest.json):
  buying-guide, best-for-guide   answer-first picks from the brand range, how-to-choose criteria,
                                 sourced comparison table, who should pick something else, FAQ
  comparison (brand vs X)        side-by-side on shared, sourced fields only (head-to-head crawl);
                                 neutral wording, no verdict on the competitor, no disparagement
  alternatives roundup           the brands AI engines name, each with its own sourced facts
  faq-hub                        the store's existing Q&A kept, new questions answered from the ledger
  label-study                    wraps the data asset (assets/data/*.json) when one was built

Each draft runs through writer_core.refine (fact-check + editor, max 3 rounds). A question
with no sourced answer is dropped, a competitor without sourced facts is left out, and an
asset whose core section has no sourced material is *held* with the reason. Pages in mode
``update`` are rewritten for their existing URL (never a duplicate page).

The byline defaults to the sourced founder, flagged for the owner to confirm; with no
sourced founder the asset is held for an author (NEEDS-INPUT).

Outputs: assets/content/pages/<id>.html (+ .json with status, rounds, voice score, provenance,
target URL, internal links, JSON-LD) and assets/content/pages/index.json.
Exit codes: 0 every requested asset ready, 1 any held, 2 bad input.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import brand_intel  # noqa: E402
import catalog_writer  # noqa: E402
import vertical_classifier  # noqa: E402
import writer_core as wc  # noqa: E402
from writer_core import S  # noqa: E402

TOPIC_KEYS = [  # question words -> store-level ledger keys
    (r"\b(ship|shipping|deliver|delivery|arrive)\w*", ["free_shipping_threshold", "handling_days_min",
                                                      "handling_days_max", "transit_days_min", "transit_days_max"]),
    (r"\b(return|refund|exchange)\w*", ["return_window_days"]),
    (r"\b(where .*\bbased|located|headquarter\w*|where are you)\b", ["location"]),
    (r"\b(founded|who makes|who owns|founder|started)\b", ["founded", "founders"]),
    (r"\b(certif\w*|organic|accredit\w*)\b", ["certifications"]),
    (r"\b(contact|email|reach)\b", ["contact_email"]),
]


def numbers_of(e: dict) -> str:
    return str(e["value"])


def product_scopes(L: wc.Ledger) -> list[str]:
    return sorted({e["scope"] for e in L.entries if e["scope"].startswith("product:")})


def store_faq(crawl: dict) -> list[dict]:
    """Existing Q&A on the store's FAQ page: question headings with the text that follows them."""
    out = []
    for p in crawl.get("pages", []):
        if p.get("type") != "faq":
            continue
        text = p.get("text_excerpt", "")
        qs = p.get("question_headings") or []
        for i, q in enumerate(qs):
            a0 = text.find(q)
            if a0 < 0:
                continue
            a0 += len(q)
            ends = [text.find(n, a0) for n in qs[i + 1:] if text.find(n, a0) > 0]
            a = text[a0:min(ends) if ends else a0 + 400].strip()
            if not ends:  # trim trailing navigation
                a = re.split(r"(?<=[.!?])\s+(?=(?:[A-Z][a-z]+ ){0,3}(?:FAQ|Contact)\b)", a)[0]
            if a:
                out.append({"q": q, "a": a, "source": p["url"]})
    return out


ASK_WORDS = set("a an and are can do does for how i in is it much my of on or the to we what when where which who why "
                "will you your come".split())


def same_question(q: str, crawl: dict, brand: str | None) -> dict | None:
    """The store's own FAQ entry that asks this question, if there is one."""
    def words(x: str) -> set[str]:
        return {w.rstrip("s") for w in re.findall(r"[a-z0-9]+", x.lower())} - \
               {w.rstrip("s") for w in ASK_WORDS | set(re.findall(r"[a-z0-9]+", (brand or "").lower()))}
    mine = words(q)
    return next((k for k in store_faq(crawl) if mine and len(mine & words(k["q"])) / len(mine | words(k["q"])) >= 0.75),
                None)


def spec_label(pack: dict, key: str) -> str:
    f = next((f for f in pack.get("spec_fields", []) if f["key"] == key), None)
    return f["label"].split(" (")[0] if f else key.replace("_", " ")


SKIP_HEADLINE = {"ingredients", "allergens", "serving_size", "inci_ingredients", "other_ingredients", "warnings",
                 "directions", "how_to_use", "care", "care_instructions", "size_chart", "net_weight", "units_per_pack"}


def fmt(pack: dict, e: dict) -> str:
    """'12 g protein', 'SPF 50', 'fit: trim' — value with the label's unit, lower-cased name."""
    v = str(e["value"]).strip()
    if e["key"] == "made_in" and v and not re.match(r"(made|produced|manufactured|sewn|woven)\b", v, re.I):
        return f"made in {v}"
    if e["key"] == "size_options" and v:
        parts = [p.strip() for p in re.split(r",|/|;", v) if p.strip()]
        return "comes in " + (catalog_writer.list_phrase(parts) if len(parts) > 1 else v)
    f = next((f for f in pack.get("spec_fields", []) if f["key"] == e["key"]), {"label": e["key"]})
    m = re.match(r"(.+?)\s*\((g|mg|mcg|ml|%|gsm|oz)\)", f["label"])
    if m and re.fullmatch(r"[\d.]+", str(e["value"]).strip()):
        return f"{e['value']} {m.group(2)} {m.group(1).lower()}"
    name = f["label"].split(" (")[0].lower()
    return f"{name} {e['value']}" if len(str(e["value"])) < 12 else f"{name}: {e['value']}"


def headline_specs(pack: dict, L: wc.Ledger, scope: str, n: int = 3) -> list[dict]:
    out = []
    for f in pack.get("spec_fields", []):
        if f["key"] in SKIP_HEADLINE:
            continue
        e = L.get(f["key"], scope)
        if e and isinstance(e["value"], (str, int, float)) and len(str(e["value"])) <= 30:
            out.append(e)
        if len(out) == n:
            break
    return out


def short_specs(pack: dict, L: wc.Ledger, scope: str, n: int = 4) -> list[dict]:
    out = []
    for f in pack.get("spec_fields", []):
        e = L.get(f["key"], scope)
        if e and isinstance(e["value"], (str, int, float)) and len(str(e["value"])) <= 30:
            out.append(e)
        if len(out) == n:
            break
    return out


def answer(q: str, L: wc.Ledger, pack: dict, brand: str, scopes: list[str]) -> list[dict]:
    """Answer a buyer question from the ledger only. Empty list = no sourced answer (question dropped)."""
    ql = q.lower()
    out: list[dict] = []
    for rx, keys in TOPIC_KEYS:
        if re.search(rx, ql):
            es = [L.get(k, "store") or L.get(k, "brand") for k in keys]
            es = [e for e in es if e]
            if not es:
                continue
            d = {e["key"]: e for e in es}
            if "free_shipping_threshold" in d:
                out.append(S(f"{brand} ships free on orders over {d['free_shipping_threshold']['value']}.",
                             d["free_shipping_threshold"]))
            if "handling_days_min" in d and "handling_days_max" in d:
                out.append(S(f"Orders ship within {d['handling_days_min']['value']} to "
                             f"{d['handling_days_max']['value']} business days.", d["handling_days_min"],
                             d["handling_days_max"]))
            if "return_window_days" in d:
                out.append(S(f"Returns are accepted within {d['return_window_days']['value']} days.",
                             d["return_window_days"]))
            if "location" in d:
                out.append(S(f"{brand} is based in {d['location']['value']}.", d["location"]))
            if "founded" in d:
                out.append(S(f"{brand} was founded in {d['founded']['value']}.", d["founded"]))
            if "certifications" in d:
                names = [x["name"] if isinstance(x, dict) else x for x in d["certifications"]["value"]]
                out.append(S(f"{brand} holds these certifications: {catalog_writer.list_phrase(names)}.",
                             d["certifications"]))
            if "contact_email" in d:
                out.append(S(f"You can reach {brand} at {d['contact_email']['value']}.", d["contact_email"]))
            if out:
                return out[:3]
    # a question about one named product -> its headline facts and price per unit
    for sc in scopes:
        t = L.get("title", sc)
        if t and t["value"].lower() in ql:
            hs = headline_specs(pack, L, sc, 3)
            ppu = sorted((e for e in L.entries if e["scope"] == sc and e["key"].startswith("price_per_unit:")),
                         key=lambda e: e["value"])
            if hs:
                out.append(S(f"{t['value']}: " + ", ".join(fmt(pack, e) for e in hs) + ".", t, *hs))
            if ppu:
                out.append(S(f"It costs {catalog_writer.money(ppu[0]['value'], 'USD')} per unit in the "
                             f"{ppu[0]['key'].split(':', 1)[1]}.", ppu[0]))
            return out
    # spec questions: a spec word in the question (not a word every product title shares) -> value per product
    titles = [str((L.get("title", sc) or {}).get("value", "")).lower() for sc in scopes]
    common = {w for w in set(re.findall(r"[a-z]+", " ".join(titles)))
              if sum(1 for t in titles if w in t) >= max(2, len(titles) // 2)}
    for f in pack.get("spec_fields", []):
        words = [w for w in re.findall(r"[a-z]+", f["label"].split(" (")[0].lower()) if len(w) > 3
                 and w not in common]
        if not words or not any(re.search(r"\b" + w, ql) for w in words):
            continue
        for sc in scopes:
            e = L.get(f["key"], sc)
            t = L.get("title", sc)
            if e and t and len(str(e["value"])) <= 60:
                out.append(S(f"{t['value']}: {fmt(pack, e)}.", e, t))
        if out:
            return out[:4]
    if re.search(r"\b(price|cost|cheap\w*|value|budget|under)\b", ql):
        for sc in scopes:
            t = L.get("title", sc)
            ps = [e for e in L.entries if e["scope"] == sc and e["key"].startswith("price_per_unit:")]
            if t and ps:
                lo = min(ps, key=lambda e: e["value"])
                out.append(S(f"{t['value']} works out at {catalog_writer.money(lo['value'], 'USD')} per unit in the "
                             f"{lo['key'].split(':', 1)[1]}.", lo, t))
        return out[:4]
    return out


DIETS = ("vegan", "gluten-free", "organic", "fragrance-free", "non-gmo", "dairy-free", "nut-free", "mulesing-free",
         "reef safe", "cruelty-free")


def diet_answer(q: str, L: wc.Ledger, scopes: list[str]) -> list[dict]:
    ql = q.lower()
    d = next((x for x in DIETS if x in ql or x.replace("-", " ") in ql), None)
    if not d:
        return []
    hits = []
    for sc in scopes:
        tg = L.get("tags", sc)
        if tg and any(d in t.lower() for t in tg["value"]):
            hits.append((L.get("title", sc), tg))
    if not hits:
        return []
    names = catalog_writer.list_phrase([t["value"] for t, _ in hits if t])
    cert = L.get("certifications", "store") if d == "organic" else None
    return [S(f"Listed by the store as {d}: {names}.", *[x for _, x in hits][:3], cert)]


# which way is better for a label number; anything else is only shown as a range
BETTER = {"protein_g": "most", "fiber_g": "most", "spf": "highest", "battery": "longest",
          "total_sugars_g": "least", "added_sugars_g": "least", "sodium_mg": "least", "sat_fat_g": "least"}
WORD = {"most": ("Most", max), "highest": ("Highest", max), "longest": ("Longest", max), "least": ("Least", min)}


def _num(v) -> float | None:
    m = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*(?:g|mg|mcg|ml|%)?\s*", str(v))
    return float(m.group(1)) if m else None


def label_numbers(L: wc.Ledger, pack: dict, scopes: list[str]) -> dict[str, list[tuple[str, dict]]]:
    """Numeric label values per field across the products on the page: {key: [(scope, entry), ...]}."""
    out: dict[str, list] = {}
    for f in pack.get("spec_fields", []):
        rows = [(sc, e) for sc in scopes for e in [L.get(f["key"], sc)] if e and _num(e["value"]) is not None]
        if len(rows) >= 2:
            out[f["key"]] = rows
    return out


def picks_by_need(L: wc.Ledger, pack: dict, scopes: list[str]) -> list[dict]:
    """'Most protein: X (20 g protein).' Each line cites every label it was compared against."""
    out = []
    for key, rows in label_numbers(L, pack, scopes).items():
        if key not in BETTER:
            continue
        word, pick = WORD[BETTER[key]]
        best = pick(_num(e["value"]) for _, e in rows)
        win = [(sc, e) for sc, e in rows if _num(e["value"]) == best]
        if len(win) != 1 or len({_num(e["value"]) for _, e in rows}) < 2:
            continue  # a tie or no spread says nothing
        sc, e = win[0]
        t = L.get("title", sc)
        name = fmt(pack, e).split(" ", 2)[-1] if re.match(r"[\d.]+ \w+ ", fmt(pack, e)) else e["key"]
        out.append(S(f"{word} {name}: {t['value']} ({fmt(pack, e)}, of {len(rows)} compared).", t,
                     *[x for _, x in rows]))
    return out[:4]


def label_ranges(L: wc.Ledger, pack: dict, scopes: list[str]) -> list[dict]:
    """'Protein runs from 11 g to 20 g across these 4 bars.' Low and high are cited."""
    out = []
    unit = pack.get("units", {}).get("item", "products") if isinstance(pack.get("units"), dict) else "products"
    for key, rows in list(label_numbers(L, pack, scopes).items())[:5]:
        lo = min(rows, key=lambda r: _num(r[1]["value"]))
        hi = max(rows, key=lambda r: _num(r[1]["value"]))
        if _num(lo[1]["value"]) == _num(hi[1]["value"]):
            continue
        f = next(x for x in pack["spec_fields"] if x["key"] == key)
        m = re.match(r"(.+?)\s*\((g|mg|mcg|ml|%)\)", f["label"])
        label, u = (m.group(1), " " + m.group(2)) if m else (f["label"].split(" (")[0], "")
        out.append(S(f"{label} runs from {lo[1]['value']}{u} to {hi[1]['value']}{u} across the {len(rows)} "
                     f"{unit} compared here.", lo[1], hi[1]))
    return out


def picks(L: wc.Ledger, pack: dict, scopes: list[str], ready: set[str] | None = None) -> list[dict]:
    rows = []
    for sc in scopes:
        t = L.get("title", sc)
        if not t:
            continue
        sp = headline_specs(pack, L, sc, 3)
        if len(sp) >= 2:
            rows.append({"scope": sc, "title": t, "specs": sp})
    return rows


def comparison_table(pack: dict, L: wc.Ledger, scopes: list[str], extra: list[tuple[str, dict]] | None = None,
                     n: int = 5) -> dict | None:
    """Rows = products (brand scopes + competitor scopes), columns = spec fields sourced for most rows."""
    cols = []
    allscopes = scopes + [s for s, _ in (extra or [])]
    for f in pack.get("spec_fields", []):
        have = [sc for sc in allscopes if L.get(f["key"], sc) and len(str(L.get(f["key"], sc)["value"])) <= 30]
        if len(have) >= max(2, (len(allscopes) + 1) // 2):
            cols.append(f["key"])
        if len(cols) == n:
            break
    if not cols:
        return None
    rows, srcs = [], []
    for sc in allscopes:
        t = L.get("title", sc) or {"value": sc.split(":")[-1], "source": ""}
        row = [t["value"]]
        for k in cols:
            e = L.get(k, sc)
            row.append(str(e["value"]) if e else "—")
            if e:
                srcs.append(e)
        rows.append(row)
    return {"type": "table", "head": ["Product"] + [spec_label(pack, k) for k in cols], "rows": rows,
            "sources": srcs, "caption": f"{'Per serving or unit, from' if (pack.get('units') or {}).get('price_per_unit') else 'From'} each product's own label and page. "
                                        f"Checked {date.today().isoformat()}."}


def head_to_head_lines(pack: dict, L: wc.Ledger, ours: list[str], theirs: list[str], brand: str,
                       comp: str) -> tuple[list[dict], list[dict]]:
    """Neutral, sourced statements of where each side's label number is higher or lower.
    Returns (where the competitor leads, where we lead); equal values are not mentioned."""
    lead_them, lead_us = [], []
    for key, word in BETTER.items():
        mine = [(sc, e) for sc in ours for e in [L.get(key, sc)] if e and _num(e["value"]) is not None]
        other = [(sc, e) for sc in theirs for e in [L.get(key, sc)] if e and _num(e["value"]) is not None]
        if not mine or not other:
            continue
        pick = max if WORD[word][1] is max else min
        m_sc, m_e = pick(mine, key=lambda r: _num(r[1]["value"]))
        o_sc, o_e = pick(other, key=lambda r: _num(r[1]["value"]))
        mv, ov = _num(m_e["value"]), _num(o_e["value"])
        if mv == ov:
            continue
        mt, ot = L.get("title", m_sc), L.get("title", o_sc)
        short = lambda t: re.sub(r"\s*(?:,\s*\d+[- ]?(?:pack|ct|count)|protein bar|bar)\s*$", "", t, flags=re.I).strip()
        m_name = short(mt["value"]) if mt else brand
        o_name = short(ot["value"] if ot else o_sc.split(":", 2)[-1])
        label = fmt(pack, m_e).split(" ", 2)[-1] if re.match(r"[\d.]+ \w+ ", fmt(pack, m_e)) else key
        better_them = (ov > mv) if pick is max else (ov < mv)
        verb = "lists more" if pick is max else "lists less"   # the leader has more of a good thing, less of the rest
        if better_them:
            s = S(f"{comp}'s {o_name} {verb} {label} than {brand}'s {m_name}: {fmt(pack, o_e)} against "
                  f"{fmt(pack, m_e)}.", o_e, m_e, *(x for x in (mt, ot) if x))
            lead_them.append(s)
        else:
            s = S(f"{brand}'s {m_name} {verb} {label} than {comp}'s {o_name}: {fmt(pack, m_e)} against "
                  f"{fmt(pack, o_e)}.", m_e, o_e, *(x for x in (mt, ot) if x))
            lead_us.append(s)
    return lead_them, lead_us


def competitor_scopes(L: wc.Ledger, name: str | None = None) -> list[str]:
    sc = sorted({e["scope"] for e in L.entries if e["scope"].startswith("competitor:")})
    return [s for s in sc if name is None or s.split(":")[1].lower() == name.lower()]


def byline(L: wc.Ledger) -> tuple[str | None, dict | None]:
    f = L.get("founders", "brand")
    if f and f["value"]:
        x = f["value"][0]
        bg = x.get("background")
        return (x["name"] + (f", {bg}" if bg and bg != "unknown" else "")), f
    return None, None


def links_block(crawl: dict, scopes: list[str], L: wc.Ledger, cats: int = 2) -> dict:
    items = []
    for sc in scopes[:6]:
        t = L.get("title", sc)
        if t:
            items.append((t["value"], t["source"]))
    for p in crawl.get("pages", []):
        if p.get("type") == "collection" and len(items) < 6 + cats:
            items.append(((p.get("headings") or [{"text": p.get("title", "")}])[0]["text"], p["url"]))
    return {"type": "links", "items_links": items}


GENERIC = {"guide", "bestfor", "best", "for", "the", "and", "study", "compare", "faq", "hub", "people", "who"}


def _stem(w: str) -> str:
    w = w.lower()
    return w[:-3] + "y" if w.endswith("ies") else w[:-1] if w.endswith("s") and not w.endswith("ss") else w


def scoped(c: dict, L: wc.Ledger) -> list[str]:
    """Products the asset is about: those matching the asset's category words (all if none match)."""
    scopes = product_scopes(L)
    toks = [_stem(t) for t in re.split(r"[-_ ]+", c["id"]) if t and t.lower() not in GENERIC]
    if not toks or c["id"].startswith(("bestfor", "faq", "alternatives", "compare")):
        return scopes

    def words(sc):
        t = L.get("title", sc)
        tg = L.get("tags", sc)
        return {_stem(w) for w in re.findall(r"[a-z]+", ((t or {}).get("value", "") + " " +
                                                        " ".join((tg or {}).get("value", []))).lower())}
    for tok in reversed(toks):  # most specific word last: guide-magnesium-gummies -> gummy
        hit = [sc for sc in scopes if tok in words(sc)]
        if hit:
            return hit
    return scopes


def product_section(sc: str, L: wc.Ledger, pack: dict) -> list[dict]:
    t = L.get("title", sc)
    if not t:
        return []
    own = [e for e in L.entries if e["scope"] == sc and e["key"] == "store_copy"][:3]
    sp = short_specs(pack, L, sc, 5)
    ppu = sorted((e for e in L.entries if e["scope"] == sc and e["key"].startswith("price_per_unit:")),
                 key=lambda e: e["value"])
    prices = [e for e in L.entries if e["scope"] == sc and e["key"].startswith("price:")]
    items = [S(fmt(pack, e)[0].upper() + fmt(pack, e)[1:] + ".", e) for e in sp]
    if ppu:
        items.append(S(f"From {catalog_writer.money(ppu[0]['value'], 'USD')} per unit "
                       f"({ppu[0]['key'].split(':', 1)[1]}).", ppu[0]))
    elif prices:
        lo = min(prices, key=lambda e: e["value"])
        items.append(S(f"From {catalog_writer.money(lo['value'], 'USD')}.", lo))
    out: list[dict] = [{"type": "h3", "text": t["value"]}]
    if own:
        out.append({"type": "p", "sentences": [S(e["value"], e) for e in own]})
    if items:
        out.append({"type": "ul", "items": items})
    out.append({"type": "p", "sentences": [S(f"See the label and current price on the {t['value']} page.", t,
                                             kind="connective")]})
    return out if len(items) >= 2 else []


def draft(c: dict, crawl: dict, L: wc.Ledger, pack: dict, brand: str, prompts: dict[str, dict],
          profile: dict) -> list[dict]:
    scopes = scoped(c, L)
    qs = [prompts[i]["text"] for i in c.get("prompt_ids", []) if i in prompts]
    doc: list[dict] = [{"type": "h1", "text": c["title"]}]
    t = c["type"]
    is_alt = c["id"].startswith("alternatives")
    comp_name = None
    if t == "comparison" and not is_alt:
        m = re.search(r"\bvs\.? (.+?)(?::|$)", c["title"])
        comp_name = m.group(1).strip() if m else None

    if t in ("buying-guide", "best-for-guide"):
        pk = picks(L, pack, scopes)
        if pk:
            lead = []
            for p in pk[:3]:
                facts = ", ".join(fmt(pack, e) for e in p["specs"][:3])
                lead.append(S(f"{p['title']['value']}: {facts}.", p["title"], *p["specs"][:3]))
            doc += [{"type": "h2", "text": "The short answer"},
                    {"type": "p", "sentences": [S(f"Start with what is on the label: the facts below come from each "
                                                  f"product's own page.", kind="connective")]},
                    {"type": "ul", "items": lead}]
        need = picks_by_need(L, pack, scopes)
        if need:
            doc += [{"type": "h2", "text": "Picks by need"},
                    {"type": "p", "sentences": [S("Compared on the numbers each label prints.", kind="connective")]},
                    {"type": "ul", "items": need}]
        secs = [b for sc in scopes for b in product_section(sc, L, pack)]
        if secs:
            doc += [{"type": "h2", "text": f"The {brand} options, one by one"},
                    {"type": "p", "sentences": [S("Each product below is described from its own label and page.",
                                                  kind="connective")]}] + secs
        crit = []
        per_unit = "(per serving or per unit)" if (pack.get("units") or {}).get("price_per_unit") else \
            "in the same terms"
        for f in pack.get("spec_fields", [])[:8]:
            if f.get("required"):
                crit.append(S(f"{f['label'].split(' (')[0]}: check that the product page states it, and compare "
                              f"{per_unit}.", kind="connective"))
        if crit:
            doc += [{"type": "h2", "text": "How to choose"},
                    {"type": "p", "sentences": [S("Read the label before the marketing copy.", kind="connective")]},
                    {"type": "ul", "items": crit[:6]}]
            rng = label_ranges(L, pack, scopes)
            if rng:
                doc += [{"type": "h3", "text": "What the labels here show"},
                        {"type": "p", "sentences": rng}]
        tbl = comparison_table(pack, L, scopes, [(s, {}) for s in competitor_scopes(L)])
        if tbl:
            doc += [{"type": "h2", "text": "Comparison table"},
                    {"type": "p", "sentences": [S("Each value is copied from the product's own label or page.",
                                                  kind="connective")]}, tbl]
        alg = [L.get("allergens", sc) for sc in scopes]
        alg = [(sc, e) for sc, e in zip(scopes, alg) if e]
        if alg:
            doc += [{"type": "h2", "text": "Who should pick something else"},
                    {"type": "p", "sentences": [S("If you avoid an allergen, check each label first.",
                                                  kind="connective")]},
                    {"type": "ul", "items": [S(f"{L.get('title', sc)['value']}: {str(e['value']).rstrip('.')}.", e,
                                               L.get("title", sc)) for sc, e in alg[:5]]}]
    elif t == "comparison" and comp_name:
        cs = competitor_scopes(L, comp_name)
        tbl = comparison_table(pack, L, scopes[:3], [(s, {}) for s in cs]) if cs else None
        if tbl:
            doc += [{"type": "h2", "text": f"{brand} and {comp_name} side by side"},
                    {"type": "p", "sentences": [S(f"The table compares fields both brands publish; each value links "
                                                  f"to its source.", kind="connective")]}, tbl,
                    {"type": "h2", "text": "Who each is for"},
                    {"type": "p", "sentences": [S("Pick on the fields that matter to you; both labels are linked "
                                                  "below.", kind="connective")]}]
            them, us = head_to_head_lines(pack, L, scopes[:3], cs, brand, comp_name)
            if them:
                doc += [{"type": "h3", "text": f"Where {comp_name} is the better pick"}, {"type": "ul", "items": them}]
            if us:
                doc += [{"type": "h3", "text": f"Where {brand} is the better pick"}, {"type": "ul", "items": us}]
    elif t == "comparison" and is_alt:
        names = sorted({s.split(":")[1] for s in competitor_scopes(L)})
        items = []
        for n in names:
            for sc in competitor_scopes(L, n)[:3]:
                sp = headline_specs(pack, L, sc, 3)
                pe = L.get("price", sc)
                if sp:
                    items.append(S(f"{n}, {sc.split(':', 2)[2]}: " + ", ".join(fmt(pack, e) for e in sp) + ".", *sp))
                elif pe:
                    items.append(S(f"{n}, {sc.split(':', 2)[2]}: listed at {pe['value']}.", pe))
        own = []
        for sc in scopes[:4]:
            hs = headline_specs(pack, L, sc, 3)
            t = L.get("title", sc)
            if t and len(hs) >= 2:
                own.append(S(f"{brand}, {t['value']}: " + ", ".join(fmt(pack, e) for e in hs) + ".", t, *hs))
        if items:
            items += own
            doc += [{"type": "h2", "text": "The brands AI assistants name, and what their labels say"},
                    {"type": "p", "sentences": [S("Each entry quotes the brand's own product page.",
                                                  kind="connective")]}, {"type": "ul", "items": items}]
            tbl = comparison_table(pack, L, scopes[:3], [(s, {}) for s in competitor_scopes(L)])
            if tbl:
                doc += [{"type": "h2", "text": "Comparison table"}, tbl]
    elif t == "faq-hub":
        kept = store_faq(crawl)
        if kept:
            doc += [{"type": "h2", "text": "Answers from our FAQ"}]
            for k in kept:
                e = L.add("store_copy", k["a"], k["source"], k["a"], "store")
                sents = [S(s, e) for s in brand_intel.sentences(k["a"])]
                doc.append({"type": "faq", "q": k["q"], "a": sents})
    elif t == "label-study":
        pass  # filled by data asset (see attach_data_asset)

    # FAQ from the prompts this asset must win (answered from the ledger, else dropped)
    faqs = []
    seen = set()
    for q in qs:
        if not re.match(r"(how|what|which|is|are|do|does|can|where|who|why|when|should)\b", q.lower()):
            continue  # "best X" prompts are answered by the page itself, not by an FAQ entry
        # label facts do not answer "is it worth it": ask the question they do answer
        worth = re.match(r"(?:is|are) (the )?(.+?) worth (?:it|trying|the money)\??$", q, re.I)
        q2 = f"What do you get with {worth.group(1) or ''}{worth.group(2)}?" if worth else \
            q[0].upper() + q[1:] + ("" if q.endswith("?") else "?")
        if brand:
            q2 = re.sub(r"\b" + re.escape(brand.lower()) + r"\b", brand, q2)
        own = same_question(q, crawl, brand)
        if own and t == "faq-hub":
            continue  # already answered above, in the store's own words
        if own:
            e = L.add("store_copy", own["a"], own["source"], own["a"], "store")
            q2, a = own["q"], [S(s, e) for s in brand_intel.sentences(own["a"])]
        else:
            a = diet_answer(q, L, scopes) or answer(q, L, pack, brand, scopes)
            place = re.search(r"\bship\w* to ([a-z]+)", q.lower())
            if place and place.group(1) not in " ".join(x["text"] for x in a).lower():
                continue  # "do you ship to Canada" is not answered by the free-shipping threshold
        key = " ".join(x["text"] for x in a)
        if a and key not in seen:
            seen.add(key)
            faqs.append({"type": "faq", "q": q2, "a": a})
    if faqs:
        doc += [{"type": "h2", "text": "Questions shoppers ask"}] + faqs[:6]
    by, be = byline(L)
    meta = [S(f"Facts on this page come from product labels and pages listed under Sources, checked on "
              f"{date.today().isoformat()}.", kind="meta")]
    if by:
        meta.append(S(f"Written by {by}.", be, kind="meta"))
    doc += [{"type": "h2", "text": "Method"}, {"type": "note", "sentences": meta}, links_block(crawl, scopes, L)]
    return doc


REQUIRED = {"buying-guide": ["Comparison table"], "best-for-guide": ["Comparison table"],
            "comparison": ["side by side"], "faq-hub": ["Questions shoppers ask"], "label-study": ["Findings"]}


def attach_data_asset(doc: list[dict], run_dir: Path) -> list[dict]:
    """label-study: embed the data asset table (built by data_asset_builder) when one exists."""
    for p in sorted((run_dir / "assets" / "data").glob("*.json")) if (run_dir / "assets" / "data").exists() else []:
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if d.get("status") != "ready" or not d.get("rows"):
            continue
        cols = d.get("columns") or [k for k in d["rows"][0] if not isinstance(d["rows"][0][k], (dict, list))]
        cols = [c if isinstance(c, dict) else {"key": c, "label": str(c)} for c in cols]

        def cell(v):
            return v.get("value", "") if isinstance(v, dict) else ("" if v is None else v)
        head = ["Brand", "Product"] + [c["label"] for c in cols]
        rows, seen = [], set()
        for r in d["rows"]:
            if not isinstance(r, dict):
                continue
            rows.append([r.get("brand", ""), r.get("product", "")] + [cell(r.get(c["key"], (r.get("cells") or {}).get(c["key"]))) for c in cols])
            for c in cols:
                v = r.get(c["key"], (r.get("cells") or {}).get(c["key"]))
                if isinstance(v, dict) and v.get("source"):
                    seen.add(v["source"])
            if r.get("url"):
                seen.add(r["url"])
        srcs = [{"key": "data", "value": "", "source": s, "quote": ""} for s in sorted(seen | set(d.get("sources", [])))]
        idx = next((i for i, b in enumerate(doc) if b.get("type") == "h2" and b["text"] == "Method"), len(doc))
        doc[idx:idx] = [{"type": "h2", "text": "Findings"},
                        {"type": "p", "sentences": [S(d.get("summary_sentence") or "The table lists every product "
                                                      "we read, with its source.", kind="connective")]},
                        {"type": "table", "head": head, "rows": rows, "sources": srcs}]
        break
    return doc


def jsonld(c: dict, url: str, by: str | None, brand: str, doc: list[dict]) -> list[dict]:
    today = date.today().isoformat()
    art = {"@context": "https://schema.org", "@type": "Article", "headline": c["title"][:110], "url": url,
           "datePublished": today, "dateModified": today,
           "publisher": {"@type": "Organization", "name": brand}}
    art["author"] = {"@type": "Person", "name": by.split(",")[0]} if by else {"@type": "Organization", "name": brand}
    out = [art]
    faqs = [b for b in doc if b.get("type") == "faq"]
    if faqs:  # only for visible Q&A (no rich result expected; still a clear Q&A structure for engines)
        out.append({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": b["q"], "acceptedAnswer": {"@type": "Answer", "text": " ".join(
                s["text"] for s in b["a"])}} for b in faqs]})
    return out


def write(run_dir: Path, ids: list[str] | None = None, min_voice: int = 60) -> dict:
    crawl = json.loads((run_dir / "crawl.json").read_text(encoding="utf-8"))
    facts = json.loads((run_dir / "facts.json").read_text(encoding="utf-8"))
    profile = json.loads((run_dir / "brand_profile.json").read_text(encoding="utf-8"))
    vertical = json.loads((run_dir / "vertical.json").read_text(encoding="utf-8"))["vertical"]
    manifest = json.loads((run_dir / "assets" / "manifest.json").read_text(encoding="utf-8"))
    prompts = {p["id"]: p for p in json.loads((run_dir / "prompts.json").read_text(encoding="utf-8"))["prompts"]}
    cf_path = run_dir / "measurement" / "competitor_facts.json"
    cfacts = json.loads(cf_path.read_text(encoding="utf-8")) if cf_path.exists() else None
    if ids is None:
        plan = run_dir / "plan.json"
        ids = [x.removeprefix("content:") for x in json.loads(plan.read_text())["content_assets"]] \
            if plan.exists() else [c["id"] for c in manifest["content_candidates"]]
    pack = vertical_classifier.load_pack(vertical)
    brand = profile.get("brand") if profile.get("brand") not in (None, "unknown") else manifest.get("brand", "")
    comps = [c["name"] for c in (json.loads((run_dir / "measurement" / "competitors.json").read_text())
                                 .get("competitors", []) if (run_dir / "measurement" / "competitors.json").exists()
                                 else [])]
    out = run_dir / "assets" / "content" / "pages"
    results = []
    bodies: dict[str, set] = {}
    ids = sorted(ids, key=lambda i: -next((x.get("weight", 0) for x in manifest["content_candidates"]
                                            if x["id"] == i), 0))  # heavier asset keeps the shared material
    for cid in ids:
        c = next((x for x in manifest["content_candidates"] if x["id"] == cid), None)
        if not c:
            continue
        L = wc.Ledger.build(profile, facts, crawl.get("catalog"), crawl.get("url", ""), cfacts)
        for prod in crawl.get("catalog", []):  # the brand's own product copy, sentence by sentence
            url = f"{crawl.get('url', '').rstrip('/')}/products/{prod['handle']}"
            for sent in brand_intel.sentences(prod.get("body_text", "")):
                if ":" not in sent[:45] and len(brand_intel._words(sent)) >= 4 and not re.search(
                        r"\b(ai|llm|assistant|agents?)\b", sent, re.I):
                    L.add("store_copy", sent, url, sent, f"product:{prod['handle']}")
        for sc in product_scopes(L):  # price per unit for price questions
            h = sc.split(":", 1)[1]
            prod = next((p for p in crawl.get("catalog", []) if p["handle"] == h), None)
            for v in (prod or {}).get("variants", []):
                pe = L.get(f"price:{v.get('title') or 'Default'}", sc)
                n = catalog_writer.catalog_optimizer.unit_count(v.get("title") or "")
                if pe and n and n > 1:
                    L.derive(f"price_per_unit:{v['title']}", round(pe["value"] / n, 2), [pe],
                             f"{pe['value']} / {n} units", sc)

        def mk():
            d = draft(c, crawl, L, pack, brand, prompts, profile)
            return attach_data_asset(d, run_dir) if c["type"] == "label-study" else d
        req = list(REQUIRED.get(c["type"], []))
        if c["id"].startswith("alternatives"):
            req = ["brands AI assistants name"]
        neutral = ("we_rate", "you_rate") if c["type"] == "comparison" else ()   # fair comparisons: third person
        res = wc.refine(mk, pack, profile, comps, req, min_voice, voice_ignore=neutral)
        n_opts = len(scoped(c, L)) + len(competitor_scopes(L))
        if c["type"] in ("buying-guide", "best-for-guide") and n_opts < 2:
            res["reasons"] = [r for r in res["reasons"] if "Comparison table" not in r] + [
                "only one product in this category and no sourced competitor facts: a buying guide needs at least "
                "two options (add products, or let the head-to-head crawl source competitors)"]
            res["status"] = "held"
        by, _ = byline(L)
        # no sourced author: publish under the brand (Organization) and ask who should sign it;
        # a person is never invented and never named without confirmation
        author_needed = not by and c["type"] != "faq-hub"
        body = {x["text"] for _, _, x in wc.sentences_of(res["doc"]) if x.get("kind") == "claim"}
        for other_id, other in bodies.items():
            if body and other and len(body & other) / min(len(body), len(other)) >= 0.7:
                res["status"] = "held"
                res["reasons"].append(f"overlaps {other_id} ({len(body & other)}/{len(body | other)} sourced "
                                      f"sentences shared): merge into it rather than publish a near-duplicate")
                break
        if res["status"] == "ready":
            bodies[cid] = body
        url = c.get("existing_url") or f"{crawl.get('url', '').rstrip('/')}/pages/{c['id']}"
        page = wc.render_html(res["doc"])
        ld = jsonld(c, url, by, brand, res["doc"])
        full = (f"<!-- GEO Swarm draft for {html.escape(url)} ({c['mode']}) -->\n" + page + "\n" + "\n".join(
            f'<script type="application/ld+json">{json.dumps(j, ensure_ascii=False)}</script>' for j in ld))
        rec = wc.write_asset(out, cid, res, {
            "id": cid, "type": c["type"], "title": c["title"], "mode": c["mode"], "target_url": url,
            "existing_url": c.get("existing_url"), "author": by, "author_needs_confirmation": bool(by),
            "author_needed": author_needed,
            "words": len(brand_intel._words(wc.plain(res["doc"]))), "jsonld": ld,
            "prompts": c.get("prompt_ids", []), "vertical": pack["vertical"]}, full)
        results.append({k: rec[k] for k in ("id", "type", "mode", "status", "reasons", "voice", "words", "claims",
                                            "target_url")})
    summary = {"assets": results, "ready": sum(1 for r in results if r["status"] == "ready"),
               "held": sum(1 for r in results if r["status"] == "held")}
    out.mkdir(parents=True, exist_ok=True)
    (out / "index.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


def main() -> int:
    ap = argparse.ArgumentParser(description="Write publish-ready content pages from sourced facts (run dir input).")
    ap.add_argument("run_dir", help="Click 1 run directory")
    ap.add_argument("--ids", help="comma-separated content ids (default: the plan's scheduled content assets)")
    ap.add_argument("--min-voice", type=int, default=60)
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    try:
        s = write(Path(a.run_dir), a.ids.split(",") if a.ids else None, a.min_voice)
    except (OSError, json.JSONDecodeError, KeyError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    if a.format == "json":
        print(json.dumps(s, indent=2))
    else:
        for r in s["assets"]:
            print(f"{r['status']:5}  {r['id']:38} {r['mode']:6} {r['words']:>5} words  voice {r['voice']}  "
                  f"claims {r['claims']['claims_sourced']}/{r['claims']['claim_sentences']}  {'; '.join(r['reasons'])}")
        print(f"{s['ready']} ready, {s['held']} held")
    return 0 if not s["held"] else 1


if __name__ == "__main__":
    sys.exit(main())
