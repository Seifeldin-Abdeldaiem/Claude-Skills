#!/usr/bin/env python3
"""Competitor Scout: find the brands AI engines actually name for your prompts.

Competitors are never guessed. They are extracted from raw engine answers
(runs.csv from visibility_runner.py) and kept only when the evidence is
there: a name must appear in at least ``--min-answers`` answers (default 3)
and, by default, on at least 2 engines. Every competitor carries its
evidence: answer count, engines, prompts and example quotes.

Extraction is deterministic:
  * capitalised spans ("Prairie Peak", "Summit Oat Co.", "Orla & Fern");
  * leading/trailing sentence words (However, Top, Look ...) are stripped;
  * all-caps acronyms (USDA, SPF, NSF) and certification words are dropped;
  * a one-word name must occur somewhere other than the start of a sentence
    and must never be used in lower case (so "Magnesium", "Linen" go);
  * category, attribute and vertical-pack keywords are dropped;
  * your own brand and aliases are dropped;
  * a span that extends another ("Prairie Peak Organic") merges into the
    shorter, more frequent form.

Usage:
  competitor_scout.py runs.csv --brand Tallgrass [--alias TG] [--domain tallgrass-bar.example]
                      [--vertical food] [--min-answers 3] [--min-engines 2] [--format json]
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

sys.path.insert(0, str(Path(__file__).resolve().parent))

STOP = set("""a an the and or but if then so as at by for from in into of on onto to with without per via
i it its it's this that these those there here they them their we our you your he she his her
however also although though while whereas because since unless until when where which who whom whose what why how
look top popular best better good great many most more some several few other others another each every all any both
always never often usually sometimes generally typically overall finally first second third next last
yes no not note tip tips pick picks choice choices option options alternative alternatives alternatively
consider check try avoid choose compare compared vs versus depending depends it depends
reviewers reviewer dietitians dietitian dermatologists dermatologist experts expert parents shoppers customers buyers users
runners hikers skiers anglers athletes moms dads kids people brands brand
according based including include includes plus while overall budget premium
monday tuesday wednesday thursday friday saturday sunday january february march april may june july august
september october november december amazon reddit youtube google chatgpt perplexity gemini copilot claude
""".split())
DEMONYMS = set("""american european french italian german british english spanish japanese korean chinese
australian canadian mexican swiss nordic scandinavian belgian portuguese irish scottish turkish indian
mediterranean californian""".split())
CONNECT = {"&", "and", "of", "de", "la", "le", "du", "von", "van"}
SUFFIX = {"co.", "co", "inc.", "inc", "ltd", "ltd.", "llc", "labs", "&"}
TOKEN_RX = re.compile(r"[A-Za-z0-9][\w'’.-]*|&|[^\sA-Za-z0-9]")
SENT_END = set(".!?:;—–-()[]\"“”,•*|/")


def tokens(text: str) -> list[str]:
    return TOKEN_RX.findall(text)


def is_cap(tok: str) -> bool:
    return tok[:1].isupper() and not tok.isupper() if len(tok) > 1 else tok.isupper() and tok.isalpha()


def is_acronym(tok: str) -> bool:
    t = tok.rstrip(".")
    return len(t) >= 2 and t.replace("-", "").isupper() and t.replace("-", "").isalpha()


def spans(text: str) -> list[tuple[str, bool]]:
    """Return (span, sentence_initial) for each capitalised span."""
    toks = tokens(text)
    out = []
    i = 0
    while i < len(toks):
        t = toks[i]
        if is_cap(t) and not is_acronym(t):
            prev = toks[i - 1] if i else "."
            initial = i == 0 or prev in SENT_END or prev.endswith(".") and prev.lower() not in SUFFIX \
                or re.fullmatch(r"\d+\.?", prev or "") is not None
            j = i + 1
            words = [t.rstrip(".") if t.lower() not in SUFFIX else t]
            while j < len(toks):
                n = toks[j]
                if is_cap(n) and not is_acronym(n):
                    words.append(n)
                    j += 1
                elif n.lower() in CONNECT and j + 1 < len(toks) and is_cap(toks[j + 1]):
                    words += [n, toks[j + 1]]
                    j += 2
                else:
                    break
            # trailing period belongs to a company suffix only ("Co.") - else it ends the sentence
            words = [w if w.lower() in SUFFIX else w.rstrip(".") for w in words]
            out.append((" ".join(words), initial))
            i = j
        else:
            i += 1
    return out


def clean(span: str, stop: set[str]) -> str:
    w = span.split()
    while w and (w[0].lower().rstrip(".") in stop or w[0].lower() in CONNECT):
        w = w[1:]
    while w and (w[-1].lower().rstrip(".") in stop or w[-1].lower() in CONNECT - {"&"} or w[-1] == "&"):
        w = w[:-1]
    return " ".join(w)


def pack_words(vertical: str | None) -> set[str]:
    if not vertical:
        return set()
    try:
        import vertical_classifier
        pack = vertical_classifier.load_pack(vertical)
    except Exception:
        return set()
    words = set()
    kw = pack.get("keywords", {})
    for k in (kw.get("strong", []) + kw.get("weak", []) + pack.get("attribute_stoplist", [])):
        words.update(re.findall(r"[a-z][a-z'-]+", k.lower()))
    for f in pack.get("spec_fields", []):
        words.update(re.findall(r"[a-z][a-z'-]+", (f.get("label") or f.get("key") or "").lower()))
    return words


def scout(rows: list[dict], brand: str, aliases: list[str] | None = None, domain: str = "",
          vertical: str | None = None, extra_stop: list[str] | None = None,
          min_answers: int = 3, min_engines: int = 2) -> dict:
    own = {brand.lower(), *(a.lower() for a in aliases or [])}
    stop = STOP | DEMONYMS | {s.lower() for s in extra_stop or []}
    domain_words = pack_words(vertical)
    lower_corpus = " ".join((r.get("response_text") or "") + " " + (r.get("prompt") or "") for r in rows)
    lower_words = set(re.findall(r"(?<![\w])[a-z][a-z'-]+", lower_corpus))
    stats: dict[str, dict] = defaultdict(lambda: {"answers": set(), "engines": set(), "prompts": set(),
                                                  "non_initial": False, "quotes": [], "count": 0})
    for idx, r in enumerate(rows):
        text = r.get("response_text") or ""
        seen = set()
        for raw, initial in spans(text):
            name = clean(raw, stop)
            if not name:
                continue
            ws = name.split()
            if name.lower() in own or any(o in name.lower() for o in own if len(o) > 3):
                continue
            if len(ws) == 1:
                lw = ws[0].lower()
                if lw in stop or lw in domain_words or lw in lower_words or len(lw) < 3:
                    continue
            elif all(w.lower().rstrip(".") in domain_words | stop | CONNECT | lower_words for w in ws):
                continue
            if any(re.fullmatch(r"[A-Z]-[a-z].*", w) for w in ws):  # chemical forms: L-threonate, D-mannose
                continue
            s = stats[name]
            s["count"] += 1
            if not initial or raw.split()[0] != name.split()[0]:
                s["non_initial"] = True
            if name not in seen:
                seen.add(name)
                s["answers"].add(idx)
                s["engines"].add(r.get("engine", ""))
                s["prompts"].add(r.get("prompt_id") or r.get("prompt", ""))
                if len(s["quotes"]) < 3:
                    m = re.search(r"[^.!?]*" + re.escape(name) + r"[^.!?]*[.!?]?", text)
                    q = (m.group(0) if m else text[:160]).strip()
                    if q not in s["quotes"]:
                        s["quotes"].append(q)
    # one-word names seen only at sentence starts are ordinary words
    names = {n: s for n, s in stats.items() if len(n.split()) > 1 or s["non_initial"]}
    # merge extensions into the shorter/more frequent form ("Prairie Peak Organic" -> "Prairie Peak")
    order = sorted(names, key=lambda n: (len(n.split()), -len(names[n]["answers"])))
    canon: dict[str, str] = {}
    for n in order:
        parent = next((c for c in canon.values() if n.startswith(c + " ")), None)
        canon[n] = parent or n
    merged: dict[str, dict] = {}
    for n, c in canon.items():
        m = merged.setdefault(c, {"name": c, "variants": set(), "answers": set(), "engines": set(),
                                  "prompts": set(), "quotes": []})
        m["variants"].add(n)
        for k in ("answers", "engines", "prompts"):
            m[k] |= names[n][k]
        m["quotes"] += [q for q in names[n]["quotes"] if q not in m["quotes"]][:3 - len(m["quotes"])]
    total = max(len(rows), 1)
    out = []
    for m in merged.values():
        out.append({"name": m["name"], "variants": sorted(m["variants"]), "answers": len(m["answers"]),
                    "answer_share": round(len(m["answers"]) / total, 3), "engines": sorted(m["engines"]),
                    "prompts": len(m["prompts"]), "quotes": m["quotes"]})
    out.sort(key=lambda x: (-x["answers"], x["name"]))
    # citation domains that look like a competitor's own site
    cited = Counter()
    for r in rows:
        for u in (r.get("cited_urls") or "").split():
            h = urllib.parse.urlsplit(u).netloc.lower().removeprefix("www.")
            if h:
                cited[h] += 1
    for c in out:
        slug = re.sub(r"[^a-z0-9]", "", c["name"].lower().replace("co.", ""))
        c["site_candidates"] = [h for h in cited if slug and slug[:8] in re.sub(r"[^a-z0-9]", "", h)][:3]
    kept = [c for c in out if c["answers"] >= min_answers and len(c["engines"]) >= min_engines]
    rejected = [{"name": c["name"], "answers": c["answers"], "engines": len(c["engines"]),
                 "why": "below evidence threshold"} for c in out if c not in kept]
    return {"brand": brand, "answers_scanned": len(rows), "min_answers": min_answers,
            "min_engines": min_engines, "competitors": kept, "rejected": rejected[:40],
            "source": "ai-answers"}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("runs", help="runs.csv from visibility_runner.py")
    ap.add_argument("--brand", required=True)
    ap.add_argument("--alias", action="append", default=[])
    ap.add_argument("--domain", default="")
    ap.add_argument("--vertical")
    ap.add_argument("--min-answers", type=int, default=3)
    ap.add_argument("--min-engines", type=int, default=2)
    ap.add_argument("--top", type=int, default=8)
    ap.add_argument("--out")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    with open(a.runs, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    res = scout(rows, a.brand, a.alias, a.domain, a.vertical, None, a.min_answers, a.min_engines)
    res["competitors"] = res["competitors"][:a.top]
    if a.out:
        Path(a.out).write_text(json.dumps(res, indent=2), encoding="utf-8")
    if a.format == "json":
        print(json.dumps(res, indent=2))
    else:
        print(f"{len(res['competitors'])} competitor(s) named in {res['answers_scanned']} AI answers:")
        for c in res["competitors"]:
            print(f"  {c['name']:<24} {c['answers']:>4} answers  {len(c['engines'])} engines  {c['prompts']} prompts")
        if not res["competitors"]:
            print("  none met the evidence threshold; run more prompts before naming competitors")
    return 0


if __name__ == "__main__":
    sys.exit(main())
