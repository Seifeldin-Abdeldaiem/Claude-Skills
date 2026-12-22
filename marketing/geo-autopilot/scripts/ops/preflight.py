#!/usr/bin/env python3
"""preflight.py - go-live checklist for GEO Swarm: is this machine (and this client) ready?

    preflight.py                                     # operator machine: accounts + system
    preflight.py --client clients/acme/client.json   # + that client's grants ($GEO_SECRETS_DIR/acme.env)
    preflight.py --client ... --online               # + reachability of every API host (5 s timeout)
    preflight.py --format json

Checks: Python version; free disk and writable runs/, backups/, outbox/ under GEO_HOME; every
credential each enabled connector needs (set / missing - values are never printed); the
GEO_*_MODEL id for every enabled engine; the client config (valid, spend caps set, no secrets);
outreach mailbox, sender + SENDER_DOMAIN_VERIFIED=1; notification SMTP when GEO_NOTIFY_SMTP=1;
no test-only switches in production. --online adds a HEAD request to each API host and a TCP
connect to SMTP/IMAP hosts; unreachable hosts are reported, never fatal.

The variable list comes from envspec.py, which a unit test keeps in step with every env var
the connectors read.

Groups: READY · NEEDS ACCOUNT (operator buys / signs up, with the env var to set) · NEEDS
CLIENT (client grants: store token, Google access, mailbox, DNS) · NEEDS FIX (system/config) ·
OPTIONAL (not required for the enabled integrations).

Exit codes: 0 everything required is READY · 1 something required is missing · 2 bad input
(client config unreadable or invalid JSON, bad arguments).
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import socket
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import client_config  # noqa: E402
import envspec  # noqa: E402
from envspec import BY_NAME, ENGINE_VARS, HOSTS  # noqa: E402

SKILL_DIR = HERE.parents[1]
MIN_PY = (3, 10)
MIN_FREE_GB = 1.0
GROUPS = ("READY", "NEEDS ACCOUNT", "NEEDS CLIENT", "NEEDS FIX", "OPTIONAL")


def geo_home(arg: str | None = None) -> Path:
    return Path(arg or os.environ.get("GEO_HOME", "").strip() or SKILL_DIR).resolve()


def item(group: str, label: str, detail: str = "", vars_: list | None = None, missing: list | None = None) -> dict:
    return {"group": group, "label": label, "detail": detail, "vars": vars_ or [], "missing": missing or []}


def need(label: str, any_of: list[list[str]], env: dict, required: bool = True, how: str = "") -> dict:
    """READY if any alternative is fully set. Otherwise grouped by who must act on the first
    alternative's missing vars (account beats client)."""
    for alt in any_of:
        if all(envspec.is_set(v, env) for v in alt):
            return item("READY", label, "set: " + ", ".join(alt), alt)
    first = any_of[0]
    missing = [v for v in first if not envspec.is_set(v, env)]
    whos = {BY_NAME[v].who for v in missing}
    group = "NEEDS ACCOUNT" if "account" in whos else "NEEDS CLIENT"
    if not required:
        group = "OPTIONAL"
    hows = how or "; ".join(dict.fromkeys(BY_NAME[v].how for v in missing if BY_NAME[v].how))
    alts = ""
    if len(any_of) > 1:
        alts = " (or: " + " | ".join("+".join(a) for a in any_of[1:]) + ")"
    return item(group, label, f"set {', '.join(missing)}{alts}" + (f" - {hows}" if hows else ""), first, missing)


