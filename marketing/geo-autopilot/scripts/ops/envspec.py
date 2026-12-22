#!/usr/bin/env python3
"""envspec.py - the single registry of every environment variable GEO Swarm reads.

Preflight, the operator CLI, deploy/geo.env.example and the coverage test all read this
table. tests/test_ops.py scans scripts/connectors/*.py, executor.py and geo_autopilot.py for
env-var names and fails if any is missing here, so a connector can never start reading a
variable the go-live checklist does not know about.

Owner ("who") values:
  account  - something the operator buys or signs up for (API keys, model ids)
  client   - something the client grants or provides (store token, Google access, mailbox)
  ops      - operator-side configuration of the ops layer itself
  tuning   - optional overrides with safe defaults
  test     - only used by tests / fixtures; never set in production

Secrets are never printed by any ops tool: only "set" / "missing".

    python3 envspec.py              # list every variable (name, owner, secret?, purpose)
    python3 envspec.py --example    # print a geo.env.example (empty values, comments)
    python3 envspec.py --format json

Exit codes: 0 ok, 2 bad arguments.
"""
from __future__ import annotations

import argparse
import json
import os
import stat
import sys
from dataclasses import asdict, dataclass
from pathlib import Path


@dataclass(frozen=True)
class Var:
    name: str
    who: str            # account | client | ops | tuning | test
    secret: bool
    group: str          # engines | store | google | microsoft | bing | indexnow | reviews | email | ops | tuning | test
    purpose: str
    how: str = ""       # where to get it


