#!/usr/bin/env python3
"""Step 5: a short report in the store's own colours. Page 1 is the 30-second aha, nothing else.

  build_report.py DIR --agency "Name"            findings only (the fix is what the call is for)
  build_report.py DIR --agency "Name" --with-fixes --pdf

Colours come from DIR/theme.json if present, else from the crawl's guess. Text is kept readable whatever
the brand colours are. The store's logo is never used: the report must not look like their own document.
"""
from __future__ import annotations

import argparse
import base64
import colorsys
import html
import os
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from probe import lum  # noqa: E402
from store_io import rj  # noqa: E402

E = html.escape
MAX_SECTIONS = 5                               # three pages; the rest go in one "also found" line


def ratio(a: str, b: str) -> float:
    x, y = sorted((lum(a), lum(b)), reverse=True)
    return (x + .05) / (y + .05)


def readable(fg: str, bg: str, need: float = 4.5) -> str:
    """fg if it can be read on bg, else fg moved step by step towards black or white until it can."""
    to = 0 if lum(bg) > .18 else 255
    c = [int(fg[i:i + 2], 16) for i in (1, 3, 5)]
    for _ in range(24):
        h = "#" + "".join(f"{x:02x}" for x in c)
        if ratio(h, bg) >= need:
            return h
        c = [round(x + (to - x) * .15) for x in c]
    return "#000000" if to == 0 else "#ffffff"


def theme_of(d: Path, ev: dict) -> dict:
    t = {**ev["style"]["guess"], "font": (ev["style"]["fonts"] or [["Inter"]])[0][0], "size": 10.5, **(rj(d / "theme.json") or {})}
    if ratio(t["dark"], "#ffffff") < 4.5:
        t["dark"] = "#1a1a1a"
    if lum(t["paper"]) < .75:
        t["paper"] = "#ffffff"
    t["ink"] = readable(t["dark"], t["paper"], 9)
    hue = colorsys.rgb_to_hsv(*[int(t["strong"][i:i + 2], 16) / 255 for i in (1, 3, 5)])[0]
    if .2 < hue < .48:
        t["strong"] = "#a5401f"                # a green "what's wrong" reads as "all good"
    t["strong_text"] = readable(t["strong"], min(t["paper"], t["soft"], key=lum))
    t["on_strong"], t["on_dark"] = readable("#ffffff", t["strong"]), readable(t["paper"], t["dark"])
    t["on_accent"], t["on_soft"] = readable(t["dark"], t["accent"]), readable(t["dark"], t["soft"], 7)
    return t


