#!/usr/bin/env python3
"""approval_packet.py - the one-page Click-2 packet (APPROVAL.md + approval.html).

    approval_packet.py RUN_DIR            # rebuild the packet from a finished Click-1 run

Built for a non-expert who must decide in under ten minutes. Top to bottom:

  1. The decision: what approving does, in numbers (site changes, emails, recipients), the cost so
     far and of execution, the risk, and the one-command rollback. Reading time is estimated.
  2. NEEDS-INPUT form: every fact the system would not guess (held products, brand facts, bylines).
     Filling it produces ``answers.json`` for the next Click 1; approval never releases these facts.
  3. Site changes with before/after previews (``preview/*.html``) and title/meta diffs.
  4. Every outbound email verbatim with its recipient and where the address was published.
  5. Steps left to people (things that cannot be automated safely or legally).
  6. The plan, audit and quality reports, folded away.

``approval.json`` records SHA-256 fingerprints of ``plan.json`` and ``changeset.json``; Click 2 and
the executor refuse to run if either file changed after the packet was written.

Exit codes: 0 written · 2 not a run directory.
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

WPM = 230  # reading speed for the time estimate


def rj(path: Path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest() if path.exists() else ""


def esc(s) -> str:
    return html.escape(str(s if s is not None else ""))


def md_to_html(md: str) -> str:
    """Minimal markdown → HTML (headings, lists, tables, bold, code) for the folded plan section."""
    out, in_table, in_list = [], False, False

    def inline(s: str) -> str:
        s = html.escape(s)
        s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
        return re.sub(r"`(.+?)`", r"<code>\1</code>", s)

    for line in md.splitlines():
        if line.startswith("|"):
            cells = [c.strip() for c in line.strip("|").split("|")]
            if set("".join(cells)) <= set("-: "):
                continue
            tag = "th" if not in_table else "td"
            if not in_table:
                out.append("<table>")
                in_table = True
            out.append("<tr>" + "".join(f"<{tag}>{inline(c)}</{tag}>" for c in cells) + "</tr>")
            continue
        if in_table:
            out.append("</table>")
            in_table = False
        m = re.match(r"^(\s*)(?:[-*]|\d+\.)\s+(.*)", line)
        if m:
            if not in_list:
                out.append("<ul>")
                in_list = True
            out.append(f"<li>{inline(m.group(2))}</li>")
            continue
        if in_list:
            out.append("</ul>")
            in_list = False
        h = re.match(r"^(#{1,3})\s+(.*)", line)
        if h:
            n = min(len(h.group(1)) + 2, 5)
            out.append(f"<h{n}>{inline(h.group(2))}</h{n}>")
        elif line.strip():
            out.append(f"<p>{inline(line)}</p>")
    if in_table:
        out.append("</table>")
    if in_list:
        out.append("</ul>")
    return "".join(out)


CSS = ("body{font:15px/1.55 system-ui,-apple-system,Segoe UI,sans-serif;max-width:1040px;margin:2rem auto;"
       "padding:0 1.25rem;color:#1c1f24}h1{font-size:1.6rem;margin-bottom:.2rem}h2{margin-top:2.2rem;"
       "border-bottom:1px solid #e3e6ea;padding-bottom:.3rem}table{border-collapse:collapse;width:100%;"
       "margin:.8rem 0;font-size:.92rem}th,td{border:1px solid #e3e6ea;padding:.4rem .55rem;text-align:left;"
       "vertical-align:top}th{background:#f5f7f9}code{background:#f1f3f5;padding:.1rem .3rem;border-radius:4px}"
       ".decision{border:2px solid #2f6f4f;border-radius:10px;padding:1rem 1.3rem;background:#f3faf6}"
       ".blocked{border-color:#a33;background:#fdf3f3}.muted{color:#5b636b;font-size:.9rem}"
       ".email{border:1px solid #e3e6ea;border-radius:8px;padding:.6rem .9rem;margin:.8rem 0}"
       ".email pre{white-space:pre-wrap;font:14px/1.5 ui-monospace,Menlo,monospace;background:#fafbfc;padding:.6rem;"
       "border-radius:6px;margin:.4rem 0}del{color:#a33}ins{color:#1d6b3b;text-decoration:none}"
       "label{display:block;margin:.5rem 0 .15rem;font-weight:600}input,textarea{width:100%;padding:.35rem;"
       "font:inherit;box-sizing:border-box}button{font:inherit;padding:.5rem 1rem;margin-top:.8rem;cursor:pointer}"
       "details{margin:.6rem 0}summary{cursor:pointer;font-weight:600}"
       "@media(prefers-color-scheme:dark){body{background:#15171a;color:#e6e8eb}th{background:#22262b}"
       "th,td,h2,.email{border-color:#2f343a}code,.email pre{background:#22262b}.decision{background:#14241b}"
       ".blocked{background:#2a1616}.muted{color:#9aa3ab}input,textarea{background:#1c1f23;color:inherit;"
       "border:1px solid #2f343a}}")

FORM_JS = """
document.getElementById('dl').addEventListener('click', function () {
  var out = {product_answers: {}, brand_answers: {}, confirmed_by: document.getElementById('who').value};
  document.querySelectorAll('[data-q]').forEach(function (el) {
    var v = el.value.trim(); if (!v) return;
    var q = JSON.parse(el.getAttribute('data-q'));
    if (q.scope === 'product') { (out.product_answers[q.handle] = out.product_answers[q.handle] || {})[q.key] = v; }
    else { out.brand_answers[q.key] = {value: v, confirmed_by: out.confirmed_by}; }
  });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], {type: 'application/json'}));
  a.download = 'answers.json'; a.click();
});
"""


def needs_input(rd: Path) -> list[dict]:
    """Every question the system would not guess, grouped and de-duplicated."""
    qs, seen = [], set()

    def add(q):
        k = (q["scope"], q.get("handle"), q["key"])
        if k not in seen:
            seen.add(k)
            qs.append(q)

    cat = rj(rd / "assets" / "catalog" / "rewrites" / "index.json", {}) or {}
    for p in cat.get("products", []):
        for f in p.get("needs_input") or []:
            add({"scope": "product", "handle": p["handle"], "key": f["key"], "label": f["label"],
                 "why": f"product page held until confirmed ({f.get('hint') or 'from the label'})"})
    prof = rj(rd / "brand_profile.json", {}) or {}
    for n in prof.get("needs_input", []):
        add({"scope": "brand", "key": n["field"], "label": n["field"].replace("_", " ").capitalize(),
             "why": n.get("question", "")})
    content = rj(rd / "assets" / "content" / "pages" / "index.json", {}) or {}
    for a in content.get("assets", []):
        rec = rj(rd / "assets" / "content" / "pages" / f"{a['id']}.json", {}) or {}
        if a.get("status") == "ready" and rec.get("author_needed"):
            add({"scope": "brand", "key": "author", "label": "Who should sign your articles?",
                 "why": "A name and their relevant expertise. Until then, articles are published under the brand."})
        if a.get("status") == "ready" and rec.get("author_needs_confirmation"):
            add({"scope": "brand", "key": "byline", "label": f"Byline: may articles be signed '{rec.get('author')}'?",
                 "why": "until confirmed, articles are published under the brand name (type 'confirmed')"})
    for n in (rj(rd / "assets" / "manifest.json", {}) or {}).get("needs_input", []):
        add({"scope": "brand", "key": n["field"], "label": n["field"].replace("_", " "), "why": n.get("why", "")})
    why = ((rj(rd / "reading" / "checked.json", {}) or {}).get("readings") or {}).get("why-lost") or {}
    for r in why.get("reasons", []):
        if r.get("ask_client"):
            slug = re.sub(r"[^a-z0-9]+", "-", r["reason"].lower()).strip("-")[:40]
            add({"scope": "brand", "key": f"strength.{slug}", "label": r["ask_client"],
                 "why": "AI assistants recommend other brands for this. Answer in one sentence we can quote, or leave "
                        "it blank."})
    return qs


def held_assets(rd: Path) -> list[tuple[str, str]]:
    out = []
    for p in (rj(rd / "assets" / "catalog" / "rewrites" / "index.json", {}) or {}).get("products", []):
        if p["status"] == "held":
            out.append((f"product {p['handle']}", "; ".join(p["reasons"])))
    for a in (rj(rd / "assets" / "content" / "pages" / "index.json", {}) or {}).get("assets", []):
        if a["status"] == "held":
            out.append((f"page {a['id']}", "; ".join(a["reasons"])))
    for s in (rj(rd / "assets" / "pr" / "sequences.json", {}) or {}).get("sequences", []):
        if s.get("status") != "ready":
            out.append((f"pitch to {s.get('outlet')}", s.get("status", "held") + (": " + s["reason"] if
                                                                                    s.get("reason") else "")))
    return out


def write(rd: Path, plan_md: str = "", gate: dict | None = None) -> dict:
    rd = Path(rd)
    crawl = rj(rd / "crawl.json")
    if not isinstance(crawl, dict):
        raise ValueError(f"{rd} is not a run directory")
    gate = gate or rj(rd / "gate.json", {}) or {}
    cs = rj(rd / "changeset.json", {"ops": [], "changes": [], "human_steps": [], "counts": {}})
    seq = rj(rd / "assets" / "pr" / "sequences.json", {}) or {}
    runinfo = rj(rd / "run.json", {}) or {}
    prof = rj(rd / "brand_profile.json", {}) or {}
    brand = prof.get("brand") or crawl["host"]
    spend = runinfo.get("spend") or {}
    emailed = {o["payload"]["sequence_id"] for o in cs["ops"] if o["connector"] == "email"}
    ready_seq = [s for s in seq.get("sequences", []) if s.get("sequence_id") in emailed]
    emails = [o for o in cs["ops"] if o["connector"] == "email"]
    site = [c for c in cs["changes"] if c["kind"].startswith(("product", "page", "data"))]
    other = [c for c in cs["changes"] if c not in site]
    qs = needs_input(rd)
    held = held_assets(rd)
    status = "pending" if gate.get("status") == "pass" else "blocked"
    approval = {"status": status, "plan_sha256": sha(rd / "plan.json"),
                "changeset_sha256": sha(rd / "changeset.json"),
                **({"experiment_sha256": sha(rd / "experiment.json")} if (rd / "experiment.json").exists() else {}),
                "created": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    (rd / "approval.json").write_text(json.dumps(approval, indent=2) + "\n", encoding="utf-8")

    reversible = sum(1 for o in cs["ops"] if not o.get("irreversible"))
    first_send = min((o["payload"].get("send_after") or "" for o in emails), default="")
    last_send = max((o["payload"].get("send_after") or "" for o in emails), default="")
    cost_line = (f"Research so far: ${spend.get('spent_usd', 0):.2f} of the ${spend.get('cap_usd', 0):.2f} cap "
                 f"({spend.get('calls', 0)} AI-engine calls, {runinfo.get('transport', 'live')}). Execution: "
                 f"store, feed, Search Console, GA4 and IndexNow calls are free; {len(emails)} emails go through your "
                 "own mailbox. No paid placements or ads.")
    risk_line = (f"{reversible} of {len(cs['ops'])} operations are reversible. Site changes go to a copy of your live "
                 "theme first, are checked by re-crawling, and the copy only goes live if every check passes; any "
                 f"failed check undoes that service's changes automatically. Not reversible: {len(emails)} emails "
                 "(stop automatically when someone replies or opts out) and one search-engine ping.")
    rollback = f"python3 scripts/executor.py {rd} --rollback"

    # ---------------------------------------------------------------- markdown twin
    md = [f"# Approve this month's GEO work — {brand}", "",
          f"**Approving will:** update {sum(1 for c in site if c['kind'] == 'product')} product pages, publish or "
          f"update {sum(1 for c in site if c['kind'] != 'product')} pages, install robots.txt and sourced "
          f"structured data, upsert the Merchant feed, add an 'AI Assistants' channel in GA4, and send "
          f"{len(emails)} emails ({len(ready_seq)} recipients, 3 touches each, {first_send} → {last_send}).", "",
          f"**Gate:** {gate.get('status', '?').upper()} · **Held back (not approved by this click):** "
          f"{len(held)} items · **Questions for you:** {len(qs)}", "",
          f"**Cost:** {cost_line}", "", f"**Risk:** {risk_line}", "", f"**Rollback:** `{rollback}`", ""]
    if gate.get("blockers"):
        md += ["## BLOCKERS — cannot be approved yet", ""] + [f"- {b}" for b in gate["blockers"]] + [""]
    md += ["## Questions for you (NEEDS-INPUT)", "",
           "Approval never releases these. Answer them in approval.html to get answers.json, then re-run Click 1 with "
           "`--answers answers.json`.", ""]
    md += [f"- **{q['label']}**{' — ' + q['handle'] if q.get('handle') else ''}: {q['why']}" for q in qs] + [""]
    md += ["## Site changes", "", "| Change | URL | What | Preview |", "|---|---|---|---|"]
    md += [f"| {c['kind']} | {c['url']} | {c['summary']} | {c.get('preview') or '—'} |" for c in cs["changes"]] + [""]
    md += ["## Outbound email (verbatim)", ""]
    for o in emails:
        p = o["payload"]
        md += [f"### To {p['to']} — touch {p['touch']}, not before {p.get('send_after')}", "",
               f"Subject: {p['subject']}", "", "```", p["body"], "```", ""]
    md += ["## Held back", ""] + [f"- {a}: {r}" for a, r in held] + [""]
    md += ["## Left to people", ""] + [f"- **{h['what']}** — {h['why']}" for h in cs.get("human_steps", [])] + [""]
    ar = rj(rd / "measurement" / "agent_ready.json")
    if ar:
        md += [f"## Ready for AI shopping agents: {ar['score']}/100", ""] + [
            f"- **{c['id']} {c['title']}** ({c['severity']}): {c['evidence']}. Fix: {c['fix']}" for c in ar.get("fixes", [])[:6]] + [""]
    aa = rj(rd / "measurement" / "answer_audit.json")
    if aa and aa.get("fix_list"):
        md += ["## What AI gets wrong about the brand", ""] + [
            f"- **{f['field']}**: AI says {f['ai_says']} ({f['occurrences']}x on {len(f['engines'])} engines); sourced: "
            f"{(f['correct_sourced_value'] or [{}])[0].get('value', '-')}; fix: {(f.get('remediation') or ['-'])[0]}"
            for f in aa["fix_list"][:5]] + ["", "Full list: measurement/answer_audit.md", ""]
    cb = rj(rd / "assets" / "offsite" / "community_brief.json")
    if cb and cb.get("opportunities"):
        md += ["## Off-site opportunities (top 5)", ""] + [f"- {o['channel']}: {o['url']} - {o['action']}"
                                                           for o in cb["opportunities"][:5]] + [
            "", "Drafted replies are human-only: assets/offsite/community_brief.md", ""]
    md += ["---", "", plan_md, "", f"**Click 2:** `python3 scripts/geo_autopilot.py approve {rd}`", "",
           f"Plan fingerprint `{approval['plan_sha256'][:16]}` · changeset `{approval['changeset_sha256'][:16]}`"]
    md_text = "\n".join(md) + "\n"
    (rd / "APPROVAL.md").write_text(md_text, encoding="utf-8")

    # ---------------------------------------------------------------- one-page HTML
    # time to decide: read the decision box, glance at each site change and preview, skim each first email.
    # Answering questions is not needed to approve (unanswered facts simply stay held), so it is shown apart.
    decision_words = len(" ".join(md[:md.index("## Questions for you (NEEDS-INPUT)")]).split())
    recipients = len({o["payload"]["to"] for o in emails})
    minutes = max(3, round(decision_words / WPM + len(site) * 0.3 + len(other) * 0.1 + recipients * 0.45 +
                           len(held) * 0.05 + 0.5))
    answer_minutes = max(1, round(len(qs) * 0.5)) if qs else 0
    # the client app (approval_app.py) shows the same decision box; the fingerprints are unchanged
    approval["summary"] = {"cost": cost_line, "risk": risk_line, "rollback": rollback, "minutes": minutes,
                           "answer_minutes": answer_minutes, "site_changes": len(site), "emails": len(emails),
                           "recipients": recipients, "first_send": first_send, "last_send": last_send,
                           "held": len(held), "questions": len(qs)}
    (rd / "approval.json").write_text(json.dumps(approval, indent=2) + "\n", encoding="utf-8")
    h = [f"<h1>Approve this month's GEO work — {esc(brand)}</h1>",
         f"<p class='muted'>{esc(crawl['host'])} · prepared {approval['created'][:10]} · about {minutes} minutes to "
         "review" + (f" · answering the questions takes about {answer_minutes} more (optional)" if qs else "")
         + "</p>",
         f"<div class='decision{' blocked' if status == 'blocked' else ''}'>"
         + ("<p><strong>Cannot be approved yet:</strong></p><ul>" + "".join(f"<li>{esc(b)}</li>"
            for b in gate.get("blockers", [])) + "</ul>" if status == "blocked" else "")
         + "<p><strong>Approving will</strong></p><ul>"
         f"<li>update <strong>{sum(1 for c in site if c['kind'] == 'product')}</strong> product pages and publish or "
         f"update <strong>{sum(1 for c in site if c['kind'] != 'product')}</strong> pages "
         "(<a href='#site'>see each one, before and after</a>)</li>"
         "<li>install robots.txt and sourced structured data; update the Merchant feed; add an AI Assistants "
         "channel in GA4</li>"
         f"<li>send <strong>{len(emails)}</strong> emails to <strong>{len(ready_seq)}</strong> journalists and "
         f"editors, between {esc(first_send)} and {esc(last_send)} (<a href='#email'>read every one</a>)"
         + (f"; {len(cs.get('deferred_outreach') or [])} more pitches are ready for next month's packet"
            if cs.get("deferred_outreach") else "") + "</li></ul>"
         f"<p><strong>Not approved by this click:</strong> {len(held)} held items and {len(qs)} questions "
         "(<a href='#input'>answer them</a>). Nothing that is unconfirmed is published.</p>"
         f"<p><strong>Cost.</strong> {esc(cost_line)}</p><p><strong>Risk.</strong> {esc(risk_line)}</p>"
         f"<p><strong>Rollback.</strong> <code>{esc(rollback)}</code> restores every reversible change.</p>"
         + (f"<p><strong>To approve:</strong> <code>python3 scripts/geo_autopilot.py approve {esc(rd)} --approver "
            "\"Your Name\"</code>. To reject: do nothing, or note what to change and re-run.</p>"
            if status == "pending" else "") + "</div>"]

    inp = ["<h2 id='input'>Questions for you</h2>",
          "<p class='muted'>The system does not guess facts. Answer what you can, download answers.json and re-run "
          "Click 1 with <code>--answers answers.json</code>. Blank answers stay held.</p><form onsubmit='return false'>",
          "<label for='who'>Your name (recorded as who confirmed)</label><input id='who'>"]
    groups: dict[str, list] = {}
    for i, q in enumerate(qs):
        groups.setdefault(q.get("handle") or "", []).append((i, q))
    for g, items in sorted(groups.items(), key=lambda kv: kv[0] != ""):
        inp.append(f"<details{' open' if not g else ''}><summary>{esc(g) + ' — product page held' if g else 'About the brand'}"
                   f" ({len(items)})</summary>")
        for i, q in items:
            data = esc(json.dumps({k: q.get(k) for k in ("scope", "handle", "key")}))
            inp.append(f"<label for='q{i}'>{esc(q['label'])}</label><div class='muted'>{esc(q['why'])}</div>"
                       f"<input id='q{i}' data-q=\"{data}\">")
        inp.append("</details>")
    inp += ["<button id='dl' type='button'>Download answers.json</button></form>"]

    h += ["<h2 id='site'>Site changes</h2><table><tr><th>Change</th><th>Page</th><th>Before → after</th>"
          "<th>Preview</th></tr>"]
    for c in site:
        diff = ""
        if c.get("title_after"):
            diff = (f"<div><del>{esc(c.get('title_before'))}</del><br><ins>{esc(c['title_after'])}</ins></div>"
                    f"<div class='muted'>meta: <del>{esc(c.get('meta_before') or '(none)')}</del> → "
                    f"<ins>{esc(c.get('meta_after'))}</ins></div><div class='muted'>{esc(c.get('words_before'))} → "
                    f"{esc(c.get('words_after'))} words</div>")
        h.append(f"<tr><td>{esc(c['kind'])}</td><td><a href='{esc(c['url'])}'>{esc(c['url'])}</a><div class='muted'>"
                 f"{esc(c['summary'])}</div></td><td>{diff or '—'}</td><td>"
                 + (f"<a href='{esc(c['preview'])}'>before / after</a>" if c.get("preview") else "—") + "</td></tr>")
    h.append("</table><ul>" + "".join(f"<li><strong>{esc(c['kind'])}</strong>: {esc(c['summary'])}"
                                      + (f" (<a href='{esc(c['preview'])}'>preview</a>)" if c.get("preview") else "")
                                      + "</li>" for c in other) + "</ul>")

    h += ["<h2 id='email'>Every email, word for word</h2>",
          "<p class='muted'>Each address was published by the outlet on its own site. Sending stops for a recipient "
          "who replies or opts out. Follow-ups go only if there was no reply.</p>"]
    by_seq: dict[str, list] = {}
    for o in emails:
        by_seq.setdefault(o["payload"]["sequence_id"], []).append(o)
    src = {s["sequence_id"]: s for s in ready_seq}
    for sid, ops in by_seq.items():
        s = src.get(sid, {})
        first = ops[0]["payload"]
        h.append(f"<div class='email'><div><strong>To:</strong> {esc(s.get('to_name'))} &lt;{esc(first['to'])}&gt; "
                 f"· {esc(s.get('outlet'))} · address published at <a href='{esc(s.get('contact_source'))}'>"
                 f"{esc(s.get('contact_source'))}</a></div>")
        for o in ops:
            p = o["payload"]
            body = f"<div><strong>Touch {p['touch']}</strong> · not before {esc(p.get('send_after'))} · Subject: " \
                   f"{esc(p['subject'])}</div><pre>{esc(p['body'])}</pre>"
            h.append(body if p["touch"] == 1 else f"<details><summary>Follow-up {p['touch'] - 1}</summary>{body}"
                                                     "</details>")
        h.append("</div>")

    h += inp
    h += ["<h2>Held back (not published, not sent)</h2><ul>"] + \
         [f"<li><strong>{esc(a)}</strong> — {esc(r)}</li>" for a, r in held] + ["</ul>"]
    h += ["<h2>Left to people</h2><p class='muted'>Drafted, but posting or deciding is a human step.</p><ul>"] + \
         [f"<li><strong>{esc(x['what'])}</strong> — {esc(x['why'])}"
          + (f" <span class='muted'>({esc(', '.join(x['files']))})</span>" if x.get("files") else "") + "</li>"
          for x in cs.get("human_steps", [])] + ["</ul>"]
    h += ["<h2>Details</h2>", "<details><summary>The month's plan, audit and optimisation log</summary>",
          md_to_html(plan_md), "</details>",
          "<details><summary>Quality checks</summary><p>Red team: <a href='red_team.md'>red_team.md</a> · "
          "brand profile: <a href='brand_profile.md'>brand_profile.md</a> · audit: <a href='audit.md'>audit.md</a> · "
          "full changeset: <a href='changeset.json'>changeset.json</a></p></details>",
          f"<p class='muted'>Plan fingerprint {approval['plan_sha256'][:16]} · changeset "
          f"{approval['changeset_sha256'][:16]}. Approval is refused if either file changes after this page was "
          "made.</p>"]
    page = (f"<!doctype html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' "
            f"content='width=device-width,initial-scale=1'><title>Approve GEO work — {esc(brand)}</title>"
            f"<style>{CSS}</style></head><body>{''.join(h)}<script>{FORM_JS}</script></body></html>\n")
    (rd / "approval.html").write_text(page, encoding="utf-8")
    return {"status": status, "minutes": minutes, "answer_minutes": answer_minutes, "questions": len(qs), "held": len(held), "emails": len(emails),
            "site_changes": len(site), "approval": approval}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Rebuild the one-page approval packet for a Click-1 run.")
    ap.add_argument("run_dir")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    try:
        r = write(Path(a.run_dir))
    except (ValueError, OSError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    if a.format == "json":
        print(json.dumps(r))
    else:
        print(f"packet {r['status']}: {r['site_changes']} site changes, {r['emails']} emails, {r['questions']} "
              f"questions, {r['held']} held · ~{r['minutes']} min to review")
    return 0


if __name__ == "__main__":
    sys.exit(main())