V = Var
VARS: list[Var] = [
    # ---------------------------------------------------------------- AI engines (operator account)
    V("OPENAI_API_KEY", "account", True, "engines", "ChatGPT engine (OpenAI Responses API + web_search)",
      "platform.openai.com > API keys; add billing credit"),
    V("GEO_OPENAI_MODEL", "account", False, "engines", "OpenAI model id to query (e.g. a current GPT model with web search)",
      "platform.openai.com/docs/models"),
    V("PERPLEXITY_API_KEY", "account", True, "engines", "Perplexity engine (Agent API + web_search tool)",
      "perplexity.ai > Settings > API; add credit"),
    V("GEO_PERPLEXITY_MODEL", "account", False, "engines",
      "Perplexity Agent API model id, provider-prefixed (e.g. perplexity/sonar; bare 'sonar' returns 400)",
      "docs.perplexity.ai/docs/agent-api/models"),
    V("GEMINI_API_KEY", "account", True, "engines", "Gemini engine (generateContent + Google Search grounding)",
      "aistudio.google.com > Get API key; enable billing for grounding"),
    V("GEO_GEMINI_MODEL", "account", False, "engines", "Gemini model id", "ai.google.dev/gemini-api/docs/models"),
    V("ANTHROPIC_API_KEY", "account", True, "engines", "Claude engine (Messages API + web search tool)",
      "console.anthropic.com > API keys; enable web search for the org"),
    V("GEO_ANTHROPIC_MODEL", "account", False, "engines", "Claude model id (e.g. claude-sonnet-5-5)",
      "docs.anthropic.com/en/docs/about-claude/models"),
    V("GEO_ANTHROPIC_FALLBACKS", "tuning", False, "engines",
      "Force the Claude server-side refusal fallback on (1) or off (0); default: on except Haiku-family models"),
    V("GEO_READER_MODEL", "account", False, "engines",
      "Claude model that reads articles, AI answers and draft pages closely (uses ANTHROPIC_API_KEY); without it the "
      "reading waits for the agent", "docs.anthropic.com/en/docs/about-claude/models"),
    V("GEO_READER_EFFORT", "tuning", False, "engines", "Reader effort: low, medium, high (default), xhigh or max"),
    V("GEO_READER_COST_USD", "tuning", False, "engines",
      "What one reading is charged against the run's spend cap (default 0.06)"),
    V("GEO_SHOPPER_MODEL", "tuning", False, "engines", "Claude model for the AI mystery shopper; default GEO_READER_MODEL"),
    V("GEO_SHOPPER_PRICE_IN", "tuning", False, "engines", "Shopper model price, USD per million input tokens (default 5)"),
    V("GEO_SHOPPER_PRICE_OUT", "tuning", False, "engines", "Shopper model price, USD per million output tokens (default 25)"),
    V("GEO_SALES_MODEL", "tuning", False, "engines", "Claude model that words the AI salesperson's replies in serve mode; "
      "without it replies are plain and free"),
    V("GEO_SALES_COST_USD", "tuning", False, "engines", "What one worded reply is charged against the daily cap (default 0.02)"),
    V("XAI_API_KEY", "account", True, "engines", "Grok engine (xAI Responses API + web_search tool)",
      "console.x.ai > API Keys; add credit (web search is billed per 1,000 calls)"),
    V("GEO_XAI_MODEL", "account", False, "engines", "xAI model id to query (a current grok-4.x model)",
      "docs.x.ai/docs/models"),
    V("GEO_XAI_X_SEARCH", "tuning", False, "engines",
      "Set 1 to add xAI's x_search tool (search of X posts) next to web_search; off by default"),
    V("SERPAPI_API_KEY", "account", True, "engines", "Google AI Overview / AI Mode / Copilot via SerpApi",
      "serpapi.com > plan with enough searches/month"),
    # ---------------------------------------------------------------- store platform (client grant)
    V("SHOPIFY_SHOP", "client", False, "store", "Shopify shop subdomain (<shop>.myshopify.com)",
      "client's Shopify admin URL"),
    V("SHOPIFY_ADMIN_TOKEN", "client", True, "store", "Shopify Admin API token (custom app: themes, products, content, redirects)",
      "client creates a custom app in Shopify admin > Settings > Apps > Develop apps"),
    V("WOO_SITE_URL", "client", False, "store", "WooCommerce site base URL", "client"),
    V("WOO_CONSUMER_KEY", "client", True, "store", "WooCommerce REST consumer key",
      "client: WooCommerce > Settings > Advanced > REST API (read/write)"),
    V("WOO_CONSUMER_SECRET", "client", True, "store", "WooCommerce REST consumer secret", "client (same screen)"),
    V("BC_STORE_HASH", "client", False, "store", "BigCommerce store hash", "client: BigCommerce API account"),
    V("BC_ACCESS_TOKEN", "client", True, "store", "BigCommerce API access token", "client: Settings > API accounts"),
    # ---------------------------------------------------------------- Google (client grant, operator OAuth app)
    V("GOOGLE_OAUTH_TOKEN", "client", True, "google",
      "Google OAuth access token (Search Console, GA4 admin, Merchant API). Short-lived: set the refresh "
      "trio below instead and geo_ops refreshes it before each run", "scripts/ops/google_oauth.py"),
    V("GOOGLE_OAUTH_CLIENT_ID", "account", False, "google", "Operator's Google Cloud OAuth client id (Desktop app)",
      "console.cloud.google.com > APIs & Services > Credentials; enable Search Console, Analytics Admin, "
      "Merchant API, Gmail APIs"),
    V("GOOGLE_OAUTH_CLIENT_SECRET", "account", True, "google", "Operator's Google Cloud OAuth client secret",
      "same screen as the client id"),
    V("GOOGLE_OAUTH_REFRESH_TOKEN", "client", True, "google",
      "Refresh token from the client's consent (written by google_oauth.py exchange)",
      "client signs in once: google_oauth.py url --client NAME"),
    V("GA4_PROPERTY_ID", "client", False, "google", "GA4 property id (AI Assistants channel group)",
      "client: GA4 Admin > Property details; grant the operator's Google account Editor"),
    V("MERCHANT_ACCOUNT_ID", "client", False, "google", "Google Merchant Center account id",
      "client: Merchant Center; add the operator's Google account as admin"),
    V("MERCHANT_DATA_SOURCE", "client", False, "google", "Merchant API data source id for product inserts",
      "client/operator: Merchant Center > Data sources (create an API source)"),
    # ---------------------------------------------------------------- Microsoft (optional network)
    V("MSFT_MERCHANT_ID", "client", False, "microsoft", "Microsoft Merchant Center store id", "client"),
    V("MSFT_OAUTH_TOKEN", "client", True, "microsoft", "Microsoft Advertising OAuth access token", "client consent"),
    V("MSFT_DEVELOPER_TOKEN", "account", True, "microsoft", "Microsoft Advertising developer token",
      "ads.microsoft.com > Developer portal"),
    V("MSFT_MERCHANT_API_BASE", "tuning", False, "microsoft",
      "Microsoft Content API base URL override (default https://content.api.ads.microsoft.com/v9.1/bmc; "
      "older docs use content.api.bingads.microsoft.com/shopping/v9.1/bmc)"),
    # ---------------------------------------------------------------- search engines
    V("INDEXNOW_KEY", "account", True, "indexnow",
      "IndexNow key; the changeset hosts <key>.txt on the client's site", "generate 32 hex chars; free"),
    V("BING_WEBMASTER_KEY", "client", True, "bing", "Bing Webmaster Tools API key",
      "client: Bing Webmaster > Settings > API access (or add the operator as a user)"),
    # ---------------------------------------------------------------- reviews (client)
    V("KLAVIYO_API_KEY", "client", True, "reviews", "Klaviyo private key (flows:read/write)", "client: Klaviyo > Settings > API keys"),
    # Judge.me / Okendo / Yotpo: no documented review-request switch, so the connector makes no call and
    # the packet lists the click path. These stay registered for client files that already set them.
    V("JUDGEME_API_TOKEN", "client", True, "reviews", "Judge.me private API token (unused: review requests are "
      "a manual step)", "client: Judge.me > Settings > Integrations"),
    V("JUDGEME_SHOP_DOMAIN", "client", False, "reviews", "Judge.me shop domain", "client"),
    V("OKENDO_API_KEY", "client", True, "reviews", "Okendo API key", "client"),
    V("OKENDO_STORE_ID", "client", False, "reviews", "Okendo store id", "client"),
    V("YOTPO_API_TOKEN", "client", True, "reviews", "Yotpo API token", "client"),
    V("YOTPO_STORE_ID", "client", False, "reviews", "Yotpo store id", "client"),
    # ---------------------------------------------------------------- outreach mailbox (client)
    V("GMAIL_OAUTH_TOKEN", "client", True, "email",
      "Gmail API access token for the outreach mailbox (gmail.send + gmail.readonly). Short-lived: set "
      "GMAIL_OAUTH_REFRESH_TOKEN instead", "scripts/ops/google_oauth.py --gmail"),
    V("GMAIL_OAUTH_REFRESH_TOKEN", "client", True, "email", "Refresh token for the outreach Gmail mailbox",
      "google_oauth.py url --client NAME --gmail"),
    V("GEO_EMAIL_TRANSPORT", "tuning", False, "email", "Force 'gmail' or 'smtp' (default: gmail if a Gmail token is set)"),
    V("GEO_AGENCY_FILE", "ops", False, "ops", "Path to the agency's agency.json (brand, tiers); default GEO_HOME/agency/agency.json"),
    V("GEO_TODAY", "tuning", False, "email", "Date (YYYY-MM-DD) used for email send dates instead of today; for replays and tests"),
    V("GEO_SENDER_EMAIL", "client", False, "email", "From address for outreach (default SMTP_USER)", "client"),
    V("SMTP_HOST", "client", False, "email", "SMTP server for outreach (STARTTLS)", "client's mail provider"),
    V("SMTP_PORT", "tuning", False, "email", "SMTP port (default 587)"),
    V("SMTP_USER", "client", False, "email", "SMTP/IMAP login (also default sender)", "client's mail provider"),
    V("SMTP_PASSWORD", "client", True, "email", "SMTP/IMAP password or app password", "client's mail provider"),
    V("IMAP_HOST", "client", False, "email", "IMAP host for reply/opt-out checks before follow-ups (SMTP mode)",
      "client's mail provider"),
    V("SENDER_DOMAIN_VERIFIED", "client", False, "email",
      "Set to 1 only after SPF + DKIM (+ DMARC) for the sender domain are confirmed in DNS",
      "client's DNS; check with preflight --online and a mail-tester"),
    # ---------------------------------------------------------------- ops layer
    V("GEO_HOME", "ops", False, "ops", "Root for clients/, runs/, backups/, outbox/ (default: the skill dir)"),
    V("GEO_SECRETS_DIR", "ops", False, "ops", "Directory of per-client secret files <client>.env, mode 0600 "
      "(default GEO_HOME/secrets)"),
    V("GEO_OPERATOR_EMAIL", "ops", False, "ops", "Fallback operator address for notifications"),
    V("GEO_NOTIFY_SMTP", "ops", False, "ops", "1 = send notifications by SMTP; otherwise .eml files in outbox/"),
    V("GEO_NOTIFY_FROM", "ops", False, "ops", "From address for operator notifications"),
    V("GEO_NOTIFY_SMTP_HOST", "ops", False, "ops", "SMTP host for operator notifications"),
    V("GEO_NOTIFY_SMTP_PORT", "ops", False, "ops", "SMTP port for notifications (default 587)"),
    V("GEO_NOTIFY_SMTP_USER", "ops", False, "ops", "SMTP login for notifications"),
    V("GEO_NOTIFY_SMTP_PASSWORD", "ops", True, "ops", "SMTP password for notifications"),
    V("GEO_LEARNING_POOL", "ops", False, "ops", "Pooled cross-client priors dir for learner.py; only read for "
      "clients that opted in to pooling"),
    # ---------------------------------------------------------------- tuning
    V("SHOPIFY_API_VERSION", "tuning", False, "tuning", "Shopify Admin API version override"),
    V("MERCHANT_API_VERSION", "tuning", False, "tuning", "Merchant API version (default v1)"),
    V("MERCHANT_ATTR_FIELD", "tuning", False, "tuning", "Merchant insert body field (default productAttributes)"),
    V("GEO_STORE_URL", "tuning", False, "tuning", "Storefront URL fallback for recrawl verification"),
    # ---------------------------------------------------------------- tests only
    V("GEO_MOCK_FAIL", "test", False, "test", "Mock-only fault injection; never set in production"),
]
BY_NAME = {v.name: v for v in VARS}

