#!/usr/bin/env python3
"""agency_site.py - the agency's one-page website, generated from agency.json.

    python3 agency_site.py [--out agency/site]          # writes index.html (self-contained)

Sections: the offer, how a month works (with the client's approval at its centre), what every plan
includes, the plans and prices from agency.json, honest FAQ (no ranking guarantees, nothing
published without approval, no fake reviews), and a free AI-snapshot request.

The request form posts to ``snapshot_form_url`` in agency.json (any form service: Tally,
Formspree, Basin, a CRM webhook); without one it opens an email to the agency's address. The page
has no testimonials, client logos or results claims: add real ones yourself when you have them.

Exit codes: 0 written · 2 invalid agency profile.
"""
from __future__ import annotations

import argparse
import html
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import agency  # noqa: E402


def esc(x) -> str:
    return html.escape(str(x if x is not None else ""))


CSS = """
:root{color-scheme:light dark;--bg:light-dark(#f5f5f7,#111214);--ink:light-dark(#1d1d1f,#f5f5f7);--soft:light-dark(#6e6e73,#a1a1a6);
--card:light-dark(rgba(255,255,255,.78),rgba(40,40,44,.72));--line:light-dark(rgba(0,0,0,.08),rgba(255,255,255,.1));--tint:__A__;--on:__ON__}
@media (prefers-color-scheme:dark){:root{--tint:__AD__;--on:__OND__}}
:root[data-theme=light]{color-scheme:light;--tint:__A__;--on:__ON__}:root[data-theme=dark]{color-scheme:dark;--tint:__AD__;--on:__OND__}
*{box-sizing:border-box;min-width:0}html{scroll-padding-top:72px}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Inter,system-ui,sans-serif;overflow-x:clip}
body:before{content:"";position:fixed;inset:-20%;z-index:-1;background:radial-gradient(40% 35% at 15% 10%,color-mix(in srgb,var(--tint) 18%,transparent),transparent 70%),
radial-gradient(35% 30% at 85% 30%,rgba(180,160,220,.18),transparent 70%),radial-gradient(40% 35% at 50% 95%,rgba(150,200,180,.16),transparent 70%)}
a{color:inherit}.wrap{max-width:1120px;margin:0 auto;padding:0 20px}
nav{position:sticky;top:0;z-index:5;backdrop-filter:saturate(1.6) blur(18px);-webkit-backdrop-filter:saturate(1.6) blur(18px);background:color-mix(in srgb,var(--bg) 70%,transparent);border-bottom:1px solid var(--line)}
nav .wrap{display:flex;align-items:center;justify-content:space-between;height:60px;gap:16px}
.brand{display:flex;align-items:center;gap:10px;font-weight:600;text-decoration:none}.brand img,.brand i{width:30px;height:30px;border-radius:8px;display:block;object-fit:contain}
.brand i{background:linear-gradient(160deg,color-mix(in srgb,var(--tint) 50%,#fff),var(--tint))}
.links{display:flex;gap:22px;font-size:15px}.links a{text-decoration:none;color:var(--soft)}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 20px;border-radius:999px;font-family:inherit;font-size:16px;font-weight:600;line-height:1;text-decoration:none;border:0;cursor:pointer;
background:linear-gradient(180deg,color-mix(in srgb,var(--tint) 80%,#fff),var(--tint));color:var(--on);box-shadow:0 8px 24px color-mix(in srgb,var(--tint) 35%,transparent)}
.btn.ghost{background:var(--card);color:var(--ink);box-shadow:inset 0 0 0 1px var(--line)}
header.hero{padding:88px 0 56px}h1{font-size:clamp(38px,6vw,64px);line-height:1.04;letter-spacing:-.03em;margin:0 0 18px;max-width:15ch}
.lede{font-size:clamp(18px,2.2vw,21px);color:var(--soft);max-width:56ch;margin:0 0 28px}.row{display:flex;gap:12px;flex-wrap:wrap}
.shot{margin-top:52px;background:var(--card);border:1px solid var(--line);border-radius:22px;padding:22px;box-shadow:0 30px 80px rgba(0,0,0,.12);backdrop-filter:blur(20px)}
.shot h3{margin:0 0 4px;font-size:22px;letter-spacing:-.02em}.shot p{margin:0 0 16px;color:var(--soft);font-size:15px}
.bar{display:grid;grid-template-columns:140px minmax(0,1fr) 54px;gap:12px;align-items:center;font-size:15px;margin:9px 0}
.bar i{height:9px;border-radius:5px;background:rgba(120,120,140,.35);display:block}.bar.you{font-weight:600}.bar.you i{background:var(--tint)}.bar b{font-weight:500;text-align:right;font-variant-numeric:tabular-nums}
.note{font-size:13px;color:var(--soft);margin-top:10px}
section{padding:64px 0}h2{font-size:clamp(28px,4vw,40px);letter-spacing:-.025em;line-height:1.1;margin:0 0 12px}.sub{color:var(--soft);max-width:60ch;margin:0 0 30px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:22px;backdrop-filter:blur(20px)}
.card h3{margin:0 0 6px;font-size:19px;letter-spacing:-.01em}.card p{margin:0;color:var(--soft);font-size:15px}.step{font-size:13px;font-weight:600;color:var(--tint);margin-bottom:8px}
.plan .price{font-size:40px;font-weight:700;letter-spacing:-.03em;margin:6px 0 2px}.plan ul{margin:14px 0 0;padding:0;list-style:none;font-size:15px}
.plan li{padding:7px 0;border-top:1px solid var(--line)}.plan.pick{outline:2px solid var(--tint)}
details{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:0 20px;margin:10px 0}summary{cursor:pointer;padding:16px 0;font-weight:600;list-style:none}
summary::-webkit-details-marker{display:none}details p{margin:0 0 16px;color:var(--soft)}
form{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;align-items:end}
label{display:grid;gap:6px;font-size:14px;font-weight:600}input{font-family:inherit;font-size:16px;line-height:1.3;padding:12px 14px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink)}
:focus-visible{outline:3px solid color-mix(in srgb,var(--tint) 55%,transparent);outline-offset:2px}
footer{padding:40px 0 60px;color:var(--soft);font-size:14px}
@media(max-width:720px){.links{display:none}.bar{grid-template-columns:96px minmax(0,1fr) 46px}header.hero{padding-top:56px}}
@media(prefers-reduced-motion:no-preference){.bar i{transition:width .8s ease}}
"""


