#!/usr/bin/env python3
"""agency.py - the agency's brand, contact details and service tiers, in one file.

    python3 agency.py                       # show the active agency profile and tiers
    python3 agency.py --check FILE          # validate an agency.json (exit 1 if invalid)
    python3 agency.py --init DIR            # write a starter agency/agency.json to edit

Every client-facing page (approval app, client page, snapshot, proposal, intake, monthly report)
reads this profile, so the agency's name, logo and accent colour appear everywhere and the
service tiers sold in proposals are exactly the settings the pipeline runs with.

Location: $GEO_AGENCY_FILE, else $GEO_HOME/agency/agency.json, else <skill>/agency/agency.json,
else the built-in defaults below. The file holds no secrets: a field or value that looks like a
credential is rejected.

Tiers map onto client.json: ``prompts`` tracked, ``engines``, content ``pages`` per month,
catalogue ``products`` per month, outreach ``recipients`` per month, and extras.

Exit codes: 0 ok · 1 invalid file · 2 unreadable.
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parents[1]
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
SECRETISH = re.compile(r"(sk-|shpat_|ya29\.|AIza|pplx-|-----BEGIN|xox[bp]-)")
ALL_ENGINES = ["chatgpt", "perplexity", "gemini", "claude", "copilot", "google-ai-overview", "google-ai-mode", "grok"]

DEFAULT = {
    "name": "GEO Plan",
    "legal_name": "",
    "website": "",
    "email": "",
    "phone": "",
    "address": "",
    "accent": "#1d1d1f",
    "accent_dark": "#f5f5f7",
    "logo": "",
    "currency": "USD",
    "booking_url": "",
    "snapshot_form_url": "",   # where the website's free-snapshot form posts (Tally, Formspree, a CRM webhook)
    "payment_links": {},   # tier id -> checkout link (Stripe Payment Link, Square, PayPal) for setup + first month
    "signature": "",
    "setup_fee": 1500,
    "min_term_months": 3,
    "payment_terms_days": 14,
    "tiers": [
        {"id": "starter", "name": "Starter", "price": 2500, "prompts": 100,
         "engines": ["chatgpt", "perplexity", "gemini", "google-ai-overview"], "pages": 2, "products": 10,
         "recipients": 4, "extras": ["AI shopper check of your store each month", "Monthly results report", "Email support"]},
        {"id": "growth", "name": "Growth", "price": 5000, "prompts": 150,
         "engines": ["chatgpt", "perplexity", "gemini", "claude", "google-ai-overview", "google-ai-mode"],
         "pages": 4, "products": 25, "recipients": 8,
         "extras": ["AI mystery shopper: an AI tries to buy from you and two rivals each month",
                    "AI truth watch: wrong AI answers about you found and corrected at the source",
                    "Off-site opportunity brief", "Monthly strategy call"]},
        {"id": "scale", "name": "Scale", "price": 9000, "prompts": 300, "engines": ALL_ENGINES, "pages": 8,
         "products": 50, "recipients": 16,
         "extras": ["AI mystery shopper: an AI tries to buy from you and two rivals each month",
                    "AI truth watch: wrong AI answers about you found and corrected at the source",
                    "Your own AI salesperson on the store, answering only from confirmed facts",
                    "Ads inside AI answers: plan, copy and test (ad spend is separate)",
                    "Agent-ready store: AI crawler analytics and shopping feeds",
                    "Off-site opportunity brief", "Monthly strategy call", "Priority support"]},
    ],
}


def path() -> Path:
    if os.environ.get("GEO_AGENCY_FILE"):
        return Path(os.environ["GEO_AGENCY_FILE"])
    home = os.environ.get("GEO_HOME")
    if home and (Path(home) / "agency" / "agency.json").exists():
        return Path(home) / "agency" / "agency.json"
    return SKILL / "agency" / "agency.json"


def problems(a: dict) -> list[str]:
    out = []
    for k in ("accent", "accent_dark"):
        if a.get(k) and not HEX.match(str(a[k])):
            out.append(f"{k} must be a #rrggbb colour")
    logo = str(a.get("logo") or "")
    if logo and not re.match(r"^data:image/(png|jpeg|svg\+xml|webp);base64,", logo):
        out.append("logo must be a data:image/... base64 URI (use --logo-file in agency.py --init, or encode it)")
    if len(logo) > 300_000:
        out.append("logo is over 300 KB; use a smaller image")
    for k, v in a.items():
        if re.search(r"(token|secret|password|api_?key)", k, re.I) or (isinstance(v, str) and SECRETISH.search(v)):
            out.append(f"{k}: looks like a credential; agency.json holds no secrets")
    for tid, link in (a.get("payment_links") or {}).items():
        if link and not str(link).startswith("https://"):
            out.append(f"payment_links.{tid} must be an https:// link")
    ids = set()
    for t in a.get("tiers", []):
        for k in ("id", "name", "price", "prompts", "engines", "pages", "products", "recipients"):
            if k not in t:
                out.append(f"tier {t.get('id', '?')}: missing {k}")
        if t.get("id") in ids:
            out.append(f"tier id {t['id']} repeats")
        ids.add(t.get("id"))
        bad = [e for e in t.get("engines", []) if e not in ALL_ENGINES]
        if bad:
            out.append(f"tier {t.get('id')}: unknown engines {bad}")
    if not a.get("tiers"):
        out.append("at least one tier is needed")
    return out


def load(p: Path | None = None) -> dict:
    """The active agency profile: the file merged over the defaults (an invalid file is reported, not used)."""
    p = p or path()
    a = dict(DEFAULT)
    if p.exists():
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except ValueError as e:
            raise ValueError(f"{p}: not valid JSON ({e})") from e
        bad = problems({**DEFAULT, **data})
        if bad:
            raise ValueError(f"{p}: " + "; ".join(bad))
        a.update({k: v for k, v in data.items() if not k.startswith("_")})
    return a


def tier(a: dict, tid: str) -> dict:
    t = next((t for t in a["tiers"] if t["id"] == tid), None)
    if not t:
        raise ValueError(f"no tier {tid!r}; choose from {[t['id'] for t in a['tiers']]}")
    return t


def on_colour(hex_colour: str) -> str:
    """Black or white text, whichever reads better on the accent."""
    r, g, b = (int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5))
    lum = 0.2126 * r ** 2.2 + 0.7152 * g ** 2.2 + 0.0722 * b ** 2.2
    return "#1d1d1f" if lum > 0.4 else "#ffffff"


def brand(a: dict | None = None) -> dict:
    """What a page needs to look like the agency's."""
    a = a or load()
    return {"name": a["name"], "website": a.get("website", ""), "email": a.get("email", ""),
            "accent": a["accent"], "accent_dark": a["accent_dark"], "on_accent": on_colour(a["accent"]),
            "on_accent_dark": on_colour(a["accent_dark"]), "logo": a.get("logo", ""),
            "booking_url": a.get("booking_url", "")}


