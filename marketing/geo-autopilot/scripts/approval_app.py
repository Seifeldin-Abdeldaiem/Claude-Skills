#!/usr/bin/env python3
"""approval_app.py — client-friendly approval app for a GEO autopilot run.

Turns a run directory (from `geo_autopilot.py run`) into ONE self-contained HTML
file styled after Apple's macOS / iOS interface: sidebar, grouped lists, sheets,
light + dark mode, phone layout with a tab bar. No network, no external fonts,
no build step. The client reviews the plan, previews every file, answers the
facts form and presses Approve (or Request Changes). The page records a decision
file bound to the plan's SHA-256; `accept` verifies it and runs Click 2.

    python3 approval_app.py build  RUN_DIR [--out FILE] [--submit-url URL]
    python3 approval_app.py accept RUN_DIR DECISION.json [--json]

Exit codes: 0 ok · 1 decision rejected (hash mismatch, blocked gate, bad file) · 2 usage error.
Standard library only.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import approval_packet  # noqa: E402  (shared NEEDS-INPUT questions and held-asset list)
import ai_services  # noqa: E402
import experiment  # noqa: E402
import fact_sheet  # noqa: E402

MAX_FILE_CHARS = 60_000
ROLE_NAMES = {"dev": "Developer", "content": "Content", "ops": "Operations", "pr": "PR", "analyst": "Analyst"}
FACT_FORM = {
    "facts.return_window_days": {"label": "Return window", "help": "Days a customer has to return an order. Enter 0 if you don't accept returns.", "kind": "number"},
    "facts.return_fees_schema": {"label": "Who pays for returns", "kind": "select", "options": [
        ["FreeReturn", "Free returns"], ["ReturnFeesCustomerResponsibility", "Customer pays return shipping"],
        ["ReturnsNotAccepted", "Returns not accepted"]]},
    "facts.founded": {"label": "Year founded", "kind": "number"},
    "facts.headquarters": {"label": "Headquarters (city, country)", "kind": "text"},
    "facts.manufacturing": {"label": "Where the products are made", "kind": "text"},
    "facts.free_shipping_threshold": {"label": "Free-shipping threshold", "kind": "number"},
    "logo_url": {"label": "Logo URL", "kind": "text"},
    "contact_email": {"label": "Public contact email", "kind": "text"},
}


def jload(p: Path, default=None):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def rel_asset(path: str, assets: Path) -> str | None:
    if not path:
        return None
    p = Path(path)
    try:
        return str(p.relative_to(assets)) if p.is_absolute() else str(p)
    except ValueError:
        return p.name


def collect_files(assets: Path) -> list[dict]:
    out = []
    if not assets.is_dir():
        return out
    for f in sorted(assets.rglob("*")):
        if not f.is_file() or f.name in ("manifest.json", "needs_input.json"):
            continue
        rel = f.relative_to(assets)
        try:
            text = f.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        out.append({"path": str(rel), "group": rel.parts[0] if len(rel.parts) > 1 else "other",
                    "name": f.name, "size": f.stat().st_size, "hold": "NEEDS-INPUT" in text,
                    "text": text[:MAX_FILE_CHARS], "truncated": len(text) > MAX_FILE_CHARS})
    return out


# ---- plain words for the Site Changes page. The changeset and the writers record results in shorthand
# ("7/7 claims sourced, voice 73"); people read these sentences, and the shorthand stays under "System notes".

FACT_WORD = {"dimensions": "size", "materials": "materials", "weight": "weight", "care": "care instructions",
             "whats_included": "what’s included"}


def listed(words: list[str]) -> str:
    return words[0] if len(words) == 1 else ", ".join(words[:-1]) + " and " + words[-1] if words else ""


def count(n: int, one: str, many: str | None = None) -> str:
    return f"{n} {one if n == 1 else many or one + 's'}"


def plain_change(c: dict, names: dict[str, str]) -> dict:
    """{name, plain} for one change. Anything not recognised keeps its own summary: better odd than wrong."""
    kind, s = c.get("kind") or "", c.get("summary") or ""
    path = re.sub(r"^https?://[^/]+", "", c.get("url") or "") or "/"
    if kind == "robots.txt":
        return {"name": "Let AI assistants read the store",
                "plain": "Updates the small file that tells AI search tools which pages they may visit."}
    if kind == "structured data" and (m := re.search(r"\((\d+) sourced entities\); (\d+) unsourced", s)):
        out = int(m[2])
        return {"name": "Label the store’s facts for AI",
                "plain": "Adds labels shoppers don’t see, so AI can read details like prices and returns without guessing."
                         + (f" {count(out, 'detail')} left out because we have no proof for {'it' if out == 1 else 'them'} yet." if out else "")}
    if kind == "merchant feed" and (m := re.match(r"(\d+) offers? upserted .*left out: (\d+)\)", s)):
        n, out = int(m[1]), int(m[2])
        return {"name": "Update the products Google sees",
                "plain": f"Sends Google {count(n, 'product listing')} with the right prices."
                         + (f" {count(out, 'listing')} left out, for example because the price was missing." if out else "")}
    if kind == "analytics":
        who = re.search(r"\((.+)\)", s)
        return {"name": "Count visits from AI", "plain": "Adds a group in Google Analytics for shoppers who come from "
                + (listed(who[1].split(", ")) if who else "AI assistants") + "."}
    if kind.startswith("page") and (m := re.search(r": (\d+) words, (\d+)/(\d+) claims sourced", s)):
        got, of = int(m[2]), int(m[3])
        by = re.search(r"byline '(.+?)' waits for confirmation; published under (.+)$", s)
        bits = ["Rewrites an existing page." if kind == "page update" else "Adds a new page."]
        if of:
            bits.append(f"All {of} facts on it have a source." if got == of and of > 1 else f"{got} of {count(of, 'fact')} on it {'has' if got == 1 else 'have'} a source.")
        if by:
            bits.append(f"It goes out under {by[2]}’s name until {by[1]} agrees to be named as the writer.")
        return {"name": c.get("title") or path, "plain": " ".join(bits)}
    if kind == "product" and (m := re.match(r"score (\d+) → (\d+)", s)):
        return {"name": names.get(c.get("handle") or "") or c.get("title_after") or path,
                "plain": f"Rewrites this product page. Its AI readiness goes from {m[1]} to {m[2]} out of 100."}
    if kind == "data page":
        return {"name": c.get("title") or path, "plain": "Adds a page of figures that AI assistants and editors can quote."}
    return {}


def plain_held(what: str, why: str, names: dict[str, str], facts: list[dict]) -> dict:
    """{group: facts|pages|emails, name, plain}: what waits and what would release it."""
    if what.startswith("product "):
        h = what.removeprefix("product ")
        need = [FACT_WORD.get(f["field"].split(":")[-1], f["label"].split(" (")[0].lower()) for f in facts if f.get("group") == h]
        name = names.get(h) or h.replace("-", " ").capitalize()
        if need:
            return {"group": "facts", "name": name, "plain": f"Needs the {listed(need)}."}
        return {"group": "pages", "name": name, "plain": held_reason(why)}
    if what.startswith("page "):
        pid = what.removeprefix("page ")
        name = f"Guide to {pid[6:].replace('-', ' ')}" if pid.startswith("guide-") else pid.replace("-", " ").capitalize()
        return {"group": "pages", "name": name, "plain": held_reason(why)}
    if what.startswith("pitch to "):
        r = re.sub(r"^held: ?", "", why)
        r = re.sub(r"^(nothing relevant to offer this article yet|not a fit for this article): ", "", r)
        return {"group": "emails", "name": what.removeprefix("pitch to "), "plain": r if r and r != "held" else "It isn’t ready to send."}
    return {"group": "pages", "name": what, "plain": why}


def held_reason(why: str) -> str:
    for pat, say in ((r"only one product in this category", "A buying guide needs at least two products to compare, and the store has one of this kind."),
                     (r"fact-check error", "Some of it couldn’t be confirmed, so we’re not using it."),
                     (r"no sourced material", "We don’t have enough confirmed facts to write it yet."),
                     (r"still failing", "It still leaves out details AI looks for."),
                     (r"voice score", "It doesn’t sound enough like the brand yet."),
                     (r"editor issue", "The writing needs another edit.")):
        if re.search(pat, why):
            return say
    return why


def build_payload(rd: Path, submit_url: str | None, revenue_path: str | None = None) -> dict:
    need = ["approval.json", "plan.json", "audit.json", "prompts.json", "gate.json"]
    missing = [n for n in need if not (rd / n).exists()]
    if missing:
        raise SystemExit(f"error: {rd} is not a GEO run directory (missing {', '.join(missing)})")
    approval, plan, audit = jload(rd / "approval.json"), jload(rd / "plan.json"), jload(rd / "audit.json")
    prompts, gate = jload(rd / "prompts.json"), jload(rd / "gate.json")
    crawl, intake = jload(rd / "crawl.json", {}), jload(rd / "intake.json", {})
    research = jload(rd / "research.json", {}) or {}
    assets = rd / "assets"
    manifest = jload(assets / "manifest.json", {}) or {}
    cat = jload(assets / "catalog" / "catalog_scores.json", {}) or {}
    needs = jload(assets / "needs_input.json", []) or []
    titles = {t["id"]: t["title"] for t in plan["tasks"]}
    tasks = [{"id": t["id"], "title": t["title"], "week": t["week"], "start": t.get("start"), "due": t.get("due"),
              "role": t["role"], "hours": t["hours"], "deliverable": t.get("deliverable", ""),
              "acceptance": t.get("acceptance", ""), "prereqs": [titles.get(p, p) for p in t.get("prereqs", [])],
              "prompts": len(t.get("prompt_ids", [])), "asset": rel_asset(t.get("asset", ""), assets)}
             for t in plan["tasks"]]
    facts = []
    for q in approval_packet.needs_input(rd):
        field = f"product:{q['handle']}:{q['key']}" if q["scope"] == "product" else f"brand:{q['key']}"
        topic = q["key"].removeprefix("promise.")
        spec = FACT_FORM.get(q["key"], {"label": fact_sheet.LABEL.get(topic, q["label"]) if topic != q["key"] else q["label"], "kind": "text"})
        facts.append({"field": field, "help": q.get("why", ""), "group": q.get("handle") or "", **spec})
    changeset = jload(rd / "changeset.json", {}) or {}
    names = {p.get("handle"): p.get("title") for p in cat.get("products", [])}
    previews = {}
    for c in changeset.get("changes", []):
        pv = c.get("preview")
        if pv and (rd / pv).is_file():
            previews[pv] = (rd / pv).read_text(encoding="utf-8")[:MAX_FILE_CHARS]
    seqs = {sq["sequence_id"]: sq for sq in (jload(assets / "pr" / "sequences.json", {}) or {}).get("sequences", [])}
    emails: dict[str, dict] = {}
    for o in changeset.get("ops", []):
        if o.get("connector") != "email":
            continue
        pl = o["payload"]
        sq = seqs.get(pl.get("sequence_id"), {})
        e = emails.setdefault(pl["sequence_id"], {"to": pl["to"], "to_name": sq.get("to_name"), "outlet": sq.get("outlet"),
                                                  "contact_source": sq.get("contact_source"), "touches": [],
                                                  "article": sq.get("article"), "headline": sq.get("headline"),
                                                  "about": (sq.get("reading") or {}).get("about"),
                                                  "mentions_us": sq.get("mentions_us")})
        e["touches"].append({k: pl.get(k) for k in ("touch", "send_after", "subject", "body")})
    return {
        "brand": manifest.get("brand") or research.get("brand") or crawl.get("host", "Store"),
        "host": crawl.get("host", ""), "url": crawl.get("url") or intake.get("url", ""), "platform": audit.get("platform", ""),
        "objective": plan.get("objective", ""), "start": plan.get("start"), "end": plan.get("end"),
        "created": approval.get("created"), "status": approval.get("status"), "plan_sha256": approval.get("plan_sha256"),
        "gate": gate, "training_bots": manifest.get("training_bots", intake.get("training_bots", "allow")),
        "services": ai_services.overview(rd),
        "agent_checkout": manifest.get("agent_checkout", intake.get("agent_checkout", "allow")),
        "audit": {"score": audit["score"], "grade": audit["grade"], "pillars": audit["pillar_scores"],
                  "checks": [{k: c.get(k) for k in ("id", "pillar", "severity", "title", "status", "evidence", "fix")}
                             for c in audit["checks"]]},
        "plan": {"tasks": tasks, "capacity": plan.get("capacity_per_week", {}), "load": plan.get("weekly_load", {}),
                 "iterations": plan.get("iterations", []), "total_hours": plan.get("total_hours"),
                 "coverage": plan.get("prompt_coverage"), "scope": plan.get("scope", {}),
                 "deferred": [d["title"] for d in plan.get("deferred", []) if d.get("value", 0) > 0]},
        "prompts": {"count": prompts["count"], "by_intent": prompts.get("by_intent", {}),
                    "unbranded_share": prompts.get("unbranded_share"),
                    "items": [{k: p.get(k) for k in ("id", "text", "intent", "stage", "weight", "branded")} for p in prompts["prompts"]]},
        "catalog": {"avg": cat.get("avg_score"), "batch": cat.get("batch", []),
                    "products": [{k: p.get(k) for k in ("handle", "title", "url", "score", "issues")} for p in cat.get("products", [])]},
        "files": collect_files(assets), "facts": facts, "roles": ROLE_NAMES, "submit_url": submit_url,
        "revenue": jload(Path(revenue_path), None) if revenue_path else jload(rd / "ai_revenue.json", None),
        "changeset_sha256": approval.get("changeset_sha256"), "summary": {k: re.sub(r"/\S*/" + re.escape(rd.name), f"runs/{rd.name}", v.replace(str(rd), f"runs/{rd.name}")) if isinstance(v, str) else v  # no server paths in a shared page
                    for k, v in (approval.get("summary") or {}).items()},
        "changes": [{k: c.get(k) for k in ("kind", "url", "summary", "title", "title_before", "title_after", "meta_before",
                                          "meta_after", "words_before", "words_after", "preview")} | plain_change(c, names)
                    for c in changeset.get("changes", [])],
        "previews": previews, "emails": list(emails.values()),
        "held": [{"what": a, "why": r} | plain_held(a, r, names, facts) for a, r in approval_packet.held_assets(rd)],
        "proof_pairs": experiment.live_pairs(rd),
        "why_lost": (((jload(rd / "reading" / "checked.json", {}) or {}).get("readings") or {}).get("why-lost") or {})
        .get("reasons", []),
        "team_line": (jload(assets / "pr" / "sequences.json", {}) or {}).get("team_line", False),
        "human_steps": changeset.get("human_steps", []), "deferred_outreach": changeset.get("deferred_outreach", []),
    }


def safe_json(obj) -> str:
    return json.dumps(obj, ensure_ascii=False).replace("&", "\\u0026").replace("<", "\\u003c").replace(">", "\\u003e")


def themed_css() -> str:
    """Follow the OS theme, and also an explicit data-theme="light|dark" set on <html> by a host viewer."""
    light = re.search(r":root\{(.*?)\n\}", CSS, re.S).group(1)
    dark = re.search(r"@media \(prefers-color-scheme:dark\)\{:root\{(.*?)\n\}\}", CSS, re.S).group(1)
    seg_dark = ".seg button[aria-pressed=true]{background:rgba(255,255,255,.18);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 2px 8px rgba(0,0,0,.3)}"
    return (CSS + "\n:root[data-theme=dark]{color-scheme:dark;" + dark + "}\n:root[data-theme=dark] " + seg_dark
            + "\n:root[data-theme=light]{color-scheme:light;" + light + "}"
            + "\n:root[data-theme=light] .seg button[aria-pressed=true]{background:rgba(255,255,255,.75);box-shadow:inset 0 1px 0 #fff,0 2px 8px rgba(0,0,0,.12)}\n")


def cmd_build(a) -> int:
    rd = Path(a.run_dir)
    payload = build_payload(rd, a.submit_url, a.revenue)
    out = Path(a.out) if a.out else rd / "approval-app.html"
    write_html(out, payload)
    print(f"approval app written: {out} ({out.stat().st_size // 1024} KB, {len(payload['files'])} files embedded)")
    return 0


def write_html(out: Path, payload: dict, title: str | None = None, search: str | None = None) -> None:
    title_override, search_override = title, search
    title = f"Approve GEO plan — {payload['brand']}"
    search = "" if search_override else (f"A {len(payload['plan']['tasks'])}-task, four-week generative engine optimisation (GEO) plan prepared for "
              f"{payload['brand']}, waiting for the client's approval. The reader browses the plan, site audit, tracked AI "
              "prompts, products and prepared files, confirms a few facts and approves or requests changes. "
              "Styled like an Apple Liquid Glass app with a sidebar, grouped lists and sheets.")
    title, search = title_override or title, search_override or search
    import agency
    b = payload.get("agency") or agency.brand()
    payload["agency"] = b
    logo = (f'<img class="app-icon" src="{b["logo"]}" alt="" aria-hidden="true" style="object-fit:contain;background:#fff">'
            if b.get("logo") else '<div class="app-icon" aria-hidden="true"></div>')
    brand_css = (f":root{{--tint:{b['accent']};--tint-soft:color-mix(in srgb,{b['accent']} 8%,transparent);"
                 f"--on-tint:{b['on_accent']}}}@media (prefers-color-scheme:dark){{:root{{--tint:{b['accent_dark']};"
                 f"--tint-soft:color-mix(in srgb,{b['accent_dark']} 10%,transparent);--on-tint:{b['on_accent_dark']}}}}}"
                 f":root[data-theme=light]{{--tint:{b['accent']};--on-tint:{b['on_accent']}}}"
                 f":root[data-theme=dark]{{--tint:{b['accent_dark']};--on-tint:{b['on_accent_dark']}}}")
    esc = lambda x: x.replace("&", "&amp;").replace("<", "&lt;").replace('"', "&quot;")
    html_doc = (PAGE.replace("__TITLE__", esc(title)).replace("__SEARCH__", esc(search))
                .replace("__LOGO__", logo).replace("__BRAND__", esc(b["name"]))
                .replace("__CSS__", themed_css() + "\n" + brand_css).replace("__JS__", JS).replace("__DATA__", safe_json(payload)))
    out.write_text(html_doc, encoding="utf-8")


def cmd_accept(a) -> int:
    rd, dec_path = Path(a.run_dir), Path(a.decision)
    approval, dec = jload(rd / "approval.json"), jload(dec_path)
    problems = []
    if not approval:
        problems.append("run directory has no approval.json")
    if not isinstance(dec, dict):
        problems.append("decision file is not valid JSON")
    if not problems:
        current = sha(rd / "plan.json")
        if dec.get("plan_sha256") != approval.get("plan_sha256") or current != approval.get("plan_sha256"):
            problems.append("plan fingerprint does not match: the plan changed after the client reviewed it")
        cs = rd / "changeset.json"
        if approval.get("changeset_sha256") and (dec.get("changeset_sha256") != approval["changeset_sha256"]
                                                 or not cs.exists() or sha(cs) != approval["changeset_sha256"]):
            problems.append("changeset fingerprint does not match: the changes or emails changed after review")
        if dec.get("decision") not in ("approve", "changes"):
            problems.append("decision must be 'approve' or 'changes'")
        if not str(dec.get("approver", "")).strip():
            problems.append("decision has no approver name")
        if dec.get("decision") == "approve" and approval.get("status") == "blocked":
            problems.append("gate is blocked: this plan cannot be approved")
    result = {"run": str(rd), "accepted": not problems, "problems": problems}
    if not problems:
        dec["received"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        (rd / "client-decision.json").write_text(json.dumps(dec, indent=2), encoding="utf-8")
        facts = {k: v for k, v in (dec.get("facts") or {}).items() if str(v).strip() != ""}
        if facts:
            (rd / "confirmed_facts.json").write_text(json.dumps(facts, indent=2), encoding="utf-8")
            answers: dict = {"product_answers": {}, "brand_answers": {}, "confirmed_by": dec["approver"]}
            for k, v in facts.items():
                parts = k.split(":", 2)
                if parts[0] == "product" and len(parts) == 3:
                    answers["product_answers"].setdefault(parts[1], {})[parts[2]] = v
                else:
                    answers["brand_answers"][parts[-1]] = {"value": v, "confirmed_by": dec["approver"]}
            (rd / "answers.json").write_text(json.dumps(answers, indent=2), encoding="utf-8")
        result.update(decision=dec["decision"], approver=dec["approver"], facts_confirmed=sorted(facts),
                      task_notes=len(dec.get("task_notes") or {}))
        if dec["decision"] == "approve":
            cmd = [sys.executable, str(Path(__file__).with_name("geo_autopilot.py")), "approve", str(rd), "--approver", dec["approver"]]
            proc = subprocess.run(cmd, capture_output=True, text=True)
            result["click2_exit"] = proc.returncode
            result["click2_output"] = (proc.stdout + proc.stderr).strip()[-2000:]
            if proc.returncode != 0:
                result["accepted"] = False
                problems.append("geo_autopilot.py approve refused the plan")
        if facts:
            result["next"] = (f"Re-run Click 1 with --answers {rd / 'answers.json'}: held items are released "
                              "only once the confirmed facts are in the run.")
    if a.json:
        print(json.dumps(result, indent=2))
    else:
        if result["accepted"]:
            print(f"accepted: {result['decision']} by {result['approver']}")
            if result.get("facts_confirmed"):
                print(f"facts confirmed: {', '.join(result['facts_confirmed'])}")
            if result.get("click2_output"):
                print(result["click2_output"])
            if result.get("next"):
                print(result["next"])
        else:
            print("rejected:\n- " + "\n- ".join(problems))
    return 0 if result["accepted"] else 1


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build", help="Write the approval app HTML for a run")
    b.add_argument("run_dir")
    b.add_argument("--out", help="Output file (default RUN_DIR/approval-app.html)")
    b.add_argument("--submit-url", help="Optional HTTPS endpoint the page POSTs the decision to")
    b.add_argument("--revenue", help="ai_revenue.json from ai_revenue.py (default: RUN_DIR/ai_revenue.json if present)")
    b.set_defaults(fn=cmd_build)
    c = sub.add_parser("accept", help="Verify a client decision file and run Click 2 if approved")
    c.add_argument("run_dir")
    c.add_argument("decision")
    c.add_argument("--json", action="store_true")
    c.set_defaults(fn=cmd_accept)
    a = ap.parse_args()
    if getattr(a, "submit_url", None) and not a.submit_url.startswith("https://"):
        ap.error("--submit-url must be https://")
    return a.fn(a)


PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>__TITLE__</title>
<meta name="claude:search" content="__SEARCH__">
<style>__CSS__</style>
</head>
<body>
<div class="desktop">
  <div class="window" role="application">
    <aside class="sidebar" aria-label="Sections">
      <div class="traffic" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="side-brand">__LOGO__<div><b>__BRAND__</b><span id="sb-host"></span></div></div>
      <nav id="nav"></nav>
      <div class="side-foot" id="sb-foot"></div>
    </aside>
    <main class="main">
      <header class="toolbar">
        <div class="tb-title"><h1 id="tb-title"></h1><span id="tb-sub"></span></div>
        <div class="tb-actions"><button class="btn primary" id="tb-approve">Review &amp; Approve</button></div>
      </header>
      <div class="scroll" id="scroll"><div class="view" id="view"></div></div>
    </main>
  </div>
  <nav class="tabbar" id="tabbar" aria-label="Sections"></nav>
</div>
<div class="sheet-wrap" id="sheet-wrap" hidden></div>
<script type="application/json" id="data">__DATA__</script>
<script>__JS__</script>
</body>
</html>
"""