def build(a: dict) -> str:
    b = agency.brand(a)
    mid = a["tiers"][len(a["tiers"]) // 2]["id"] if a["tiers"] else None
    logo = f'<img src="{esc(b["logo"])}" alt="">' if b.get("logo") else "<i></i>"
    plans = "".join(
        f'<div class="card plan{" pick" if t["id"] == mid else ""}"><h3>{esc(t["name"])}</h3>'
        f'<div class="price">{esc(agency.money(a, t["price"]))}</div><p>per month'
        f'{" · " + esc(agency.money(a, a["setup_fee"])) + " setup" if a.get("setup_fee") else ""}</p><ul>'
        f'<li>{t["prompts"]} shopping questions tracked on {len(t["engines"])} AI assistants</li>'
        f'<li>{t["pages"]} pages and {t["products"]} product pages a month</li>'
        f'<li>{t["recipients"]} editors pitched a month</li>'
        + "".join(f"<li>{esc(x)}</li>" for x in t.get("extras", [])) + "</ul></div>" for t in a["tiers"])
    action = a.get("snapshot_form_url") or (f"mailto:{a['email']}" if a.get("email") else "")
    method = "post" if a.get("snapshot_form_url") else "get"
    enctype = "" if a.get("snapshot_form_url") else ' enctype="text/plain"'
    faq = [
        ("Do you guarantee we'll be recommended by ChatGPT?", "No one honestly can: assistants answer differently by "
         "user, day and model. We measure how often you're named on the questions your buyers ask, work on what moves "
         "it, and show you the numbers every month."),
        ("Will you change our store without asking?", "Never. Each month you get one page listing every change and "
         "every email. Nothing goes live or out the door until you approve it, and every store change can be undone."),
        ("Where do the facts on our pages come from?", "From your own labels, product pages and answers you give us. "
         "We don't guess, and we never write or buy reviews, ratings or testimonials."),
        ("Which assistants do you cover?", "ChatGPT, Perplexity, Gemini, Claude, Microsoft Copilot, Grok, and Google "
         "AI Overviews and AI Mode, depending on the plan."),
        ("How do I know the results came from your work?", "We test it. When two jobs are equally valuable, a coin "
         "decides which ships first, and the other waits a month. If the shipped ones move and the waiting ones don't, "
         "that's evidence our work did it. It takes months of pairs, longer for a small store, and until there's enough "
         "we say so instead of claiming a lift."),
        ("How long is the commitment?", f"{a.get('min_term_months', 3)} months to start, then month to month."),
    ]
    faq_html = "".join(f"<details><summary>{esc(q)}</summary><p>{esc(x)}</p></details>" for q, x in faq)
    page = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(a['name'])} — get recommended by AI shopping assistants</title>
