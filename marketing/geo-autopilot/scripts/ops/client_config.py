#!/usr/bin/env python3
"""client_config.py - load and validate a GEO client config (clients/<name>/client.json).

A client config says WHAT to run for a client and WHEN; it never holds a secret. Tokens and
passwords live in $GEO_SECRETS_DIR/<name>.env (see envspec.py). The validator rejects any
field whose name looks like a credential and any value that looks like a key or token.

Fields (required unless marked optional):
  store_url               https URL of the storefront
  brand                   brand name as the client writes it
  vertical                optional override (food, supplement, apparel, beauty, home, ...)
  platform                shopify | woocommerce | bigcommerce | other
  timezone                IANA zone used for the schedule (e.g. Europe/London)
  engines                 list of engines, or "auto" (every engine whose key is set)
  runs_per_prompt         int >= 3
  prompts                 int >= 150 (the gate blocks below 150)
  cap_usd                 {per_run > 0, per_month >= per_run}
  schedule                {monthly_run_day 1-28, weekly_remeasure_weekday monday..sunday, hour 0-23}
  approver                {name, email}
  operator_email          where ops notifications go
  outreach                {enabled bool, max_recipients int >= 0}
  integrations            optional {search_console, ga4, indexnow, bing: bool; merchant: google|microsoft|both|off;
                          reviews: off|klaviyo|judgeme|okendo|yotpo}
  agent_checkout          optional allow|block (default allow): robots.txt lets user-triggered AI agents
                          (ChatGPT-User, Claude-User, Google-Agent ...) use /cart and /checkout
  execute_after_approval  optional bool (default true): geo_ops applies the changeset once approved
  research                optional path to the agent's research.json (relative to the client dir)
  revenue_inputs          optional {analytics_csv, orders_csv, geo_cost_usd}
  portal_base_url         optional https base URL where runs/ is served to the client
  fixture                 TESTS ONLY: offline fixture dir; never set for a real client

    python3 client_config.py clients/acme/client.json [--format json]

Exit codes: 0 valid (warnings allowed), 1 invalid, 2 file missing / not JSON / bad arguments.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ENGINES = ["chatgpt", "perplexity", "gemini", "claude", "google-ai-overview", "google-ai-mode", "copilot", "grok"]
PLATFORMS = ("shopify", "woocommerce", "bigcommerce", "other")
WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
MERCHANT = ("google", "microsoft", "both", "off")
REVIEWS = ("off", "klaviyo", "judgeme", "okendo", "yotpo")
EMAIL_RX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
KNOWN = {"_comment", "name", "store_url", "brand", "vertical", "platform", "timezone", "engines", "runs_per_prompt",
         "prompts", "cap_usd", "schedule", "approver", "operator_email", "outreach", "integrations",
         "execute_after_approval", "research", "revenue_inputs", "portal_base_url", "fixture", "notes",
         "tier", "content_assets", "catalog_batch", "billing", "permissions", "proposal_id", "logs",
         "agent_checkout", "proof"}
DEFAULT_INTEGRATIONS = {"search_console": True, "ga4": True, "merchant": "google", "indexnow": True, "bing": False,
                        "reviews": "off"}
SECRET_KEY_RX = re.compile(r"(token|secret|passw|api_?key|apikey|credential|private_?key|auth)", re.I)
SECRET_VALUE_RXS = [
    re.compile(r"\b(sk|rk|pk)-[A-Za-z0-9_-]{16,}"),          # OpenAI / Anthropic style
    re.compile(r"\bsk-ant-[A-Za-z0-9_-]{10,}"),
    re.compile(r"\bshp(at|ss|ca|pa)_[A-Fa-f0-9]{16,}"),       # Shopify
    re.compile(r"\bpplx-[A-Za-z0-9]{16,}"),                   # Perplexity
    re.compile(r"\bAIza[0-9A-Za-z_-]{30,}"),                  # Google API key
    re.compile(r"\bya29\.[0-9A-Za-z_-]{20,}"),                # Google access token
    re.compile(r"\b1//[0-9A-Za-z_-]{20,}"),                   # Google refresh token
    re.compile(r"\bpk_[A-Za-z0-9]{20,}"),                     # Klaviyo private key
    re.compile(r"\bck_[a-f0-9]{30,}|\bcs_[a-f0-9]{30,}"),     # WooCommerce
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
]
LONG_TOKEN_RX = re.compile(r"^[A-Za-z0-9_\-+/=]{32,}$")


class ConfigError(Exception):
    pass


def load(path: str | Path) -> dict:
    p = Path(path)
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
    except OSError as e:
        raise ConfigError(f"cannot read {p}: {e}") from e
    except ValueError as e:
        raise ConfigError(f"{p} is not valid JSON: {e}") from e
    if not isinstance(data, dict):
        raise ConfigError(f"{p}: top level must be an object")
    data.setdefault("name", p.parent.name)
    return data


def looks_secret(value: str) -> bool:
    if any(rx.search(value) for rx in SECRET_VALUE_RXS):
        return True
    v = value.strip()
    if LONG_TOKEN_RX.match(v) and re.search(r"\d", v) and re.search(r"[A-Za-z]", v) and "/" not in v[:8]:
        return True
    return False


def secret_findings(obj, path: str = "") -> list[str]:
    """Paths of fields that look like credentials (by name or by value)."""
    out = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            here = f"{path}.{k}" if path else k
            if k != "_comment" and SECRET_KEY_RX.search(k) and v not in (None, "", False):
                out.append(f"{here}: field name looks like a credential")
            out += secret_findings(v, here)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            out += secret_findings(v, f"{path}[{i}]")
    elif isinstance(obj, str) and looks_secret(obj):
        out.append(f"{path}: value looks like a key or token")
    return out


def _int(cfg, key, lo, hi, errors, where=None):
    v = (where or cfg).get(key)
    if isinstance(v, bool) or not isinstance(v, int) or v < lo or (hi is not None and v > hi):
        errors.append(f"{key} must be an integer {lo}..{hi if hi is not None else '∞'} (got {v!r})")


def validate(cfg: dict, base_dir: Path | None = None) -> tuple[list[str], list[str]]:
    """Return (errors, warnings). Errors make the config unusable."""
    e: list[str] = []
    w: list[str] = []
    for f in secret_findings(cfg):
        e.append(f"no secrets in client.json - {f}; put it in the client's secrets .env file")
    unknown = sorted(set(cfg) - KNOWN)
    if unknown:
        w.append(f"unknown field(s) ignored: {', '.join(unknown)}")
    url = cfg.get("store_url")
    if not isinstance(url, str) or not re.match(r"^https?://[^/\s]+\.[^/\s]+", url):
        e.append("store_url must be an http(s) URL with a host")
    elif url.startswith("http://"):
        w.append("store_url is http://; the live store should be https://")
    if not isinstance(cfg.get("brand"), str) or not cfg["brand"].strip():
        e.append("brand is required")
    if cfg.get("vertical") is not None and not isinstance(cfg["vertical"], str):
        e.append("vertical must be a string or null")
    if cfg.get("platform") not in PLATFORMS:
        e.append(f"platform must be one of {', '.join(PLATFORMS)}")
    tz = cfg.get("timezone")
    if not isinstance(tz, str) or not tz:
        e.append("timezone is required (IANA name, e.g. Europe/London)")
    else:
        try:
            from zoneinfo import ZoneInfo
            ZoneInfo(tz)
        except Exception:  # noqa: BLE001 - zoneinfo raises several types; missing tzdata too
            w.append(f"timezone {tz!r} not found on this machine (install tzdata); schedule falls back to UTC")
    eng = cfg.get("engines")
    if eng != "auto":
        if not isinstance(eng, list) or not eng:
            e.append("engines must be a non-empty list or \"auto\"")
        else:
            bad = [x for x in eng if x not in ENGINES]
            if bad:
                e.append(f"unknown engine(s) {bad}; choose from {', '.join(ENGINES)}")
    _int(cfg, "runs_per_prompt", 3, 10, e)
    _int(cfg, "prompts", 150, 1000, e)
    cap = cfg.get("cap_usd")
    if not isinstance(cap, dict):
        e.append("cap_usd must be {per_run, per_month}")
    else:
        pr, pm = cap.get("per_run"), cap.get("per_month")
        if not isinstance(pr, (int, float)) or isinstance(pr, bool) or pr <= 0:
            e.append("cap_usd.per_run must be > 0")
        if not isinstance(pm, (int, float)) or isinstance(pm, bool) or pm <= 0:
            e.append("cap_usd.per_month must be > 0")
        elif isinstance(pr, (int, float)) and pm < pr:
            e.append("cap_usd.per_month must be >= cap_usd.per_run")
    sch = cfg.get("schedule")
    if not isinstance(sch, dict):
        e.append("schedule must be {monthly_run_day, weekly_remeasure_weekday, hour}")
    else:
        _int(cfg, "monthly_run_day", 1, 28, e, sch)
        if str(sch.get("weekly_remeasure_weekday", "")).lower() not in WEEKDAYS:
            e.append(f"schedule.weekly_remeasure_weekday must be one of {', '.join(WEEKDAYS)}")
        if "hour" in sch:
            _int(cfg, "hour", 0, 23, e, sch)
    appr = cfg.get("approver")
    if not isinstance(appr, dict) or not str(appr.get("name", "")).strip():
        e.append("approver.name is required")
    elif not EMAIL_RX.match(str(appr.get("email", ""))):
        e.append("approver.email must be an email address")
    if not EMAIL_RX.match(str(cfg.get("operator_email", ""))):
        e.append("operator_email must be an email address")
    out = cfg.get("outreach")
    if not isinstance(out, dict) or not isinstance(out.get("enabled"), bool):
        e.append("outreach must be {enabled: bool, max_recipients: int}")
    else:
        _int(cfg, "max_recipients", 0, 200, e, out)
    integ = cfg.get("integrations", {})
    if not isinstance(integ, dict):
        e.append("integrations must be an object")
    else:
        for k in ("search_console", "ga4", "indexnow", "bing"):
            if k in integ and not isinstance(integ[k], bool):
                e.append(f"integrations.{k} must be true/false")
        if integ.get("merchant", "google") not in MERCHANT:
            e.append(f"integrations.merchant must be one of {', '.join(MERCHANT)}")
        if integ.get("reviews", "off") not in REVIEWS:
            e.append(f"integrations.reviews must be one of {', '.join(REVIEWS)}")
    if cfg.get("agent_checkout", "allow") not in ("allow", "block"):
        e.append("agent_checkout must be allow or block (user-triggered AI agents in /cart and /checkout)")
    if cfg.get("proof", "backlog") not in ("backlog", "waves", "off"):
        e.append("proof must be backlog, waves or off (the randomised test that shows whether the work causes the lift)")
    if "execute_after_approval" in cfg and not isinstance(cfg["execute_after_approval"], bool):
        e.append("execute_after_approval must be true/false")
    base = Path(base_dir) if base_dir else None
    for key in ("research",):
        v = cfg.get(key)
        if v and base and not (base / v).exists() and not Path(v).exists():
            w.append(f"{key} file {v} not found; Click 1 runs without agent research (more NEEDS-INPUT)")
    pb = cfg.get("portal_base_url")
    if pb and not str(pb).startswith("https://"):
        e.append("portal_base_url must be https://")
    if cfg.get("fixture"):
        w.append("fixture is set: TEST ONLY - this client runs against offline mocks, nothing real happens")
    return e, w


def integrations(cfg: dict) -> dict:
    return {**DEFAULT_INTEGRATIONS, **(cfg.get("integrations") or {})}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("config", help="clients/<name>/client.json")
    ap.add_argument("--format", choices=("text", "json"), default="text")
    a = ap.parse_args(argv)
    try:
        cfg = load(a.config)
    except ConfigError as err:
        print(f"error: {err}", file=sys.stderr)
        return 2
    errors, warnings = validate(cfg, Path(a.config).parent)
    if a.format == "json":
        print(json.dumps({"config": a.config, "valid": not errors, "errors": errors, "warnings": warnings}, indent=2))
    else:
        print(f"{a.config}: {'VALID' if not errors else 'INVALID'}")
        for x in errors:
            print(f"  ERROR   {x}")
        for x in warnings:
            print(f"  warning {x}")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
