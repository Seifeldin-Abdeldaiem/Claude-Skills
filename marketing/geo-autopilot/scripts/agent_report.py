#!/usr/bin/env python3
"""agent_report.py - the mystery shopper page: did AI manage to buy, where it stopped, what to fix first.

    agent_report.py RUN_DIR [--out FILE]

One self-contained, agency-branded page built from measurement/mystery_shopper.json and fact_sheet.json. It says
plainly which results come from an AI shopper and which from the rules-based checklist, and shows the store's own
sentences next to every finding. Exit codes: 0 written · 2 nothing to report.
"""
from __future__ import annotations

import argparse
import html
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import agency  # noqa: E402
import agency_site  # noqa: E402

CSS = """
main{max-width:860px;margin:0 auto;padding:56px 20px 80px}main h1{font-size:clamp(32px,5.4vw,52px);max-width:20ch}
main h1{overflow-wrap:anywhere}@media(max-width:480px){main h1{font-size:29px}}main section{padding:34px 0 0}main h2{font-size:clamp(23px,3.2vw,30px)}
.trip{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:20px 22px;margin:12px 0}
.trip h3{margin:0 0 12px;font-size:17px;font-weight:600;line-height:1.4;letter-spacing:0}
.st{display:grid;grid-template-columns:22px minmax(0,1fr);gap:10px;padding:9px 0;border-top:1px solid var(--line);font-size:15px}
.st b{font-weight:600}.st span{color:var(--soft)}.st i{font-style:normal;font-weight:700}.ok i{color:light-dark(#1e7a3c,#5fd38a)}.no i{color:light-dark(#b3261e,#ff8a80)}
blockquote{margin:10px 0 0;padding:0 0 0 14px;border-left:3px solid var(--line);font-size:15px;color:var(--soft);overflow-wrap:anywhere}
blockquote a{color:var(--ink)}.fine{font-size:14px;color:var(--soft);max-width:62ch}
"""


def rj(p: Path):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def fixes(sheet: dict, shopper: dict) -> list[dict]:
    """What to fix, most damaging first: conflicts, then unanswered questions, then product data."""
    out = [{"title": f"Settle one answer: {t['label'].lower()}", "why": "Your own pages give different answers, so an AI "
            "shopper can't rely on any of them, and neither can a customer.",
            "proof": [{"text": i["quote"], "where": i["page"], "url": i["url"]} for i in t["says"][:3]]}
           for t in sheet.get("topics", []) if t["status"] == "conflict"]
    missing = {}
    for m in (shopper.get("walk") or {}).get("missions", []):
        for s in m["steps"]:
            if not s["ok"] and "not stated" in s["why"]:
                missing[s["step"]] = 1
    out += [{"title": f"Say it plainly: {k.lower()}", "why": "We couldn't find this stated on the pages we read.", "proof": []}
            for k in missing]
    p = sheet.get("product_data") or {}
    if p.get("no_description"):
        out.append({"title": f"Describe {p['no_description']:,} of your {p['products']:,} products in the store's data",
                    "why": "Shopping tools read the product feed, not the page design. These products arrive with a name "
                           "and a price and little or nothing else.", "proof": []})
    if p.get("zero_rating_pages"):
        out.append({"title": "Stop publishing a rating of zero", "why": "Product data on these pages tells machines the "
                    "product is rated 0. Leave the rating out until there are reviews.",
                    "proof": [{"text": "ratingValue 0", "where": u, "url": u} for u in p["zero_rating_pages"][:2]]})
    if p.get("error_text_pages"):
        out.append({"title": "Remove error text from the page code", "why": "Shoppers may not see it, but software reading "
                    "the page does.", "proof": [{"text": "error text in the page", "where": u, "url": u} for u in p["error_text_pages"][:2]]})
    return out


def quote(q: dict) -> str:
    e = html.escape
    url = q.get("url") or ""
    where = f'<a href="{e(url)}">{e(q["where"])}</a>' if url.startswith(("https://", "http://")) else e(q["where"])
    return f'<blockquote>“{e(q["text"])}”<br>{where}</blockquote>'


