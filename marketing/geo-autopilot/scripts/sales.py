#!/usr/bin/env python3
"""sales.py - win the client: a free AI-visibility snapshot, then a proposal they can accept.

    sales.py snapshot https://shop.example --out prospects            # lean Click 1 + snapshot.html
    sales.py snapshot https://fennmoor.example --fixture ../assets/fixtures/home --out prospects
    sales.py proposal RUN_DIR --tier growth [--valid-days 14]          # proposal.html + sow.md
    sales.py snapshot ... --format json

**Snapshot** (the lead magnet): runs Click 1 with a small seed (10 questions, 1 run per engine,
$3 cap by default) and builds one agency-branded page: how often AI assistants name the brand and
who they recommend instead, the AI-readiness score, the highest-impact fixes and the plans. With
no engine keys it still shows the site findings and says visibility needs the assistants.

**Proposal**: from a snapshot (or any Click-1 run) and a tier from agency.json: findings, the
recommended plan, the first month week by week, what we need from the client, price and terms,
and an Accept step that doubles as signup and intake (approver, billing contact, permissions for
store changes and outreach). The acceptance it produces goes to ``onboard.py``. A SOW in
markdown is written beside it from agency/templates (or the built-in template).

Everything shown is measured or sourced; nothing is promised beyond the tier's deliverables.

Exit codes: 0 written · 1 Click 1 failed before a run existed · 2 bad input.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import agency  # noqa: E402
import approval_app  # noqa: E402
import client_view  # noqa: E402

NEEDS = [
    ("Store access", "A Shopify custom-app token (themes, products, content) so approved changes can be made."),
    ("Google access", "One sign-in to grant Search Console, Analytics (GA4) and Merchant Center."),
    ("A mailbox for outreach", "Gmail or SMTP for the address editors will see, with SPF and DKIM set up."),
    ("Answers to a few questions", "Label facts and brand details we cannot confirm from your site."),
    ("One approval a month", "About ten minutes to review the month's pages and emails."),
]


def rj(p: Path, default=None):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def base(rd: Path) -> dict:
    crawl, audit = rj(rd / "crawl.json", {}) or {}, rj(rd / "audit.json", {}) or {}
    if not crawl or not audit:
        raise ValueError(f"{rd} is not a Click-1 run directory")
    prof = rj(rd / "brand_profile.json", {}) or {}
    order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    fails = sorted((c for c in audit.get("checks", []) if c.get("status") == "fail"),
                   key=lambda c: order.get(c.get("severity"), 9))
    scores = (rj(rd / "assets" / "catalog" / "catalog_scores.json", {}) or {}).get("products", [])
    ag = agency.load()
    return {
        "brand": prof.get("brand") or crawl.get("host"), "host": crawl.get("host"), "url": crawl.get("url"),
        "platform": audit.get("platform") or crawl.get("platform"),
        "created": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "audit": {"score": audit.get("score"), "grade": audit.get("grade"), "pillars": audit.get("pillar_scores", {}),
                  "checks": []},
        "fixes": [{k: c.get(k) for k in ("title", "severity", "evidence", "fix")} for c in fails[:8]],
        "visibility": client_view.visibility(rd),
        "catalog": {"total": len(scores), "weak": sum(1 for p in scores if (p.get("score") or 0) < 60),
                    "avg": round(sum(p.get("score") or 0 for p in scores) / len(scores)) if scores else None},
        "tiers": ag["tiers"], "agency": agency.brand(ag),
        "agent_ready": (lambda r: {"score": r.get("score"), "fixes": [{k: c.get(k) for k in ("title", "severity", "evidence", "fix")}
                                                                       for c in r.get("fixes", [])[:6]]} if r else None)(
            rj(rd / "measurement" / "agent_ready.json")),
        "terms": {"currency": ag.get("currency", "USD"), "setup_fee": ag.get("setup_fee"),
                  "min_term_months": ag.get("min_term_months"), "payment_terms_days": ag.get("payment_terms_days")},
        "gate": {"status": "pass"}, "client": True, "changes": [], "emails": [], "facts": [],
    }


def snapshot_payload(rd: Path) -> dict:
    d = base(rd)
    d.update({"mode": "snapshot", "plan_sha256": "snapshot-" + hashlib.sha256(str(rd).encode()).hexdigest()[:16]})
    return d


def timeline(rd: Path) -> list[dict]:
    plan = rj(rd / "plan.json", {}) or {}
    weeks: dict[int, list[str]] = {}
    for t in plan.get("tasks", []):
        title = t["title"].replace("Content asset: ", "Publish: ")
        weeks.setdefault(t["week"], []).append(title)
    labels = {1: "Fix access and foundations", 2: "Publish and rewrite", 3: "Reach editors and expand", 4: "Measure and report"}
    return [{"week": w, "title": labels.get(w, "Work"), "items": items[:5]} for w, items in sorted(weeks.items())]


def proposal_payload(rd: Path, tier_id: str, valid_days: int) -> dict:
    d = base(rd)
    ag = agency.load()
    t = agency.tier(ag, tier_id)
    pid = f"{d['host']}-{date.today().isoformat()}-{t['id']}"
    d.update({"mode": "proposal", "tier": t, "proposal_id": pid, "plan_sha256": "proposal-" + pid,
              "valid_until": (date.today() + timedelta(days=valid_days)).isoformat(), "timeline": timeline(rd),
              "needs": [{"what": a, "why": b} for a, b in NEEDS],
              "payment_link": (ag.get("payment_links") or {}).get(t["id"], "")})
    return d


SOW = """# Statement of Work — {brand}

