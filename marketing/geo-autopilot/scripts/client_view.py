#!/usr/bin/env python3
"""client_view.py - the client's page for a GEO run: calm, short, only what the client needs.

    python3 client_view.py RUN_DIR [--out FILE]

Writes RUN_DIR/client.html, one self-contained page for the store owner. It shows:

  * where the brand stands in AI answers today (measured share of voice, from the run's baseline);
  * AI revenue, when the run has an ai_revenue.json;
  * the pages that will change (before/after preview), and every email sent in the brand's name;
  * a short, optional set of questions (facts the team will not guess);
  * cost, undo and what is never done without them; then Approve or Ask for changes.

It leaves out the team's material: audit checks, the prompt list, tasks and owners, files and
internal fingerprints. The decision it produces has the same shape as approval_app.py's and is
checked by ``approval_app.py accept RUN_DIR decision.json`` (plan and changeset fingerprints).

Publish it as its own page, separate from the team's approval app: sharing is per page, and the
client should not be able to open the team's view.

Exit codes: 0 written · 2 not a run directory.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import approval_app  # noqa: E402

ENGINES = {"chatgpt": "ChatGPT", "perplexity": "Perplexity", "gemini": "Gemini", "claude": "Claude",
           "copilot": "Copilot", "google-ai-overview": "Google AI Overviews", "google-ai-mode": "Google AI Mode"}


# Brand questions in the client's words. None = the team answers it, not the client.
CLIENT_Q = {
    "reviews": ("Where do your customer reviews live?", "A review app or a page link. We never estimate ratings."),
    "press": ("Any press coverage?", "Links only. We don't mention coverage we can't link to."),
    "socials": ("Your official social and marketplace profiles", "One link per line is fine."),
    "certifications": ("Certifications you hold", "With a link to the certificate or the certifier's listing."),
    "logo_url": ("A link to your logo", "So assistants and search show the right logo."),
    "profiles": None, "price.tier": None, "vertical": None, "engine API keys": None,
}


def client_question(f: dict, brand: str) -> dict | None:
    kind, key = f["field"].split(":", 1)
    q = {"field": f["field"], "label": f["label"], "help": f.get("help", ""), "group": f.get("group", ""),
         "kind": f.get("kind", "text"), "options": f.get("options")}
    if kind == "product":
        src = f.get("help", "")
        src = src.replace("product page held until confirmed (", "").rstrip(")") if src.startswith("product page held") \
            else src
        label, _, detail = f["label"].partition(" (")
        q["label"] = label
        q["help"] = (detail.rstrip(")")[:1].upper() + detail.rstrip(")")[1:] + ". " if detail else "") + \
                    (f"You'll find it on the {src[5:] if src.lower().startswith('from ') else src}." if src else "")
        return q
    if key == "byline":
        import re
        m = re.search(r"'(.+?)'", f["label"])
        who = m.group(1).split(",")[0] if m else "the author"
        return {**q, "label": f"Can articles carry {who}'s name?", "kind": "select",
                "options": [["confirmed", "Yes"], ["no", "No, publish under " + brand]],
                "help": f"Until you say yes, they're published under {brand}."}
    if key in CLIENT_Q:
        if CLIENT_Q[key] is None:
            return None
        label, help_ = CLIENT_Q[key]
        q.update(label=label, help=help_)
        if key == "socials":
            q["also"] = "brand:profiles"
        return q
    if key.startswith("facts.") and q["label"] == key:
        q["label"] = key.split(".", 1)[1].replace("_", " ").capitalize()
    import re
    if "." in q["help"].split(":")[0] or re.search(r"[a-z][A-Z]", q["help"]):   # schema notes are for the team
        q["help"] = ""
    return q


def jload(p: Path, default=None):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def visibility(rd: Path) -> dict | None:
    m = rd / "measurement"
    v = jload(m / "visibility.json") or jload(m / "visibility-seed.json")
    if not v or not v.get("overall"):
        return None
    lost = v.get("lost_prompts") or []
    example = next((x for x in lost if x.get("prompt") and x.get("winners")), None)
    return {"mention_rate": v["overall"].get("mention_rate"), "share": v["overall"].get("share_of_voice"),
            "questions": v.get("prompts_tracked"), "runs": v["overall"].get("runs"),
            "engines": [ENGINES.get(e, e) for e in sorted(v.get("by_engine", {}))],
            "dates": v.get("run_dates") or [],
            "board": [{"brand": b["brand"], "share": b["share_of_voice"]} for b in (v.get("leaderboard") or [])[:6]],
            "example": {"q": example["prompt"], "named": sorted(example["winners"], key=lambda k: -example["winners"][k])[:4]}
            if example else None}


def payload(rd: Path) -> dict:
    d = approval_app.build_payload(rd, None)
    rev = d.get("revenue") or {}
    site = [c for c in d["changes"] if (c.get("kind") or "").startswith(("product", "page", "data"))]
    other = [c["summary"] for c in d["changes"] if c not in site]
    return {
        "brand": d["brand"], "host": d["host"], "start": d["start"], "end": d["end"], "status": d["status"],
        "plan_sha256": d["plan_sha256"], "changeset_sha256": d.get("changeset_sha256"),
        "summary": d.get("summary") or {}, "visibility": visibility(rd),
        "revenue": {"amount": rev["headline"]["ai_revenue"], "orders": rev["headline"]["ai_orders"],
                    "visits": rev["headline"]["ai_visits"], "currency": rev.get("currency", "USD"),
                    "share": rev["headline"].get("share_of_revenue"), "start": rev["period"]["start"],
                    "end": rev["period"]["end"], "sample": bool(rev.get("sample"))} if rev.get("headline") else None,
        "pages": [{"kind": c["kind"], "url": c["url"], "title": c.get("title") or c.get("title_after") or c["summary"].split(":")[0],
                   "why": c["summary"], "preview": c.get("preview")} for c in site],
        "behind": other, "previews": d.get("previews", {}), "emails": d["emails"],
        "questions": [q for q in (client_question(f, d["brand"]) for f in d["facts"]) if q],
        "waiting": len(d.get("held") or []), "next_month": len(d.get("deferred_outreach") or []),
        "blocked": d["status"] == "blocked",
    }


PAGE = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>__TITLE__</title>
<meta name="claude:search" content="__SEARCH__">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Overpass:wght@400;600;800&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;--bg:light-dark(#fbfbf2,#0d1c24);--ink:light-dark(#13242e,#e6eee9);--soft:light-dark(#53636b,#9fb2b8);
--sea:light-dark(#bfe3ee,#12323e);--line:light-dark(#e4e4d6,#20363f);--card:light-dark(#ffffff,#112630);--brown:light-dark(#a8551b,#e09a5f);
--you:light-dark(#d6127e,#ff5fae);--ok:light-dark(#2e7d4f,#6fcf97)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 Overpass,system-ui,-apple-system,"Segoe UI",sans-serif;overflow-x:clip}
main{max-width:860px;margin:0 auto;padding:0 20px 64px}
.hero{background:var(--sea)}
.hero .in{max-width:860px;margin:0 auto;padding:40px 20px 36px}
.eyebrow{color:var(--soft);font-size:15px;margin:0 0 10px}
h1{font-weight:800;font-size:clamp(30px,5vw,44px);line-height:1.08;margin:0 0 14px;letter-spacing:-.01em}
h2{font-weight:800;font-size:24px;line-height:1.2;margin:48px 0 6px}
p{margin:0 0 12px}.lede{font-size:18px;max-width:62ch}.muted{color:var(--soft);font-size:14px}
.board{display:grid;gap:8px;margin:22px 0 8px;max-width:620px}
.bar{display:grid;grid-template-columns:9.5em minmax(0,1fr) 3.2em;gap:10px;align-items:center;font-size:15px}
.bar i{display:block;height:12px;border-radius:6px;background:color-mix(in srgb,var(--ink) 22%,transparent)}
.bar.you{font-weight:800}.bar.you i{background:var(--you)}.bar b{font-weight:600;text-align:right}
.ask{margin-top:20px;background:var(--card);border-radius:14px;padding:14px 16px;max-width:620px;box-shadow:0 1px 0 var(--line)}
.ask q{font-weight:600}.ask{font-size:15px}
.trio{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;margin-top:18px}
.tile{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 18px}
.tile .n{font-size:34px;font-weight:800;line-height:1.1}.tile .t{font-weight:600}
.list{background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden;margin-top:14px}
.item{display:flex;gap:14px;align-items:center;justify-content:space-between;padding:14px 18px;border-top:1px solid var(--line)}
.item:first-child{border-top:0}.item .main{flex:1}.item .main b{display:block;font-weight:600}
button,.btn{font:inherit;font-weight:600;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink);
padding:10px 16px;min-height:44px;cursor:pointer}
button:focus-visible,input:focus-visible,textarea:focus-visible,summary:focus-visible{outline:3px solid var(--brown);outline-offset:2px}
button.primary{background:var(--ink);color:var(--bg);border-color:var(--ink)}
button:disabled{opacity:.45;cursor:default}
details{border-top:1px solid var(--line)}details:first-child{border-top:0}
summary{cursor:pointer;padding:14px 18px;font-weight:600;list-style:none;display:flex;align-items:baseline;gap:12px}
summary>span:first-child{flex:1}summary>.muted{font-weight:400}
summary::-webkit-details-marker{display:none}summary::after{content:"+";color:var(--soft);font-weight:400}
details[open] summary::after{content:"–"}
.mail{padding:0 18px 16px}.mail pre{white-space:pre-wrap;font:15px/1.6 Overpass,system-ui,sans-serif;background:var(--bg);
border-radius:10px;padding:14px;margin:8px 0 0}
.q{padding:0 18px 14px}label{display:block;font-weight:600;margin:12px 0 4px}
input,textarea,select{width:100%;font:16px/1.4 inherit;font-family:inherit;padding:10px 12px;border-radius:10px;border:1px solid var(--line);
background:var(--bg);color:var(--ink)}textarea{min-height:90px}
.know{display:grid;gap:10px;margin-top:14px;padding:0;list-style:none}
.know li{padding-left:28px;position:relative}.know li::before{content:"";position:absolute;left:4px;top:.55em;width:9px;height:9px;
border-radius:50%;background:var(--brown)}
.decide{margin-top:20px;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px}
.row{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}
.check{display:flex;gap:10px;align-items:flex-start;margin-top:12px}.check input{width:22px;height:22px;flex:none;margin-top:2px}
.done{border-left:4px solid var(--ok);padding:4px 0 4px 14px}
.note{background:color-mix(in srgb,var(--brown) 12%,transparent);border-radius:12px;padding:12px 16px;margin-top:14px}
dialog{border:0;border-radius:16px;padding:0;width:min(960px,96vw);background:var(--card);color:var(--ink)}
dialog::backdrop{background:rgba(10,20,26,.45)}
.dh{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--line)}
dialog iframe{width:100%;height:70vh;border:0;background:#fff;display:block}
@media(max-width:600px){.bar{grid-template-columns:7.5em minmax(0,1fr) 3em;font-size:14px}.item{flex-wrap:wrap}}
@media(prefers-reduced-motion:no-preference){.bar i{transition:width .6s ease}}
</style>
</head>
<body>
<header class="hero"><div class="in" id="hero"><p class="eyebrow" id="when"></p><h1 id="headline">Your plan for this month</h1><p class="lede" id="lede"></p><div class="board" id="board"></div><div id="example"></div></div></header>
<main>
<section id="month"><h2>What happens this month</h2><p class="muted">Nothing goes live or out the door until you approve.</p><div class="trio" id="trio"></div></section>
<section id="pages-s"><h2>Pages we'll improve</h2><p class="muted">Clearer facts that AI assistants can quote. Open any page to compare it with today.</p><div class="list" id="pages"></div></section>
<section id="mail-s"><h2>Emails in your name</h2><p class="muted">Short notes to editors who already write about your category, at addresses they publish themselves. Anyone who replies or says no thanks hears nothing more.</p><div class="list" id="mails"></div></section>
<section id="q-s"><h2>A few questions</h2><p class="muted">Optional. We never guess facts about your products, so anything that depends on these waits until you answer. Skip any you're unsure of.</p><div class="list" id="questions"></div></section>
<section><h2>Good to know</h2><ul class="know" id="know"></ul></section>
<section id="decide-s"><h2>Your decision</h2><div class="decide" id="decide"></div></section>
<p class="muted" style="margin-top:40px" id="foot"></p>
</main>
<dialog id="dlg" aria-label="Before and after"><div class="dh"><b id="dlg-t"></b><button id="dlg-x" type="button">Close</button></div><iframe id="dlg-f" sandbox="" title="Before and after"></iframe></dialog>
<script id="data" type="application/json">__DATA__</script>
<script>
{
const D = JSON.parse(document.getElementById("data").textContent);
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const KEY = "geo-client:" + D.plan_sha256;
let S = {facts:{}, name:"", ok:false, comment:"", decided:null};
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
const day = s => { if (!s) return ""; const [y,m,d] = s.split("-").map(Number); return new Date(y, m-1, d).toLocaleDateString(undefined,{month:"long",day:"numeric"}); };
const pct = x => x == null ? "—" : (x < 0.1 ? (x*100).toFixed(1) : Math.round(x*100)) + "%";
const money = (x, cur) => new Intl.NumberFormat(undefined,{style:"currency",currency:cur||"USD",maximumFractionDigits:0}).format(x);
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
const host = !!(window.claude && window.claude.use);

$("when").textContent = D.brand + " · " + day(D.start) + " – " + day(D.end);
const V = D.visibility;
if (V) {
  const per100 = Math.max(1, Math.round((V.mention_rate || 0) * 100));
  $("headline").textContent = "AI assistants mention " + D.brand + " in about " + per100 + " of every 100 shopping answers today.";
  $("lede").textContent = "This month's work aims to raise that, so more shoppers hear about " + D.brand + " when they ask an assistant what to buy. Here is who gets named now:";
  const max = Math.max(...V.board.map(b => b.share), 0.01);
  $("board").innerHTML = V.board.map(b => `<div class="bar${b.brand === D.brand ? " you" : ""}"><span>${esc(b.brand)}</span><i style="width:${Math.max(2, b.share/max*100)}%"></i><b>${pct(b.share)}</b></div>`).join("");
  if (V.example) $("example").innerHTML = `<div class="ask"><span class="muted">Asked </span><q>${esc(V.example.q)}</q><span class="muted">, assistants recommended </span>${esc(V.example.named.join(", "))}<span class="muted">, but not ${esc(D.brand)}.</span></div>`;
  $("foot").textContent = "Measured across " + V.engines.join(", ") + ": " + plural(V.questions || 0, "shopping question") + ", each asked " + Math.round((V.runs||0) / Math.max(1,(V.questions||1) * V.engines.length)) + " times per assistant. Shares are of all brand mentions.";
} else {
  $("lede").textContent = "This month's work helps AI assistants describe " + D.brand + " accurately and recommend it more often.";
}

const Su = D.summary || {};
const tiles = [
  [String(D.pages.length), D.pages.length === 1 ? "page improved" : "pages improved", (() => { const np = D.pages.filter(p => p.kind.startsWith("product")).length, other = D.pages.length - np;
    return [np ? plural(np, "product page") : "", other ? plural(other, "guide and help page").replace("1 guide and help pages","1 guide or help page") : ""].filter(Boolean).join(" and ") + ", using facts from your own labels and site."; })()],
  [String(D.emails.length), D.emails.length === 1 ? "editor contacted" : "editors contacted", Su.first_send ? "Between " + day(Su.first_send) + " and " + day(Su.last_send) + "." : "Short, personal notes."],
];
if (D.revenue) tiles.push([money(D.revenue.amount, D.revenue.currency), "from AI shoppers", plural(Math.round(D.revenue.orders), "order") + " from " + day(D.revenue.start) + " to " + day(D.revenue.end) + (D.revenue.sample ? " (sample data)" : "") + "."]);
else tiles.push(["✓", "measured", "We re-check what assistants say at the end of the month and report back."]);
$("trio").innerHTML = tiles.map(([n,t,s]) => `<div class="tile"><div class="n">${esc(n)}</div><div class="t">${esc(t)}</div><p class="muted" style="margin:6px 0 0">${esc(s)}</p></div>`).join("");

const kindName = k => k.startsWith("product") ? "Product page" : k === "page create" ? "New page" : k.startsWith("data") ? "New data page" : "Page update";
$("pages").innerHTML = D.pages.length ? D.pages.map((p,i) => `<div class="item"><div class="main"><b>${esc(p.title)}</b><span class="muted">${esc(kindName(p.kind))} · ${esc(p.url.replace(/^https?:\/\/[^/]+/,""))}</span></div>${p.preview && D.previews[p.preview] ? `<button type="button" data-p="${i}">Before &amp; after</button>` : ""}</div>`).join("") : `<div class="item"><span class="muted">No page changes this month.</span></div>`;
if (!D.pages.length) $("pages-s").hidden = true;
$("pages").addEventListener("click", e => { const b = e.target.closest("[data-p]"); if (!b) return; const p = D.pages[+b.dataset.p];
  $("dlg-t").textContent = p.title; $("dlg-f").srcdoc = D.previews[p.preview]; $("dlg").showModal(); });
$("dlg-x").addEventListener("click", () => $("dlg").close());

$("mails").innerHTML = D.emails.map(m => { const t = m.touches[0];
  const follow = m.touches.length - 1;
  return `<details><summary><span>${esc(m.outlet || m.to)}<span class="muted"> · ${esc(m.to_name || m.to)}</span></span></summary><div class="mail"><p class="muted">To ${esc(m.to)} · from ${esc(day(t.send_after))}${follow ? " · " + plural(follow, "follow-up") + " only if there's no reply" : ""}</p><b>${esc(t.subject)}</b><pre>${esc(t.body)}</pre>${m.touches.slice(1).map(f => `<p class="muted" style="margin-top:12px">Follow-up from ${esc(day(f.send_after))}</p><pre>${esc(f.body)}</pre>`).join("")}</div></details>`; }).join("");
if (!D.emails.length) $("mail-s").hidden = true;
if (D.next_month) $("mail-s").insertAdjacentHTML("beforeend", `<p class="muted" style="margin-top:10px">${plural(D.next_month, "more note")} will come in next month's plan, so each month stays short.</p>`);

const groups = {}; D.questions.forEach((q,i) => (groups[q.group || ""] = groups[q.group || ""] || []).push([q,i]));
const gname = g => g ? g.replace(/-/g," ").replace(/^./, c => c.toUpperCase()) : "About " + D.brand;
$("questions").innerHTML = Object.keys(groups).sort((a,b) => (a !== "") - (b !== "")).map(g => `<details><summary><span>${esc(gname(g))}</span><span class="muted">${plural(groups[g].length, "question")}</span></summary><div class="q">${groups[g].map(([q,i]) => {
  const id = "q" + i, help = q.help ? `<div class="muted">${esc(q.help)}</div>` : "";
  const field = q.kind === "select" && q.options ? `<select id="${id}" data-f="${esc(q.field)}"><option value="">Choose…</option>${q.options.map(([v,t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("")}</select>` : `<input id="${id}" data-f="${esc(q.field)}" ${q.kind === "number" ? 'inputmode="numeric"' : ""}>`;
  return `<label for="${id}">${esc(q.label)}</label>${help}${field}`; }).join("")}</div></details>`).join("");
if (!D.questions.length) $("q-s").hidden = true;
document.querySelectorAll("[data-f]").forEach(el => { el.value = S.facts[el.dataset.f] || "";
  el.addEventListener("input", () => { S.facts[el.dataset.f] = el.value; save(); }); });

const know = [
  "Changes go to a copy of your site first. Each one is checked, and only then goes live. If a check fails, it's undone automatically.",
  "Anything can be undone in one step, except emails that have already been sent.",
  "We don't publish anything we couldn't confirm from your site, your labels or your answers above" + (D.waiting ? ` (${plural(D.waiting, "item")} are waiting on those answers).` : "."),
  Su.cost ? "Cost: " + (D.emails.length ? "the emails go from your own mailbox, and " : "") + "there are no ads or paid placements. Updating your store, feeds and analytics is free." : "There are no ads or paid placements.",
  "Reviews, forum posts and anything that speaks for you in public stay with your team. We only draft them.",
];
$("know").innerHTML = know.map(k => `<li>${esc(k)}</li>`).join("");

function decision(kind) {
  return {kind:"geo-approval-decision", version:1, brand:D.brand, host:D.host, plan_sha256:D.plan_sha256,
    changeset_sha256:D.changeset_sha256 || null, decision:kind, approver:S.name.trim(), approver_role:null,
    decided_at:new Date().toISOString(), facts:(() => { const f = Object.fromEntries(Object.entries(S.facts).filter(([,v]) => String(v).trim()));
      D.questions.forEach(q => { if (q.also && f[q.field]) f[q.also] = f[q.field]; }); return f; })(),
    task_notes:{}, comment:S.comment.trim() || null, source:"client-view"};
}
function renderDecide() {
  const box = $("decide");
  if (D.blocked) { box.innerHTML = `<p>Your team is still finishing a few things. You'll get a new link when this month's plan is ready.</p>`; return; }
  if (S.decided) {
    const txt = JSON.stringify(S.decided, null, 2);
    box.innerHTML = `<div class="done"><b>${S.decided.decision === "approve" ? "Approved" : "Changes requested"}, thank you${S.decided.approver ? ", " + esc(S.decided.approver.split(" ")[0]) : ""}.</b><p class="muted" style="margin:4px 0 0">Send this to your GEO team so they can start. Copy it into a reply, or download it as a file.</p></div><div class="row"><button class="primary" id="copy" type="button">Copy decision</button>${host ? "" : `<button id="dl" type="button">Download file</button>`}<button id="undo" type="button">Change my answer</button></div>`;
    $("copy").addEventListener("click", e => navigator.clipboard.writeText(txt).then(() => { e.target.textContent = "Copied"; }, () => { e.target.textContent = "Copy failed: select the text below"; box.insertAdjacentHTML("beforeend", `<pre class="mail">${esc(txt)}</pre>`); }));
    if ($("dl")) $("dl").addEventListener("click", () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt],{type:"application/json"})); a.download = "geo-decision-" + D.host + ".json"; a.click(); });
    $("undo").addEventListener("click", () => { S.decided = null; save(); renderDecide(); });
    return;
  }
  box.innerHTML = `<label for="who">Your name</label><input id="who" autocomplete="name"><div class="check"><input type="checkbox" id="seen"><label for="seen" style="margin:0;font-weight:400">I've looked at the pages and emails above.</label></div><label for="note">Anything we should change? <span class="muted">(needed if you ask for changes)</span></label><textarea id="note"></textarea><div class="row"><button class="primary" id="yes" type="button">Approve this month</button><button id="no" type="button">Ask for changes</button></div>`;
  const who = $("who"), seen = $("seen"), note = $("note"), yes = $("yes"), no = $("no");
  who.value = S.name; seen.checked = !!S.ok; note.value = S.comment;
  const sync = () => { yes.disabled = !(S.name.trim() && S.ok); no.disabled = !(S.name.trim() && S.comment.trim()); };
  who.addEventListener("input", () => { S.name = who.value; save(); sync(); });
  seen.addEventListener("change", () => { S.ok = seen.checked; save(); sync(); });
  note.addEventListener("input", () => { S.comment = note.value; save(); sync(); });
  yes.addEventListener("click", () => { S.decided = decision("approve"); save(); renderDecide(); });
  no.addEventListener("click", () => { S.decided = decision("changes"); save(); renderDecide(); });
  sync();
}
renderDecide();
}
</script>
<script type="module">const h=self.claude?.hot,$=i=>document.getElementById(i),v=e=>/checkbox|radio/.test(e.type)?e.checked:e.value,was={},t={},L=new Promise(r=>addEventListener('DOMContentLoaded',r)).then(()=>document.querySelectorAll('input,textarea,select').forEach(e=>{if(/^[cr]|-o/.test(e.type)||!/[^a-z](file|select-m.*|pass(wd|words?|code|phrase|port)?|pwd|[a-z]*(secret|token)|(api|private)[\W_]*keys?|cc(n.*)?|(credit|debit)?card(n.*)?|cv[vc]|security[\W_]*(code|num.*)|ssn|iban|pin(code)?|t?otp|(account|routing)[\W_]*n(um(ber)?|o)|one-time)[^a-z]/i.test(['',e.type,e.id,e.name,e.autocomplete,e.ariaLabel,e.placeholder,e.labels?.[0]?.textContent,''].join().replace(/[A-Z]+/g,c=>' '+c)))was[e.id]=v(e)}));let n=0;for(const x of['keydown','pointerdown'])addEventListener(x,e=>e.isTrusted&&(n=0),true);addEventListener('input',e=>{t[e.target.id]=1;h?.snapshot(()=>({_:Object.keys(t).filter(i=>i in was&&$(i)).map(i=>[i,was[i],v($(i))]),n:n+1}))},true);h?.ready(async d=>{await L;if((n=d.n|0)<9)d._?.forEach(([i,a,b])=>{const e=$(i),c=e&&v(e);if(e&&was[i]===a&&c!==b)if(b===!!b)e.click();else if(e.value=b,e.value!==b)e.value=c;else for(const x of['input','change'])e.dispatchEvent(new Event(x,{bubbles:true}))})})</script>
</body>
</html>
"""


def build(rd: Path, out: Path | None = None) -> Path:
    data = payload(rd)
    out = out or rd / "client.html"
    title = f"{data['brand']} — this month's plan"
    search = (f"A short page for {data['brand']} to review and approve this month's work on how AI assistants "
              "recommend the brand. It shows the current share of AI answers, the pages that will change with "
              "before-and-after views, the emails sent in the brand's name and a few optional questions, then an "
              "approve or ask-for-changes step. Calm map-like colours with a blue header band.")
    esc = lambda x: x.replace("&", "&amp;").replace("<", "&lt;").replace('"', "&quot;")
    out.write_text(PAGE.replace("__TITLE__", esc(title)).replace("__SEARCH__", esc(search))
                   .replace("__DATA__", approval_app.safe_json(data)), encoding="utf-8")
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Write the client's approval page (client.html) for a GEO run.")
    ap.add_argument("run_dir")
    ap.add_argument("--out", help="Output file (default RUN_DIR/client.html)")
    a = ap.parse_args(argv)
    try:
        out = build(Path(a.run_dir), Path(a.out) if a.out else None)
    except SystemExit as e:
        print(e, file=sys.stderr)
        return 2
    except (OSError, ValueError, KeyError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    print(f"client page written: {out} ({out.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