def build(rd: Path) -> str:
    e = html.escape
    rd = Path(rd)
    shopper, sheet = rj(rd / "measurement" / "mystery_shopper.json") or {}, rj(rd / "measurement" / "fact_sheet.json") or {}
    walk, shop = shopper.get("walk"), shopper.get("shop")
    if not walk and not shop:
        raise ValueError("no mystery shopper results in this run: run mystery_shopper.py walk or shop first")
    ag = agency.load()
    b = agency.brand(ag)
    crawl = rj(rd / "crawl.json") or {}
    name = (rj(rd / "brand_profile.json") or {}).get("brand") or (crawl.get("host") or "").removeprefix("www.")
    parts = []
    if shop and shop["finished"]:
        n, of = shop["bought_from_us"], shop["finished"]
        head = f"We sent an AI to buy from {name}. It bought from you {n} time{'' if n == 1 else 's'} out of {of}."
        lede = (f"It bought from another store {shop['bought_elsewhere']} time(s), left without buying {shop['left']}, and "
                f"picked an item that did not meet the brief {shop['wrong_item']}. It never pays: every trip ends at the basket.")
        rows = "".join(f'<div class="trip"><h3>{e(r["reason"])}</h3>{quote({"text": r["quote"], "where": shop["us"] + r["path"], "url": "https://" + shop["us"] + r["path"]})}</div>'
                       for r in shop["against_us"][:6])
        if rows:
            parts.append(f'<section><h2>What put it off</h2><p class="sub">The AI\'s own reasons. We keep one only when its quote '
                         f'is really on a page it opened.</p>{rows}</section>')
    elif shop:
        head, lede = f"The AI shopping trips to {name} did not finish.", "There is no result to report from them yet."
    else:
        n, of = walk["clear"], walk["of"]
        head = (f"Could an AI buy from {name} without guessing? " + ("Yes, on every shopping trip we checked." if n == of else
                f"On {n} of {of} shopping trips."))
        lede = ("Before an AI assistant buys for someone, it has to find the product and know the price, stock, delivery, "
                "returns and warranty. We checked your store for each of them.")
    fx = fixes(sheet, shopper)
    if fx:
        parts.append('<section><h2>Fix these first</h2><p class="sub">Each one also helps the people already shopping with you.</p>'
                     + "".join(f'<div class="trip"><h3>{i}. {e(f["title"])}</h3><span class="fine">{e(f["why"])}</span>'
                               + "".join(quote(q) for q in f["proof"]) + "</div>" for i, f in enumerate(fx[:9], 1)) + "</section>")
    if walk:
        rows = "".join(f'<div class="trip"><h3>{e(m["brief"])}</h3>' + "".join(
            f'<div class="st {"ok" if s["ok"] else "no"}"><i aria-label="{"clear" if s["ok"] else "stuck"}">{"✓" if s["ok"] else "✕"}</i>'
            f'<div><b>{e(s["step"])}</b><br><span>{e(s["why"])}</span></div></div>' for s in m["steps"]) + "</div>"
            for m in walk["missions"])
        parts.append(f'<section><h2>The shopping trips</h2><p class="sub">Checked by rules, step by step.</p>{rows}</section>')
    how = "Checklist results come from fixed rules reading your public pages, not from an AI. " if walk else ""
    how += (f"AI trips were made by {shop['model']}, {shop['started']} trips across {len(shop['stores'])} stores, without telling it who "
            f"hired us. {shop['claims_dropped']} reason(s) were thrown out because the quote was not on the page. A few trips are a "
            "small sample; other assistants may shop differently." if shop else
            "No AI assistant has shopped the store yet, so this page does not say what one would choose.")
    date = (crawl.get("crawled_at") or "")[:10]
    logo = f'<img src="{e(b["logo"])}" alt="">' if b.get("logo") else "<i></i>"
    css = (agency_site.CSS + CSS).replace("__A__", b["accent"]).replace("__AD__", b["accent_dark"]).replace(
        "__ON__", b["on_accent"]).replace("__OND__", b["on_accent_dark"])
    return (f'<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, '
            f'initial-scale=1"><title>AI mystery shopper: {e(name)}</title><style>{css}</style></head><body><nav><div class="wrap">'
            f'<span class="brand">{logo}{e(ag["name"])}</span></div></nav><main><h1>{e(head)}</h1><p class="lede">{e(lede)}</p>'
            + "".join(parts) + f'<section><h2>How we checked</h2><p class="fine">{e(how)}</p><p class="fine">Pages read {e(date)}. '
            f'Nothing was ordered and no checkout page was opened.</p></section></main></body></html>\n')


def write(rd: Path, out: Path | None = None) -> Path:
    out = out or Path(rd) / "mystery-shopper.html"
    out.write_text(build(rd), encoding="utf-8")
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir")
    ap.add_argument("--out")
    a = ap.parse_args(argv)
    try:
        print(f"written: {write(Path(a.run_dir), Path(a.out) if a.out else None)}")
    except (ValueError, OSError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
