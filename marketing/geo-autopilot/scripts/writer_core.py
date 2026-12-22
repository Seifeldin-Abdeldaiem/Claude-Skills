#!/usr/bin/env python3
"""Shared core for the writer agents: claims ledger, sourced documents, fact-checker,
editor and the evaluator-optimiser loop (max 3 rounds).

A document is a list of blocks. Prose lives in *sentences*, each carrying the ledger
entries it relies on::

    {"type": "h2", "text": "How to choose"}
    {"type": "p", "sentences": [S("Each bar has 12 g of protein.", e1)]}
    {"type": "ul", "items": [S(...), ...]}
    {"type": "table", "head": [...], "rows": [[cell, ...]], "sources": [entry, ...]}
    {"type": "faq", "q": "...", "a": [S(...)]}
    {"type": "note", "sentences": [...]}           # disclaimers, method, dates (meta)

The fact-checker accepts a sentence only if:
  * every number in it appears in the value or quote of an entry it cites (or is derived
    by a recorded calculation entry);
  * a factual claim (certified, organic, made in, every, no X ...) or a vertical
    ``needs_source`` pattern cites at least one entry;
  * no ``prohibited`` vertical rule matches, and a competitor is never disparaged;
  * every cited source is an absolute URL or ``brand-confirmed``.
The editor scores voice against brand_profile.json, rewrites hype, splits long sentences
and checks the answer-first rule. ``refine()`` runs check -> fix -> re-check up to three
rounds; anything still failing is *held*, never shipped.

Library module (no CLI of its own beyond ``--help``).
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
from pathlib import Path
from typing import Any, Callable

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import brand_intel  # noqa: E402
import claim_checker  # noqa: E402

UNKNOWN = "unknown"
NUM = re.compile(r"(?<![\w.])(\d+(?:[.,]\d+)?)(?![\w])")
CLAIM = re.compile(r"\b(certified|accredited|registered|tested|organic|vegan|gluten-free|non-gmo|fragrance-free|"
                   r"cruelty-free|reef[- ]safe|mulesing-free|(?:made|knit|woven|designed|sewn|formulated|produced) in|"
                   r"every\b|only\b|no (?:seed oils|whey|soy|added|fillers|proprietary)|never\b|founded|started|"
                   r"award|rated|reviews?|bestsell\w*|#1|most popular|clinically|proven|guarantee\w*)", re.I)
DISPARAGE = re.compile(r"\b(worse|inferior|cheap(?:er)? quality|low[- ]quality|fake|scam|avoid|terrible|awful|"
                       r"dangerous|toxic|junk|knock-?off|overpriced|rip-?off|misleading)\b", re.I)
HYPE_FIX = {"best ever": "", "miracle": "", "guaranteed results": "", "revolutionary": "new",
            "game-changing": "useful", "life-changing": "useful", "world's best": "", "#1": "",
            "number one": "", "secret formula": "recipe", "instant results": "", "no side effects": "",
            "100% safe": "", "amazing": "", "incredible": "", "best-in-class": "", "unbeatable": ""}
MAX_WORDS = 32


# ----------------------------------------------------------------------------- ledger

class Ledger:
    """Every fact a writer may use, each with a source URL (or brand-confirmed) and a quote."""

    def __init__(self) -> None:
        self.entries: list[dict] = []
        self._by: dict[tuple[str, str], dict] = {}

    def add(self, key: str, value: Any, source: str, quote: str = "", scope: str = "store", calc: str = "") -> dict:
        e = {"id": f"L{len(self.entries) + 1:03d}", "key": key, "value": value, "source": source,
             "quote": " ".join(str(quote).split())[:400], "scope": scope}
        if calc:
            e["calc"] = calc
        self.entries.append(e)
        self._by[(scope, key)] = e
        return e

    def get(self, key: str, scope: str = "store") -> dict | None:
        return self._by.get((scope, key))

    def val(self, key: str, scope: str = "store") -> Any:
        e = self.get(key, scope)
        return e["value"] if e else None

    def derive(self, key: str, value: Any, inputs: list[dict], how: str, scope: str = "store") -> dict:
        """A computed number (e.g. price per bar). Its source is its inputs; the method is recorded."""
        src = inputs[0]["source"] if inputs else ""
        q = "; ".join(f"{i['key']}={i['value']}" for i in inputs)
        return self.add(key, value, src, f"{how} ({q})", scope, calc=how)

    @classmethod
    def build(cls, profile: dict | None, facts: dict | None, catalog: list[dict] | None = None,
              origin: str = "", competitor_facts: dict | None = None) -> "Ledger":
        L = cls()
        for k, v in ((profile or {}).get("fields") or {}).items():
            if isinstance(v, dict) and v.get("source") and k not in ("voice", "claims", "words_to_avoid"):
                L.add(k, v["value"], v["source"], v.get("quote", ""), "brand")
        for k, v in ((facts or {}).get("store") or {}).items():
            if isinstance(v, dict) and v.get("source"):
                L.add(k, v["value"], v["source"], v.get("quote", ""), "store")
        for h, specs in ((facts or {}).get("products") or {}).items():
            for k, v in specs.items():
                if isinstance(v, dict) and v.get("source"):
                    L.add(k, v["value"], v["source"].split(" (")[0], v.get("quote", "") or str(v["value"]),
                          f"product:{h}")
        for c in catalog or []:
            url = f"{origin.rstrip('/')}/products/{c['handle']}"
            for v in c.get("variants", []):
                if isinstance(v.get("price"), (int, float)) and v["price"] > 0:
                    L.add(f"price:{v.get('title') or 'Default'}", v["price"], url,
                          f"{c['title']} {v.get('title')} — {v['price']} (store catalogue)", f"product:{c['handle']}")
            L.add("title", c["title"], url, c["title"], f"product:{c['handle']}")
            if c.get("tags"):
                L.add("tags", c["tags"], url, "store tags: " + ", ".join(c["tags"]), f"product:{c['handle']}")
        for comp in (competitor_facts or {}).get("competitors", []):
            for p in comp.get("products", []):
                scope = f"competitor:{comp['name']}:{p.get('title')}"
                if p.get("price"):
                    L.add("price", p["price"], p["url"], f"{p.get('title')} — {p['price']} {p.get('currency', '')}",
                          scope)
                for k, v in (p.get("specs") or {}).items():
                    if isinstance(v, dict) and v.get("source"):
                        L.add(k, v["value"], v["source"], v.get("quote", ""), scope)
        return L


def S(text: str, *entries: dict | None, kind: str = "claim") -> dict:
    """A sentence and the ledger entries it rests on. None entries are ignored (caller checked)."""
    return {"text": " ".join(text.split()), "sources": [e for e in entries if e], "kind": kind}


# ----------------------------------------------------------------------------- iteration helpers

def sentences_of(doc: list[dict]):
    """Yield (block_index, path, sentence) for every prose sentence."""
    for bi, b in enumerate(doc):
        for key in ("sentences", "items", "a"):
            for si, s in enumerate(b.get(key, []) or []):
                yield bi, (key, si), s


def plain(doc: list[dict]) -> str:
    out = []
    for b in doc:
        if b.get("text"):
            out.append(b["text"])
        if b.get("q"):
            out.append(b["q"])
        for key in ("sentences", "items", "a"):
            out += [s["text"] for s in b.get(key, []) or []]
        if b.get("type") == "table":
            out.append(" ".join(b.get("head", [])))
            out += [" ".join(str(c) for c in r) for r in b.get("rows", [])]
    return "\n".join(out)


def voice_text(doc: list[dict]) -> str:
    """What the voice score judges: the writing, not the data. Quoted label lists and data lines
    (prices, spec values) are copied facts, so they are left out."""
    out = []
    for _, _, s in sentences_of(doc):
        t = s["text"]
        if s.get("kind") == "meta" or LABEL_QUOTE.match(t):
            continue
        words = t.split()
        if words and sum(1 for w in words if re.search(r"\d", w)) / len(words) > 0.25:
            continue
        out.append(t)
    return " ".join(out) or prose(doc)


def prose(doc: list[dict]) -> str:
    return " ".join(s["text"] for _, _, s in sentences_of(doc) if s.get("kind") != "meta")


# ----------------------------------------------------------------------------- fact-checker

def _nums(text: str) -> set[str]:
    return {n.replace(",", "") for n in NUM.findall(text)}


def _norm_num(n: str) -> str:
    try:
        f = float(n)
        return str(int(f)) if f == int(f) else f"{f:.2f}".rstrip("0").rstrip(".")
    except ValueError:
        return n


def fact_check(doc: list[dict], pack: dict, competitors: list[str] | None = None,
               allow_numbers: set[str] | None = None) -> list[dict]:
    rules, discl = claim_checker.rules_of(pack)
    issues = []
    comp_rx = [re.compile(r"\b" + re.escape(c) + r"\b", re.I) for c in (competitors or []) if c]
    allow = {_norm_num(n) for n in (allow_numbers or set())}
    for bi, path, s in sentences_of(doc):
        t = s["text"]
        srcs = s.get("sources", [])
        where = {"block": bi, "path": list(path), "text": t[:200]}
        for e in srcs:
            src = str(e.get("source", ""))
            if not (src.startswith("http://") or src.startswith("https://") or src == "brand-confirmed"):
                issues.append({**where, "severity": "error", "check": "source-url",
                               "why": f"source {src!r} is not an absolute URL", "fix": "drop"})
        if s.get("kind") == "disclaimer":
            continue  # the regulator's own wording (e.g. DSHEA "...cure, or prevent any disease") is required
        for r in rules:
            if r.get("severity") == "prohibited" and r["_rx"].search(t):
                issues.append({**where, "severity": "error", "check": f"compliance:{r['id']}", "why": r.get("why", ""),
                               "fix": "drop"})
        if s.get("kind") == "meta":
            continue
        have = set()
        for e in srcs:
            have |= {_norm_num(n) for n in _nums(f"{e.get('value')} {e.get('quote', '')}")}
        missing = [n for n in (_norm_num(x) for x in _nums(t)) if n not in have and n not in allow]
        if missing:
            issues.append({**where, "severity": "error", "check": "number-unsourced",
                           "why": f"number(s) {missing} not found in the cited source(s)", "fix": "drop"})
        needs = bool(CLAIM.search(t))
        if needs and not srcs:
            issues.append({**where, "severity": "error", "check": "claim-unsourced",
                           "why": "factual claim without a source", "fix": "drop"})
        # a regulated claim needs substantiation: the brand's own copy citing itself is not enough
        indep = [e for e in srcs if e.get("key") != "store_copy"]
        for r in rules:
            if r.get("severity") == "needs_source" and r["_rx"].search(t) and not indep:
                issues.append({**where, "severity": "error", "check": f"needs-source:{r['id']}",
                               "why": r.get("why", "") + " (store copy cannot substantiate itself)", "fix": "drop"})
                break
        for rx in comp_rx:
            if rx.search(t):
                if DISPARAGE.search(t):
                    issues.append({**where, "severity": "error", "check": "disparagement",
                                   "why": "competitor named next to a disparaging word", "fix": "drop"})
                if not srcs:
                    issues.append({**where, "severity": "error", "check": "competitor-unsourced",
                                   "why": "competitor statement without a source", "fix": "drop"})
    text = plain(doc)
    for d in discl:
        if d["_rx"].search(prose(doc)) and not claim_checker.disclaimer_present(text, d):
            issues.append({"block": None, "path": None, "text": d["text"][:80], "severity": "error",
                           "check": f"disclaimer:{d['id']}", "why": "required disclaimer missing",
                           "fix": "add-disclaimer", "disclaimer": d["text"]})
    for b in doc:
        if b.get("type") == "table":
            if b.get("rows") and not b.get("sources"):
                issues.append({"block": doc.index(b), "path": None, "text": " | ".join(b.get("head", [])),
                               "severity": "error", "check": "table-unsourced", "why": "table without sources",
                               "fix": "drop-block"})
    return issues


# ----------------------------------------------------------------------------- editor

# a quoted label list (ingredients, allergens, materials) is copied whole, never split or shortened
LABEL_QUOTE = re.compile(r"^(?:ingredients|full ingredients|inci|contains|may contain|allergens|materials|"
                         r"composition|guaranteed analysis|supplement facts)\s*:", re.I)


def edit_review(doc: list[dict], profile: dict | None, min_voice: int = 60, voice_ignore: tuple = ()) -> dict:
    fields = (profile or {}).get("fields", {})
    issues = []
    for bi, path, s in sentences_of(doc):
        t = s["text"]
        low = t.lower()
        for h in HYPE_FIX:
            if re.search(r"(?<!\w)" + re.escape(h) + r"(?!\w)", low):
                issues.append({"block": bi, "path": list(path), "check": "hype", "term": h, "fix": "dehype",
                               "text": t[:120]})
        if len(brand_intel._words(t)) > MAX_WORDS and s.get("kind") != "meta" and not LABEL_QUOTE.match(t):
            issues.append({"block": bi, "path": list(path), "check": "long-sentence", "fix": "split", "text": t[:120]})
    # answer-first: the first prose block after each H2 opens with a short direct answer
    for i, b in enumerate(doc):
        if b.get("type") == "h2":
            nxt = next((x for x in doc[i + 1:i + 3] if x.get("type") in ("p", "ul", "table", "faq", "h2")), None)
            if nxt is None or nxt.get("type") == "h2":
                issues.append({"block": i, "path": None, "check": "empty-section", "fix": "drop-heading",
                               "text": b.get("text", "")})
            elif nxt.get("type") == "p" and nxt.get("sentences"):
                if len(brand_intel._words(nxt["sentences"][0]["text"])) > 40 and \
                        not LABEL_QUOTE.match(nxt["sentences"][0]["text"]):
                    issues.append({"block": doc.index(nxt), "path": ["sentences", 0], "check": "answer-first",
                                   "fix": "split", "text": nxt["sentences"][0]["text"][:120]})
    seen = {}
    for bi, path, s in sentences_of(doc):
        k = s["text"].lower()
        if k in seen and s.get("kind") != "meta":
            issues.append({"block": bi, "path": list(path), "check": "duplicate", "fix": "drop", "text": s["text"][:80]})
        seen[k] = 1
    vt = voice_text(doc)
    if not isinstance(fields.get("voice"), dict):
        vs = {"score": None}
    elif len(vt.split()) < 40:   # a page that is mostly tables and label data has too little prose to judge
        vs = {"score": None, "reason": f"only {len(vt.split())} words of prose: voice not judged"}
    else:
        vs = brand_intel.voice_score(vt, fields, voice_ignore)
    return {"issues": issues, "voice": vs, "voice_ok": vs.get("score") is None or vs["score"] >= min_voice,
            "min_voice": min_voice}


# ----------------------------------------------------------------------------- fixes

def _get(doc, bi, path):
    key, si = path
    return doc[bi][key][si]


def _split(text: str) -> list[str]:
    for sep in ("; ", ", and ", ", but ", " — ", ", which "):
        if sep in text:
            a, b = text.split(sep, 1)
            a = a.rstrip(" ,;") + "."
            b = b.strip()
            b = (b[0].upper() + b[1:]) if b else b
            if len(brand_intel._words(a)) >= 4 and len(brand_intel._words(b)) >= 4:
                return [a, b if b.endswith((".", "!", "?")) else b + "."]
    return [text]


def apply_fixes(doc: list[dict], fc: list[dict], ed: dict) -> tuple[list[dict], list[str]]:
    log = []
    drop: set[tuple] = set()
    drop_blocks: set[int] = set()
    for i in fc:
        if i.get("fix") == "drop" and i.get("path"):
            drop.add((i["block"], tuple(i["path"])))
        elif i.get("fix") == "drop-block" and i.get("block") is not None:
            drop_blocks.add(i["block"])
    for i in ed["issues"]:
        if i["fix"] == "drop" and i.get("path"):
            drop.add((i["block"], tuple(i["path"])))
        elif i["fix"] == "dehype" and (i["block"], tuple(i["path"])) not in drop:
            s = _get(doc, i["block"], i["path"])
            rep = HYPE_FIX[i["term"]]
            s["text"] = re.sub(r"\s{2,}", " ", re.sub(r"(?<!\w)" + re.escape(i["term"]) + r"(?!\w)", rep, s["text"],
                                                       flags=re.I)).strip()
            log.append(f"removed hype '{i['term']}'")
        elif i["fix"] == "split" and (i["block"], tuple(i["path"])) not in drop:
            key, si = i["path"]
            s = doc[i["block"]][key][si]
            parts = _split(s["text"])
            if len(parts) > 1:
                s["text"] = parts[0]
                s["_split"] = parts[1:]
                log.append(f"split long sentence: {parts[0][:50]}")
        elif i["fix"] == "drop-heading":
            drop_blocks.add(i["block"])
    for bi, path in sorted(drop, key=lambda x: (x[0], x[1][1]), reverse=True):
        key, si = path
        if bi in drop_blocks:
            continue
        removed = doc[bi][key].pop(si)
        log.append(f"dropped unsupported sentence: {removed['text'][:70]}")
    for b in doc:  # materialise splits
        for key in ("sentences", "items", "a"):
            if b.get(key):
                new = []
                for s in b[key]:
                    extra = s.pop("_split", [])
                    new.append(s)
                    new += [{**s, "text": e} for e in extra]
                b[key] = new
    if drop_blocks:
        log += [f"dropped block {doc[i].get('type')} {doc[i].get('text', '')[:40]}" for i in sorted(drop_blocks)]
        doc = [b for i, b in enumerate(doc) if i not in drop_blocks]
    for i in fc:
        if i.get("fix") == "add-disclaimer":
            doc.append({"type": "note", "sentences": [S(i["disclaimer"], kind="disclaimer")]})
            log.append(f"added disclaimer {i['check']}")
    # prune blocks emptied by drops, then headings left with nothing under them
    doc = [b for b in doc if not (b.get("type") in ("p", "ul", "note") and not (b.get("sentences") or b.get("items")))
           and not (b.get("type") == "faq" and not b.get("a"))]
    return doc, log


def refine(draft: Callable[[], list[dict]], pack: dict, profile: dict | None, competitors: list[str] | None = None,
           required: list[str] | None = None, min_voice: int = 60, rounds: int = 3,
           allow_numbers: set[str] | None = None, voice_ignore: tuple = ()) -> dict:
    """Evaluator-optimiser loop: draft, fact-check + edit, fix, re-check (max ``rounds``)."""
    doc = draft()
    history = []
    status = "held"
    reasons: list[str] = []
    for rnd in range(1, rounds + 1):
        fc = fact_check(doc, pack, competitors, allow_numbers)
        ed = edit_review(doc, profile, min_voice, voice_ignore)
        errs = [i for i in fc if i["severity"] == "error"]
        history.append({"round": rnd, "fact_errors": len(errs), "editor_issues": len(ed["issues"]),
                        "voice": ed["voice"].get("score")})
        if not errs and not ed["issues"]:
            break
        if rnd == rounds:
            break
        doc, log = apply_fixes(doc, fc, ed)
        history[-1]["fixes"] = log
    fc = fact_check(doc, pack, competitors, allow_numbers)
    ed = edit_review(doc, profile, min_voice, voice_ignore)
    errs = [i for i in fc if i["severity"] == "error"]
    heads = {b.get("text", "").lower() for b in doc if b.get("type") in ("h1", "h2")}
    miss = [r for r in (required or []) if not any(r.lower() in h for h in heads)]
    if errs:
        reasons.append(f"{len(errs)} fact-check error(s) after {rounds} rounds")
    if not ed["voice_ok"]:
        reasons.append(f"voice score {ed['voice'].get('score')} < {min_voice}")
    if miss:
        reasons.append(f"required section(s) missing (no sourced material): {miss}")
    if ed["issues"]:
        reasons.append(f"{len(ed['issues'])} editor issue(s) left: " + "; ".join(
            f"{i['check']}" + (f" ({(i.get('term') or i.get('text') or '')[:60]})" if i.get('term') or i.get('text') else "")
            for i in ed["issues"][:3]))
    status = "ready" if not reasons else "held"
    n = sum(1 for _ in sentences_of(doc))
    srcd = sum(1 for _, _, s in sentences_of(doc) if s.get("sources") or s.get("kind") in ("meta", "connective"))
    return {"doc": doc, "status": status, "reasons": reasons, "rounds": history, "fact_check": fc,
            "editor": {"issues": ed["issues"], "voice": ed["voice"]},
            "claims": {"sentences": n, "sourced_or_meta": srcd,
                       "claim_sentences": sum(1 for _, _, s in sentences_of(doc) if s.get("kind") == "claim"),
                       "claims_sourced": sum(1 for _, _, s in sentences_of(doc) if s.get("kind") == "claim"
                                             and s.get("sources"))}}


# ----------------------------------------------------------------------------- rendering

def _cite(s: dict, refs: dict[str, int], cite: bool) -> str:
    t = html.escape(s["text"])
    if not cite or not s.get("sources"):
        return t
    nums = []
    for e in s["sources"]:
        if e["source"] == "brand-confirmed":
            continue
        refs.setdefault(e["source"], len(refs) + 1)
        nums.append(refs[e["source"]])
    nums = sorted(set(nums))
    if not nums:
        return t
    return t + "".join(f'<sup><a href="#src-{n}">[{n}]</a></sup>' for n in nums)


def render_html(doc: list[dict], cite: bool = True, sources_heading: str = "Sources") -> str:
    refs: dict[str, int] = {}
    out = []
    for b in doc:
        t = b.get("type")
        if t in ("h1", "h2", "h3"):
            out.append(f"<{t}>{html.escape(b['text'])}</{t}>")
        elif t in ("p", "note"):
            cls = ' class="note"' if t == "note" else ""
            out.append(f"<p{cls}>" + " ".join(_cite(s, refs, cite) for s in b["sentences"]) + "</p>")
        elif t == "ul":
            out.append("<ul>" + "".join(f"<li>{_cite(s, refs, cite)}</li>" for s in b["items"]) + "</ul>")
        elif t == "table":
            for e in b.get("sources", []):
                refs.setdefault(e["source"], len(refs) + 1)
            head = "".join(f"<th>{html.escape(str(h))}</th>" for h in b["head"])
            rows = "".join("<tr>" + "".join(f"<td>{html.escape(str(c))}</td>" for c in r) + "</tr>" for r in b["rows"])
            cap = f"<caption>{html.escape(b['caption'])}</caption>" if b.get("caption") else ""
            out.append(f"<table>{cap}<thead><tr>{head}</tr></thead><tbody>{rows}</tbody></table>")
        elif t == "faq":
            out.append(f"<h3>{html.escape(b['q'])}</h3><p>" + " ".join(_cite(s, refs, cite) for s in b["a"]) + "</p>")
        elif t == "links":
            out.append("<ul class=\"related\">" + "".join(
                f'<li><a href="{html.escape(u)}">{html.escape(x)}</a></li>' for x, u in b["items_links"]) + "</ul>")
    if cite and refs:
        out.append(f"<h2>{html.escape(sources_heading)}</h2><ol class=\"sources\">" + "".join(
            f'<li id="src-{n}"><a href="{html.escape(u)}">{html.escape(u)}</a></li>'
            for u, n in sorted(refs.items(), key=lambda kv: kv[1])) + "</ol>")
    return "\n".join(out)


def provenance(doc: list[dict]) -> list[dict]:
    """Sentence -> sources ledger written next to every asset (what the fact-checker accepted)."""
    out = []
    for bi, path, s in sentences_of(doc):
        out.append({"text": s["text"], "kind": s.get("kind", "claim"),
                    "sources": [{"id": e.get("id"), "key": e.get("key"), "source": e.get("source"),
                                 "quote": e.get("quote", "")[:200], **({"calc": e["calc"]} if e.get("calc") else {})}
                                for e in s.get("sources", [])]})
    for b in doc:
        if b.get("type") == "table":
            out.append({"text": "table: " + " | ".join(b["head"]), "kind": "table",
                        "sources": [{"id": e.get("id"), "key": e.get("key"), "source": e.get("source")}
                                    for e in b.get("sources", [])]})
    return out


def write_asset(out_dir: Path, slug: str, res: dict, meta: dict, page_html: str) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / f"{slug}.html").write_text(page_html, encoding="utf-8")
    rec = {**meta, "status": res["status"], "reasons": res["reasons"], "rounds": res["rounds"],
           "voice": res["editor"]["voice"].get("score"), "claims": res["claims"],
           "provenance": provenance(res["doc"])}
    (out_dir / f"{slug}.json").write_text(json.dumps(rec, indent=2, ensure_ascii=False), encoding="utf-8")
    return rec


def main() -> int:
    argparse.ArgumentParser(description=__doc__.split("\n")[0]).parse_args()
    print("writer_core is a library: see catalog_writer.py, content_writer.py, pr_writer.py")
    return 0


if __name__ == "__main__":
    sys.exit(main())