CSS = r"""
:root{
  --font:-apple-system,BlinkMacSystemFont,"SF Pro Text","SF Pro Display","Helvetica Neue",system-ui,sans-serif;
  --mono:ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,monospace;
  --wall:radial-gradient(42% 55% at 12% 18%,#a7b4c6 0%,transparent 70%),radial-gradient(38% 50% at 88% 14%,#dccfbf 0%,transparent 70%),radial-gradient(45% 55% at 78% 88%,#b6afc4 0%,transparent 70%),radial-gradient(40% 50% at 18% 90%,#c1d2cb 0%,transparent 70%),radial-gradient(30% 35% at 52% 48%,#eef0f3 0%,transparent 70%),linear-gradient(135deg,#e9ebef,#f3f2f0 50%,#e8e7ec);
  --window:rgba(255,255,255,.10); --sidebar:linear-gradient(165deg,rgba(255,255,255,.58),rgba(255,255,255,.24)); --toolbar:rgba(255,255,255,.32);
  --content:transparent; --grouped:transparent; --cell:linear-gradient(160deg,rgba(255,255,255,.66),rgba(255,255,255,.30) 55%,rgba(255,255,255,.40));
  --glass-blur:blur(26px) saturate(180%) brightness(1.04);
  --glass-edge:inset 0 1px 1px rgba(255,255,255,.95),inset 0 -1px 1px rgba(255,255,255,.35),inset 0 0 18px rgba(255,255,255,.35),0 10px 30px rgba(30,34,45,.10),0 1px 2px rgba(30,34,45,.08);
  --field:rgba(255,255,255,.55); --sheet:linear-gradient(160deg,rgba(255,255,255,.78),rgba(255,255,255,.52)); --tab:linear-gradient(160deg,rgba(255,255,255,.75),rgba(255,255,255,.45));
  --rim:linear-gradient(135deg,rgba(255,255,255,1),rgba(255,255,255,.25) 35%,rgba(255,255,255,.05) 60%,rgba(255,255,255,.8)); --link:#1d1d1f;
  --label:rgba(0,0,0,.88); --label2:rgba(60,60,67,.72); --label3:rgba(60,60,67,.5);
  --sep:rgba(60,60,67,.16); --fill:rgba(120,120,128,.12); --fill2:rgba(120,120,128,.2);
  --tint:#1d1d1f; --tint-soft:rgba(29,29,31,.07); --on-tint:#fff;
  --green:#28a745; --orange:#c76a00; --red:#d70015; --yellow:#b58100;
  --green-soft:rgba(52,199,89,.16); --orange-soft:rgba(255,149,0,.18); --red-soft:rgba(255,59,48,.14); --gray-soft:rgba(142,142,147,.18);
  --shadow:0 30px 80px rgba(0,0,0,.28),0 0 0 .5px rgba(0,0,0,.18);
  --r-win:12px; --r-group:10px; --r-ctl:7px;
}
@media (prefers-color-scheme:dark){:root{
  --wall:radial-gradient(42% 55% at 12% 18%,#3a4352 0%,transparent 70%),radial-gradient(38% 50% at 88% 14%,#40392f 0%,transparent 70%),radial-gradient(45% 55% at 78% 88%,#352f3f 0%,transparent 70%),radial-gradient(40% 50% at 18% 90%,#2c3a36 0%,transparent 70%),linear-gradient(135deg,#121316,#17171a 50%,#131215);
  --window:rgba(20,20,24,.18); --sidebar:linear-gradient(165deg,rgba(255,255,255,.12),rgba(255,255,255,.04)); --toolbar:rgba(28,28,32,.34);
  --content:transparent; --grouped:transparent; --cell:linear-gradient(160deg,rgba(255,255,255,.13),rgba(255,255,255,.04) 55%,rgba(255,255,255,.07));
  --glass-edge:inset 0 1px 1px rgba(255,255,255,.28),inset 0 -1px 1px rgba(255,255,255,.06),inset 0 0 18px rgba(255,255,255,.05),0 10px 30px rgba(0,0,0,.4);
  --field:rgba(255,255,255,.07); --sheet:linear-gradient(160deg,rgba(52,52,58,.78),rgba(36,36,40,.62)); --tab:linear-gradient(160deg,rgba(60,60,66,.7),rgba(36,36,40,.55));
  --rim:linear-gradient(135deg,rgba(255,255,255,.45),rgba(255,255,255,.06) 35%,rgba(255,255,255,0) 60%,rgba(255,255,255,.25)); --link:#f5f5f7;
  --label:rgba(255,255,255,.9); --label2:rgba(235,235,245,.66); --label3:rgba(235,235,245,.44);
  --sep:rgba(84,84,88,.6); --fill:rgba(118,118,128,.24); --fill2:rgba(118,118,128,.34);
  --tint:#f5f5f7; --tint-soft:rgba(255,255,255,.08); --on-tint:#1d1d1f;
  --green:#30d158; --orange:#ff9f0a; --red:#ff6961; --yellow:#ffd60a;
  --green-soft:rgba(48,209,88,.2); --orange-soft:rgba(255,159,10,.2); --red-soft:rgba(255,69,58,.22); --gray-soft:rgba(142,142,147,.26);
  --shadow:0 30px 80px rgba(0,0,0,.6),0 0 0 .5px rgba(255,255,255,.12);
}}
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{font:13px/1.4 var(--font);color:var(--label);background:var(--wall);background-attachment:fixed;-webkit-font-smoothing:antialiased;letter-spacing:-.003em}
button,input,select,textarea{font:inherit;color:inherit}
a{color:var(--link);text-decoration:underline;text-decoration-color:color-mix(in srgb,var(--link) 30%,transparent);text-underline-offset:3px}a:hover{text-decoration-color:currentColor}
/* liquid glass rim light */
.list,.tile,.hero,.seg,.callout,.sheet,.btn{position:relative}
.list::after,.tile::after,.hero::after,.sidebar::after,.seg::after,.sheet::after,.tabbar::after,.btn::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:1px;background:var(--rim);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none}
.btn.primary::after{opacity:.45}
:focus-visible{outline:3px solid color-mix(in srgb,var(--tint) 55%,transparent);outline-offset:1px;border-radius:6px}
.desktop{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:28px}
.window{width:min(1240px,100%);height:min(860px,calc(100vh - 56px));display:grid;grid-template-columns:232px 1fr;border-radius:22px;overflow:hidden;background:var(--window);box-shadow:var(--shadow),var(--glass-edge)}
/* sidebar */
.sidebar{background:var(--sidebar);-webkit-backdrop-filter:var(--glass-blur);backdrop-filter:var(--glass-blur);box-shadow:inset -1px 0 0 rgba(255,255,255,.35);margin:8px;border-radius:16px;display:flex;flex-direction:column;padding:12px 10px;position:relative;min-height:0}
.traffic{display:flex;gap:8px;padding:2px 6px 16px}
.traffic i{width:12px;height:12px;border-radius:50%;background:#ff5f57;box-shadow:inset 0 0 0 .5px rgba(0,0,0,.2)}
.traffic i:nth-child(2){background:#febc2e}.traffic i:nth-child(3){background:#28c840}
.side-brand{display:flex;gap:10px;align-items:center;padding:4px 8px 14px}
.side-brand b{display:block;font-size:13px}.side-brand span{display:block;font-size:11px;color:var(--label2)}
.app-icon{width:34px;height:34px;border-radius:9px;flex:none;background:linear-gradient(160deg,color-mix(in srgb,var(--tint) 45%,#fff),var(--tint) 60%,color-mix(in srgb,var(--tint) 80%,#000));box-shadow:0 1px 3px rgba(0,0,0,.25),inset 0 .5px 0 rgba(255,255,255,.4);position:relative}
.app-icon:after{content:"";position:absolute;inset:9px;border-radius:50%;border:2.5px solid var(--on-tint);border-left-color:transparent;transform:rotate(-30deg)}
.side-h{font-size:11px;font-weight:600;color:var(--label3);padding:10px 10px 4px}
#nav{display:flex;flex-direction:column;gap:1px;overflow:auto}
.services{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:14px;margin-top:18px}
.service{display:flex;flex-direction:column;gap:6px;text-align:left;font:inherit;color:inherit;padding:18px;border:0;border-radius:18px;background:var(--cell);box-shadow:var(--glass-edge);cursor:default}
.service:hover{filter:brightness(1.03)}
.service b{font-size:15px}
.service span{color:var(--label2);line-height:1.45}
.service em{font-style:normal;font-weight:600;font-size:12px;margin-top:auto;padding-top:8px}
.chat{display:flex;flex-direction:column;gap:8px;margin:14px 0}
.chat p{margin:0;padding:9px 13px;border-radius:16px;max-width:82%;line-height:1.45}
.chat .ask{align-self:flex-end;background:var(--tint);color:var(--on-tint)}
.chat .say{align-self:flex-start;background:var(--fill)}
.nav-item{display:flex;align-items:center;gap:8px;height:30px;padding:0 10px;border:0;background:none;border-radius:9px;cursor:default;text-align:left;width:100%}
.nav-item svg{width:16px;height:16px;color:var(--tint);flex:none}
.nav-item .badge{margin-left:auto;font-size:11px;font-weight:600;color:var(--label2);background:var(--fill2);border-radius:10px;padding:0 7px;line-height:17px}
.nav-item:hover{background:var(--fill)}
.nav-item[aria-current=page]{background:linear-gradient(180deg,color-mix(in srgb,var(--tint) 88%,#fff),var(--tint));color:var(--on-tint);box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 4px 12px color-mix(in srgb,var(--tint) 35%,transparent)}
.nav-item[aria-current=page] svg{color:var(--on-tint)}
.nav-item[aria-current=page] .badge{background:color-mix(in srgb,var(--on-tint) 22%,transparent);color:var(--on-tint)}
.side-foot{margin-top:auto;padding:10px;font-size:11px;color:var(--label2);display:flex;flex-direction:column;gap:4px}
/* main */
.main{display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--grouped)}
.toolbar{height:56px;flex:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 20px;background:var(--toolbar);box-shadow:inset 0 -1px 0 rgba(255,255,255,.3);-webkit-backdrop-filter:blur(30px) saturate(180%);backdrop-filter:blur(30px) saturate(180%);position:relative;z-index:2}
.tb-title{min-width:0}.tb-title h1{margin:0;font-size:15px;font-weight:700;letter-spacing:-.01em}
.tb-title span{font-size:11px;color:var(--label2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.tb-actions{display:flex;gap:10px;align-items:center}
.scroll{flex:1;overflow:auto;scroll-behavior:smooth}
.view{max-width:920px;margin:0 auto;padding:26px 28px 60px}
.large-title{font-size:28px;font-weight:700;letter-spacing:-.02em;margin:0 0 4px}
.subtitle{color:var(--label2);margin:0 0 20px;font-size:13px}
/* controls */
.btn{appearance:none;border:0;border-radius:999px;padding:5px 16px;min-height:30px;background:var(--cell);-webkit-backdrop-filter:var(--glass-blur);backdrop-filter:var(--glass-blur);box-shadow:var(--glass-edge);cursor:default;font-weight:500}
.btn:hover{filter:brightness(.97)}.btn:active{filter:brightness(.92)}
.btn.primary{background:linear-gradient(180deg,color-mix(in srgb,var(--tint) 80%,#fff),var(--tint));color:var(--on-tint);box-shadow:inset 0 1px 0 rgba(255,255,255,.55),inset 0 0 0 1px rgba(255,255,255,.18),0 6px 18px color-mix(in srgb,var(--tint) 40%,transparent)}
.btn.danger{color:var(--red)}
.btn.large{min-height:40px;padding:9px 22px;font-size:14px}
.btn:disabled{opacity:.45;pointer-events:none}
.seg{display:inline-flex;background:var(--cell);-webkit-backdrop-filter:var(--glass-blur);backdrop-filter:var(--glass-blur);box-shadow:var(--glass-edge);border-radius:999px;padding:3px;gap:2px;margin:0 0 14px;flex-wrap:wrap}
.seg button{border:0;background:none;padding:4px 14px;border-radius:999px;font-weight:500;min-height:26px;cursor:default;color:var(--label)}
.seg button[aria-pressed=true]{background:rgba(255,255,255,.75);box-shadow:inset 0 1px 0 #fff,0 2px 8px rgba(0,0,0,.12)}
@media (prefers-color-scheme:dark){.seg button[aria-pressed=true]{background:rgba(255,255,255,.18);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 2px 8px rgba(0,0,0,.3)}}
.field{width:100%;border:0;border-radius:10px;background:var(--field);box-shadow:inset 0 1px 2px rgba(0,0,0,.06),inset 0 0 0 1px rgba(255,255,255,.4);padding:7px 10px;min-height:32px}
.field:focus{outline:3px solid color-mix(in srgb,var(--tint) 45%,transparent)}
textarea.field{min-height:76px;resize:vertical}
.search{position:relative;flex:1}.search svg{position:absolute;left:9px;top:8px;width:15px;height:15px;color:var(--label3)}
.search .field{padding-left:30px;border-radius:999px}
.toolbar-row{display:flex;gap:10px;align-items:center;margin:0 0 14px;flex-wrap:wrap}
/* grouped lists */
.group{margin:0 0 24px}
.group-h{font-size:13px;font-weight:600;color:var(--label);margin:0 0 7px 4px;display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.group-h small{font-weight:400;color:var(--label2);font-size:12px}
.list,.tile,.hero{background:var(--cell);-webkit-backdrop-filter:var(--glass-blur);backdrop-filter:var(--glass-blur);box-shadow:var(--glass-edge)}
.list{border-radius:18px;overflow:hidden}
.row{display:flex;align-items:center;gap:12px;min-height:44px;padding:9px 14px;position:relative;width:100%;border:0;background:none;text-align:left}
.row+.row:before{content:"";position:absolute;top:0;left:14px;right:0;border-top:.5px solid var(--sep)}
button.row{cursor:default}button.row:hover{background:var(--fill)}
.row .main-t{flex:1;min-width:0}.row .main-t b{font-weight:500;display:block}
.row .main-t span{display:block;color:var(--label2);font-size:12px;margin-top:1px}
.row .trail{color:var(--label2);white-space:nowrap;display:flex;align-items:center;gap:8px;font-variant-numeric:tabular-nums}
.chev{width:8px;height:13px;color:var(--label3);flex:none}
.group-f{font-size:12px;color:var(--label2);margin:7px 4px 0}
/* pills, chips */
.pill{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:600;border-radius:20px;padding:2px 9px 2px 7px;white-space:nowrap;color:var(--label)}
.pill i{width:7px;height:7px;border-radius:50%;flex:none}
.pill{background:var(--fill)}
.pill.critical i{background:var(--red)}.pill.high i{background:var(--orange)}.pill.medium i{background:var(--yellow)}
.pill.low i,.pill.unknown i{background:var(--label3)}.pill.pass i{background:var(--green)}
.chip{font-size:11px;font-weight:500;color:var(--label2);background:var(--fill);border-radius:5px;padding:1px 7px;white-space:nowrap}
.dot-note{width:7px;height:7px;border-radius:50%;background:var(--tint)}
/* tiles */
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:0 0 24px}
.tile{border-radius:20px;padding:14px 16px;display:flex;flex-direction:column;gap:2px;min-height:108px}
.tile .k{font-size:12px;color:var(--label2);font-weight:500}
.tile .v{font-size:30px;font-weight:700;letter-spacing:-.02em;font-variant-numeric:tabular-nums;line-height:1.15}
.tile .v small{font-size:15px;font-weight:600;color:var(--label2)}
.tile .s{font-size:12px;color:var(--label2);margin-top:auto}
.tile.ring{flex-direction:row;align-items:center;gap:14px}
.ring svg{width:72px;height:72px;flex:none;transform:rotate(-90deg)}
.ring .track{stroke:var(--fill2)}.ring .bar{stroke:var(--tint);stroke-linecap:round;transition:stroke-dashoffset .9s cubic-bezier(.2,.8,.2,1)}
.hero{border-radius:24px;padding:20px 22px;margin:0 0 18px;display:flex;gap:18px;align-items:center;flex-wrap:wrap}
.hero .big-icon{width:64px;height:64px;border-radius:15px}
.hero .big-icon:after{inset:16px;border-width:4px}
.hero h2{margin:0;font-size:22px;letter-spacing:-.02em}
.hero .meta{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}
.hero .cta{margin-left:auto}
/* meters */
.meter{height:6px;border-radius:3px;background:rgba(120,120,140,.22);overflow:hidden;flex:1;min-width:60px}
.meter b{display:block;height:100%;border-radius:3px;background:var(--tint)}
.meter.over b{background:var(--orange)}
.week-meters{display:flex;gap:6px;flex:1;max-width:360px}
.week-meters .wm{flex:1;display:flex;flex-direction:column;gap:3px;font-size:10px;color:var(--label3);font-variant-numeric:tabular-nums}
.week-meters .meter{flex:none;width:100%;min-width:0}
.row>.pill{min-width:74px;justify-content:center}
.btn svg{width:16px;height:16px;vertical-align:-3px}
.bar-row{display:grid;grid-template-columns:110px 1fr 42px;gap:12px;align-items:center}
.bar-row .meter{height:8px;border-radius:4px}.bar-row .meter b{border-radius:4px}
.vis .bar-row .meter b{background:rgba(120,120,140,.45)}.vis .bar-row.you .meter b{background:var(--tint)}
/* revenue */
.delta{font-weight:600;font-size:11px;padding:1px 6px;border-radius:6px;background:var(--fill)}
.delta.up{color:var(--green)}.delta.down{color:var(--red)}
.funnel .fn-row{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,2fr) 110px;gap:16px;align-items:center;padding:11px 14px;position:relative}
.funnel .fn-row+.fn-row:before{content:"";position:absolute;top:0;left:14px;right:0;border-top:.5px solid var(--sep)}
.fn-l b,.fn-v b{display:block;font-weight:600}.fn-l span,.fn-v span{display:block;font-size:11px;color:var(--label2)}
.fn-v{text-align:right;font-variant-numeric:tabular-nums}
.fn-bar .meter{height:10px;border-radius:5px}.fn-bar .meter b{border-radius:5px}
.fn-row.muted{opacity:.55}.fn-row.total .fn-v b{font-size:17px}
.wk-chart{display:flex;gap:12px;align-items:flex-end;height:220px;padding:16px 16px 10px}
.wk{flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;min-width:0}
.wk-col{flex:1;width:100%;max-width:56px;display:flex;align-items:flex-end}
.wk-col b{display:block;width:100%;border-radius:6px 6px 3px 3px;background:var(--tint)}
.wk:hover .wk-col b{opacity:.8}
.wk-v{font-size:11px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.wk-l{font-size:11px;color:var(--label2)}
@media (max-width:760px){.funnel .fn-row{grid-template-columns:minmax(0,1fr) 90px}.funnel .fn-bar{grid-column:1/-1;order:3}.wk-v{font-size:9px}}
/* disclosure */
.disc{display:none;padding:0 14px 12px 14px;color:var(--label2);font-size:12px;line-height:1.5}
.disc.open{display:block}.disc b{color:var(--label);font-weight:600}
.row .rot{transition:transform .2s}.row[aria-expanded=true] .rot{transform:rotate(90deg)}
/* callouts */
.callout{display:flex;gap:12px;align-items:flex-start;background:var(--tint-soft);-webkit-backdrop-filter:var(--glass-blur);backdrop-filter:var(--glass-blur);box-shadow:var(--glass-edge);border-radius:16px;padding:12px 14px;margin:0 0 20px}
.callout svg{width:18px;height:18px;color:var(--tint);flex:none;margin-top:1px}
.callout.warn{background:var(--orange-soft)}.callout.warn svg{color:var(--orange)}
.callout.bad{background:var(--red-soft)}.callout.bad svg{color:var(--red)}
.check-list{margin:0;padding:0;list-style:none}
.check-list li{display:flex;gap:10px;padding:9px 14px;position:relative}
.check-list li+li:before{content:"";position:absolute;top:0;left:40px;right:0;border-top:.5px solid var(--sep)}
.check-list svg{width:16px;height:16px;flex:none;margin-top:1px}
.ok{color:var(--green)}.no{color:var(--label3)}
/* form */
.form-row{display:grid;grid-template-columns:200px 1fr;gap:14px;align-items:center;padding:10px 14px;position:relative}
.form-row+.form-row:before{content:"";position:absolute;top:0;left:14px;right:0;border-top:.5px solid var(--sep)}
.form-row label{font-weight:500}.form-row .help{grid-column:2;font-size:11px;color:var(--label2);margin-top:-8px}
.toggle-row{display:flex;gap:12px;align-items:center;padding:11px 14px}
.switch{appearance:none;width:38px;height:22px;border-radius:11px;background:var(--fill2);position:relative;flex:none;transition:background .2s;margin:0}
.switch:before{content:"";position:absolute;width:18px;height:18px;border-radius:50%;background:#fff;top:2px;left:2px;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .2s}
.switch:checked{background:#34c759}.switch:checked:before{transform:translateX(16px)}
.actions{display:flex;gap:10px;justify-content:flex-end;margin-top:6px}
/* sheet */
.sheet-wrap{position:fixed;inset:0;background:rgba(0,0,0,.18);display:flex;align-items:flex-start;justify-content:center;z-index:50;padding:60px 20px 20px}
.sheet-wrap[hidden]{display:none}
.sheet{width:min(720px,100%);max-height:calc(100vh - 100px);display:flex;flex-direction:column;background:var(--sheet);border-radius:24px;box-shadow:var(--shadow),var(--glass-edge);-webkit-backdrop-filter:blur(40px) saturate(200%);backdrop-filter:blur(40px) saturate(200%);animation:drop .28s cubic-bezier(.2,.9,.25,1)}
.sheet.alert{width:300px;text-align:center;padding:20px 18px 16px;align-items:center}
.sheet.alert .a-icon{width:56px;height:56px;margin:0 auto 10px}
.sheet.alert h3{margin:0 0 6px;font-size:14px}.sheet.alert p{margin:0 0 16px;font-size:12px;color:var(--label2)}
.sheet.alert .actions{flex-direction:column;width:100%}.sheet.alert .btn{width:100%}
@keyframes drop{from{transform:translateY(-24px);opacity:0}to{transform:none;opacity:1}}
.sheet-h{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:.5px solid var(--sep)}
.sheet-h h3{margin:0;font-size:14px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sheet-b{padding:16px 18px;overflow:auto}
.sheet-f{display:flex;gap:10px;justify-content:flex-end;padding:12px 18px;border-top:.5px solid var(--sep)}
pre.code{margin:0;font:12px/1.55 var(--mono);white-space:pre-wrap;word-break:break-word;background:var(--field);border-radius:14px;padding:14px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.35)}
.kv{display:grid;grid-template-columns:130px 1fr;gap:8px 14px;margin:0 0 14px}
.kv dt{color:var(--label2)}.kv dd{margin:0}
/* success */
.done{text-align:center;padding:40px 10px}
.done svg.big{width:88px;height:88px;color:var(--green)}
.done svg.big circle{stroke-dasharray:252;stroke-dashoffset:252;animation:draw .6s ease-out forwards}
.done svg.big path{stroke-dasharray:60;stroke-dashoffset:60;animation:draw .4s .5s ease-out forwards}
@keyframes draw{to{stroke-dashoffset:0}}
.done h2{font-size:26px;margin:14px 0 6px;letter-spacing:-.02em}.done p{color:var(--label2);margin:0 auto 18px;max-width:460px}
.empty{padding:20px;text-align:center;color:var(--label2)}
.m-only{display:none;font-style:normal;font-weight:600;color:var(--label)}
.visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
/* tab bar (phone) */
.tabbar{display:none}
@media (max-width:760px){
  body{background:var(--wall);background-attachment:fixed}
  .desktop{padding:0;display:block}
  .window{width:100%;height:auto;min-height:100vh;grid-template-columns:1fr;border-radius:0;box-shadow:none;background:transparent;overflow:visible}
  .sidebar{display:none}
  .toolbar{position:sticky;top:0;padding:0 16px;padding-top:env(safe-area-inset-top);-webkit-backdrop-filter:var(--glass-blur);backdrop-filter:var(--glass-blur)}
  .tb-actions{display:none}
  .hero .big-icon{width:48px;height:48px;border-radius:12px}.hero .big-icon:after{inset:12px;border-width:3px}
  .scroll{overflow:visible}
  .view{padding:18px 16px calc(96px + env(safe-area-inset-bottom))}
  .tiles{grid-template-columns:1fr 1fr}
  .d-only{display:none}.m-only{display:inline}
  .seg{flex-wrap:nowrap;overflow-x:auto;max-width:100%;scrollbar-width:none}.seg button{flex:none}
  .form-row{grid-template-columns:1fr;gap:6px}.form-row .help{grid-column:1;margin-top:0}
  .bar-row{grid-template-columns:90px 1fr 36px}
  .week-meters{max-width:none}
  .tabbar{display:flex;position:fixed;bottom:calc(10px + env(safe-area-inset-bottom));left:14px;right:14px;z-index:20;border-radius:999px;background:var(--tab);box-shadow:var(--glass-edge),0 10px 30px rgba(0,0,0,.18);-webkit-backdrop-filter:blur(30px) saturate(180%);backdrop-filter:blur(30px) saturate(180%);padding:4px}
  .tabbar button{flex:1;border:0;background:none;display:flex;flex-direction:column;align-items:center;gap:2px;font-size:10px;font-weight:500;color:var(--label3);min-height:44px}
  .tabbar svg{width:24px;height:24px}
  .tabbar button[aria-current=page]{color:var(--tint)}
  .sheet-wrap{padding:0;align-items:flex-end}
  .sheet{width:100%;max-height:92vh;border-radius:14px 14px 0 0;animation:rise .3s cubic-bezier(.2,.9,.25,1)}
  .sheet.alert{width:calc(100% - 60px);border-radius:14px;margin:auto}
  @keyframes rise{from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}
  .hero .cta{margin-left:0;width:100%}.hero .cta .btn{width:100%}
}
@media (prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important}.done svg.big circle,.done svg.big path{stroke-dashoffset:0}}
@media print{.sidebar,.toolbar,.tabbar{display:none}.window{display:block;height:auto;box-shadow:none}.desktop{padding:0;background:#fff}}
"""