CSS = """@page{size:Letter;margin:0}*{box-sizing:border-box}html{background:%(paper)s;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0 auto;max-width:8.5in;background:%(paper)s;color:%(ink)s;font:%(size)spt/1.45 "%(font)s",Inter,system-ui,sans-serif}
.first{min-height:10.9in;break-after:page;padding:0 .7in .4in}.flow{padding:.3in .6in .25in;border-top:.16in solid %(dark)s;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.hero{background:%(dark)s;color:%(on_dark)s;margin:0 -.7in;padding:.5in .7in .45in;border-bottom:7px solid %(accent)s}
h1{font-size:26pt;line-height:1.12;margin:0 0 .22in;letter-spacing:-.02em;font-weight:800;text-wrap:balance}h2{font-size:17pt;margin:.32in 0 8px;font-weight:800;letter-spacing:-.01em}.first>h2::after{content:"";display:block;width:.6in;height:4px;border-radius:2px;background:%(dark)s;margin-top:6px}
.q{background:%(accent)s;color:%(on_accent)s;border-radius:16px 16px 4px 16px;padding:10px 17px;margin:0 0 11px auto;width:fit-content;max-width:80%%;font-weight:600;font-size:12.5pt}
.r{background:#fff;color:#1a1a1a;border-radius:16px 16px 16px 4px;padding:14px 19px;width:fit-content;max-width:86%%;font-size:15.5pt;line-height:1.35;font-weight:600}.r.long{font-size:12.5pt}.r mark{background:%(accent)s;color:%(on_accent)s;border-radius:4px;padding:0 4px}
.cap{font-size:9.5pt;margin:12px 0 0}p{margin:0 0 8px}table{width:100%%;border-collapse:collapse;font-size:.95em}th,td{text-align:left;vertical-align:top;padding:7px 10px 7px 0;border-top:1px solid color-mix(in srgb,%(ink)s 18%%,%(paper)s);overflow-wrap:anywhere}
td,th{background:#fff;color:%(ink)s;padding-left:10px}tr:nth-child(odd) td{background:%(soft)s;color:%(on_soft)s}th{border:0;font-size:.95em;font-weight:700;background:%(accent)s;color:%(on_accent)s}th:first-child{border-radius:7px 0 0 0}th:last-child{border-radius:0 7px 0 0}td:first-child{font-weight:600}tr td.no{color:%(strong_text)s;font-weight:700}
section{break-inside:avoid;margin:0 0 .17in;background:#fff;border:1.5px solid %(accent)s;border-radius:11px;padding:0 14px 10px}section h2{background:%(dark)s;color:%(on_dark)s;border-radius:9px 9px 0 0;padding:7px 13px 6px 9px;font-size:13.5pt;margin:-1.5px -15.5px 9px;display:flex;gap:10px;align-items:center}
section h2 i{font-style:normal;background:%(accent)s;color:%(on_accent)s;border-radius:6px;width:25px;height:25px;line-height:25px;text-align:center;font-size:12pt;flex:none}
h3{width:fit-content;border-radius:20px;padding:2px 11px;font-size:9.5pt;margin:12px 0 6px;font-weight:800}.w{background:%(strong)s;color:%(on_strong)s}.y{background:%(accent)s;color:%(on_accent)s}
.fx{background:%(soft)s;color:%(on_soft)s;border-radius:9px;padding:1px 14px 6px;margin-top:10px}.fx h3{background:%(dark)s;color:%(on_dark)s}
.two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:8px 0}.two div{border:1px dashed %(strong_text)s;border-radius:10px;padding:9px 13px}.two b{display:block;font-size:9.5pt}
.why{background:%(soft)s;color:%(on_soft)s;border-left:5px solid %(dark)s;border-radius:0 9px 9px 0;padding:8px 14px;margin-top:10px}.why h3{margin-top:0}.why p{margin:0}.also{padding:9px 14px;background:%(accent)s;color:%(on_accent)s}.also p{margin:0}
ul{margin:0;padding-left:18px}li{margin:0 0 4px}footer{font-size:8pt;line-height:1.45;background:%(dark)s;color:%(on_dark)s;border-radius:11px;padding:10px 14px;break-inside:avoid}
@media(max-width:600px){.first,.flow{padding-left:20px;padding-right:20px}.hero{margin:0 -20px;padding:32px 20px}.two{grid-template-columns:1fr}h1{font-size:22pt}}"""


def table(t: dict) -> str:
    return ("<table><tr>" + "".join(f"<th>{E(h)}</th>" for h in t["head"]) + "</tr>"
            + "".join("<tr>" + "".join(f"<td>{E(str(c))}</td>" for c in r) + "</tr>" for r in t["rows"]) + "</table>")


def body_of(f: dict) -> str:
    out = f"<p>{E(f['wrong'])}</p>"
    if f.get("cards"):
        out += '<div class="two">' + "".join(f"<div><b>{E(c['name'])}</b>{E(c['text'])}</div>" for c in f["cards"]) + "</div>"
    if f.get("table"):
        out += table(f["table"])
    if f.get("items"):
        out += "<ul>" + "".join(f"<li>{E(i)}</li>" for i in f["items"]) + "</ul>"
    return out


def day(iso: str) -> str:
    x = date.fromisoformat(iso)
    return f"{x:%B} {x.day}, {x.year}"