# --------------------------------------------------------------------------- checks
def system_checks(home: Path) -> list[dict]:
    out = []
    v = sys.version_info
    out.append(item("READY" if v >= MIN_PY else "NEEDS FIX", f"Python {v.major}.{v.minor}",
                    "" if v >= MIN_PY else f"need Python >= {MIN_PY[0]}.{MIN_PY[1]}"))
    for sub in ("runs", "backups", "outbox"):
        d = home / sub
        try:
            d.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=d, prefix=".preflight-"):
                pass
            out.append(item("READY", f"{sub}/ writable", str(d)))
        except OSError as e:
            out.append(item("NEEDS FIX", f"{sub}/ writable", f"{d}: {e}"))
    try:
        free = shutil.disk_usage(home).free / 1e9
        out.append(item("READY" if free >= MIN_FREE_GB else "NEEDS FIX", f"disk free {free:.1f} GB",
                        "" if free >= MIN_FREE_GB else f"need >= {MIN_FREE_GB} GB for runs and backups"))
    except OSError as e:
        out.append(item("NEEDS FIX", "disk space", str(e)))
    return out


def credential_checks(cfg: dict, env: dict) -> list[dict]:
    out: list[dict] = []
    integ = client_config.integrations(cfg)
    # engines --------------------------------------------------------------
    engines = cfg.get("engines") or "auto"
    if engines == "auto":
        enabled = [e for e, (k, m) in ENGINE_VARS.items() if envspec.is_set(k, env) and (not m or envspec.is_set(m, env))]
        out.append(item("READY" if enabled else "NEEDS ACCOUNT", "at least one AI engine (engines: auto)",
                        f"enabled: {', '.join(enabled)}" if enabled else "set OPENAI_API_KEY + GEO_OPENAI_MODEL "
                        "(or another engine's key + model)"))
        for e, (k, m) in ENGINE_VARS.items():
            out.append(need(f"engine {e}", [[k] + ([m] if m else [])], env, required=False))
    else:
        seen = set()
        for e in engines:
            k, m = ENGINE_VARS[e]
            if k not in seen:
                out.append(need(f"engine {e}: API key", [[k]], env))
                seen.add(k)
            if m:
                out.append(need(f"engine {e}: model id", [[m]], env))
    # store ------------------------------------------------------------------
    plat = cfg.get("platform", "shopify")
    store = {"shopify": ["SHOPIFY_SHOP", "SHOPIFY_ADMIN_TOKEN"], "woocommerce":
             ["WOO_SITE_URL", "WOO_CONSUMER_KEY", "WOO_CONSUMER_SECRET"],
             "bigcommerce": ["BC_STORE_HASH", "BC_ACCESS_TOKEN"]}.get(plat)
    if store:
        out.append(need(f"{plat} store access", [store], env))
        if plat != "shopify":
            out.append(item("OPTIONAL", f"{plat}: the changeset builder emits store ops for Shopify only",
                            "site changes for this platform arrive as human steps in the packet"))
    else:
        out.append(item("OPTIONAL", "store platform 'other'", "no store connector: site changes are human steps"))
    # Google -------------------------------------------------------------------
    google = integ["search_console"] or integ["ga4"] or integ["merchant"] in ("google", "both")
    if google:
        out.append(need("Google OAuth app (operator)", [["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"],
                                                        ["GOOGLE_OAUTH_TOKEN"]], env))
        g = need("Google access granted by client (Search Console / GA4 / Merchant)",
                 [["GOOGLE_OAUTH_REFRESH_TOKEN"], ["GOOGLE_OAUTH_TOKEN"]], env)
        if g["group"] == "READY" and not envspec.is_set("GOOGLE_OAUTH_REFRESH_TOKEN", env):
            g["detail"] += " - WARNING: an access token expires in ~1 h; use GOOGLE_OAUTH_REFRESH_TOKEN"
        out.append(g)
    if integ["ga4"]:
        out.append(need("GA4 property", [["GA4_PROPERTY_ID"]], env))
    if integ["merchant"] in ("google", "both"):
        out.append(need("Google Merchant Center", [["MERCHANT_ACCOUNT_ID", "MERCHANT_DATA_SOURCE"]], env))
    if integ["merchant"] in ("microsoft", "both"):
        out.append(need("Microsoft Advertising developer token", [["MSFT_DEVELOPER_TOKEN"]], env))
        out.append(need("Microsoft Merchant Center access", [["MSFT_MERCHANT_ID", "MSFT_OAUTH_TOKEN"]], env))
    if integ["indexnow"]:
        out.append(need("IndexNow key", [["INDEXNOW_KEY"]], env))
    if integ["bing"]:
        out.append(need("Bing Webmaster API key", [["BING_WEBMASTER_KEY"]], env))
    rv = integ["reviews"]
    if rv != "off":
        if rv == "klaviyo":
            out.append(need(f"reviews provider {rv}", [["KLAVIYO_API_KEY"]], env))
        else:  # Judge.me / Okendo / Yotpo have no API switch: the merchant turns requests on in the app
            out.append(item("READY", f"reviews provider {rv}",
                            "no key needed: review requests are a manual step in the app (listed in the packet)"))
    # outreach -------------------------------------------------------------------
    outreach = (cfg.get("outreach") or {}).get("enabled", True)
    if outreach:
        out.append(need("outreach mailbox (Gmail API or SMTP+IMAP)",
                        [["GMAIL_OAUTH_REFRESH_TOKEN"], ["GMAIL_OAUTH_TOKEN"],
                         ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "IMAP_HOST"]], env))
        if envspec.is_set("GMAIL_OAUTH_REFRESH_TOKEN", env) and not (
                envspec.is_set("GOOGLE_OAUTH_CLIENT_ID", env) and envspec.is_set("GOOGLE_OAUTH_CLIENT_SECRET", env)):
            out.append(item("NEEDS ACCOUNT", "Google OAuth app for the Gmail refresh token",
                            "set GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET",
                            ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"],
                            [v for v in ("GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET")
                             if not envspec.is_set(v, env)]))
        out.append(need("outreach sender address", [["GEO_SENDER_EMAIL"], ["SMTP_USER"]], env))
        ok = str(env.get("SENDER_DOMAIN_VERIFIED", "")).strip() == "1"
        out.append(item("READY" if ok else "NEEDS CLIENT", "sender domain SPF/DKIM verified",
                        "SENDER_DOMAIN_VERIFIED=1" if ok else
                        "client adds SPF + DKIM (+DMARC) for the sender domain; then set SENDER_DOMAIN_VERIFIED=1",
                        ["SENDER_DOMAIN_VERIFIED"], [] if ok else ["SENDER_DOMAIN_VERIFIED"]))
    else:
        out.append(item("OPTIONAL", "outreach disabled", "no emails will be sent for this client"))
    # notifications ----------------------------------------------------------------
    if str(env.get("GEO_NOTIFY_SMTP", "")).strip() == "1":
        out.append(need("notification SMTP (GEO_NOTIFY_SMTP=1)",
                        [["GEO_NOTIFY_SMTP_HOST", "GEO_NOTIFY_SMTP_USER", "GEO_NOTIFY_SMTP_PASSWORD"]], env,
                        how="any transactional SMTP (your mail provider, Postmark, SES, ...)"))
    else:
        out.append(item("OPTIONAL", "notifications by SMTP", "off: notifications are written as .eml to outbox/ "
                        "(set GEO_NOTIFY_SMTP=1 + GEO_NOTIFY_SMTP_* to email them)"))
    # test switches ---------------------------------------------------------------------
    for v in (x for x in envspec.VARS if x.who == "test"):
        if envspec.is_set(v.name, env):
            out.append(item("NEEDS FIX", f"{v.name} is set", "test-only switch; unset it in production",
                            [v.name], [v.name]))
    if cfg.get("fixture"):
        out.append(item("NEEDS FIX", "client config has 'fixture'", "test-only: this client would run on mocks"))
    # optional knobs ----------------------------------------------------------------------
    required_names = {n for i in out for n in i["vars"]}
    for v in envspec.VARS:
        if v.who in ("tuning", "ops") and v.name not in required_names and not v.name.startswith("GEO_NOTIFY_SMTP_"):
            out.append(item("OPTIONAL", v.name, ("set" if envspec.is_set(v.name, env) else "not set (default)")
                            + f" - {v.purpose}", [v.name]))
    return out