# Engines -> (key var, model var or None). Mirrors geo_autopilot.pick_engines + connectors.engines.MODEL_ENV.
ENGINE_VARS = {
    "chatgpt": ("OPENAI_API_KEY", "GEO_OPENAI_MODEL"),
    "perplexity": ("PERPLEXITY_API_KEY", "GEO_PERPLEXITY_MODEL"),
    "gemini": ("GEMINI_API_KEY", "GEO_GEMINI_MODEL"),
    "claude": ("ANTHROPIC_API_KEY", "GEO_ANTHROPIC_MODEL"),
    "google-ai-overview": ("SERPAPI_API_KEY", None),
    "google-ai-mode": ("SERPAPI_API_KEY", None),
    "copilot": ("SERPAPI_API_KEY", None),
    "grok": ("XAI_API_KEY", "GEO_XAI_MODEL"),
}

# API hosts per integration, for preflight --online.
HOSTS = {
    "chatgpt": ["api.openai.com"], "perplexity": ["api.perplexity.ai"],
    "gemini": ["generativelanguage.googleapis.com", "vertexaisearch.cloud.google.com"], "claude": ["api.anthropic.com"],
    "google-ai-overview": ["serpapi.com"], "google-ai-mode": ["serpapi.com"], "copilot": ["serpapi.com"],
    "grok": ["api.x.ai"],
    "shopify": ["{shop}.myshopify.com"], "bigcommerce": ["api.bigcommerce.com"],
    "google": ["oauth2.googleapis.com", "www.googleapis.com", "searchconsole.googleapis.com",
               "analyticsadmin.googleapis.com", "merchantapi.googleapis.com"],
    "microsoft": ["content.api.ads.microsoft.com"], "indexnow": ["api.indexnow.org"],
    "bing": ["ssl.bing.com"], "klaviyo": ["a.klaviyo.com"],
    "gmail": ["gmail.googleapis.com", "oauth2.googleapis.com"],
}