def money(a: dict, amount: float) -> str:
    sym = {"USD": "$", "EUR": "€", "GBP": "£", "CAD": "CA$", "AUD": "A$"}.get(a.get("currency", "USD"), "")
    return f"{sym}{amount:,.0f}" if sym else f"{amount:,.0f} {a.get('currency')}"


def init(d: Path, logo_file: str | None = None) -> Path:
    d.mkdir(parents=True, exist_ok=True)
    out = d / "agency.json"
    data = {"_comment": "Your agency's brand and service tiers. No secrets here. Check with: python3 scripts/agency.py "
                        "--check agency/agency.json", **DEFAULT}
    data["name"] = "Your Agency"
    if logo_file:
        mime = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml",
                ".webp": "image/webp"}[Path(logo_file).suffix.lower()]
        data["logo"] = f"data:{mime};base64," + base64.b64encode(Path(logo_file).read_bytes()).decode()
    out.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    tdir = d / "templates"      # contract and SOW templates the agency edits (sales.py and onboarding use them)
    tdir.mkdir(exist_ok=True)
    for f in (SKILL / "assets" / "agency-templates").glob("*.md"):
        if not (tdir / f.name).exists():
            (tdir / f.name).write_text(f.read_text(encoding="utf-8"), encoding="utf-8")
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="The agency's brand and service tiers.")
    ap.add_argument("--check", help="Validate an agency.json")
    ap.add_argument("--init", help="Write a starter agency/agency.json into this directory")
    ap.add_argument("--logo-file", help="With --init: embed this PNG/JPEG/SVG/WebP logo")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    if a.init:
        print(f"written: {init(Path(a.init), a.logo_file)}")
        return 0
    try:
        if a.check:
            data = json.loads(Path(a.check).read_text(encoding="utf-8"))
            bad = problems({**DEFAULT, **data})
            print("VALID" if not bad else "INVALID:\n- " + "\n- ".join(bad))
            return 1 if bad else 0
        ag = load()
    except OSError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    except ValueError as e:
        print(f"INVALID: {e}", file=sys.stderr)
        return 1
    if a.format == "json":
        print(json.dumps({**ag, "logo": bool(ag.get("logo"))}, indent=2))
        return 0
    print(f"{ag['name']} ({path() if path().exists() else 'built-in defaults'})")
    for t in ag["tiers"]:
        print(f"  {t['name']:<8} {money(ag, t['price'])}/month  {t['prompts']} prompts · {len(t['engines'])} engines · "
              f"{t['pages']} pages · {t['products']} products · {t['recipients']} editors / month")
    print(f"  setup {money(ag, ag['setup_fee'])}, minimum {ag['min_term_months']} months")
    return 0


if __name__ == "__main__":
    sys.exit(main())