def build(d: Path, agency: str, with_fixes: bool, font_file: Path | None) -> str:
    fd, ev = rj(d / "findings.json"), rj(d / "evidence.json")
    if not fd or not ev:
        raise SystemExit(f"error: run find_aha.py on {d} first")
    fs = [f for f in fd["findings"] if f["include"]]
    hook = next((f for f in fs if f["type"] == fd["hook"]), None)
    if not hook:
        raise SystemExit("error: no hook in findings.json, so there is no page 1. This store is not a good one to pitch.")
    h = hook["hook"]
    quoted = f"“{h['answer']}”" if hook["type"].startswith("agent_") else h["answer"]
    said, key = E(quoted), E(h.get("mark") or "")      # mark: the few words of the answer that matter
    if key and key in said:
        said = said.replace(key, f"<mark>{key}</mark>", 1)
    first = (f'<div class="first"><div class="hero"><h1>{E(h["headline"])}</h1><div class="q">{E(h["question"])}</div>'
             f'<div class="r{' long' if len(quoted) > 180 else ''}">{said}</div><p class="cap">{E(h["caption"])} Checked {day(fd["date"])}.</p></div>')
    if hook.get("facts"):
        first += (f"<h2>{E(hook.get('table_title') or 'Your website knows. Your store’s AI tool doesn’t.')}</h2><p>{E(hook['wrong'])}</p>"
                  "<table><tr><th>Question</th><th>What your site tells a person</th><th>What the AI tool said</th></tr>"
                  + "".join(f"<tr><td>{E(r['label'])}</td><td>{E(r['site'])}</td><td class=\"{'no' if r['bad'] else ''}\">"
                            f"{E(r['said'])}</td></tr>" for r in hook["facts"]) + "</table>")
    else:
        first += f"<h2>{E(hook['title'])}</h2>{body_of(hook)}"
    first += f'<h2>Why that matters</h2><div class="why"><p>{E(hook["why"])}</p></div>'
    if with_fixes:
        first += f'<div class="fx"><h3>The fix</h3><p>{E(hook["fix"])}</p></div>'
    first += "</div>"
    secs = ""
    rest = [f for f in fs if f is not hook]
    for n, f in enumerate(rest[:MAX_SECTIONS], 1):
        secs += (f'<section><h2><i>{n}</i>{E(f["title"])}</h2><h3 class="w">What’s wrong</h3>{body_of(f)}<div class="why"><h3 class="y">Why it trips up an AI</h3><p>{E(f["why"])}</p></div>'
                 + (f'<div class="fx"><h3>The fix</h3><p>{E(f["fix"])}</p></div>' if with_fixes else "") + "</section>")
    if rest[MAX_SECTIONS:]:
        secs += "<section class=\"also\"><p><b>Also found:</b> " + " ".join(E(f["title"].rstrip(".") + ".") for f in rest[MAX_SECTIONS:]) + "</p></section>"
    fair = hook.get("also_answered") or []
    note = (f"Prepared by {agency}. Checked on {day(fd['date'])}, using public pages"
            + (" and the public AI agent tool" if ev["answers"] else "") + f" on {ev['store'].split('//')[-1]}. We only read and asked questions: no cart, no order. "
            + (f"The tool did answer: {' '.join(fair)} " if fair else "")
            + ("Not every AI assistant uses this tool; some read web pages instead. " if ev["answers"] else "")
            + "We did not test ChatGPT or other assistants directly.")
    t = theme_of(d, ev)
    face = (f"@font-face{{font-family:\"{t['font']}\";font-weight:100 900;src:url(data:font/woff2;base64,"
            f"{base64.b64encode(font_file.read_bytes()).decode()})}}" if font_file else "")
    return (f'<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
            f"<title>{E(fd['brand'])}: what your store tells AI shoppers</title><style>{face}{CSS % t}</style></head><body>\n"
            + (f'{first}\n<div class="flow">{secs}<footer>{E(note)}</footer></div>' if secs else    # nothing else found: no second page for a footnote
               first.replace('class="first"', 'class="first" style="break-after:auto"')[:-6] + f'<footer style="margin-top:.3in">{E(note)}</footer></div>')
            + "</body></html>\n")


def to_pdf(src: Path) -> Path | None:
    exe = next((x for x in (os.environ.get("CHROME_PATH"), "/opt/pw-browsers/chromium", *map(shutil.which, (
        "chromium", "chromium-browser", "google-chrome", "chrome")), "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
        if x and os.access(x, os.X_OK) and Path(x).is_file()), None)
    if not exe:
        print("no Chrome found: open report.html and print it to PDF with background graphics on", file=sys.stderr)
        return None
    out = src.with_suffix(".pdf")
    cmd = [exe, "--headless", "--disable-gpu", "--no-pdf-header-footer", f"--print-to-pdf={out.resolve()}", src.resolve().as_uri()]
    if hasattr(os, "geteuid") and os.geteuid() == 0:
        cmd.insert(1, "--no-sandbox")
    subprocess.run(cmd, check=False, capture_output=True, timeout=60)
    return out if out.exists() else None


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dir", type=Path)
    ap.add_argument("--agency", required=True, help="who the report is from")
    ap.add_argument("--with-fixes", action="store_true", help="also say how to fix each point")
    ap.add_argument("--font-file", type=Path, help="woff2 of the brand's font, only if its licence allows it")
    ap.add_argument("--pdf", action="store_true")
    a = ap.parse_args()
    out = a.dir / "report.html"
    out.write_text(build(a.dir, a.agency, a.with_fixes, a.font_file), encoding="utf-8")
    print(out)
    if a.pdf:
        p = to_pdf(out)
        if p:
            print(p)
    return 0


if __name__ == "__main__":
    sys.exit(main())