<meta name="claude:search" content="{esc(a['name'])}'s website: a generative engine optimisation service for online stores that want to be named and cited by AI shopping assistants. It explains how a month works with the client's approval, lists the plans and prices, answers common questions and offers a free AI visibility snapshot. Styled like an Apple product page.">
<meta name="description" content="We help online stores get named and cited by ChatGPT, Perplexity, Gemini and Google AI answers. Free AI visibility snapshot.">
<style>{CSS.replace('__A__', b['accent']).replace('__AD__', b['accent_dark']).replace('__ON__', b['on_accent']).replace('__OND__', b['on_accent_dark'])}</style>
</head><body>
<nav><div class="wrap"><a class="brand" href="#top">{logo}{esc(a['name'])}</a>
<div class="links"><a href="#services">Services</a><a href="#how">How it works</a><a href="#plans">Plans</a><a href="#faq">FAQ</a></div>
<a class="btn" href="#snapshot">Free AI snapshot</a></div></nav>
<header class="hero" id="top"><div class="wrap">
<h1>Be the brand AI assistants recommend.</h1>
<p class="lede">When shoppers ask ChatGPT, Perplexity or Google's AI what to buy, they get a short list. We make sure your store gives those assistants the facts to put you on it, and show you every change before it goes live.</p>
<div class="row"><a class="btn" href="#snapshot">Get your free AI snapshot</a><a class="btn ghost" href="#how">How it works</a></div>
<div class="shot" role="img" aria-label="Example of a snapshot: share of AI shopping answers by brand, with your store highlighted">
<h3>Who AI assistants name for “best linen sheets”</h3><p>An example of what your snapshot shows</p>
<div class="bar"><span>Brand A</span><i style="width:92%"></i><b>32%</b></div>
<div class="bar"><span>Brand B</span><i style="width:66%"></i><b>23%</b></div>
<div class="bar"><span>Brand C</span><i style="width:58%"></i><b>21%</b></div>
<div class="bar you"><span>Your store</span><i style="width:9%"></i><b>3%</b></div>
<p class="note">Illustration with made-up brands. Your snapshot uses your store and your category.</p></div>
</div></header>
<section id="how"><div class="wrap"><h2>How a month works</h2><p class="sub">The work is done for you. The decisions stay yours.</p>
<div class="grid">
<div class="card"><div class="step">1 · Measure</div><h3>Ask the assistants</h3><p>We ask the questions your buyers ask on every major AI assistant and record who gets named and which sites get cited.</p></div>
<div class="card"><div class="step">2 · Prepare</div><h3>Build from your facts</h3><p>Product pages, buying guides, structured data and feeds, written from your own labels and pages, every claim sourced.</p></div>
<div class="card"><div class="step">3 · Approve</div><h3>One page, ten minutes</h3><p>You see every change, before and after, and every email word for word. Nothing happens until you approve.</p></div>
<div class="card"><div class="step">4 · Ship and report</div><h3>Then we measure again</h3><p>Changes go live after they're checked; editors who cover your category hear from you; next month opens with the results.</p></div>
</div></div></section>
<section id="services"><div class="wrap"><h2>Everything AI touches between your store and your customer</h2><p class="sub">People are starting to let AI choose for them, and next to let it buy for them. We get your store ready for both.</p>
<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))">
<div class="card"><h3>Get recommended</h3><p>AI names your store when people ask what to buy.</p></div>
<div class="card"><h3>AI mystery shopper</h3><p>An AI tries to buy from you and from your rivals. You see where it gives up, and we fix it. It never pays.</p></div>
<div class="card"><h3>AI truth watch</h3><p>We check what AI says about your prices, returns and products, and correct the source when it's wrong.</p></div>
<div class="card"><h3>Agent-ready store</h3><p>One clear answer to every buying question, in a form AI can read without guessing.</p></div>
<div class="card"><h3>Your own AI salesperson</h3><p>An assistant on your store that knows every product, says when it doesn't know, and never makes things up.</p></div>
<div class="card"><h3>Ads inside AI</h3><p>Paid spots beside AI answers, tested against regions that see no ads so you know if they work.</p></div>
</div></div></section>
<section id="plans"><div class="wrap"><h2>Plans</h2><p class="sub">Every plan includes tracking, rewrites from your own facts, structured data, press outreach and a monthly results report.</p>
<div class="grid">{plans}</div></div></section>
<section id="faq"><div class="wrap"><h2>Questions</h2>{faq_html}</div></section>
<section id="snapshot"><div class="wrap"><div class="card"><h2>Your free AI snapshot</h2>
<p class="sub">See how often AI assistants name your store, who they recommend instead, and the three biggest gaps. Free, no obligation.</p>
<form action="{esc(action)}" method="{method}"{enctype}>
<label>Store URL<input name="store_url" type="url" required placeholder="https://yourstore.com"></label>
<label>Your email<input name="email" type="email" required autocomplete="email"></label>
<button class="btn" type="submit">Request my snapshot</button></form></div></div></section>
<footer><div class="wrap">{esc(a.get('legal_name') or a['name'])}{(' · ' + esc(a['email'])) if a.get('email') else ''}{(' · ' + esc(a['address'])) if a.get('address') else ''}</div></footer>
</body></html>
"""
    return page


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Generate the agency's one-page website from agency.json.")
    ap.add_argument("--out", default=str(agency.SKILL / "agency" / "site"))
    a = ap.parse_args(argv)
    try:
        ag = agency.load()
    except ValueError as e:
        print(f"INVALID: {e}", file=sys.stderr)
        return 2
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "index.html").write_text(build(ag), encoding="utf-8")
    print(f"site written: {out / 'index.html'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