Proposal {proposal_id} · valid until {valid_until} · prepared by {agency}

## Service
{tier_name} plan for {store_url}: generative engine optimisation (GEO) so AI assistants can find, trust and
recommend {brand}.

## Monthly deliverables
- {prompts} shopping questions tracked on {engines} AI assistants, re-measured weekly; a results report each month
- Up to {pages} content pages and {products} product-page rewrites, written only from sourced facts and fact-checked
- Structured data, crawler access settings and product feed updates
- Press outreach to up to {recipients} editors who cover the category, from the client's mailbox, with opt-outs
{extras}

## How work is approved
Each month the client receives one page listing every change and every email. Nothing is published or sent before
the client approves it. Approved site changes are verified after publishing and can be undone, except sent emails.

## What the client provides
{needs}

## Fees
{price} per month{setup}. Minimum term {min_term} months, then monthly. Invoices due within {payment_days} days.
Third-party costs (AI engine usage, any paid tools) are included unless stated otherwise.

## Not included
Paid advertising or placements, reviews or testimonials (never written or bought), posting on forums or social
media in the client's name (drafted only), guaranteed rankings or positions in AI answers.

## Acceptance
Accepted when the client accepts the proposal ({proposal_id}). The Master Services Agreement applies.

_Template — have it reviewed by a lawyer before first use._
"""


def write_sow(out: Path, d: dict) -> Path:
    ag = agency.load()
    tpl_path = Path(agency.path()).parent / "templates" / "sow.md"
    tpl = tpl_path.read_text(encoding="utf-8") if tpl_path.exists() else SOW
    t = d["tier"]
    text = tpl.format(
        brand=d["brand"], proposal_id=d["proposal_id"], valid_until=d["valid_until"], agency=ag["name"],
        tier_name=t["name"], store_url=d["url"], prompts=t["prompts"], engines=len(t["engines"]), pages=t["pages"],
        products=t["products"], recipients=t["recipients"], extras="\n".join(f"- {x}" for x in t.get("extras", [])),
        needs="\n".join(f"- {a}: {b}" for a, b in NEEDS), price=agency.money(ag, t["price"]),
        setup=f", plus a one-time setup fee of {agency.money(ag, ag['setup_fee'])}" if ag.get("setup_fee") else "",
        min_term=ag.get("min_term_months", 1), payment_days=ag.get("payment_terms_days", 14))
    p = out / "sow.md"
    p.write_text(text, encoding="utf-8")
    return p


def run_snapshot(url: str, out: Path, fixture: str | None, cap: float, seed: int) -> Path:
    cmd = [sys.executable, str(HERE / "geo_autopilot.py"), "run", url, "--out", str(out), "--seed-prompts", str(seed),
           "--runs", "1", "--cap", str(cap)]
    if fixture:
        cmd += ["--fixture", fixture]
    p = subprocess.run(cmd, capture_output=True, text=True)
    runs = sorted(out.glob("*/"), key=lambda x: x.stat().st_mtime)
    if not runs:
        raise RuntimeError((p.stderr or p.stdout)[-600:])
    return runs[-1]


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Free AI-visibility snapshot and proposal pages.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("snapshot", help="lean Click 1 on a prospect's store, then snapshot.html")
    s.add_argument("url")
    s.add_argument("--out", default="prospects")
    s.add_argument("--fixture", help="Offline: fixture store and mock engines")
    s.add_argument("--cap", type=float, default=3.0, help="API spend cap in USD (default 3)")
    s.add_argument("--seed", type=int, default=10, help="Seed questions to ask (default 10)")
    s.add_argument("--from-run", help="Use an existing run directory instead of running Click 1")
    s.add_argument("--format", choices=["text", "json"], default="text")
    p = sub.add_parser("proposal", help="proposal.html + sow.md from a run and a tier")
    p.add_argument("run_dir")
    p.add_argument("--tier", default="growth")
    p.add_argument("--valid-days", type=int, default=14)
    p.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    try:
        if a.cmd == "snapshot":
            rd = Path(a.from_run) if a.from_run else run_snapshot(a.url, Path(a.out), a.fixture, a.cap, a.seed)
            d = snapshot_payload(rd)
            out = rd / "snapshot.html"
            approval_app.write_html(out, d, title=f"{d['brand']} — AI visibility snapshot",
                                    search=f"A free AI visibility snapshot for {d['brand']}: how often AI assistants "
                                           "name the brand, who they recommend instead, the store's AI readiness and "
                                           "the highest-impact fixes, with plans. Styled like a macOS app.")
            res = {"snapshot": str(out), "run": str(rd), "score": d["audit"]["score"],
                   "mention_rate": (d["visibility"] or {}).get("mention_rate")}
        else:
            rd = Path(a.run_dir)
            d = proposal_payload(rd, a.tier, a.valid_days)
            out_dir = rd / "proposal"
            out_dir.mkdir(exist_ok=True)
            out = out_dir / "proposal.html"
            approval_app.write_html(out, d, title=f"{d['brand']} — proposal",
                                    search=f"A proposal for {d['brand']}: findings from an AI visibility snapshot, the "
                                           "recommended plan, the first month week by week, price and terms, and an "
                                           "accept step. Styled like a macOS app.")
            sow = write_sow(out_dir, d)
            res = {"proposal": str(out), "sow": str(sow), "tier": d["tier"]["id"], "proposal_id": d["proposal_id"]}
    except (ValueError, OSError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    except RuntimeError as e:
        print(f"ERROR: Click 1 produced no run: {e}", file=sys.stderr)
        return 1
    print(json.dumps(res) if a.format == "json" else "\n".join(f"{k}: {v}" for k, v in res.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