def is_set(name: str, env: dict | None = None) -> bool:
    return bool(str((env if env is not None else os.environ).get(name, "")).strip())


# --------------------------------------------------------------------------- env files
def parse_env_file(path: Path) -> dict:
    """KEY=VALUE lines; '#' comments; optional 'export '; surrounding quotes stripped."""
    out = {}
    for raw in Path(path).read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].lstrip()
        if "=" not in line:
            continue
        k, v = line.split("=", 1)
        k, v = k.strip(), v.strip()
        if len(v) >= 2 and v[0] == v[-1] and v[0] in "'\"":
            v = v[1:-1]
        if k:
            out[k] = v
    return out


def secrets_dir(home: Path) -> Path:
    return Path(os.environ.get("GEO_SECRETS_DIR", "").strip() or (Path(home) / "secrets"))


def client_secrets_file(home: Path, client: str) -> Path:
    return secrets_dir(home) / f"{client}.env"


def load_client_env(home: Path, client: str) -> tuple[dict, list[str]]:
    """Return (vars from the client's secrets file, warnings). Missing file = no vars."""
    p = client_secrets_file(home, client)
    if not p.exists():
        return {}, []
    warn = []
    try:
        mode = p.stat().st_mode
        if mode & (stat.S_IRWXG | stat.S_IRWXO):
            warn.append(f"{p} is readable by group/others; run: chmod 600 {p}")
    except OSError:
        pass
    data = parse_env_file(p)
    unknown = sorted(k for k in data if k not in BY_NAME)
    if unknown:
        warn.append(f"{p.name}: unknown variable(s) ignored by GEO: {', '.join(unknown)}")
    return data, warn