def config_checks(cfg: dict | None, path: str | None, errors: list, warnings: list) -> list[dict]:
    if cfg is None:
        return [item("OPTIONAL", "no --client given", "checked with template defaults (all integrations on); "
                     "run again with --client for a real client")]
    out = [item("READY" if not errors else "NEEDS FIX", f"client config {path}",
                "valid" if not errors else "; ".join(errors))]
    out += [item("OPTIONAL", "config warning", w) for w in warnings]
    cap = cfg.get("cap_usd") or {}
    if isinstance(cap, dict) and cap.get("per_run") and cap.get("per_month"):
        out.append(item("READY", "spend cap", f"${cap['per_run']}/run, ${cap['per_month']}/month"))
    else:
        out.append(item("NEEDS FIX", "spend cap", "set cap_usd.per_run and cap_usd.per_month in client.json"))
    return out


# --------------------------------------------------------------------------- online
def _head(url: str, timeout: float) -> str:
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "GEO-Swarm-preflight/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:  # nosec - fixed API hosts
            return f"HTTP {r.status}"
    except urllib.error.HTTPError as e:
        if e.code in (403, 407) and "proxy" in str(e.headers.get("Via", "") + e.headers.get("Server", "")).lower():
            return f"BLOCKED by proxy (HTTP {e.code})"
        return f"HTTP {e.code}"  # 401/404/405: the host answered, which is what we test