JS = r"""
(function(){
"use strict";
const D = JSON.parse(document.getElementById("data").textContent);
/* the client page carries no team material: fill the shapes the shared code reads */
const SALES = D.mode === "snapshot" || D.mode === "proposal" ? D.mode : null;
const CLIENT = !!D.client || !!SALES;
D.audit = D.audit || {checks:[], pillars:{}, score:0, grade:""}; D.prompts = D.prompts || {count:0, items:[], by_intent:{}};
D.plan = D.plan || {tasks:[], capacity:{}, load:{}, iterations:[], deferred:[], scope:{}}; D.catalog = D.catalog || {products:[], batch:[]};
D.files = D.files || []; D.roles = D.roles || {}; D.gate = D.gate || {status:"pass"}; D.human_steps = D.human_steps || [];
D.changes = D.changes || []; D.emails = D.emails || []; D.facts = D.facts || []; D.previews = D.previews || {};
const KEY = (CLIENT ? "geo-client:" : "geo-approval:") + D.plan_sha256;
const S = Object.assign({notes:{}, facts:{}, approver:"", role:"", reviewed:false, comment:"", decision:null}, load());
function load(){ try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch(e){ return {}; } }
function save(){ try { localStorage.setItem(KEY, JSON.stringify(S)); } catch(e){} }

/* ---------- tiny DOM helper: data is only ever set as text ---------- */
function h(tag, attrs, ...kids){
  const el = document.createElement(tag);
  for (const [k,v] of Object.entries(attrs||{})){
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style") el.style.cssText = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()){ if (c == null || c === false) continue; el.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return el;
}
const P = {
  overview:"M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  plan:"M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 12h3M8 16h3M14 12h2M14 16h2",
  audit:"M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6zM8.5 12l2.5 2.5 4.5-5",
  prompts:"M4 5h16v10H9l-5 4zM8 9h8M8 12h5",
  products:"M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  files:"M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  approve:"M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l2.7 2.7L16 10",
  search:"M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM20 20l-4.8-4.8",
  info:"M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5v.5",
  warn:"M12 4 2.8 19.5h18.4zM12 10v4.5M12 17v.4",
  check:"M5 12.5l4.5 4.5L19 7.5",
  x:"M6 6l12 12M18 6 6 18",
  chev:"M1 1l6 6-6 6",
  download:"M12 4v11M7 10l5 5 5-5M5 20h14",
  copy:"M9 9h10v11H9zM5 15V4h10",
  pen:"M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  spark:"M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z",
  revenue:"M4 20V10M10 20V4M16 20v-7M22 20H2"
};
function icon(name, cls){
  const s = document.createElementNS("http://www.w3.org/2000/svg","svg");
  s.setAttribute("viewBox", name === "chev" ? "0 0 8 14" : "0 0 24 24"); s.setAttribute("fill","none");
  s.setAttribute("stroke","currentColor"); s.setAttribute("stroke-width", name === "chev" ? "1.8" : "1.8");
  s.setAttribute("stroke-linecap","round"); s.setAttribute("stroke-linejoin","round"); s.setAttribute("aria-hidden","true");
  if (cls) s.setAttribute("class", cls);
  const p = document.createElementNS("http://www.w3.org/2000/svg","path"); p.setAttribute("d", P[name]); s.append(p); return s;
}
const fmtDate = d => d ? new Date(d + "T12:00:00").toLocaleDateString(undefined,{day:"numeric",month:"short"}) : "";
const fmtLong = d => d ? new Date(d + "T12:00:00").toLocaleDateString(undefined,{day:"numeric",month:"long",year:"numeric"}) : "";
const pct = x => Math.round((x||0)*100) + "%";
const role = r => D.roles[r] || r;
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g," ") : "";
const hours = x => (Math.round(x*10)/10) + " h";
const SEV = {critical:0, high:1, medium:2, low:3};
const fails = D.audit.checks.filter(c => c.status === "fail").sort((a,b)=>SEV[a.severity]-SEV[b.severity]);
const blocked = D.gate.status !== "pass";
const humanise = s => D.facts.reduce((t,f) => t.split(f.field).join("\u201c" + f.label.toLowerCase() + "\u201d"), String(s));
const decided = () => S.decision && S.decision.plan_sha256 === D.plan_sha256;

/* ---------- navigation ---------- */
const CLIENT_VIEWS = [
  ...(D.results ? [{id:"results", label:"Last Month", short:"Results", icon:"revenue", tab:true}] : []),
  {id:"overview", label:"This Month", short:"Month", icon:"overview", tab:true},
  {id:"changes", label:"Your Pages", short:"Pages", icon:"pen", tab:true, badge:()=>D.changes.filter(c => /^(product|page|data)/.test(c.kind)).length || null},
  {id:"emails", label:"Emails", icon:"copy", tab:true, badge:()=>D.emails.length || null},
  ...((D.services||[]).length ? [{id:"services", label:"AI Services", short:"Services", icon:"spark", tab:!D.results}] : []),
  ...(D.revenue && D.revenue.headline ? [{id:"revenue", label:"AI Revenue", short:"Revenue", icon:"revenue"}] : []),
  {id:"approve", label:"Your Decision", short:"Decide", icon:"approve", tab:true}
];
const TEAM_VIEWS = [
  {id:"overview", label:"Overview", icon:"overview", tab:true},
  {id:"revenue", label:"AI Revenue", short:"Revenue", icon:"revenue", tab:true},
  ...((D.services||[]).length ? [{id:"services", label:"AI Services", short:"Services", icon:"spark"}] : []),
  {id:"changes", label:"Site Changes", short:"Changes", icon:"pen", badge:()=>D.changes.length || null},
  {id:"emails", label:"Emails", icon:"copy", badge:()=>D.emails.length || null},
  {id:"plan", label:"4-Week Plan", short:"Plan", icon:"plan", tab:true, badge:()=>D.plan.tasks.length},
  {id:"audit", label:"Site Audit", short:"Audit", icon:"audit", badge:()=>fails.length},
  {id:"prompts", label:"AI Prompts", short:"Prompts", icon:"prompts", badge:()=>D.prompts.count},
  {id:"products", label:"Products", icon:"products", badge:()=>D.catalog.products.length},
  {id:"files", label:"Files", icon:"files", badge:()=>D.files.length},
  {id:"approve", label:"Review & Approve", short:"Approve", icon:"approve", tab:true, badge:()=>D.facts.length ? D.facts.length : null}
];
const SNAP_VIEWS = [
  {id:"overview", label:"Your AI Snapshot", short:"Snapshot", icon:"overview", tab:true},
  {id:"fixes", label:"What to Fix", short:"Fixes", icon:"audit", tab:true, badge:()=>(D.fixes||[]).length || null},
  {id:"plans", label:"Plans", icon:"plan", tab:true}
];
const PROP_VIEWS = [
  {id:"overview", label:"Our Proposal", short:"Proposal", icon:"overview", tab:true},
  {id:"fixes", label:"What We Found", short:"Findings", icon:"audit", badge:()=>(D.fixes||[]).length || null},
  {id:"scope", label:"Scope & Timeline", short:"Scope", icon:"plan", tab:true},
  {id:"plans", label:"Investment", short:"Price", icon:"revenue", tab:true},
  {id:"accept", label:"Accept", icon:"approve", tab:true}
];
const VIEWS = SALES === "snapshot" ? SNAP_VIEWS : SALES === "proposal" ? PROP_VIEWS : CLIENT ? CLIENT_VIEWS : TEAM_VIEWS;
let current = "overview";
function go(id){ location.hash = id; }
function route(){
  const id = (location.hash||"#overview").slice(1).split("/")[0];
  current = VIEWS.some(v=>v.id===id) ? id : "overview";
  document.querySelectorAll("[data-nav]").forEach(b => { if (b.dataset.nav === current) b.setAttribute("aria-current","page"); else b.removeAttribute("aria-current"); });
  const v = document.getElementById("view"); v.replaceChildren(RENDER[current]());
  document.getElementById("scroll").scrollTop = 0; window.scrollTo(0,0);
  document.getElementById("tb-title").textContent = VIEWS.find(x=>x.id===current).label;
}
function buildChrome(){
  if (SALES) return salesChrome();
  document.getElementById("sb-host").textContent = (CLIENT ? "For " : "Prepared for ") + D.brand;
  if (CLIENT){ document.getElementById("tb-approve").textContent = "Your Decision"; }
  document.getElementById("tb-sub").textContent = D.brand + " · " + fmtDate(D.start) + " – " + fmtLong(D.end);
  const tb = document.getElementById("tb-approve"); tb.addEventListener("click", ()=>go("approve"));
  const nav = document.getElementById("nav");
  nav.append(h("div",{class:"side-h",text:CLIENT ? fmtDate(D.start) + " – " + fmtDate(D.end) : "GEO Plan"}));
  VIEWS.forEach((v,i)=>{
    if (v.id === "approve" && !CLIENT) nav.append(h("div",{class:"side-h",text:"Decision"}));
    const b = v.badge ? v.badge() : null;
    nav.append(h("button",{class:"nav-item","data-nav":v.id,onclick:()=>go(v.id)}, icon(v.icon), h("span",{text:v.label}), b != null ? h("span",{class:"badge",text:b}) : null));
  });
  const foot = document.getElementById("sb-foot");
  foot.append(h("span",{text:"Prepared " + (D.created ? new Date(D.created).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"}) : "")}));
  if (!CLIENT) foot.append(h("span",{text:"Gate: " + (blocked ? "blocked" : "passed")}));
  const tab = document.getElementById("tabbar");
  VIEWS.filter(v=>v.tab).forEach(v => tab.append(h("button",{"data-nav":v.id,onclick:()=>go(v.id)}, icon(v.icon), h("span",{text:v.short||v.label}))));
}

const SALES_RENDER = {};
function salesChrome(){
  const A = D.agency || {};
  document.getElementById("sb-host").textContent = "For " + D.brand;
  document.getElementById("tb-sub").textContent = D.brand + " · " + (SALES === "snapshot" ? "AI visibility snapshot" : "Proposal") + " · " + fmtLong(D.created ? D.created.slice(0,10) : "");
  const tb = document.getElementById("tb-approve");
  if (SALES === "proposal"){ tb.textContent = "Accept Proposal"; tb.addEventListener("click", ()=>go("accept")); }
  else { tb.textContent = A.booking_url ? "Book a Call" : "Get in Touch"; tb.addEventListener("click", contact); }
  const nav = document.getElementById("nav");
  nav.append(h("div",{class:"side-h",text:SALES === "snapshot" ? "AI Visibility" : "Proposal"}));
  VIEWS.forEach(v => { const b = v.badge ? v.badge() : null;
    nav.append(h("button",{class:"nav-item","data-nav":v.id,onclick:()=>go(v.id)}, icon(v.icon), h("span",{text:v.label}), b != null ? h("span",{class:"badge",text:b}) : null)); });
  const foot = document.getElementById("sb-foot");
  foot.append(h("span",{text:"Prepared by " + (A.name || "") + (A.email ? " · " + A.email : "")}));
  const tab = document.getElementById("tabbar");
  VIEWS.filter(v=>v.tab).forEach(v => tab.append(h("button",{"data-nav":v.id,onclick:()=>go(v.id)}, icon(v.icon), h("span",{text:v.short||v.label}))));
}
function contact(){
  const A = D.agency || {};
  if (A.booking_url){ window.open(A.booking_url, "_blank", "noopener"); return; }
  openSheet("Get in touch", h("div",{}, h("p",{text:"Reply to the email this came with, or write to:"}), h("p",{}, h("b",{text:A.email || A.website || A.name || ""}))),
    [h("button",{class:"btn primary",onclick:closeSheet}, "Done")]);
}
const money0 = x => new Intl.NumberFormat(undefined,{style:"currency",currency:(D.terms && D.terms.currency) || "USD",maximumFractionDigits:0}).format(x);
function visGroup(v){
  const V = D.visibility;
  if (!V || !V.board || !V.board.length){
    v.append(callout("","info", h("span",{text:"Your AI visibility is measured once the AI assistants are connected. The site findings below need no connection."})));
    return;
  }
  const per100 = Math.max(0, Math.round((V.mention_rate || 0) * 100)), mx = Math.max(...V.board.map(b => b.share), 0.01);
  v.append(h("h1",{class:"large-title",text:per100 >= 1 ? "AI assistants name " + D.brand + " in about " + per100 + " of every 100 shopping answers" : "AI assistants rarely name " + D.brand + " when shoppers ask"}),
    h("p",{class:"subtitle",text:"Measured on " + (V.questions || "") + " shopping questions across " + V.engines.join(", ") + "."}));
  v.append(group("Who they recommend instead", [h("div",{class:"vis",style:"padding:12px 14px;display:flex;flex-direction:column;gap:10px"},
    V.board.map(b => { const you = b.brand === D.brand;
      return h("div",{class:"bar-row" + (you ? " you" : "")}, h("span",{style:you ? "font-weight:600" : null,text:b.brand}), meter(b.share, mx, b.brand), h("span",{style:"text-align:right;font-variant-numeric:tabular-nums",text:pct1(b.share)})); }))],
    {footer:V.example ? "Asked \u201c" + V.example.q + "\u201d, assistants recommended " + V.example.named.join(", ") + (V.example.named.includes(D.brand) ? "." : ", not " + D.brand + ".") : null}));
}
SALES_RENDER.fixes = () => {
  const v = h("div",{});
  v.append(h("h1",{class:"large-title",text:SALES === "proposal" ? "What We Found" : "What to Fix"}),
    h("p",{class:"subtitle",text:"The checks that most limit how often AI assistants can find, trust and recommend " + D.brand + ". Your AI readiness: " + D.audit.score + "/100."}));
  v.append(group("Highest impact first", (D.fixes || []).map(f => row({title:f.title, subPre:cap(f.severity), sub:"Now: " + f.evidence + (f.fix ? ". Fix: " + f.fix : ""), trail:pill(f.severity === "critical" ? "high" : f.severity === "high" ? "medium" : "low", cap(f.severity))}))));
  const AR = D.agent_ready;
  if (AR && AR.fixes && AR.fixes.length) v.append(group("Ready for AI shopping agents: " + AR.score + "/100", AR.fixes.map(f => row({title:f.title, subPre:cap(f.severity), sub:"Now: " + f.evidence + ". Fix: " + f.fix})),
    {footer:"Personal AI agents browse, compare and add to cart for a shopper. These checks show where they would get stuck."}));
  const P = D.audit.pillars || {};
  if (Object.keys(P).length) v.append(group("Readiness by area", [h("div",{style:"padding:12px 14px;display:flex;flex-direction:column;gap:9px"},
    Object.entries(P).sort((a,b)=>a[1]-b[1]).map(([k,s]) => h("div",{class:"bar-row"}, h("span",{text:cap(k)}), meter(s,100,cap(k) + ": " + s + "/100"), h("span",{style:"text-align:right;font-variant-numeric:tabular-nums",text:String(s)}))))]));
  return v;
};
SALES_RENDER.plans = () => {
  const v = h("div",{}), T = D.terms || {};
  v.append(h("h1",{class:"large-title",text:SALES === "proposal" ? "Investment" : "Plans"}),
    h("p",{class:"subtitle",text:"Every plan includes tracking, page and product rewrites from your own facts, structured data, press outreach and a monthly results report. You approve each month before anything goes live."}));
  (D.tiers || []).forEach(t => {
    const chosen = D.tier && D.tier.id === t.id;
    v.append(group(t.name + (chosen ? " · recommended" : ""), [
      row({title:money0(t.price) + " per month", sub:T.setup_fee ? "plus " + money0(T.setup_fee) + " setup" + (T.min_term_months ? " · minimum " + T.min_term_months + " months" : "") : null, trail:chosen ? pill("low","Recommended") : null}),
      row({title:t.prompts + " shopping questions tracked", sub:"on " + t.engines.length + " AI assistants, re-checked weekly"}),
      row({title:t.pages + " pages and " + t.products + " product pages a month", sub:"written from your labels and site, fact-checked"}),
      row({title:t.recipients + " editors pitched a month", sub:"personal notes, published addresses only"}),
      ...(t.extras || []).map(x => row({title:x}))]));
  });
  if (SALES === "snapshot") v.append(h("div",{class:"actions"}, h("button",{class:"btn primary large",onclick:contact}, (D.agency || {}).booking_url ? "Book a Call" : "Get in Touch")));
  return v;
};
SALES_RENDER.scope = () => {
  const v = h("div",{}), t = D.tier || {};
  v.append(h("h1",{class:"large-title",text:"Scope & Timeline"}), h("p",{class:"subtitle",text:"What the " + (t.name || "") + " plan delivers each month, and how the first month runs."}));
  v.append(group("First month", (D.timeline || []).map(w => row({title:"Week " + w.week + ": " + w.title, sub:w.items.join(" · ")}))));
  v.append(group("Every month", [
    row({title:"Measure", sub:"Your " + (t.prompts || "") + " questions on " + ((t.engines || []).length) + " AI assistants, weekly, with a results report at month end"}),
    row({title:"Build", sub:(t.pages || 0) + " pages, " + (t.products || 0) + " product pages, structured data and feeds, all from your own facts"}),
    row({title:"Reach", sub:(t.recipients || 0) + " editors who already cover your category"}),
    row({title:"Approve", sub:"One page to review each month; nothing goes live without your approval, and everything except sent emails can be undone"})]));
  if ((D.needs || []).length) v.append(group("What we need from you", D.needs.map(n => row({title:n.what, sub:n.why}))));
  return v;
};
SALES_RENDER.accept = () => {
  const v = h("div",{}), t = D.tier || {}, T = D.terms || {};
  if (S.accepted) return acceptedView();
  v.append(h("h1",{class:"large-title",text:"Accept"}), h("p",{class:"subtitle",text:"Accepting starts onboarding. Your first month's plan comes to you for approval before anything changes on your store."}));
  v.append(group("Summary", [row({title:t.name + " plan", sub:money0(t.price) + " per month" + (T.setup_fee ? " + " + money0(T.setup_fee) + " setup" : "") + (T.min_term_months ? " · minimum " + T.min_term_months + " months" : "") + (T.payment_terms_days ? " · invoices due in " + T.payment_terms_days + " days" : "")})]));
  const F = S.intake = S.intake || {};
  const fld = (id, label, kind) => { const i = h("input",{class:"field",id:"in-" + id,type:kind || "text",autocomplete:id === "email" ? "email" : null}); i.value = F[id] || ""; i.addEventListener("input", ()=>{ F[id] = i.value; save(); sync(); }); return h("div",{class:"form-row"}, h("label",{for:"in-" + id,text:label}), i); };
  v.append(group("Who approves each month", [fld("name","Name"), fld("role","Role"), fld("email","Email","email")]));
  v.append(group("Billing contact", [fld("billing_name","Name"), fld("billing_email","Email","email")]));
  const ck = (id, label) => { const c = h("input",{type:"checkbox",class:"switch",id:"ck-" + id,role:"switch"}); c.checked = !!F[id]; c.addEventListener("change", ()=>{ F[id] = c.checked; save(); sync(); }); return h("div",{class:"toggle-row"}, c, h("label",{for:"ck-" + id,text:label})); };
  v.append(group("Permissions", [
    ck("store_changes", "You may make the changes I approve each month to our store, product feed, Search Console and analytics."),
    ck("outreach", "You may email editors in our name, from a mailbox we provide, at addresses they publish, with an opt-out in every email."),
    ck("terms", "I accept the proposal and the terms in the service agreement.")], {footer:"You can withdraw either permission at any time; approved store changes can be undone."}));
  const btn = h("button",{class:"btn primary large",onclick:()=>{ S.accepted = {at:new Date().toISOString()}; save(); route(); }}, "Accept " + (t.name || "") + " Plan");
  function sync(){ btn.disabled = !(F.name && F.email && F.store_changes && F.terms); }
  v.append(h("div",{class:"actions"}, btn)); sync();
  return v;
};
function acceptanceDoc(){
  const t = D.tier || {}, F = S.intake || {};
  return {kind:"geo-proposal-acceptance", version:1, proposal_id:D.proposal_id, brand:D.brand, store_url:D.url, platform:D.platform,
    tier:t.id, price:t.price, currency:(D.terms || {}).currency, setup_fee:(D.terms || {}).setup_fee, accepted_at:S.accepted.at,
    approver:{name:F.name, role:F.role || null, email:F.email}, billing:{name:F.billing_name || null, email:F.billing_email || null},
    permissions:{store_changes:!!F.store_changes, outreach:!!F.outreach, terms:!!F.terms}};
}
function acceptedView(){
  const txt = JSON.stringify(acceptanceDoc(), null, 2);
  const copy = h("button",{class:"btn primary large"}, "Copy acceptance"); copy.addEventListener("click", ()=>copyText(txt, copy));
  return h("div",{class:"done"}, h("h2",{text:"Thank you, " + (S.intake.name || "").split(" ")[0] + "."}),
    h("p",{text:"Send the acceptance to " + ((D.agency || {}).email || "us") + " and we start onboarding: we'll send a short list of access to grant, then your first month's plan for approval."}),
    D.payment_link ? h("div",{class:"actions",style:"justify-content:center"}, h("button",{class:"btn primary large",onclick:()=>window.open(D.payment_link, "_blank", "noopener")}, "Pay setup and first month")) : null,
    h("div",{class:"actions",style:"justify-content:center;flex-wrap:wrap"}, copy,
      canDownload() ? h("button",{class:"btn large",onclick:()=>saveFile("acceptance-" + D.host + ".json", txt, "application/json")}, "Download") : null,
      h("button",{class:"btn large",onclick:()=>{ S.accepted = null; save(); route(); }}, "Change")));
}
function salesOverview(){
  const v = h("div",{}), A = D.agency || {};
  v.append(h("div",{class:"hero"}, h("div",{class:"app-icon big-icon","aria-hidden":"true"}),
    h("div",{}, h("h2",{text:D.brand}), h("div",{class:"meta"}, h("span",{class:"chip",text:D.host}), h("span",{class:"chip",text:"AI readiness " + D.audit.score + "/100"}), D.agent_ready ? h("span",{class:"chip",text:"Ready for AI shopping agents " + D.agent_ready.score + "/100"}) : null)),
    h("div",{class:"cta"}, h("button",{class:"btn primary large",onclick:SALES === "proposal" ? ()=>go("accept") : contact}, SALES === "proposal" ? "Accept Proposal" : (A.booking_url ? "Book a Call" : "Get in Touch")))));
  visGroup(v);
  const wg = whyGroup(); if (wg) v.append(wg);
  const top = (D.fixes || []).slice(0,3);
  if (top.length) v.append(group("The three biggest gaps", top.map(f => row({title:f.title, sub:"Now: " + f.evidence, onclick:()=>go("fixes")}))));
  if (SALES === "proposal" && D.tier){
    const t = D.tier;
    v.append(group("We recommend " + t.name, [row({title:money0(t.price) + " per month", sub:t.prompts + " questions tracked · " + t.pages + " pages and " + t.products + " product pages a month · " + t.recipients + " editors pitched", onclick:()=>go("plans")}),
      row({title:"See the first month, week by week", onclick:()=>go("scope")})]));
  } else {
    v.append(group("What a month with us looks like", [
      row({title:"Fix what stops AI assistants finding you", sub:"crawler access, structured data, product facts"}),
      row({title:"Publish pages AI assistants can quote", sub:"from your own labels and site, fact-checked"}),
      row({title:"Get mentioned where AI looks", sub:"editors and sites that assistants already cite"}),
      row({title:"Measure every week", sub:"and approve each month before anything goes live", onclick:()=>go("plans")})]));
  }
  if (D.catalog && D.catalog.total) v.append(h("p",{class:"group-f",text:"Product pages: " + D.catalog.weak + " of " + D.catalog.total + " score under 60/100 for AI readiness (average " + D.catalog.avg + ")."}));
  return v;
}
/* ---------- building blocks ---------- */
function group(title, items, opts){
  opts = opts||{};
  return h("section",{class:"group"},
    title ? h("h2",{class:"group-h"}, h("span",{text:title}), opts.aside ? h("small",{text:opts.aside}) : null) : null,
    h("div",{class:"list"}, items),
    opts.footer ? h("p",{class:"group-f",text:opts.footer}) : null);
}
function row(o){
  const tag = o.onclick ? "button" : "div";
  return h(tag,{class:"row",onclick:o.onclick,"aria-expanded":o.expanded},
    o.lead || null,
    h("div",{class:"main-t"}, h("b",{text:o.title}), o.sub ? h("span",{}, o.subPre ? h("em",{class:"m-only",text:o.subPre + " · "}) : null, o.sub) : null),
    h("div",{class:"trail"}, o.trail || null, o.onclick && !o.noChev ? icon("chev", "chev" + (o.rot ? " rot" : "")) : null));
}
function pill(kind, text){ return h("span",{class:"pill " + kind}, h("i"), text || cap(kind)); }
function meter(v, max, title, over){ const w = Math.max(0, Math.min(100, (v/(max||1))*100)); return h("div",{class:"meter" + (over ? " over" : ""),title:title||"",role:"img","aria-label":title||""}, h("b",{style:"width:"+w+"%"})); }
function ring(score){
  const r = 30, c = 2*Math.PI*r;
  const s = document.createElementNS("http://www.w3.org/2000/svg","svg"); s.setAttribute("viewBox","0 0 72 72"); s.setAttribute("aria-hidden","true");
  const mk = (cls, off) => { const e = document.createElementNS("http://www.w3.org/2000/svg","circle"); e.setAttribute("cx","36"); e.setAttribute("cy","36"); e.setAttribute("r",r); e.setAttribute("fill","none"); e.setAttribute("stroke-width","8"); e.setAttribute("class",cls); e.setAttribute("stroke-dasharray",c); e.setAttribute("stroke-dashoffset",off); return e; };
  const bar = mk("bar", c); s.append(mk("track",0), bar);
  requestAnimationFrame(()=>requestAnimationFrame(()=>bar.setAttribute("stroke-dashoffset", c*(1-score/100))));
  return s;
}
function callout(kind, iconName, kids){ return h("div",{class:"callout " + (kind||""),role:kind==="bad"?"alert":"note"}, icon(iconName), h("div",{}, kids)); }
function seg(options, value, onchange, label){
  const wrap = h("div",{class:"seg",role:"group","aria-label":label||""});
  options.forEach(([val,text]) => wrap.append(h("button",{"aria-pressed":String(val===value),onclick:()=>onchange(val)}, text)));
  return wrap;
}
const SCOPE = [
  ["Tracked prompts", D.prompts.count + " buyer prompts × 6 AI engines, measured in week 1 and week 4"],
  ["Technical SEO", "49-check audit, fix tickets and deploy-ready robots, sitemap and schema files"],
  ["Content", (D.plan.scope.content_assets_target||4) + " content pieces, one per week, chosen for prompt coverage"],
  ["Product catalogue", "AI-readiness score per product, rewrite briefs and a merchant feed"],
  ["Digital PR", "Contacts, pitch, follow-up and a placements report"],
  ["Attribution", "AI channel in analytics, post-purchase survey, 4-layer revenue report"],
  ["Competitor intelligence", "Share of voice, head-to-head readiness and the sources AI cites"],
  ["Strategy meeting", "A 60-minute monthly meeting pack built from the month's data"]
];

/* ---------- sheets ---------- */
let lastFocus = null;
function openSheet(title, body, actions, cls){
  lastFocus = document.activeElement;
  const wrap = document.getElementById("sheet-wrap");
  const close = ()=>closeSheet();
  const sheet = cls === "alert"
    ? h("div",{class:"sheet alert",role:"alertdialog","aria-modal":"true","aria-label":title}, body, h("div",{class:"actions"}, actions||[]))
    : h("div",{class:"sheet",role:"dialog","aria-modal":"true","aria-label":title},
        h("div",{class:"sheet-h"}, h("h3",{text:title}), h("button",{class:"btn",onclick:close,"aria-label":"Close"},"Done")),
        h("div",{class:"sheet-b"}, body),
        actions && actions.length ? h("div",{class:"sheet-f"}, actions) : null);
  wrap.replaceChildren(sheet); wrap.hidden = false;
  wrap.onclick = e => { if (e.target === wrap) close(); };
  const f = sheet.querySelector("textarea,input,select,.btn.primary,.btn"); if (f) f.focus();
}
function closeSheet(){ const w = document.getElementById("sheet-wrap"); w.hidden = true; w.replaceChildren(); if (lastFocus) lastFocus.focus(); }
document.addEventListener("keydown", e => { if (e.key === "Escape" && !document.getElementById("sheet-wrap").hidden) closeSheet(); });

function fileSheet(path){
  const f = D.files.find(x => x.path === path) || D.files.find(x => path && x.path.startsWith(path));
  if (!f){ openSheet("File", h("p",{class:"empty",text:"This file is part of the execution bundle released after approval."})); return; }
  const body = h("div",{},
    f.hold ? callout("warn","warn", h("span",{text:"Held back: this file contains facts marked NEEDS-INPUT. It will not publish until those facts are confirmed on the Approve page."})) : null,
    f.truncated ? callout("","info", h("span",{text:"Preview shows the first 60,000 characters."})) : null,
    h("pre",{class:"code",text:f.text}));
  const copy = h("button",{class:"btn" + (canDownload() ? "" : " primary"),onclick:()=>copyText(f.text, copy)}, "Copy");
  const dl = canDownload() ? h("button",{class:"btn primary",onclick:()=>saveFile(f.name, f.text, "text/plain")}, "Download") : null;
  openSheet(f.path, body, [copy, dl]);
}
/* ---------- host capabilities (Claude artifact viewer) or plain browser ---------- */
const NESTED = !!window.frameElement; // shown inside another page of ours (the team home): the viewer's own services don't answer there
const HOST = !NESTED && !!(window.claude && window.claude.use);
let DL = null;
if (HOST){ window.claude.use("downloads").then(x => { DL = x; if (current === "approve" || current === "files") route(); }).catch(()=>{}); }
const canDownload = () => HOST ? !!DL : true;
function saveFile(name, text, type){
  if (HOST) return DL ? DL.save({filename:name, data:text}).catch(()=>{}) : Promise.resolve();
  download(name, text, type); return Promise.resolve();
}
function copyText(text, btn){
  const done = ok => { btn.textContent = ok ? "Copied" : "Copy failed"; setTimeout(()=>{ btn.textContent = btn.dataset.label; }, 1600); };
  btn.dataset.label = btn.dataset.label || btn.textContent;
  try { navigator.clipboard.writeText(text).then(()=>done(true), ()=>done(false)); } catch(e){ done(false); }
}
function download(name, text, type){
  const a = h("a",{href:URL.createObjectURL(new Blob([text],{type:type||"application/octet-stream"})),download:name});
  document.body.append(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function taskSheet(t){
  const note = h("textarea",{class:"field","aria-label":"Note for the GEO team",placeholder:"Optional: a change or question about this task"}); note.value = S.notes[t.id] || "";
  const body = h("div",{},
    h("dl",{class:"kv"},
      h("dt",{text:"Owner"}), h("dd",{text:role(t.role)}),
      h("dt",{text:"When"}), h("dd",{text:"Week " + t.week + " · " + fmtDate(t.start) + " – " + fmtDate(t.due)}),
      h("dt",{text:"Effort"}), h("dd",{text:hours(t.hours)}),
      h("dt",{text:"Deliverable"}), h("dd",{text:t.deliverable||"—"}),
      h("dt",{text:"Done when"}), h("dd",{text:t.acceptance||"—"}),
      t.prereqs.length ? h("dt",{text:"Needs first"}) : null, t.prereqs.length ? h("dd",{text:t.prereqs.join("; ")}) : null,
      t.prompts ? h("dt",{text:"AI prompts served"}) : null, t.prompts ? h("dd",{text:t.prompts + " tracked prompts"}) : null),
    t.asset && D.files.some(f=>f.path===t.asset || f.path.startsWith(t.asset)) ? h("p",{}, h("button",{class:"btn",onclick:()=>fileSheet(t.asset)}, "Preview prepared file")) : null,
    h("h4",{text:"Your note",style:"margin:14px 0 6px;font-size:13px"}), note);
  const saveBtn = h("button",{class:"btn primary",onclick:()=>{ const v = note.value.trim(); if (v) S.notes[t.id] = v; else delete S.notes[t.id]; save(); closeSheet(); route(); }}, "Save note");
  openSheet(t.title, body, [saveBtn]);
}

/* ---------- views ---------- */
const RENDER = {};
const signed = x => (x > 0 ? "+" : "") + (Math.round(x * 10) / 10) + " pts";
function proofGroup(P){
  if (!P) return null;
  const rows = [row({title:P.headline, sub:P.pairs ? P.pairs + (P.pairs === 1 ? " matched pair" : " matched pairs") + " over " + P.months + (P.months === 1 ? " month" : " months") : null})];
  P.this_month.forEach(r => rows.push(row({title:r.shipped, subPre:"Shipped", sub:"Its questions " + signed(r.shipped_change) + ". \u201c" + r.waited + "\u201d waited: " + signed(r.waited_change), trail:h("span",{class:"delta " + (r.shipped_change >= r.waited_change ? "up" : "down"),text:signed(r.shipped_change - r.waited_change)})})));
  const C = P.comparison;
  if (C) rows.push(row({title:"Questions we worked on " + signed(C.worked_on.change_points) + ", ones we left alone " + signed(C.not_touched.change_points), sub:"A comparison, not proof: these weren't chosen by coin flip."}));
  return group("Did our work cause it?", rows, {footer:"We pair items of equal value and a coin flip decides which ships first. The one that waits shows what would have happened anyway."});
}
function whyGroup(){
  const W = D.why_lost || [];
  return W.length ? group("Why assistants pick others", W.map(w => row({title:w.reason, sub:"\u201c" + w.quote + "\u201d" + (w.we_have ? " \u00b7 You have this too: " + w.we_have : w.ask_client ? " \u00b7 " + w.ask_client : "")})),
    {footer:"The reasons AI assistants gave for naming another brand, quoted from their answers."}) : null;
}
function pairsGroup(){
  const L = D.proof_pairs || [];
  return L.length ? group("Decided by coin flip", L.map(p => row({title:p.ships, subPre:"Ships now", sub:"\u201c" + p.waits + "\u201d waits for a later month"})), {footer:"Both were equally worth doing. Comparing them at month end shows whether our work causes the gains."}) : null;
}
Object.assign(RENDER, SALES_RENDER);
RENDER.results = () => {
  const v = h("div",{}), R = D.results;
  if (!R) return v;
  const p100 = x => x == null ? "—" : String(Math.round(x * 100));
  v.append(h("h1",{class:"large-title",text:"Named in " + p100(R.before.mention_rate) + " → " + p100(R.after.mention_rate) + " of every 100 AI answers"}),
    h("p",{class:"subtitle",text:"Last month, " + fmtDate(R.period.start) + " – " + fmtDate(R.period.end) + ", across the " + (R.prompts_tracked || "") + " shopping questions we track."}));
  const chg = (a, b) => (a == null || b == null) ? null : h("span",{class:"delta " + (b >= a ? "up" : "down")}, (b >= a ? "▲ " : "▼ ") + Math.abs(Math.round((b - a) * 100)) + " pts");
  v.append(group("The numbers", [
    row({title:"Mentioned in AI answers", sub:pct1(R.before.mention_rate) + " → " + pct1(R.after.mention_rate), trail:chg(R.before.mention_rate, R.after.mention_rate)}),
    row({title:"Your site cited as a source", sub:pct1(R.before.citation_rate) + " → " + pct1(R.after.citation_rate), trail:chg(R.before.citation_rate, R.after.citation_rate)}),
    row({title:"Share of all brand mentions", sub:pct1(R.before.share_of_voice) + " → " + pct1(R.after.share_of_voice), trail:chg(R.before.share_of_voice, R.after.share_of_voice)}),
    ...(R.revenue ? [row({title:money(R.revenue.amount) + " from AI shoppers", sub:Math.round(R.revenue.orders) + " orders", onclick:()=>go("revenue")})] : [])]));
  const pg = proofGroup(R.proof); if (pg) v.append(pg);
  if (R.trend.length > 1){
    const mx = Math.max(1, ...R.trend.map(t => Math.abs(t.gain || 0)));
    v.append(h("section",{class:"group"}, h("h2",{class:"group-h"}, h("span",{text:"Points gained since the start, week by week"})),
      h("div",{class:"list"}, h("div",{class:"wk-chart",role:"img","aria-label":"Points gained in AI answers since the start, by week"}, R.trend.map(t => h("div",{class:"wk",title:t.date + ": " + (t.gain >= 0 ? "+" : "") + t.gain + " points on " + (t.n || "") + " questions"},
        h("span",{class:"wk-v",text:(t.gain >= 0 ? "+" : "") + Math.round(t.gain)}), h("div",{class:"wk-col"}, h("b",{style:"height:" + Math.max(2, Math.max(0, t.gain) / mx * 100) + "%"})), h("span",{class:"wk-l",text:fmtDate(t.date)}))))),
      h("p",{class:"group-f",text:"Each weekly check compares the same questions with the start. Weekly checks use a sample; the last bar covers every tracked question."})));
  }
  if (R.engines.length) v.append(group("By AI assistant", R.engines.map(e => row({title:e.engine, sub:pct1(e.before) + " → " + pct1(e.after), trail:[h("div",{class:"d-only",style:"width:140px"}, meter(e.after || 0, 1, e.engine)), chg(e.before, e.after)]}))));
  if (R.won.length) v.append(group("Questions where you gained the most", R.won.map(w => row({title:"\u201c" + w.prompt + "\u201d", trail:h("span",{class:"delta up",text:"▲ " + w.gain})}))));
  const S2 = R.shipped || {};
  const shippedRows = [...(S2.pages || []).map(t => row({title:t, subPre:"Page", sub:"Published"})), ...(S2.products || []).map(t => row({title:t, subPre:"Product page", sub:"Rewritten"}))];
  if (S2.pitched) shippedRows.push(row({title:S2.pitched + " editors pitched", sub:R.emails_sent + " emails sent" + (Object.keys(R.replies).length ? " · replies: " + Object.entries(R.replies).map(([k,n]) => n + " " + k.replace("_"," ")).join(", ") : "")}));
  if (shippedRows.length) v.append(group("What we shipped", shippedRows));
  if (R.board.length) v.append(group("Share of brand mentions", R.board.map(b => row({title:b.brand + (b.brand === D.brand ? " (you)" : ""), sub:pct1(b.before) + " → " + pct1(b.after)}))));
  return v;
};
/* ---------- the AI services ---------- */
function serviceSheet(s){
  openSheet(s.name, h("div",{}, h("p",{class:"subtitle",text:s.what}),
    s.chat ? h("div",{class:"chat"}, s.chat.flatMap(m => [h("p",{class:"ask",text:m.q}), h("p",{class:"say",text:m.a})])) : null,
    s.rows.length ? group(s.heading || null, s.rows.map(r => row({title:r.title, sub:r.sub + (r.where ? " \u00b7 " + r.where.join(", ") : "")}))) : null,
    s.note ? h("p",{class:"group-f",text:s.note}) : null));
}
RENDER.services = () => h("div",{}, h("h1",{class:"large-title",text:"Everything AI touches between your store and your customer"}),
  h("p",{class:"subtitle",text:"Tap one to see where it stands."}),
  h("div",{class:"services"}, D.services.map(s => h("button",{class:"service",onclick:()=>serviceSheet(s)}, h("b",{text:s.name}), h("span",{text:s.what}), h("em",{text:s.status})))));
function clientOverview(){
  const v = h("div",{}), V = D.visibility, Su = D.summary || {};
  const pages = D.changes.filter(c => /^(product|page|data)/.test(c.kind));
  v.append(h("div",{class:"hero"},
    h("div",{class:"app-icon big-icon","aria-hidden":"true"}),
    h("div",{}, h("h2",{text:D.brand}), h("div",{class:"meta"}, h("span",{class:"chip",text:fmtDate(D.start) + " – " + fmtDate(D.end)}))),
    h("div",{class:"cta"}, h("button",{class:"btn primary large",onclick:()=>go("approve")}, decided() ? "View decision" : "Review & Approve"))));
  if (decided()) v.append(callout("", "check", h("span",{text:(S.decision.decision === "approve" ? "Approved" : "Changes requested") + " by " + S.decision.approver + "."})));
  if (D.results) v.append(callout("", "check", [h("b",{text:"Last month: "}), h("span",{text:"named in " + Math.round((D.results.before.mention_rate||0)*100) + " → " + Math.round((D.results.after.mention_rate||0)*100) + " of every 100 AI answers. "}), h("a",{href:"#results",text:"See the results"})]));
  if (V && V.board && V.board.length && !D.results){
    const per100 = Math.max(1, Math.round((V.mention_rate || 0) * 100)), mx = Math.max(...V.board.map(b => b.share), 0.01);
    v.append(h("h1",{class:"large-title",text:"Named in about " + per100 + " of every 100 AI shopping answers"}),
      h("p",{class:"subtitle",text:"Today, across " + V.engines.length + " AI assistants. This month's work aims to raise it."}));
    v.append(group("Who AI assistants name today", [h("div",{class:"vis",style:"padding:12px 14px;display:flex;flex-direction:column;gap:10px"},
      V.board.map(b => { const you = b.brand === D.brand;
        return h("div",{class:"bar-row" + (you ? " you" : "")}, h("span",{style:you ? "font-weight:600" : null,text:b.brand}), meter(b.share, mx, b.brand + ": " + pct1(b.share)), h("span",{style:"text-align:right;font-variant-numeric:tabular-nums",text:pct1(b.share)})); }))],
      {footer:V.example ? "Asked \u201c" + V.example.q + "\u201d, assistants recommended " + V.example.named.join(", ") + ", but not " + D.brand + "." : null}));
  }
  const AA = D.ai_accuracy;
  if (AA && AA.wrong && AA.wrong.length) v.append(group("What AI assistants get wrong about you", AA.wrong.map(w => row({title:w.what + ": AI says " + w.ai_says, sub:"Your own pages say " + (w.truth == null ? "otherwise" : w.truth) + " · seen on " + w.engines + " assistant" + (w.engines === 1 ? "" : "s")})),
    {footer:"We correct this through your pages, structured data and feeds, and ask the sites the assistants cite to fix it."}));
  const wg = whyGroup(); if (wg && !D.results) v.append(wg);
  v.append(group("This month", [
    row({title:pages.length + (pages.length === 1 ? " page improved" : " pages improved"), sub:"See each one before and after", onclick:()=>go("changes")}),
    row({title:D.emails.length + (D.emails.length === 1 ? " editor contacted" : " editors contacted"), sub:Su.first_send ? "Short notes in your name, " + fmtDate(Su.first_send) + " – " + fmtDate(Su.last_send) : "Short notes in your name", onclick:()=>go("emails")}),
    ...((D.services||[]).length ? [row({title:D.services.length + " AI services", sub:"See where each one stands", onclick:()=>go("services")})] : []),
    ...(D.revenue && D.revenue.headline ? [row({title:money(D.revenue.headline.ai_revenue) + " from AI shoppers", sub:"Last 4 weeks" + (D.revenue.sample ? " · sample data" : ""), onclick:()=>go("revenue")})] : [])]));
  v.append(group("Good to know", [
    row({title:"Checked before anything goes live", sub:"Changes go to a copy of your site first and are undone automatically if a check fails."}),
    row({title:"Undo in one step", sub:"Everything except emails that have already gone out."}),
    row({title:"Nothing is guessed", sub:"Facts we couldn't confirm wait for your answers" + (Su.held ? " (" + Su.held + " items)." : ".")}),
    row({title:"No ad money spent without you", sub:"You approve every ad and its budget. Reviews, forum posts and public replies stay with you. We only draft them."})]));
  return v;
}
RENDER.overview = () => {
  if (SALES) return salesOverview();
  if (CLIENT) return clientOverview();
  const t = D.plan.tasks, cov = D.plan.coverage;
  const v = h("div",{});
  v.append(h("div",{class:"hero"},
    h("div",{class:"app-icon big-icon","aria-hidden":"true"}),
    h("div",{}, h("h2",{text:D.brand}),
      h("div",{class:"meta"}, h("a",{href:D.url,target:"_blank",rel:"noopener noreferrer",text:D.host}), h("span",{class:"chip",text:cap(D.objective) + " objective"}), h("span",{class:"chip",text:fmtDate(D.start) + " – " + fmtDate(D.end)}), blocked ? pill("critical","Gate blocked") : pill("pass","Quality gate passed"))),
    h("div",{class:"cta"}, h("button",{class:"btn primary large",onclick:()=>go("approve")}, decided() ? "View decision" : "Review & Approve"))));
  if (decided()) v.append(callout("", "check", h("span",{text:(S.decision.decision === "approve" ? "Approved" : "Changes requested") + " by " + S.decision.approver + " on " + new Date(S.decision.decided_at).toLocaleString() + "."})));
  const r = h("div",{class:"tile ring"}, ring(D.audit.score), h("div",{}, h("div",{class:"k",text:"AI readiness"}), h("div",{class:"v"}, String(D.audit.score), h("small",{text:"/100"})), h("div",{class:"s",text:"Grade " + D.audit.grade})));
  v.append(h("div",{class:"tiles"}, r,
    h("div",{class:"tile"}, h("div",{class:"k",text:"Tasks this month"}), h("div",{class:"v",text:String(t.length)}), h("div",{class:"s",text:hours(D.plan.total_hours) + " across 4 weeks"})),
    h("div",{class:"tile"}, h("div",{class:"k",text:"AI prompts tracked"}), h("div",{class:"v",text:String(D.prompts.count)}), h("div",{class:"s",text:pct(cov) + " covered by the plan"})),
    h("div",{class:"tile"}, h("div",{class:"k",text:"Facts to confirm"}), h("div",{class:"v",text:String(D.facts.length)}), h("div",{class:"s",text:D.facts.length ? "Answer on the Approve page" : "Nothing to confirm"}))));
  if (D.revenue && D.revenue.headline){ const R = D.revenue, hh = R.headline;
    v.append(group("Revenue from AI", [row({title:money(hh.ai_revenue) + " from " + nOf(hh.ai_orders,"order"), sub:nOf(hh.ai_visits,"visit") + " from AI assistants · " + fmtDate(R.period.start) + " – " + fmtDate(R.period.end) + (R.sample ? " · sample data" : ""), onclick:()=>go("revenue"), trail:hh.revenue_change != null ? h("span",{text:(hh.revenue_change >= 0 ? "▲ " : "▼ ") + pct(Math.abs(hh.revenue_change))}) : null})])); }
  const wg = whyGroup(); if (wg) v.append(wg);
  v.append(group("Biggest gaps", fails.slice(0,5).map(c => row({lead:pill(c.severity), title:c.title, sub:c.evidence, onclick:()=>go("audit")})), {aside: fails.length + " issues in total"}));
  const weeks = [1,2,3,4];
  const load = D.plan.load, capa = D.plan.capacity;
  v.append(group("Team workload", Object.keys(capa).map(rk => {
    const total = weeks.reduce((s,w)=>s + ((load[w]||{})[rk]||0), 0);
    return row({title:role(rk), sub:hours(total) + " this month · " + capa[rk] + " h/week available",
      trail:h("div",{class:"week-meters"}, weeks.map(w => { const x = (load[w]||{})[rk]||0; return h("div",{class:"wm"}, meter(x, capa[rk], "Week " + w + ": " + x + " of " + capa[rk] + " h", x > capa[rk]), h("span",{text:"W"+w})); }))});
  }), {footer:"Each bar is one week's hours for that role against its weekly capacity."}));
  v.append(group("What this month delivers", SCOPE.map(([a,b]) => row({title:a, sub:b}))));
  v.append(h("section",{class:"group"}, h("h2",{class:"group-h",text:"What approving does"}),
    h("div",{class:"list"}, h("ul",{class:"check-list"},
      h("li",{}, icon("check","ok"), h("span",{text:"Releases the calendar, task list and deploy-ready files to your team."})),
      h("li",{}, icon("check","ok"), h("span",{text:"Sets AI training crawlers to \"" + D.training_bots + "\". AI search bots are always allowed."})),
      h("li",{}, icon("check","ok"), h("span",{text:"AI agents shopping for a person (ChatGPT, Claude, Perplexity, Google, Amazon) " + (D.agent_checkout === "block" ? "are kept out of cart and checkout." : "may use cart and checkout.")})),
      h("li",{}, icon("check","ok"), h("span",{text:"Locks this exact plan (fingerprint " + (D.plan_sha256||"").slice(0,12) + ")."})),
      h("li",{}, icon("x","no"), h("span",{text:"Does not publish anything by itself, and does not approve unconfirmed facts."})),
      h("li",{}, icon("x","no"), h("span",{text:"Does not guarantee placement: AI answers vary. The plan maximises and measures it."}))))));
  const more = window.matchMedia("(max-width:760px)").matches;
  if (more) v.append(group("More", [row({title:"Site Audit", sub:fails.length + " issues found", onclick:()=>go("audit")}), row({title:"AI Prompts", sub:D.prompts.count + " tracked prompts", onclick:()=>go("prompts")}), ...((D.services||[]).length ? [row({title:"AI Services", sub:D.services.length + " services", onclick:()=>go("services")})] : []), row({title:"Products", sub:D.catalog.products.length + " products scored", onclick:()=>go("products")}), row({title:"Files", sub:D.files.length + " prepared files", onclick:()=>go("files")})]));
  return v;
};

const money = x => x == null ? "—" : new Intl.NumberFormat(undefined,{style:"currency",currency:(D.revenue && D.revenue.currency) || "USD",maximumFractionDigits:Math.abs(x) >= 100 || x === 0 ? 0 : 2}).format(x);
const fmtN = x => x == null ? "—" : Math.round(x).toLocaleString();
const nOf = (x, one, many) => fmtN(x) + " " + (Math.round(x) === 1 ? one : (many || one + "s"));
const pct1 = x => x == null ? "—" : (Math.round(x*1000)/10) + "%";
function deltaChip(x){ if (x == null) return null; const up = x >= 0; return h("span",{class:"delta " + (up ? "up" : "down"),title:"vs previous period"}, (up ? "▲ " : "▼ ") + pct1(Math.abs(x))); }
RENDER.revenue = () => {
  const v = h("div",{}), R = D.revenue;
  v.append(h("h1",{class:"large-title",text:"AI Revenue"}));
  if (!R || !R.headline){
    v.append(h("p",{class:"subtitle",text:"How much money AI visibility makes: every shopper an AI assistant sends you, from the answer that names " + D.brand + " to the order."}));
    v.append(callout("","info", h("span",{text:"No sales data yet. Tracking is set up in week 1 of the plan; numbers appear here after the first weekly export."})));
    v.append(group("The funnel we'll track", [["Named in AI answers","Share of the " + D.prompts.count + " tracked prompts where AI recommends you"],["AI visits","Shoppers who click through from ChatGPT, Perplexity, Gemini, Copilot or Claude"],["Viewed a product","AI visitors who opened a product page"],["Added to cart",""],["Started checkout",""],["Orders and revenue","Money from AI shoppers, by engine, week and landing page"]].map(([a,b]) => row({title:a, sub:b||null, trail:h("span",{text:"—"})}))));
    v.append(group("Beyond the last click", [row({title:"Assisted", sub:"AI sent the shopper first; another channel got the last click"}), row({title:"Self-reported", sub:"Shoppers who answer \"an AI assistant\" in the post-purchase survey"}), row({title:"Dark AI (estimate)", sub:"Extra direct visits to deep pages that AI likely caused, clearly labelled as an estimate"})]));
    v.append(group("How the data gets here", [row({title:"1. Analytics", sub:"Google Analytics 4 or Shopify: visits, product views, carts, checkouts, orders and revenue by source and day"}), row({title:"2. Orders + survey", sub:"Your order export with the \"How did you hear about us?\" answer"}), row({title:"3. AI visibility", sub:"The weekly run of tracked prompts across six AI engines"})], {footer:"Your GEO team runs ai_revenue.py on these exports each week and this page updates."}));
    return v;
  }
  const hh = R.headline;
  v.append(h("p",{class:"subtitle",text:fmtLong(R.period.start) + " – " + fmtLong(R.period.end) + (R.period.previous ? " · compared with the 28 days before" : "") + ". Like email-attributed revenue, but for AI assistants."}));
  if (R.sample) v.append(callout("warn","info", h("span",{text:"Sample data from a fictional store, to show how this page reads. Your own numbers replace it once tracking is live."})));
  v.append(h("div",{class:"tiles"},
    h("div",{class:"tile"}, h("div",{class:"k",text:"Revenue from AI"}), h("div",{class:"v",text:money(hh.ai_revenue)}), h("div",{class:"s"}, deltaChip(hh.revenue_change), " " + pct1(hh.share_of_revenue) + " of all revenue")),
    h("div",{class:"tile"}, h("div",{class:"k",text:"Orders from AI"}), h("div",{class:"v",text:fmtN(hh.ai_orders)}), h("div",{class:"s"}, deltaChip(hh.orders_change), " AOV " + money(hh.aov))),
    h("div",{class:"tile"}, h("div",{class:"k",text:"Visits from AI"}), h("div",{class:"v",text:fmtN(hh.ai_visits)}), h("div",{class:"s"}, deltaChip(hh.visits_change), " " + pct1(hh.share_of_visits) + " of visits")),
    h("div",{class:"tile"}, h("div",{class:"k",text:"Revenue per AI visit"}), h("div",{class:"v",text:money(hh.revenue_per_visit)}), h("div",{class:"s",text:"Converts " + pct1(hh.conversion) + " vs " + pct1(hh.site_conversion) + " site-wide"}))));
  // funnel
  const steps = [];
  const vis = (R.visibility||[]).slice(-1)[0];
  if (vis) steps.push(h("div",{class:"fn-row"}, h("div",{class:"fn-l"}, h("b",{text:"Named in AI answers"}), h("span",{text:"share of tracked prompts" + (vis.date ? " · " + fmtDate(vis.date) : "")})), h("div",{class:"fn-bar"}, meter(vis.mention_rate||0, 1, pct1(vis.mention_rate) + " of prompts")), h("div",{class:"fn-v"}, h("b",{text:pct1(vis.mention_rate)}), h("span",{text:"cited " + pct1(vis.citation_rate)}))));
  const top = (R.funnel.find(s=>s.key==="sessions")||{}).ai || 0;
  R.funnel.forEach(s => {
    if (!s.tracked){ steps.push(h("div",{class:"fn-row muted"}, h("div",{class:"fn-l"}, h("b",{text:s.label}), h("span",{text:"not tracked yet"})), h("div",{class:"fn-bar"}), h("div",{class:"fn-v"}, h("b",{text:"—"})))); return; }
    steps.push(h("div",{class:"fn-row"},
      h("div",{class:"fn-l"}, h("b",{text:s.label}), h("span",{text:s.ai_step_rate != null ? pct1(s.ai_step_rate) + " of previous step · site " + pct1(s.site_step_rate) : "from ChatGPT, Perplexity, Gemini, Copilot, Claude"})),
      h("div",{class:"fn-bar"}, meter(s.ai, top || 1, s.label + ": " + fmtN(s.ai))),
      h("div",{class:"fn-v"}, h("b",{text:fmtN(s.ai)}), h("span",{text:s.key === "sessions" ? "visits" : pct1(s.ai_rate_from_visits) + " of visits"}))));
  });
  steps.push(h("div",{class:"fn-row total"}, h("div",{class:"fn-l"}, h("b",{text:"Revenue"}), h("span",{text:"AOV " + money(hh.aov) + " · site " + money(hh.site_aov)})), h("div",{class:"fn-bar"}), h("div",{class:"fn-v"}, h("b",{text:money(hh.ai_revenue)}))));
  v.append(h("section",{class:"group"}, h("h2",{class:"group-h"}, h("span",{text:"The AI funnel"}), h("small",{text:"from being named to paying"})), h("div",{class:"list funnel"}, steps)));
  // engines
  const maxRev = Math.max(1, ...R.engines.map(e=>e.revenue));
  v.append(group("By AI engine", R.engines.map(e => row({title:e.engine, sub:nOf(e.sessions,"visit") + " · " + nOf(e.orders,"order") + " · converts " + pct1(e.conversion),
    trail:[h("div",{class:"d-only",style:"width:140px"}, meter(e.revenue, maxRev, e.engine + ": " + money(e.revenue))), h("span",{style:"min-width:84px;text-align:right",text:money(e.revenue)})]}))));
  // weekly
  if (R.weekly.length){
    const mx = Math.max(1, ...R.weekly.map(w=>w.revenue));
    v.append(h("section",{class:"group"}, h("h2",{class:"group-h"}, h("span",{text:"Revenue from AI by week"}), h("small",{text:"hover a bar for details"})),
      h("div",{class:"list"}, h("div",{class:"wk-chart",role:"img","aria-label":"Weekly AI revenue"}, R.weekly.map(w => h("div",{class:"wk",title:w.week + ": " + money(w.revenue) + " · " + nOf(w.orders,"order") + " · " + nOf(w.sessions,"visit") + (w.visibility_score != null ? " · visibility " + w.visibility_score : "")},
        h("span",{class:"wk-v",text:money(w.revenue)}), h("div",{class:"wk-col"}, h("b",{style:"height:" + Math.max(2, w.revenue/mx*100) + "%"})), h("span",{class:"wk-l",text:w.week.replace(/^\d{4}-/,"")})))))));
  }
  // layers
  const L = R.layers, layer = (t, x, note) => row({title:t, sub:note, trail:h("span",{style:"font-weight:600",text:x == null ? "not tracked" : money(x)})});
  const lr = [layer("Attributed (last click from AI)", L.attributed.revenue, L.attributed.note)];
  lr.push(layer("Assisted", L.assisted ? L.assisted.revenue : null, L.assisted ? L.assisted.note : "Needs path data in the analytics export"));
  lr.push(layer("Self-reported in the survey", L.self_reported ? L.self_reported.self_reported_revenue : null, L.self_reported ? (nOf(L.self_reported.self_reported_orders,"order") + " · " + pct1(L.self_reported.self_reported_share) + " of survey answers said an AI assistant") : "Needs the order export with the survey answer"));
  lr.push(layer("Dark AI (estimate)", L.dark_estimate ? L.dark_estimate.est_revenue : null, L.dark_estimate ? L.dark_estimate.note : "Needs data from before the period"));
  lr.push(row({title:"AI-influenced revenue (upper bound)", sub:"All four layers added together. Layers can overlap, so this is a ceiling, not a total.", trail:h("b",{text:money(L.influenced_upper_bound)})}));
  if (R.roi) lr.push(row({title:"Return on GEO spend", sub:"On " + money(R.roi.cost) + " spent this period", trail:h("b",{text:R.roi.attributed_roas + "× attributed · " + R.roi.influenced_roas + "× influenced"})}));
  v.append(group("Beyond the last click", lr, {footer:"AI often recommends a brand that the shopper later finds on Google or types in directly. These layers show that hidden demand, each labelled by how certain it is."}));
  if (R.landing_pages.length) v.append(group("Where AI shoppers land", R.landing_pages.slice(0,8).map(p => row({title:p.page, sub:nOf(p.sessions,"visit") + " · " + nOf(p.orders,"order"), trail:h("span",{text:money(p.revenue)})}))));
  if ((R.not_tracked||[]).length) v.append(h("p",{class:"group-f",text:"Not tracked yet: " + R.not_tracked.join(", ") + "."}));
  return v;
};

let planWeek = 0;
RENDER.plan = () => {
  const v = h("div",{});
  v.append(h("h1",{class:"large-title",text:"4-Week Plan"}), h("p",{class:"subtitle",text:D.plan.tasks.length + " tasks · " + hours(D.plan.total_hours) + " · tap a task for details or to leave a note"}));
  v.append(seg([[0,"All weeks"],[1,"Week 1"],[2,"Week 2"],[3,"Week 3"],[4,"Week 4"]], planWeek, w => { planWeek = w; route(); }, "Week"));
  [1,2,3,4].filter(w => !planWeek || w === planWeek).forEach(w => {
    const ts = D.plan.tasks.filter(t => t.week === w); if (!ts.length) return;
    const hrs = ts.reduce((s,t)=>s+t.hours,0);
    v.append(group("Week " + w + " · " + fmtDate(ts[0].start) + " – " + fmtDate(ts[0].due), ts.map(t => row({
      lead:h("span",{class:"chip d-only",text:role(t.role),style:"min-width:78px;text-align:center"}), subPre:role(t.role),
      title:t.title, sub:t.acceptance, onclick:()=>taskSheet(t),
      trail:[S.notes[t.id] ? h("span",{class:"dot-note",title:"You left a note"}) : null, h("span",{text:hours(t.hours)})]
    })), {aside:hours(hrs)}));
  });
  if (!planWeek){
    if (D.plan.deferred.length) v.append(group("Saved for next month", D.plan.deferred.slice(0,10).map(x => row({title:x})), {footer:"Lower value per hour this month. They move up automatically once this month's work lands."}));
    v.append(group("How the plan was optimised", D.plan.iterations.map(it => row({title:"Step " + it.iteration + ": " + it.change, trail:h("span",{text:"score " + it.score})})), {footer:"The optimiser keeps moving, swapping and re-ordering tasks until no change improves the plan."}));
  }
  return v;
};

let auditMode = "fail";
RENDER.audit = () => {
  const v = h("div",{});
  v.append(h("h1",{class:"large-title",text:"Site Audit"}), h("p",{class:"subtitle",text:"49 checks across 8 areas that decide whether AI engines can read, trust and cite " + D.host + "."}));
  const pil = Object.entries(D.audit.pillars).sort((a,b)=>a[1]-b[1]);
  v.append(h("div",{class:"tiles",style:"grid-template-columns:200px 1fr"},
    h("div",{class:"tile ring"}, ring(D.audit.score), h("div",{}, h("div",{class:"k",text:"Score"}), h("div",{class:"v"}, String(D.audit.score), h("small",{text:"/100"})), h("div",{class:"s",text:"Grade " + D.audit.grade}))),
    h("div",{class:"tile",style:"gap:9px"}, h("div",{class:"k",text:"By area (lowest first)"}), pil.map(([k,s]) => h("div",{class:"bar-row"}, h("span",{text:cap(k)}), meter(s,100,cap(k) + ": " + s + "/100"), h("span",{style:"text-align:right;font-variant-numeric:tabular-nums",text:String(s)}))))));
  const groups = {fail:fails, pass:D.audit.checks.filter(c=>c.status==="pass"), unknown:D.audit.checks.filter(c=>c.status==="unknown")};
  v.append(seg([["fail","Issues (" + groups.fail.length + ")"],["pass","Passing (" + groups.pass.length + ")"],["unknown","Needs research (" + groups.unknown.length + ")"]], auditMode, m => { auditMode = m; route(); }, "Filter checks"));
  const items = [];
  groups[auditMode].forEach(c => {
    const disc = h("div",{class:"disc"}, h("p",{style:"margin:0 0 6px"}, h("b",{text:"Found: "}), c.evidence || "—"), c.status !== "pass" ? h("p",{style:"margin:0"}, h("b",{text:"Fix: "}), c.fix || "—") : null);
    const r = row({lead:pill(c.status === "fail" ? c.severity : c.status), title:c.title, sub:c.id + " · " + cap(c.pillar), rot:true, expanded:"false",
      onclick:()=>{ const o = disc.classList.toggle("open"); r.setAttribute("aria-expanded", String(o)); }});
    items.push(r, disc);
  });
  v.append(h("div",{class:"list"}, items.length ? items : h("p",{class:"empty",text:"Nothing here."})));
  return v;
};

let pq = "", pi = "";
RENDER.prompts = () => {
  const v = h("div",{});
  v.append(h("h1",{class:"large-title",text:"AI Prompts"}), h("p",{class:"subtitle",text:D.prompts.count + " questions real buyers ask AI assistants. Each is checked in ChatGPT, Perplexity, Gemini, Copilot, Claude and Google AI Overviews. " + pct(D.prompts.unbranded_share) + " don't mention " + D.brand + " — those are the ones worth winning."}));
  const bi = Object.entries(D.prompts.by_intent).sort((a,b)=>b[1]-a[1]); const mx = Math.max(...bi.map(x=>x[1]));
  v.append(group("By type of question", [h("div",{style:"padding:12px 14px;display:flex;flex-direction:column;gap:9px"}, bi.map(([k,n]) => h("div",{class:"bar-row"}, h("span",{text:cap(k)}), meter(n,mx,cap(k) + ": " + n + " prompts"), h("span",{style:"text-align:right;font-variant-numeric:tabular-nums",text:String(n)}))))]));
  const list = h("div",{class:"list"}); const count = h("small",{});
  const draw = () => {
    const q = pq.toLowerCase();
    const rows = D.prompts.items.filter(p => (!pi || p.intent === pi) && (!q || p.text.toLowerCase().includes(q)));
    count.textContent = rows.length + " shown";
    list.replaceChildren(...(rows.length ? rows.map(p => row({title:p.text, sub:cap(p.intent) + " · " + cap(p.stage) + (p.branded ? " · mentions the brand" : ""), trail:h("span",{class:"chip",text:p.id})})) : [h("p",{class:"empty",text:"No prompts match."})]));
  };
  const search = h("input",{class:"field",type:"search",placeholder:"Search prompts","aria-label":"Search prompts",oninput:e=>{ pq = e.target.value; draw(); }}); search.value = pq;
  const sel = h("select",{class:"field",style:"width:auto","aria-label":"Question type",onchange:e=>{ pi = e.target.value; draw(); }}, h("option",{value:"",text:"All types"}), bi.map(([k]) => h("option",{value:k,text:cap(k)}))); sel.value = pi;
  v.append(h("div",{class:"toolbar-row"}, h("div",{class:"search"}, icon("search"), search), sel));
  v.append(h("h2",{class:"group-h"}, h("span",{text:"All prompts"}), count), list);
  draw(); return v;
};

RENDER.products = () => {
  const v = h("div",{});
  const batch = new Set(D.catalog.batch||[]);
  v.append(h("h1",{class:"large-title",text:"Products"}), h("p",{class:"subtitle",text:"How ready each product page is for AI shopping answers. Average " + (D.catalog.avg ?? "—") + "/100. Products marked 'This month' get rewritten in the plan."}));
  const prods = [...D.catalog.products].sort((a,b)=>a.score-b.score);
  v.append(group(null, prods.length ? prods.map(p => row({title:p.title, sub:(p.issues||[]).length + " issue" + ((p.issues||[]).length === 1 ? "" : "s") + (batch.has(p.handle) ? " · This month" : ""),
    trail:[h("div",{style:"width:120px"}, meter(p.score,100,"Score " + p.score + "/100")), h("span",{style:"width:28px;text-align:right",text:String(p.score)})],
    onclick:()=>openSheet(p.title, h("div",{},
      h("p",{}, h("a",{href:p.url,target:"_blank",rel:"noopener noreferrer",text:p.url})),
      group("What to fix", (p.issues||[]).map(i => row({title:i}))),
      D.files.some(f=>f.path === "catalog/product_briefs/" + p.handle + ".md") ? h("button",{class:"btn",onclick:()=>fileSheet("catalog/product_briefs/" + p.handle + ".md")}, "Open rewrite brief") : null))
  })) : [h("p",{class:"empty",text:"No catalogue found."})]));
  return v;
};

const GROUP_NAMES = {technical:"Technical", schema:"Structured data", content:"Content briefs", catalog:"Product catalogue", pr:"Digital PR", measurement:"Measurement", other:"Other"};
function previewSheet(c){
  const doc = D.previews[c.preview];
  const body = h("div",{},
    h("p",{class:"subtitle",text:CLIENT ? c.summary : (c.plain || c.summary) + " (" + pathOf(c) + ")"}),
    c.title_after ? group("Page title", [row({title:c.title_after, sub:"Now: " + (c.title_before || "—")})]) : null,
    c.meta_after ? group("Search description", [row({title:c.meta_after, sub:"Now: " + (c.meta_before || "(none)")})]) : null,
    doc ? h("iframe",{class:"preview",sandbox:"",title:"Before and after: " + c.url,srcdoc:doc,style:"width:100%;height:60vh;border:0;border-radius:10px;background:#fff"}) : null);
  openSheet(CLIENT ? c.url : c.name || c.url, body, [h("button",{class:"btn primary",onclick:closeSheet}, "Done")]);
}
const pathOf = c => c.url.replace(/^https?:\/\/[^/]+/,"") || c.url;
function heldSheet(x){
  openSheet(x.name || x.what, h("div",{}, h("p",{text:x.plain || x.why}), group("System notes", x.why.split(/; (?![^(]*\))/).map(w => row({title:cap(w)})))),
    [x.group === "facts" ? h("button",{class:"btn",onclick:()=>{ closeSheet(); go("approve"); }}, "Fill in the facts") : null, h("button",{class:"btn primary",onclick:closeSheet}, "Done")].filter(Boolean));
}
RENDER.changes = () => {
  const v = h("div",{}), site = D.changes.filter(c => /^(product|page|data)/.test(c.kind)), other = D.changes.filter(c => !/^(product|page|data)/.test(c.kind));
  const held = D.held || [], heldRows = (k, o) => { const L = held.filter(x => (x.group || "pages") === k); if (L.length) v.append(group(o.title, L.map(x => row({title:x.name || x.what, sub:x.plain || x.why, onclick:()=>heldSheet(x)})), {footer:o.footer})); };
  v.append(h("h1",{class:"large-title",text:CLIENT ? "Your Pages" : "Site Changes"}), h("p",{class:"subtitle",text:CLIENT ? "Clearer facts that AI assistants can quote. Tap a page to compare it with today." : "What changes on the store after approval, and what’s still waiting. Nothing here is live yet."}));
  if (CLIENT){
    if (site.length) v.append(group("Pages", site.map(c => row({title:c.title || c.title_after || c.url, subPre:cap(c.kind), sub:pathOf(c), onclick:c.preview ? ()=>previewSheet(c) : null}))));
    if (other.length) v.append(group("Behind the scenes", [row({title:"Search engines and AI crawlers", sub:"Structured data, crawler settings, your product feed and analytics are updated too."})]));
  } else {
    if (site.length) v.append(group("Pages shoppers will see", site.map(c => row({title:c.name || pathOf(c), sub:c.plain || c.summary, onclick:c.preview ? ()=>previewSheet(c) : null})), {footer:"Tap a page to see it before and after."}));
    if (other.length) v.append(group("Changes shoppers won’t see", other.map(c => row({title:c.name || cap(c.kind), sub:c.plain || c.summary, onclick:c.preview ? ()=>previewSheet(c) : null}))));
    heldRows("facts", {title:"Waiting for facts from the store", footer:"We don’t guess. These product pages stay as they are until the store tells us."});
    heldRows("pages", {title:"Pages not ready yet", footer:"These won’t go live this month."});
    heldRows("emails", {title:"Emails we’re not sending", footer:"We only write to an editor when we have something useful for their article."});
  }
  const pq = pairsGroup(); if (pq) v.append(pq);
  if (!D.changes.length) v.append(h("p",{class:"empty",text:"No site changes this month."}));
  return v;
};
RENDER.emails = () => {
  const v = h("div",{});
  v.append(h("h1",{class:"large-title",text:"Emails"}), h("p",{class:"subtitle",text:"Every email approval sends, word for word. Each address was published by the outlet on its own site; sending stops for anyone who replies or opts out."}));
  if (D.emails.length) v.append(callout("", "info", h("span",{text:"These emails say the sender" + (D.team_line ? " and the team" : "") + " read and enjoyed each article. Each article is linked below" + (D.emails.some(e => e.about) ? " with a short summary" : "") + ", so please have a look before you approve" + (D.team_line ? ", or ask us to take the team line out." : ".")})));
  D.emails.forEach(e => {
    const first = e.touches[0];
    v.append(group((e.to_name ? e.to_name + " · " : "") + (e.outlet || e.to), [
      row({title:first.subject, sub:"To " + e.to + " · not before " + fmtDate(first.send_after)}),
      ...(e.article ? [row({title:e.headline || e.article, trail:h("a",{href:e.article,target:"_blank",rel:"noopener noreferrer",text:"Read it"}), sub:(e.about || "The article this email is about.") + (e.mentions_us ? " It already mentions " + D.brand + ", so this one is a thank-you." : "")})] : []),
      h("pre",{class:"code",text:first.body}),
      ...e.touches.slice(1).map(t => row({title:"Follow-up " + (t.touch - 1) + ": " + t.subject, sub:"Not before " + fmtDate(t.send_after) + ", only if there was no reply", onclick:()=>openSheet(t.subject, h("pre",{class:"code",text:t.body}), [h("button",{class:"btn primary",onclick:closeSheet}, "Done")])}))
    ], {footer:e.contact_source ? "Address published at " + e.contact_source : null}));
  });
  if ((D.deferred_outreach||[]).length) v.append(group("Next month", [row({title:D.deferred_outreach.length + " more pitches are ready", sub:"They come in next month's approval, so each month stays quick to review."})]));
  if (!D.emails.length) v.append(h("p",{class:"empty",text:"No emails this month."}));
  return v;
};
RENDER.files = () => {
  const v = h("div",{});
  v.append(h("h1",{class:"large-title",text:"Files"}), h("p",{class:"subtitle",text:D.files.length + " files prepared for your team. Tap any file to preview, copy or download it."}));
  const by = {}; D.files.forEach(f => (by[f.group] = by[f.group] || []).push(f));
  Object.keys(by).forEach(g => v.append(group(GROUP_NAMES[g] || cap(g), by[g].map(f => row({title:f.path.split("/").slice(1).join("/") || f.name,
    sub:(f.size > 1024 ? Math.round(f.size/1024) + " KB" : f.size + " bytes") + (f.hold ? " · held until facts are confirmed" : ""),
    trail:f.hold ? pill("high","Held") : null, onclick:()=>fileSheet(f.path)})))));
  return v;
};

RENDER.approve = () => {
  const v = h("div",{});
  if (decided()) return doneView();
  v.append(h("h1",{class:"large-title",text:CLIENT ? "Your Decision" : "Review & Approve"}), h("p",{class:"subtitle",text:CLIENT ? "Nothing goes live or out the door until your GEO team has your decision." : "One decision releases the month. You can request changes instead — nothing happens until your GEO team receives your decision."}));
  if (blocked) v.append(callout("bad","warn", [h("b",{text:"This plan can't be approved yet. "}), h("span",{text:"The quality gate found: " + (D.gate.blockers||[]).join("; ")})]));
  else if ((D.gate.warnings||[]).length && !CLIENT) v.append(callout("warn","warn", h("span",{text:D.gate.warnings.map(humanise).join(" · ")})));
  const Su = D.summary || {};
  if (Su.cost && !CLIENT) v.append(group("What approving does", [
    row({title:(Su.site_changes||0) + " page changes", sub:"Previewed under Site Changes", onclick:()=>go("changes")}),
    row({title:(Su.emails||0) + " emails to " + (Su.recipients||0) + " editors", sub:Su.first_send ? fmtDate(Su.first_send) + " – " + fmtDate(Su.last_send) : null, onclick:()=>go("emails")}),
    row({title:"Cost", sub:Su.cost}), row({title:"Risk", sub:Su.risk}), row({title:"Undo", sub:Su.rollback})],
    {footer:(Su.held||0) + " items stay held back whatever you decide, until their facts are confirmed."}));
  // facts
  if (CLIENT) clientFacts(v); else {
  const fgroups = {}; D.facts.forEach(f => (fgroups[f.group||""] = fgroups[f.group||""] || []).push(f));
  Object.keys(fgroups).sort((a,b) => (a !== "") - (b !== "")).forEach(gname => {
    v.append(group(gname ? "Confirm facts · " + ((D.catalog.products.find(p => p.handle === gname) || {}).title || gname) : "Confirm a few facts", fgroups[gname].map(f => {
      const id = "f-" + f.field.replace(/\W/g,"-");
      let input;
      if (f.kind === "select") input = h("select",{class:"field",id}, h("option",{value:"",text:"Choose…"}), f.options.map(([val,txt]) => h("option",{value:val,text:txt})));
      else input = h("input",{class:"field",id,type:f.kind === "number" ? "number" : "text",inputmode:f.kind === "number" ? "numeric" : null,min:f.kind === "number" ? "0" : null});
      input.value = S.facts[f.field] ?? "";
      input.addEventListener("input", () => { S.facts[f.field] = input.value; save(); });
      input.addEventListener("change", () => { S.facts[f.field] = input.value; save(); });
      return h("div",{class:"form-row"}, h("label",{for:id,text:f.label}), input, f.help ? h("div",{class:"help",text:f.help}) : null);
    }), {footer:"Things that depend on these facts stay held back until they are confirmed. Leave a field blank if you're not sure."}));
  });
  }
  if (D.human_steps.length && !CLIENT) v.append(group("Left to people", D.human_steps.map(x => row({title:x.what, sub:x.why}))));
  const notes = Object.keys(S.notes);
  if (notes.length) v.append(group("Your task notes", notes.map(id => { const t = D.plan.tasks.find(x=>x.id===id); return row({title:t ? t.title : id, sub:S.notes[id], onclick:t ? ()=>taskSheet(t) : null}); })));
  const comment = h("textarea",{class:"field",id:"comment","aria-label":"Comments",placeholder:CLIENT ? "Anything we should change? (needed if you ask for changes)" : "Anything the team should know (required if you request changes)"}); comment.value = S.comment;
  comment.addEventListener("input", ()=>{ S.comment = comment.value; save(); sync(); });
  v.append(group(CLIENT ? "Notes" : "Comments", [h("div",{style:"padding:12px 14px"}, comment)]));
  const name = h("input",{class:"field",id:"ap-name",autocomplete:"name"}); name.value = S.approver;
  const roleIn = h("input",{class:"field",id:"ap-role",autocomplete:"organization-title",placeholder:"e.g. Founder, Head of Marketing"}); roleIn.value = S.role;
  const sw = h("input",{type:"checkbox",class:"switch",id:"ap-rev",role:"switch"}); sw.checked = !!S.reviewed;
  v.append(group(CLIENT ? "You" : "Approver", [
    h("div",{class:"form-row"}, h("label",{for:"ap-name",text:"Your name"}), name),
    CLIENT ? null : h("div",{class:"form-row"}, h("label",{for:"ap-role",text:"Your role"}), roleIn),
    h("div",{class:"toggle-row"}, sw, h("label",{for:"ap-rev",text:CLIENT ? "I've looked at the pages and emails." : "I've reviewed the plan, the files and the facts above."}))]));
  const approveBtn = h("button",{class:"btn primary large",onclick:()=>confirmDecision("approve")}, CLIENT ? "Approve" : "Approve Plan");
  const changesBtn = h("button",{class:"btn large",onclick:()=>confirmDecision("changes")}, CLIENT ? "Ask for Changes" : "Request Changes");
  function sync(){
    const ready = S.approver.trim() && S.reviewed;
    approveBtn.disabled = blocked || !ready;
    changesBtn.disabled = !(S.approver.trim() && S.comment.trim());
  }
  name.addEventListener("input", ()=>{ S.approver = name.value; save(); sync(); });
  roleIn.addEventListener("input", ()=>{ S.role = roleIn.value; save(); });
  sw.addEventListener("change", ()=>{ S.reviewed = sw.checked; save(); sync(); });
  v.append(h("div",{class:"actions"}, changesBtn, approveBtn));
  if (!CLIENT) v.append(h("p",{class:"group-f",style:"text-align:right",text:"Plan fingerprint " + D.plan_sha256}));
  sync();
  return v;
};

function factInput(f){
  const id = "f-" + f.field.replace(/\W/g,"-");
  let input;
  if (f.kind === "select") input = h("select",{class:"field",id}, h("option",{value:"",text:"Choose…"}), (f.options||[]).map(([val,txt]) => h("option",{value:val,text:txt})));
  else input = h("input",{class:"field",id,type:f.kind === "number" ? "number" : "text",inputmode:f.kind === "number" ? "numeric" : null});
  input.value = S.facts[f.field] ?? "";
  const put = () => { S.facts[f.field] = input.value; save(); };
  input.addEventListener("input", put); input.addEventListener("change", put);
  return h("div",{class:"form-row"}, h("label",{for:id,text:f.label}), input, f.help ? h("div",{class:"help",text:f.help}) : null);
}
function clientFacts(v){
  const brandQ = D.facts.filter(f => !f.group), prods = {};
  D.facts.filter(f => f.group).forEach(f => (prods[f.group] = prods[f.group] || []).push(f));
  if (!D.facts.length) return;
  const answered = fs => fs.filter(f => String(S.facts[f.field] || "").trim()).length;
  const pretty = g => cap(g.replace(/-/g," "));
  const items = [];
  if (brandQ.length) items.push(row({title:"About " + D.brand, sub:answered(brandQ) + " of " + brandQ.length + " answered", onclick:()=>factSheet("About " + D.brand, brandQ)}));
  Object.keys(prods).forEach(g => items.push(row({title:pretty(g), sub:answered(prods[g]) + " of " + prods[g].length + " answered", onclick:()=>factSheet(pretty(g), prods[g])})));
  v.append(group("A few questions", items, {footer:"Optional. We never guess facts about your products, so anything that depends on these waits until you answer."}));
}
function factSheet(title, fs){
  openSheet(title, h("div",{}, fs.map(factInput)), [h("button",{class:"btn primary",onclick:()=>{ closeSheet(); route(); }}, "Done")]);
}
function confirmDecision(kind){
  const approve = kind === "approve";
  const ic = icon(approve ? "approve" : "pen", "a-icon"); ic.style.color = approve ? "var(--green)" : "var(--tint)";
  openSheet(approve ? "Approve plan" : "Request changes", h("div",{}, ic,
    h("h3",{text:approve ? "Approve this month's plan?" : "Send this plan back?"}),
    h("p",{text:approve && CLIENT ? (D.summary||{}).site_changes + " page changes go live after their checks, and " + (D.summary||{}).emails + " emails go out on their dates." : approve ? D.plan.tasks.length + " tasks will be released to your team for " + fmtDate(D.start) + " – " + fmtDate(D.end) + ((D.summary||{}).site_changes != null ? ", " + D.summary.site_changes + " page changes go live after their checks, and " + D.summary.emails + " emails go out on their dates." : ".") : "The GEO team will revise the plan using your comments and notes."})),
    [h("button",{class:"btn primary",onclick:()=>{ record(kind); }}, approve ? "Approve" : "Send back"), h("button",{class:"btn",onclick:closeSheet}, "Cancel")], "alert");
}
function decisionDoc(){
  return {kind:"geo-approval-decision", version:1, brand:D.brand, host:D.host, plan_sha256:D.plan_sha256,
    changeset_sha256:D.changeset_sha256 || null,
    decision:S.decision.decision, approver:S.decision.approver, approver_role:S.role || null, decided_at:S.decision.decided_at,
    facts:(() => { const f = Object.fromEntries(Object.entries(S.facts).filter(([,v]) => String(v).trim() !== ""));
      D.facts.forEach(q => { if (q.also && f[q.field]) f[q.also] = f[q.field]; }); return f; })(),
    task_notes:S.notes, comment:S.comment || null, training_bots:D.training_bots, agent_checkout:D.agent_checkout, user_agent:navigator.userAgent};
}
function record(kind){
  S.decision = {decision:kind, approver:S.approver.trim(), decided_at:new Date().toISOString(), plan_sha256:D.plan_sha256};
  save(); closeSheet();
  if (HOST){
    S.decision.stored = "saving"; save();
    const fail = () => { S.decision.stored = "failed"; save(); if (current === "approve") route(); };
    const t = setTimeout(fail, 15000);
    window.claude.use("db").then(db => {
      if (!db) throw new Error("no db");
      return db.doc("decisions/" + D.plan_sha256.slice(0,16)).set(decisionDoc());
    }).then(() => { clearTimeout(t); S.decision.stored = "saved"; save(); if (current === "approve") route(); }, () => { clearTimeout(t); fail(); });
  } else if (D.submit_url){
    S.decision.sent = "sending"; save();
    fetch(D.submit_url, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(decisionDoc())})
      .then(r => { S.decision.sent = r.ok ? "sent" : "failed"; save(); if (current === "approve") route(); })
      .catch(() => { S.decision.sent = "failed"; save(); if (current === "approve") route(); });
  }
  go("approve"); route();
}
function deliveryLine(){
  const st = S.decision.stored, sent = S.decision.sent;
  if (HOST) return st === "saved" ? "Your decision is saved and your GEO team can see it." : st === "saving" ? "Saving your decision…" : "Saving needs a signed-in Claude account with edit access — copy the decision and email it to your GEO team.";
  if (sent === "sent") return "Your decision was sent.";
  if (sent === "failed") return "Sending failed — download the decision file and email it to your GEO team.";
  return D.submit_url ? "" : "Download the decision file and send it to your GEO team.";
}
function doneView(){
  const ok = S.decision.decision === "approve";
  const s = document.createElementNS("http://www.w3.org/2000/svg","svg"); s.setAttribute("viewBox","0 0 88 88"); s.setAttribute("class","big"); s.setAttribute("fill","none"); s.setAttribute("stroke","currentColor"); s.setAttribute("stroke-width","5"); s.setAttribute("stroke-linecap","round"); s.setAttribute("stroke-linejoin","round"); s.setAttribute("aria-hidden","true");
  if (!ok) s.style.color = "var(--tint)";
  const c = document.createElementNS("http://www.w3.org/2000/svg","circle"); c.setAttribute("cx","44"); c.setAttribute("cy","44"); c.setAttribute("r","40");
  const p = document.createElementNS("http://www.w3.org/2000/svg","path"); p.setAttribute("d", ok ? "M27 45l11 11 23-24" : "M30 44h28M44 30v28"); if (!ok) p.setAttribute("d","M28 58h8l22-22-8-8-22 22z");
  s.append(c,p);
  const sent = S.decision.sent;
  return h("div",{class:"done"}, s,
    h("h2",{text:ok ? "Plan approved" : "Changes requested"}),
    h("p",{text:(ok && CLIENT ? "Thanks, " + S.decision.approver + ". Your GEO team can start on " + fmtDate(D.start) + "." : ok ? "Thanks, " + S.decision.approver + ". Your team gets the calendar, tasks and files for " + fmtDate(D.start) + " – " + fmtDate(D.end) + "." : "Thanks, " + S.decision.approver + ". The GEO team will send a revised plan.") + " " + deliveryLine()}),
    h("div",{class:"actions",style:"justify-content:center;flex-wrap:wrap"},
      canDownload() ? h("button",{class:"btn primary large",onclick:()=>saveFile("geo-decision-" + D.host + ".json", JSON.stringify(decisionDoc(), null, 2), "application/json")}, icon("download"), " Download decision file") : null,
      (()=>{ const b = h("button",{class:"btn large" + (canDownload() ? "" : " primary")}, "Copy decision"); b.addEventListener("click", ()=>copyText(JSON.stringify(decisionDoc(), null, 2), b)); return b; })(),
      h("button",{class:"btn large",onclick:()=>{ S.decision = null; save(); route(); }}, "Change my decision")),
    CLIENT ? null : h("p",{class:"group-f",style:"margin-top:22px",text:"Bound to plan fingerprint " + D.plan_sha256}));
}

buildChrome();
window.addEventListener("hashchange", route);
const hot = !NESTED && window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => S);
if (hot && hot.ready) hot.ready(d => { if (d && typeof d === "object" && d.notes) { Object.assign(S, d); save(); } route(); }); else route();
})();
"""

if __name__ == "__main__":
    sys.exit(main())
