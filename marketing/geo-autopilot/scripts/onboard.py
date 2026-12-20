#!/usr/bin/env python3
"""onboard.py - turn an accepted proposal into a ready client: config, secrets file, grants checklist.

    onboard.py acceptance.json [--name fennmoor] [--home GEO_HOME] [--format json]

Reads the acceptance the proposal page produces (tier, approver, billing contact, permissions),
and writes:

  clients/<name>/client.json      the tier's settings (prompts, engines, pages, products, editors,
                                  spend caps), approver, outreach on/off from the permission given
  secrets/<name>.env              mode 600, every per-client variable listed with an empty value
  clients/<name>/onboarding.md    the grants to ask the client for, in plain steps, plus the
                                  operator checklist up to the first approval

Outreach stays off unless the acceptance gave the outreach permission; nothing runs on the store
unless it gave the store-changes permission (``execute_after_approval``). An existing client
config is never overwritten.

Exit codes: 0 onboarded · 1 refused (missing permission or acceptance fields, client exists) · 2 bad input.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / "ops"))

import agency  # noqa: E402
import client_config  # noqa: E402
import envspec  # noqa: E402

GRANTS = {
    "shopify": ("Store access (Shopify)", [
        "Shopify admin > Settings > Apps and sales channels > Develop apps > Create an app (name it after us).",
        "Admin API scopes: read/write themes, products, online store pages and content, URL redirects.",
        "Install the app and send us the Admin API access token through the secure link we provide (never by email).",
        "Tell us the shop's myshopify.com name."]),
    "google": ("Google: Search Console, Analytics, Merchant Center", [
        "Open the sign-in link we send and approve access with the Google account that owns these properties.",
        "In GA4 Admin > Property access management, add our Google account as Editor; send the property ID.",
        "In Merchant Center, add our Google account as Admin; send the Merchant Center ID."]),
    "mailbox": ("Mailbox for outreach", [
        "Choose the address editors will see (for example press@ your domain).",
        "Either approve Gmail access through the sign-in link we send, or give SMTP and IMAP details for that mailbox.",
        "Ask whoever manages your domain to publish SPF and DKIM (and DMARC) records for it; we check them before any email goes out."]),
    "answers": ("A few answers", [
        "Answer the questions in your first month's page (label facts, brand details). Anything unanswered stays unpublished."]),
}


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:40] or "client"


def build(acc: dict, name: str, home: Path) -> dict:
    for k in ("tier", "store_url", "approver", "permissions"):
        if not acc.get(k):
            raise PermissionError(f"acceptance is missing {k}")
    perm = acc["permissions"]
    if not perm.get("terms"):
        raise PermissionError("the client has not accepted the terms")
    ag = agency.load()
    t = agency.tier(ag, acc["tier"])
    cdir = home / "clients" / name
    if (cdir / "client.json").exists():
        raise PermissionError(f"{cdir / 'client.json'} exists; not overwritten")
    tmpl = json.loads((HERE.parent / "clients" / "_template" / "client.json").read_text(encoding="utf-8"))
    cfg = {k: v for k, v in tmpl.items() if not k.startswith("_")}
    monthly = max(150, round(len(t["engines"]) * t["prompts"] * 3 * 0.03 * 1.3))   # engines x prompts x runs x ~$0.03
    cfg.update({
        "name": name, "store_url": acc["store_url"], "brand": acc.get("brand") or name,
        "platform": acc.get("platform") if acc.get("platform") in client_config.PLATFORMS else "other",
        "engines": t["engines"], "prompts": max(150, t["prompts"]), "tier": t["id"],
        "content_assets": t["pages"], "catalog_batch": t["products"],
        "cap_usd": {"per_run": round(monthly * 0.8), "per_month": monthly},
        "approver": {"name": acc["approver"]["name"], "email": acc["approver"]["email"]},
        "operator_email": ag.get("email") or tmpl.get("operator_email"),
        "outreach": {"enabled": bool(perm.get("outreach")), "max_recipients": t["recipients"]},
        "execute_after_approval": bool(perm.get("store_changes")),
        "billing": acc.get("billing") or {}, "proposal_id": acc.get("proposal_id"),
        "permissions": {k: bool(v) for k, v in perm.items()},
    })
    errors, _ = client_config.validate(cfg, cdir)
    if errors:
        raise ValueError("generated config is invalid: " + "; ".join(errors))
    cdir.mkdir(parents=True, exist_ok=True)
    (cdir / "client.json").write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")
    sec = envspec.client_secrets_file(home, name)
    sec.parent.mkdir(parents=True, exist_ok=True)
    if not sec.exists():
        lines = [f"# {name}: per-client grants. Fill on the server only; never commit. Mode 600."]
        lines += [f"# {v.purpose}\n{v.name}=" for v in envspec.VARS if v.who == "client"]
        sec.write_text("\n".join(lines) + "\n", encoding="utf-8")
        os.chmod(sec, 0o600)
    steps = ["shopify" if cfg["platform"] == "shopify" else None, "google",
             "mailbox" if cfg["outreach"]["enabled"] else None, "answers"]
    md = [f"# Onboarding — {cfg['brand']}", "", f"Plan: {t['name']} ({agency.money(ag, t['price'])}/month). "
          f"Approver: {cfg['approver']['name']}.", "", "## What we need from you", ""]
    for i, key in enumerate([s for s in steps if s], 1):
        title, items = GRANTS[key]
        md += [f"### {i}. {title}", ""] + [f"- {x}" for x in items] + [""]
    md += ["## Operator checklist", "",
           f"1. Fill `{sec}` from the grants (Google: `python3 scripts/ops/google_oauth.py url --client {name}`).",
           f"2. `python3 scripts/ops/preflight.py --client {cdir / 'client.json'} --online` until READY.",
           "3. `python3 scripts/live_check.py --run` (one read-only call per service).",
           f"4. First month: `python3 scripts/ops/geo_ops.py tick --client {name} --force-monthly`, then send the "
           "client page (`client.html`) for approval.",
           "" if cfg["outreach"]["enabled"] else "Outreach is OFF: the client did not give the outreach permission."]
    (cdir / "onboarding.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    return {"client": name, "config": str(cdir / "client.json"), "secrets": str(sec),
            "onboarding": str(cdir / "onboarding.md"), "tier": t["id"], "outreach": cfg["outreach"]["enabled"],
            "execute_after_approval": cfg["execute_after_approval"], "cap_usd": cfg["cap_usd"]}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Create a ready client from an accepted proposal.")
    ap.add_argument("acceptance")
    ap.add_argument("--name", help="Client folder name (default: from the brand)")
    ap.add_argument("--home", default=os.environ.get("GEO_HOME") or str(HERE.parent))
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    try:
        acc = json.loads(Path(a.acceptance).read_text(encoding="utf-8"))
        if acc.get("kind") != "geo-proposal-acceptance":
            raise ValueError("not a proposal acceptance (kind geo-proposal-acceptance)")
        res = build(acc, a.name or slug(acc.get("brand") or acc.get("store_url", "")), Path(a.home))
    except PermissionError as e:
        print(f"REFUSED: {e}", file=sys.stderr)
        return 1
    except (OSError, ValueError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    print(json.dumps(res, indent=2) if a.format == "json" else "\n".join(f"{k}: {v}" for k, v in res.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