def example_env() -> str:
    lines = ["# geo.env - GEO Swarm environment (generated by scripts/ops/envspec.py --example).",
             "# Fill values on the server only; never commit this file. Per-client grants (store tokens,",
             "# Google refresh token, mailbox) go in $GEO_SECRETS_DIR/<client>.env with the same names.",
             "# Secrets are marked [secret]. Leave unused integrations empty.", ""]
    titles = {"engines": "AI engines - operator accounts", "store": "Store platform - client grant (per-client file)",
              "google": "Google (Search Console, GA4, Merchant, Gmail) - operator OAuth app + client consent",
              "microsoft": "Microsoft Merchant Center (optional)", "indexnow": "IndexNow",
              "bing": "Bing Webmaster (optional)", "reviews": "Review-request flows (optional, one provider)",
              "email": "Outreach mailbox - client grant (per-client file)", "ops": "Ops layer",
              "tuning": "Tuning (optional overrides)", "test": "Tests only - leave empty in production"}
    for g, title in titles.items():
        lines.append(f"# ---- {title}")
        for v in [x for x in VARS if x.group == g]:
            tag = " [secret]" if v.secret else ""
            lines.append(f"# {v.purpose}{tag} ({v.who})" + (f" - {v.how}" if v.how else ""))
            lines.append(f"{v.name}=")
        lines.append("")
    return "\n".join(lines)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--example", action="store_true", help="print a geo.env.example")
    ap.add_argument("--format", choices=("text", "json"), default="text")
    a = ap.parse_args(argv)
    if a.example:
        print(example_env())
        return 0
    if a.format == "json":
        print(json.dumps([asdict(v) for v in VARS], indent=2))
        return 0
    for v in VARS:
        print(f"{v.name:<28} {v.who:<8} {'secret' if v.secret else '      '} {v.purpose}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