def _tcp(host: str, port: int, timeout: float) -> str:
    with socket.create_connection((host, port), timeout=timeout):
        return f"TCP {port} open"


def online_checks(cfg: dict, env: dict, timeout: float = 5.0, head=_head, tcp=_tcp) -> list[dict]:
    integ = client_config.integrations(cfg)
    keys = []
    engines = cfg.get("engines") or "auto"
    keys += list(ENGINE_VARS) if engines == "auto" else engines
    keys.append(cfg.get("platform", "shopify"))
    if integ["search_console"] or integ["ga4"] or integ["merchant"] in ("google", "both"):
        keys.append("google")
    if integ["merchant"] in ("microsoft", "both"):
        keys.append("microsoft")
    for k in ("indexnow", "bing"):
        if integ[k]:
            keys.append(k)
    if integ["reviews"] != "off":
        keys.append(integ["reviews"])
    outreach = (cfg.get("outreach") or {}).get("enabled", True)
    if outreach and (envspec.is_set("GMAIL_OAUTH_TOKEN", env) or envspec.is_set("GMAIL_OAUTH_REFRESH_TOKEN", env)):
        keys.append("gmail")
    hosts = []
    for k in keys:
        for h in HOSTS.get(k, []):
            if "{shop}" in h:
                shop = str(env.get("SHOPIFY_SHOP", "")).strip()
                if not shop:
                    continue
                h = h.replace("{shop}", shop)
            if h not in hosts:
                hosts.append(h)
    store = cfg.get("store_url")
    out = []
    targets = [(h, f"https://{h}/") for h in hosts] + ([(store, store)] if store else [])
    for label, url in targets:
        try:
            res = head(url, timeout)
            out.append({"target": label, "ok": not res.startswith("BLOCKED"), "result": res})
        except Exception as e:  # noqa: BLE001 - report any failure, never crash
            out.append({"target": label, "ok": False, "result": f"unreachable: {type(e).__name__}: {e}"[:160]})
    if outreach and not envspec.is_set("GMAIL_OAUTH_TOKEN", env) and not envspec.is_set("GMAIL_OAUTH_REFRESH_TOKEN", env):
        for var, port in (("SMTP_HOST", int(env.get("SMTP_PORT") or 587)), ("IMAP_HOST", 993)):
            h = str(env.get(var, "")).strip()
            if h:
                try:
                    out.append({"target": f"{h}:{port}", "ok": True, "result": tcp(h, port, timeout)})
                except Exception as e:  # noqa: BLE001
                    out.append({"target": f"{h}:{port}", "ok": False, "result": f"unreachable: {e}"[:160]})
    return out


# --------------------------------------------------------------------------- driver
def run_preflight(client_path: str | None = None, home: Path | None = None, env: dict | None = None,
                  online: bool = False, head=_head, tcp=_tcp) -> dict:
    home = home or geo_home()
    base_env = dict(os.environ if env is None else env)
    cfg, errors, warnings, cname = None, [], [], None
    if client_path:
        cfg = client_config.load(client_path)      # ConfigError -> exit 2 in main
        errors, warnings = client_config.validate(cfg, Path(client_path).parent)
        cname = Path(client_path).parent.name
    eff_cfg = cfg if cfg is not None else client_config.load(SKILL_DIR / "clients" / "_template" / "client.json")
    env_eff = dict(base_env)
    notes = []
    if cname:
        extra, notes = envspec.load_client_env(home, cname)
        env_eff.update({k: v for k, v in extra.items() if v})
    items = system_checks(home) + config_checks(cfg, client_path, errors, warnings) + \
        credential_checks(eff_cfg, env_eff)
    items += [item("NEEDS FIX" if "readable" in n else "OPTIONAL", "client secrets file", n) for n in notes]
    if cname:
        sf = envspec.client_secrets_file(home, cname)
        items.append(item("READY" if sf.exists() else "OPTIONAL", "client secrets file",
                          f"{sf} " + ("found" if sf.exists() else "not found (client grants must then be in the "
                                      "process environment)")))
    net = online_checks(eff_cfg, env_eff, head=head, tcp=tcp) if online else []
    required_missing = [i for i in items if i["group"] in ("NEEDS ACCOUNT", "NEEDS CLIENT", "NEEDS FIX")]
    missing_vars = sorted({v for i in required_missing for v in i["missing"]})
    return {"client": cname, "home": str(home), "ready": not required_missing,
            "groups": {g: [i for i in items if i["group"] == g] for g in GROUPS},
            "missing_vars": missing_vars, "online": net}


def human(rep: dict) -> str:
    sym = {"READY": "✓", "NEEDS ACCOUNT": "✗", "NEEDS CLIENT": "✗", "NEEDS FIX": "✗", "OPTIONAL": "·"}
    lines = [f"GEO preflight - {'client ' + rep['client'] if rep['client'] else 'operator machine'} "
             f"(GEO_HOME {rep['home']})", ""]
    for g in GROUPS:
        its = rep["groups"][g]
        if not its:
            continue
        lines.append(f"{g} ({len(its)})")
        for i in its:
            lines.append(f"  {sym[g]} {i['label']}" + (f" - {i['detail']}" if i["detail"] else ""))
        lines.append("")
    if rep["online"]:
        lines.append("NETWORK (--online, informational)")
        for n in rep["online"]:
            lines.append(f"  {'✓' if n['ok'] else '!'} {n['target']}: {n['result']}")
        lines.append("")
    lines.append("RESULT: READY - everything required is in place" if rep["ready"] else
                 f"RESULT: NOT READY - missing: {', '.join(rep['missing_vars']) or 'see NEEDS FIX'}")
    return "\n".join(lines)


def main(argv=None, env: dict | None = None, head=_head, tcp=_tcp) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--client", help="clients/<name>/client.json")
    ap.add_argument("--home", help="GEO_HOME (default env GEO_HOME or the skill dir)")
    ap.add_argument("--online", action="store_true", help="also check that every API host answers")
    ap.add_argument("--format", choices=("text", "json"), default="text")
    a = ap.parse_args(argv)
    try:
        rep = run_preflight(a.client, geo_home(a.home), env, a.online, head, tcp)
    except client_config.ConfigError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    print(json.dumps(rep, indent=2) if a.format == "json" else human(rep))
    return 0 if rep["ready"] else 1


if __name__ == "__main__":
    sys.exit(main())
