#!/usr/bin/env python3
"""
crawler_logs.py — AI crawler and agent analytics from server / CDN logs.

Reads access logs and shows which AI crawlers and assistants fetch the store, whether
they are who they claim to be, what they get served, which products no AI bot has ever
fetched, and how many humans arrive from AI answers. Every finding becomes a fix.

Formats (detected per file, .gz read transparently):
  * Apache / Nginx "combined" (and "common" + referrer/UA)  1.2.3.4 - - [10/Dec/2026:13:55:36 +0000] "GET /p HTTP/1.1" 200 512 "ref" "ua"
  * Cloudflare Logpush JSON lines                          ClientIP, ClientRequestURI, ClientRequestUserAgent, EdgeResponseStatus,
                                                           EdgeStartTimestamp, ClientRequestReferer, SecurityAction / WAFAction
  * Vercel log drain JSON lines                            timestamp, proxy.{clientIp, path, userAgent[], referer, statusCode}
  * Fastly / generic JSON lines                            client_ip|ip, url|path|request_path, user_agent|request_user_agent,
                                                           status|response_status, timestamp|time, referer|request_referer

Bot verification: with --ip-ranges RANGES.json ({"GPTBot": ["cidr", ...], ...}; values may also be the
vendors' {"prefixes": [{"ipv4Prefix": ...}]} objects) each claimed bot's IP is checked with `ipaddress`.
A claimed bot outside its published ranges is SPOOFED and kept out of the bot statistics. Bots without
ranges in the file are labelled "unverified (UA only)". This tool never fetches anything from the network:
download the vendors' published range files yourself (see BOTS[...]["ranges_doc"]) and pass them in.

With --run RUN_DIR the run's crawl.json (catalogue, product pages, sitemap URLs, robots.txt) is used to
find product pages never fetched by any AI bot, to check robots.txt rules per bot, and to measure crawl
recency of key pages; the report is written to RUN_DIR/measurement/agent_analytics.{json,md}.

Stdlib only.

Usage:
    python3 crawler_logs.py access.log.gz cf-logpush.jsonl --run runs/shop.example-2026-12-01
    python3 crawler_logs.py access.log --ip-ranges bot-ranges.json --format json
    python3 crawler_logs.py access.log --out-dir /tmp/agent-analytics --fail-on high

Exit codes: 0 report produced, 1 --fail-on threshold reached (a fix at or above that severity),
2 bad input (missing/unreadable file, no parsable lines, bad ranges or run dir).
"""

from __future__ import annotations

import argparse
import gzip
import ipaddress
import json
import re
import sys
import urllib.parse
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ai_attribution  # noqa: E402  (AI referrer table: one source of truth)
import geo_auditor  # noqa: E402  (robots.txt parser)
import geo_crawler  # noqa: E402  (URL -> page type)

# --------------------------------------------------------------------------- bot table
# REVIEW AGAINST VENDORS' DOCS before every client go-live and at least quarterly: names, UA
# substrings, purposes and range-file locations change (OpenAI, Anthropic, Perplexity, Google,
# Microsoft, Apple, Meta, ByteDance, Common Crawl, Amazon, DuckDuckGo, Mistral publish them).
# category: "training"  = model-training crawler (blocking is a business decision)
#           "search"    = AI search / retrieval index (blocking removes the store from AI answers)
#           "user"      = user-triggered fetcher / agent (an assistant acting because a person asked)
#           "ads"       = ads landing-page checker (OAI-AdsBot)
#           "owner"     = crawler the site owner requests for their own agents (Google-CloudVertexBot)
# ua: case-insensitive regex matched against the User-Agent. More specific names come first.
# sig: Web Bot Auth ``Signature-Agent`` value (RFC 9421 signed requests); matched when the log carries it.
# Table checked against vendors' docs 2026-12 (references/api-verification-2026-12.md §3).
BOTS: dict[str, dict[str, str]] = {
    "OAI-SearchBot":       {"operator": "OpenAI", "category": "search", "ua": r"OAI-SearchBot",
                            "ranges_doc": "openai.com/searchbot.json"},
    "ChatGPT-User":        {"operator": "OpenAI", "category": "user", "ua": r"ChatGPT-User",
                            "ranges_doc": "openai.com/chatgpt-user.json"},
    # ChatGPT agent's cloud browser sends a normal Chrome UA; it is only identifiable by its signature
    "ChatGPT-Agent":       {"operator": "OpenAI", "category": "user", "ua": r"(?!x)x",
                            "sig": "https://chatgpt.com",
                            "ranges_doc": "chatgpt.com/.well-known/http-message-signatures-directory (Web Bot Auth)"},
    "OAI-AdsBot":          {"operator": "OpenAI", "category": "ads", "ua": r"OAI-AdsBot",
                            "ranges_doc": "OpenAI bots docs (range file unconfirmed)"},
    "GPTBot":              {"operator": "OpenAI", "category": "training", "ua": r"GPTBot",
                            "ranges_doc": "openai.com/gptbot.json"},
    "Claude-SearchBot":    {"operator": "Anthropic", "category": "search", "ua": r"Claude-SearchBot",
                            "ranges_doc": "Anthropic crawler docs (support.claude.com)"},
    "Claude-User":         {"operator": "Anthropic", "category": "user", "ua": r"Claude-User",
                            "ranges_doc": "Anthropic crawler docs (support.claude.com)"},
    "ClaudeBot":           {"operator": "Anthropic", "category": "training", "ua": r"ClaudeBot",
                            "ranges_doc": "Anthropic crawler docs (support.claude.com)"},
    "Perplexity-User":     {"operator": "Perplexity", "category": "user", "ua": r"Perplexity-User",
                            "ranges_doc": "perplexity.com/perplexity-user.json"},
    "PerplexityBot":       {"operator": "Perplexity", "category": "search", "ua": r"PerplexityBot",
                            "ranges_doc": "perplexity.com/perplexitybot.json"},
    "MistralAI-User":      {"operator": "Mistral", "category": "user", "ua": r"MistralAI-User",
                            "ranges_doc": "docs.mistral.ai (robots)"},
    "DuckAssistBot":       {"operator": "DuckDuckGo", "category": "search", "ua": r"DuckAssistBot",
                            "ranges_doc": "duckduckgo.com/duckassistbot.json"},
    "Meta-ExternalFetcher": {"operator": "Meta", "category": "user", "ua": r"meta-externalfetcher",
                             "ranges_doc": "developers.facebook.com/docs/sharing/webmasters/web-crawlers"},
    "Meta-ExternalAgent":  {"operator": "Meta", "category": "training", "ua": r"meta-externalagent",
                            "ranges_doc": "developers.facebook.com/docs/sharing/webmasters/web-crawlers"},
    "Meta-WebIndexer":     {"operator": "Meta", "category": "search", "ua": r"meta-webindexer",
                            "ranges_doc": "developers.facebook.com/documentation/sharing/webmasters/web-crawlers"},
    "Applebot":            {"operator": "Apple", "category": "search", "ua": r"Applebot",
                            "ranges_doc": "search.developer.apple.com/applebot.json"},
    "Amzn-SearchBot":      {"operator": "Amazon", "category": "search", "ua": r"Amzn-SearchBot",
                            "ranges_doc": "developer.amazon.com/amazonbot (reverse DNS)"},
    "Amzn-User":           {"operator": "Amazon", "category": "user", "ua": r"Amzn-User",
                            "ranges_doc": "developer.amazon.com/amazonbot (reverse DNS)"},
    # Amazon says Amazonbot "may be used to train Amazon AI models"; Amzn-SearchBot is its search bot
    "Amazonbot":           {"operator": "Amazon", "category": "training", "ua": r"Amazonbot",
                            "ranges_doc": "developer.amazon.com/amazonbot (reverse DNS)"},
    "Bytespider":          {"operator": "ByteDance", "category": "training", "ua": r"Bytespider",
                            "ranges_doc": "none published"},
    "CCBot":               {"operator": "Common Crawl", "category": "training", "ua": r"CCBot",
                            "ranges_doc": "commoncrawl.org/ccbot"},
    "Bingbot":             {"operator": "Microsoft", "category": "search", "ua": r"bingbot",
                            "ranges_doc": "bing.com/toolbox/bingbot.json"},
    "Google-Agent":        {"operator": "Google", "category": "user", "ua": r"Google-Agent",
                            "sig": "https://agent.bot.goog",
                            "ranges_doc": "developers.google.com/crawling (user-triggered-fetchers ranges)"},
    "Google-CloudVertexBot": {"operator": "Google", "category": "owner", "ua": r"Google-CloudVertexBot",
                              "ranges_doc": "developers.google.com/crawling (common-crawlers ranges)"},
    "Googlebot":           {"operator": "Google", "category": "search", "ua": r"Googlebot(?!-Image|-Video|-News)",
                            "ranges_doc": "developers.google.com/static/search/apis/ipranges/googlebot.json"},
}
# robots.txt tokens with NO user agent of their own: they never appear in logs. Google-Extended is
# honoured by Googlebot's fetches; Applebot-Extended by Applebot's. A UA claiming to BE one is spoofed.
ROBOTS_ONLY_TOKENS = {"Google-Extended": "Googlebot", "Applebot-Extended": "Applebot"}
CATEGORY_LABEL = {"search": "AI search / retrieval", "user": "user-triggered AI fetcher", "training": "AI training",
                  "ads": "AI ads landing-page check", "owner": "owner-requested AI agent crawler"}
BOT_RX = [(name, re.compile(spec["ua"], re.I)) for name, spec in BOTS.items()]
SIG_AGENTS = {spec["sig"].rstrip("/").lower(): name for name, spec in BOTS.items() if spec.get("sig")}
TOKEN_RX = [(t, re.compile(re.escape(t), re.I)) for t in ROBOTS_ONLY_TOKENS]
GENERIC_BOT_RX = re.compile(r"bot\b|crawl|spider|slurp|fetcher|headless|python-requests|curl/|wget|httpclient", re.I)
SEVERITY_ORDER = {"high": 3, "medium": 2, "low": 1, "info": 0}
STALE_DAYS = 30


def classify_ua(ua: str) -> str | None:
    """Return the BOTS name a user agent claims to be, or None for non-AI traffic."""
    for name, rx in BOT_RX:
        if rx.search(ua or ""):
            return name
    return None


def classify_sig(sig: str) -> str | None:
    """BOTS name for a Web Bot Auth Signature-Agent value (quoted or bare), else None."""
    v = str(sig or "").strip().strip('"').strip().rstrip("/").lower()
    return SIG_AGENTS.get(v) if v else None


def classify(r: dict) -> str | None:
    """A log row's bot: the signed Signature-Agent wins over the (spoofable) User-Agent."""
    return classify_sig(r.get("sig", "")) or classify_ua(r.get("ua", ""))


def claims_robots_token(ua: str) -> str | None:
    for tok, rx in TOKEN_RX:
        if rx.search(ua or ""):
            return tok
    return None


# --------------------------------------------------------------------------- parsing

COMBINED_RX = re.compile(
    r'^(?P<ip>\S+) \S+ \S+ \[(?P<ts>[^\]]+)\] "(?P<method>[A-Z]+) (?P<target>\S+)(?: [^"]*)?" '
    r'(?P<status>\d{3}) (?:\d+|-)(?: "(?P<ref>[^"]*)" "(?P<ua>[^"]*)")?')

JSON_FIELDS = {
    "ip": ["ClientIP", "proxy.clientIp", "clientIp", "client_ip", "ip", "remote_addr", "c-ip", "request.ip"],
    "target": ["ClientRequestURI", "proxy.path", "path", "url", "request_path", "request_uri", "uri", "request.url"],
    "ua": ["ClientRequestUserAgent", "proxy.userAgent", "userAgent", "user_agent", "request_user_agent",
           "http_user_agent", "request.headers.user-agent", "ua"],
    "status": ["EdgeResponseStatus", "proxy.statusCode", "statusCode", "status", "response_status",
               "status_code", "response.status"],
    "ts": ["EdgeStartTimestamp", "timestamp", "time", "start_time", "date", "@timestamp"],
    "ref": ["ClientRequestReferer", "proxy.referer", "referer", "referrer", "request_referer", "http_referer"],
    "method": ["ClientRequestMethod", "proxy.method", "method", "request_method"],
    "waf": ["SecurityAction", "WAFAction", "FirewallMatchesActions", "security_action", "waf_action"],
    "sig": ["Signature-Agent", "signature_agent", "signatureAgent", "ClientRequestSignatureAgent",
            "request.headers.signature-agent", "headers.signature-agent", "request_headers.signature-agent",
            "http_signature_agent"],
}


def open_text(path: Path):
    with open(path, "rb") as fh:
        magic = fh.read(2)
    if magic == b"\x1f\x8b":
        return gzip.open(path, "rt", encoding="utf-8", errors="replace")
    return open(path, "r", encoding="utf-8", errors="replace")


def flatten(d: dict, prefix: str = "") -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, v in d.items():
        key = f"{prefix}{k}"
        if isinstance(v, dict):
            out.update(flatten(v, key + "."))
        else:
            out[key] = v
    return out


def pick(flat: dict[str, Any], names: list[str]) -> Any:
    low = {k.lower(): v for k, v in flat.items()}
    for n in names:
        v = low.get(n.lower())
        if v not in (None, "", []):
            return v
    return None


def parse_ts(v: Any) -> datetime | None:
    if v is None:
        return None
    if isinstance(v, (int, float)) or (isinstance(v, str) and re.fullmatch(r"\d{9,19}(\.\d+)?", v)):
        x = float(v)
        while x > 1e11:  # ns / us / ms -> s
            x /= 1000
        return datetime.fromtimestamp(x, tz=timezone.utc)
    s = str(v).strip()
    for fmt in ("%d/%b/%Y:%H:%M:%S %z",):
        try:
            return datetime.strptime(s, fmt).astimezone(timezone.utc)
        except ValueError:
            pass
    try:
        d = datetime.fromisoformat(s.replace("Z", "+00:00"))
        return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def split_target(target: str) -> tuple[str, str]:
    t = str(target or "/")
    if t.startswith("http://") or t.startswith("https://"):
        u = urllib.parse.urlsplit(t)
        return (u.path or "/"), u.query
    path, _, query = t.partition("?")
    return (path or "/"), query


def detect_format(line: str) -> str:
    s = line.lstrip()
    if s.startswith("{"):
        if "ClientRequestUserAgent" in s or "EdgeResponseStatus" in s:
            return "cloudflare"
        if '"proxy"' in s:
            return "vercel"
        return "json"
    return "combined"


def parse_line(line: str, fmt: str) -> dict | None:
    if fmt == "combined":
        m = COMBINED_RX.match(line)
        if not m:
            return None
        path, query = split_target(m["target"])
        return {"ip": m["ip"], "ts": parse_ts(m["ts"]), "method": m["method"], "path": path, "query": query,
                "status": int(m["status"]), "ref": m["ref"] or "", "ua": m["ua"] or "", "waf": "", "sig": ""}
    try:
        obj = json.loads(line)
    except json.JSONDecodeError:
        return None
    if not isinstance(obj, dict):
        return None
    flat = flatten(obj)
    ua = pick(flat, JSON_FIELDS["ua"])
    if isinstance(ua, list):  # Vercel sends userAgent as a list
        ua = " ".join(map(str, ua))
    target = pick(flat, JSON_FIELDS["target"])
    status = pick(flat, JSON_FIELDS["status"])
    if target is None or status is None:
        return None
    try:
        status = int(status)
    except (TypeError, ValueError):
        return None
    path, query = split_target(str(target))
    waf = pick(flat, JSON_FIELDS["waf"])
    if isinstance(waf, list):
        waf = ",".join(map(str, waf))
    return {"ip": str(pick(flat, JSON_FIELDS["ip"]) or ""), "ts": parse_ts(pick(flat, JSON_FIELDS["ts"])),
            "method": str(pick(flat, JSON_FIELDS["method"]) or "GET"), "path": path, "query": query,
            "status": status, "ref": str(pick(flat, JSON_FIELDS["ref"]) or ""), "ua": str(ua or ""),
            "waf": str(waf or ""), "sig": str(pick(flat, JSON_FIELDS["sig"]) or "")}


def read_logs(paths: Iterable[Path]) -> tuple[list[dict], dict[str, Any]]:
    rows: list[dict] = []
    stats: dict[str, Any] = {"files": [], "lines": 0, "parsed": 0, "unparsed": 0}
    for p in paths:
        fmt = None
        n_ok = n_bad = 0
        with open_text(p) as fh:
            for line in fh:
                line = line.rstrip("\n")
                if not line.strip():
                    continue
                stats["lines"] += 1
                fmt = fmt or detect_format(line)
                r = parse_line(line, fmt)
                if r is None or r["ts"] is None:
                    n_bad += 1
                    continue
                n_ok += 1
                rows.append(r)
        stats["files"].append({"file": p.name, "format": fmt or "empty", "parsed": n_ok, "unparsed": n_bad})
        stats["parsed"] += n_ok
        stats["unparsed"] += n_bad
    rows.sort(key=lambda r: r["ts"])
    return rows, stats


# --------------------------------------------------------------------------- verification

def load_ranges(path: Path) -> dict[str, list]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError("ranges file must be a JSON object {bot: [cidr, ...]}")
    out: dict[str, list] = {}
    for bot, val in raw.items():
        if bot.startswith("_"):
            continue  # comments / notes
        items = val.get("prefixes", []) if isinstance(val, dict) else val
        if not isinstance(items, list):
            raise ValueError(f"ranges for {bot} must be a list of CIDRs or {{'prefixes': [...]}}")
        nets = []
        for it in items or []:
            cidr = it if isinstance(it, str) else (it.get("ipv4Prefix") or it.get("ipv6Prefix") if isinstance(it, dict) else None)
            if cidr:
                nets.append(ipaddress.ip_network(cidr, strict=False))
        out[bot.lower()] = nets
    return out


def verify(bot: str, ip: str, ranges: dict[str, list] | None) -> str:
    """'verified' | 'spoofed' | 'unverified (UA only)'."""
    if not ranges or bot.lower() not in ranges:
        return "unverified (UA only)"
    try:
        addr = ipaddress.ip_address(ip.strip())
    except ValueError:
        return "spoofed"
    return "verified" if any(addr in n for n in ranges[bot.lower()]) else "spoofed"


# --------------------------------------------------------------------------- robots

def _robots_match(rule: str, path: str) -> bool:
    if not rule:
        return False
    rx = "^" + re.escape(rule).replace(r"\*", ".*")
    if rx.endswith(r"\$"):
        rx = rx[:-2] + "$"
    return re.match(rx, path) is not None


def robots_allows(groups: list[dict], token: str, path: str) -> bool:
    specific = [g for g in groups if any(a.lower() == token.lower() for a in g["agents"])]
    chosen = specific or [g for g in groups if "*" in g["agents"]]
    best: tuple[int, bool] = (-1, True)
    for g in chosen:
        for kind, rule in g["rules"]:
            if _robots_match(rule, path) and (len(rule) > best[0] or (len(rule) == best[0] and kind == "allow")):
                best = (len(rule), kind == "allow")
    return best[1]


# --------------------------------------------------------------------------- run context

def norm_path(u: str) -> str:
    p = urllib.parse.urlsplit(u).path if "://" in u else u.split("?")[0]
    p = p.rstrip("/") or "/"
    return p.lower()


def section_of(path: str) -> str:
    parts = [x for x in path.split("/") if x]
    if not parts:
        return "/"
    if parts[0] in ("robots.txt", "sitemap.xml", "llms.txt", "llms-full.txt") or parts[0].startswith("sitemap"):
        return "/" + parts[0]
    return "/" + parts[0] + "/*"


def run_context(run_dir: Path) -> dict[str, Any]:
    crawl_p = run_dir / "crawl.json"
    if not crawl_p.exists():
        raise ValueError(f"{crawl_p} not found")
    crawl = json.loads(crawl_p.read_text(encoding="utf-8"))
    host = crawl.get("host", "")
    products: dict[str, str] = {}
    for c in crawl.get("catalog", []):
        if c.get("handle"):
            products[norm_path(f"/products/{c['handle']}")] = c.get("title") or c["handle"]
    for p in crawl.get("pages", []):
        if p.get("type") == "product":
            products.setdefault(norm_path(p["url"]), (p.get("headings") or [{}])[0].get("text") or p["url"])
    for u in crawl.get("sitemap_urls_sample", []):
        if geo_crawler.classify(u, host) == "product":
            products.setdefault(norm_path(u), u.rstrip("/").split("/")[-1])
    key: dict[str, str] = {"/": "home"}
    for p in crawl.get("pages", []):
        if p.get("type") in ("product", "policy", "collection", "faq", "about"):
            key[norm_path(p["url"])] = p["type"]
    for path in products:
        key.setdefault(path, "product")
    return {"crawl": crawl, "products": products, "key_pages": key,
            "robots_groups": geo_auditor.parse_robots(crawl.get("robots_txt", {}).get("body", ""))}


# --------------------------------------------------------------------------- analysis

def is_blocked_by_waf(r: dict) -> bool:
    w = r.get("waf", "").lower()
    return any(x in w for x in ("block", "challenge", "jschallenge", "managed_challenge", "drop"))


def analyse(rows: list[dict], ranges: dict[str, list] | None = None, ctx: dict | None = None) -> dict[str, Any]:
    bots: dict[str, dict[str, Any]] = {}
    per_day: dict[str, Counter] = defaultdict(Counter)
    spoofed: dict[tuple, dict] = {}
    token_claims: Counter = Counter()
    referred = {"visits": 0, "by_engine": Counter(), "landing_pages": Counter(), "by_day": Counter()}
    fetched_ok: dict[str, dict[str, datetime]] = defaultdict(dict)  # path -> {bot: last 2xx/3xx}
    fetched_any: dict[str, set] = defaultdict(set)
    err_codes: dict[str, set] = defaultdict(set)  # path -> statuses served to AI bots
    errors: dict[tuple, dict] = {}
    log_start = rows[0]["ts"] if rows else None
    log_end = rows[-1]["ts"] if rows else None

    for r in rows:
        ua = r["ua"]
        bot = classify(r)
        if not bot:
            tok = claims_robots_token(ua)
            if tok:
                token_claims[tok] += 1
                key = (tok, r["ip"])
                spoofed.setdefault(key, {"claimed": tok, "ip": r["ip"], "hits": 0,
                                         "why": f"{tok} is a robots.txt token with no user agent of its own"})
                spoofed[key]["hits"] += 1
                continue
            if GENERIC_BOT_RX.search(ua):
                continue
            q = urllib.parse.parse_qs(r["query"])
            eng = ai_attribution.engine_of(r["ref"], " ".join(q.get("utm_source", [])))
            if eng and r["method"] == "GET" and not re.search(r"\.(js|css|png|jpe?g|gif|svg|webp|ico|woff2?)$",
                                                               r["path"], re.I):
                referred["visits"] += 1
                referred["by_engine"][eng] += 1
                referred["landing_pages"][r["path"]] += 1
                referred["by_day"][r["ts"].date().isoformat()] += 1
            continue
        status = verify(bot, r["ip"], ranges)
        if status == "spoofed":
            key = (bot, r["ip"])
            spoofed.setdefault(key, {"claimed": bot, "ip": r["ip"], "hits": 0,
                                     "why": f"IP outside {BOTS[bot]['operator']}'s published ranges for {bot}"})
            spoofed[key]["hits"] += 1
            continue
        b = bots.setdefault(bot, {"bot": bot, "operator": BOTS[bot]["operator"], "category": BOTS[bot]["category"],
                                  "verification": status, "hits": 0, "status": Counter(), "sections": Counter(),
                                  "paths": Counter(), "first_seen": r["ts"], "last_seen": r["ts"],
                                  "robots_txt_fetches": 0, "waf_blocked": 0, "disallowed_fetches": 0})
        if status == "verified":
            b["verification"] = "verified"
        b["hits"] += 1
        b["status"][str(r["status"])] += 1
        b["sections"][section_of(r["path"])] += 1
        b["paths"][r["path"]] += 1
        b["last_seen"] = r["ts"]
        per_day[bot][r["ts"].date().isoformat()] += 1
        if r["path"] == "/robots.txt":
            b["robots_txt_fetches"] += 1
        if is_blocked_by_waf(r):
            b["waf_blocked"] += 1
        if ctx and r["path"] != "/robots.txt" and not robots_allows(ctx["robots_groups"], bot, r["path"]):
            b["disallowed_fetches"] += 1
        np_ = norm_path(r["path"])
        fetched_any[np_].add(bot)
        err_codes[np_].add(r["status"])
        if 200 <= r["status"] < 400 and not is_blocked_by_waf(r):
            fetched_ok[np_][bot] = r["ts"]
        elif r["status"] >= 400 or is_blocked_by_waf(r):
            cause = "waf" if (is_blocked_by_waf(r) or r["status"] in (401, 403)) else (
                "rate_limit" if r["status"] == 429 else ("not_found" if r["status"] in (404, 410) else
                                                         ("server_error" if r["status"] >= 500 else "client_error")))
            ek = (bot, cause, section_of(r["path"]))
            e = errors.setdefault(ek, {"bot": bot, "category": BOTS[bot]["category"], "cause": cause,
                                       "section": section_of(r["path"]), "statuses": Counter(), "hits": 0,
                                       "examples": []})
            e["hits"] += 1
            e["statuses"][str(r["status"])] += 1
            if r["path"] not in e["examples"] and len(e["examples"]) < 5:
                e["examples"].append(r["path"])

    # robots.txt view per bot (from the crawled robots.txt)
    robots_view: dict[str, Any] = {}
    if ctx:
        for name in BOTS:
            robots_view[name] = {"root_allowed": robots_allows(ctx["robots_groups"], name, "/"),
                                 "products_allowed": robots_allows(ctx["robots_groups"], name, "/products/x")}
        for tok in ROBOTS_ONLY_TOKENS:
            robots_view[tok] = {"root_allowed": robots_allows(ctx["robots_groups"], tok, "/"),
                                "products_allowed": robots_allows(ctx["robots_groups"], tok, "/products/x")}

    never: list[dict] = []
    only_errors: list[dict] = []
    coverage: dict[str, Any] = {}
    recency: list[dict] = []
    if ctx:
        for path, title in sorted(ctx["products"].items()):
            if path not in fetched_any:
                never.append({"path": path, "title": title})
            elif path not in fetched_ok and not err_codes[path] <= {404, 410}:  # gone pages -> broken-urls fix
                only_errors.append({"path": path, "title": title, "bots": sorted(fetched_any[path])})
        n = len(ctx["products"]) or 1
        for cat in ("search", "user", "training"):
            got = sum(1 for p in ctx["products"] if any(BOTS[b]["category"] == cat for b in fetched_ok.get(p, {})))
            coverage[cat] = {"products_fetched": got, "products_total": len(ctx["products"]),
                             "pct": round(100 * got / n)}
        for path, kind in sorted(ctx["key_pages"].items(), key=lambda kv: (kv[1] != "home", kv[1], kv[0])):
            last = fetched_ok.get(path, {})
            entry = {"path": path, "type": kind}
            for cat in ("search", "user", "training"):
                ts = max((t for b, t in last.items() if BOTS[b]["category"] == cat), default=None)
                entry[f"last_{cat}"] = ts.isoformat(timespec="seconds") if ts else None
                entry[f"days_since_{cat}"] = (log_end - ts).days if ts and log_end else None
            entry["bots"] = sorted(last)
            recency.append(entry)

    bot_list = []
    for b in sorted(bots.values(), key=lambda x: (-x["hits"], x["bot"])):
        bot_list.append({**{k: v for k, v in b.items() if k not in ("status", "sections", "paths", "first_seen",
                                                                       "last_seen")},
                         "category_label": CATEGORY_LABEL[b["category"]],
                         "status": dict(sorted(b["status"].items())),
                         "errors_4xx": sum(v for k, v in b["status"].items() if k.startswith("4")),
                         "errors_5xx": sum(v for k, v in b["status"].items() if k.startswith("5")),
                         "sections": dict(b["sections"].most_common(12)),
                         "top_paths": dict(b["paths"].most_common(10)),
                         "first_seen": b["first_seen"].isoformat(timespec="seconds"),
                         "last_seen": b["last_seen"].isoformat(timespec="seconds"),
                         "hits_per_day": dict(sorted(per_day[b["bot"]].items()))})

    report = {
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "window": {"start": log_start.isoformat(timespec="seconds") if log_start else None,
                   "end": log_end.isoformat(timespec="seconds") if log_end else None,
                   "days": ((log_end - log_start).days + 1) if log_start else 0},
        "verification_source": "ip-ranges file" if ranges else "none (UA only)",
        "bots": bot_list,
        "by_category": {cat: sum(b["hits"] for b in bot_list if b["category"] == cat) for cat in CATEGORY_LABEL},
        "spoofed": sorted(spoofed.values(), key=lambda s: -s["hits"]),
        "errors_to_bots": [{**e, "statuses": dict(e["statuses"])} for e in
                           sorted(errors.values(), key=lambda e: -e["hits"])],
        "robots": robots_view,
        "products_never_fetched": never,
        "products_fetched_only_with_errors": only_errors,
        "product_coverage": coverage,
        "key_page_recency": recency,
        "ai_referred_visits": {"visits": referred["visits"], "by_engine": dict(referred["by_engine"].most_common()),
                               "landing_pages": dict(referred["landing_pages"].most_common(15)),
                               "by_day": dict(sorted(referred["by_day"].items()))},
        "bots_not_seen": [n for n, s in BOTS.items() if s["category"] in ("search", "user") and n not in bots],
    }
    report["fixes"] = fixes(report, ctx is not None)
    return report


def fixes(rep: dict, have_run: bool) -> list[dict]:
    out: list[dict] = []

    def add(sev: str, area: str, finding: str, fix: str, evidence: Any = None) -> None:
        out.append({"severity": sev, "area": area, "finding": finding, "fix": fix, "evidence": evidence})

    for e in rep["errors_to_bots"]:
        retr = e["category"] in ("search", "user")
        codes = "/".join(sorted(e["statuses"]))
        where = e["section"]
        if e["cause"] == "waf":
            add("high" if retr else "medium", "waf",
                f"{e['bot']} got {codes} on {where} ({e['hits']} hits) — blocked by WAF / bot protection",
                f"Allow verified {e['bot']} in the CDN/WAF bot rules (e.g. Cloudflare AI Crawl Control / "
                "'Block AI bots', Shopify bot protection) by its published IP ranges, not by UA string"
                + ("." if retr else "; or keep blocking if training access is a deliberate 'no' — then also "
                   "Disallow it in robots.txt so the decision is explicit."), e["examples"])
        elif e["cause"] == "rate_limit":
            add("high" if retr else "low", "rate-limit", f"{e['bot']} rate-limited (429) on {where} ({e['hits']} hits)",
                f"Raise the rate limit for verified {e['bot']} or exempt it from the rule; "
                "AI fetchers that get 429 drop the page from the answer.", e["examples"])
        elif e["cause"] == "not_found":
            add("medium" if retr else "low", "broken-urls",
                f"{e['bot']} hit {e['hits']} not-found URLs under {where}",
                "301-redirect removed/renamed products to the closest live product or collection and drop them "
                "from the sitemap and feed.", e["examples"])
        elif e["cause"] == "server_error":
            add("high" if retr else "medium", "server-errors",
                f"{e['bot']} got {codes} on {where} ({e['hits']} hits)",
                "Fix the server errors (timeouts, app errors) served to bots; check origin capacity during crawl bursts.",
                e["examples"])
        else:
            add("low", "client-errors", f"{e['bot']} got {codes} on {where} ({e['hits']} hits)",
                "Review why these requests fail.", e["examples"])

    for name, rv in rep["robots"].items():
        spec = BOTS.get(name)
        if spec and spec["category"] in ("search", "user") and not rv["root_allowed"]:
            seen = next((b for b in rep["bots"] if b["bot"] == name), None)
            add("high", "robots", f"robots.txt disallows {name} ({spec['operator']} {CATEGORY_LABEL[spec['category']]})"
                + (f"; it fetched robots.txt {seen['robots_txt_fetches']}x and was turned away"
                   if seen and seen["robots_txt_fetches"] and seen["hits"] == seen["robots_txt_fetches"] else ""),
                f"Allow {name} in robots.txt (keep training crawlers as a separate, explicit decision).", None)
    for b in rep["bots"]:
        if b["disallowed_fetches"]:
            add("info", "robots", f"{b['bot']} fetched {b['disallowed_fetches']} URL(s) disallowed for it in robots.txt",
                "User-triggered fetchers may not follow robots.txt by design; for crawlers, confirm the robots.txt "
                "served to bots is the one you expect (CDN caching).", None)

    if have_run:
        never = rep["products_never_fetched"]
        if never:
            add("medium", "discovery", f"{len(never)} product page(s) never fetched by any AI bot in this window",
                "Add them to the product sitemap with accurate lastmod, link them from collections/home, include "
                "them in the merchant and AI shopping feeds, and ping IndexNow.", [p["path"] for p in never[:12]])
        if rep["products_fetched_only_with_errors"]:
            add("high", "discovery", f"{len(rep['products_fetched_only_with_errors'])} product page(s) were only ever "
                "served errors to AI bots", "See the WAF / error fixes above for these URLs.",
                [p["path"] for p in rep["products_fetched_only_with_errors"][:12]])
        stale = [r for r in rep["key_page_recency"] if r["type"] in ("home", "product", "policy")
                 and r["last_search"] and r["days_since_search"] is not None and r["days_since_search"] > STALE_DAYS]
        if stale:
            add("low", "recency", f"{len(stale)} key page(s) not re-fetched by an AI search bot in {STALE_DAYS}+ days",
                "Update sitemap lastmod on real changes and ping IndexNow / request indexing after deploys.",
                [r["path"] for r in stale[:12]])

    if rep["spoofed"]:
        hits = sum(s["hits"] for s in rep["spoofed"])
        add("info", "spoofing", f"{hits} request(s) from {len(rep['spoofed'])} IP(s) claimed to be AI bots but failed "
            "verification", "Never allowlist AI bots by user agent alone; allowlist by published IP ranges "
            "(or reverse DNS for Googlebot/Bingbot/Amazonbot). Rate-limit or block the spoofers.",
            [f"{s['claimed']} @ {s['ip']}" for s in rep["spoofed"][:10]])
    if rep["verification_source"].startswith("none") and rep["bots"]:
        add("info", "verification", "Bot identities are unverified (UA only)",
            "Download the vendors' published IP-range files and re-run with --ip-ranges.", None)
    missing = [n for n in rep["bots_not_seen"] if n in ("OAI-SearchBot", "PerplexityBot", "Claude-SearchBot",
                                                       "Bingbot", "Googlebot")]
    if missing and rep["window"]["days"] >= 7:
        add("info", "coverage", f"No requests from {', '.join(missing)} in {rep['window']['days']} days",
            "Check robots.txt and WAF rules for these bots; submit the sitemap in Bing Webmaster Tools "
            "(feeds Copilot) and Search Console.", None)
    out.sort(key=lambda f: -SEVERITY_ORDER[f["severity"]])
    return out


# --------------------------------------------------------------------------- output

def render_md(rep: dict) -> str:
    w = rep["window"]
    L = ["# AI crawler & agent analytics", "",
         f"Window: {w['start']} → {w['end']} ({w['days']} days) · bot verification: {rep['verification_source']}", "",
         "## Fixes", ""]
    L += [f"- **{f['severity'].upper()}** [{f['area']}] {f['finding']} — {f['fix']}"
          + (f"  \n  _e.g._ {', '.join(map(str, f['evidence']))}" if f.get("evidence") else "")
          for f in rep["fixes"]] or ["- None."]
    L += ["", "## AI bots", "", "| Bot | Type | Verification | Hits | 4xx | 5xx | Last seen | Top sections |",
          "|---|---|---|---:|---:|---:|---|---|"]
    for b in rep["bots"]:
        secs = ", ".join(f"{k} ({v})" for k, v in list(b["sections"].items())[:4])
        L.append(f"| {b['bot']} | {b['category_label']} | {b['verification']} | {b['hits']} | {b['errors_4xx']} | "
                 f"{b['errors_5xx']} | {b['last_seen'][:10]} | {secs} |")
    if not rep["bots"]:
        L.append("| (no AI bot traffic) | | | | | | | |")
    if rep["product_coverage"]:
        L += ["", "## Product coverage", ""]
        L += [f"- {CATEGORY_LABEL[c]}: {v['products_fetched']}/{v['products_total']} products fetched ({v['pct']}%)"
              for c, v in rep["product_coverage"].items()]
        if rep["products_never_fetched"]:
            L += ["", "Never fetched by any AI bot:", *[f"- {p['path']} — {p['title']}" for p in rep["products_never_fetched"]]]
        L += ["", "## Key page recency (days since last successful fetch)", "",
              "| Page | Type | AI search | User-triggered | Training |", "|---|---|---:|---:|---:|"]
        for r in rep["key_page_recency"]:
            f = lambda v: "never" if v is None else str(v)  # noqa: E731
            L.append(f"| {r['path']} | {r['type']} | {f(r['days_since_search'])} | {f(r['days_since_user'])} | "
                     f"{f(r['days_since_training'])} |")
    a = rep["ai_referred_visits"]
    L += ["", "## Humans arriving from AI answers", "", f"{a['visits']} visit(s)"
          + (": " + ", ".join(f"{k} {v}" for k, v in a["by_engine"].items()) if a["by_engine"] else "")]
    L += [f"- {p} ({n})" for p, n in a["landing_pages"].items()]
    if rep["spoofed"]:
        L += ["", "## Spoofed bot user agents", "", *[f"- {s['claimed']} from {s['ip']}: {s['hits']} hit(s) — {s['why']}"
                                                     for s in rep["spoofed"]]]
    L += ["", "_Bot table: scripts/crawler_logs.py BOTS — review against vendors' crawler docs._"]
    return "\n".join(L) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser(description="AI crawler / agent analytics from server and CDN logs.")
    ap.add_argument("logs", nargs="+", help="Log files (combined, Cloudflare/Vercel/Fastly JSON lines; .gz ok)")
    ap.add_argument("--run", help="Run directory: uses crawl.json; writes measurement/agent_analytics.{json,md}")
    ap.add_argument("--ip-ranges", help="Local JSON {bot: [cidr, ...]} of vendors' published ranges")
    ap.add_argument("--out-dir", help="Write agent_analytics.{json,md} here (default: RUN/measurement with --run)")
    ap.add_argument("--format", choices=["md", "json"], default="md")
    ap.add_argument("--fail-on", choices=["high", "medium", "low"], help="Exit 1 if a fix at/above this severity")
    args = ap.parse_args()
    try:
        paths = [Path(p) for p in args.logs]
        for p in paths:
            if not p.is_file():
                raise ValueError(f"log file not found: {p}")
        ranges = load_ranges(Path(args.ip_ranges)) if args.ip_ranges else None
        ctx = run_context(Path(args.run)) if args.run else None
        rows, stats = read_logs(paths)
    except (OSError, ValueError, json.JSONDecodeError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    if not rows:
        print("ERROR: no parsable log lines (formats: combined, Cloudflare, Vercel, Fastly/JSON lines).",
              file=sys.stderr)
        return 2
    rep = analyse(rows, ranges, ctx)
    rep["input"] = stats
    out_dir = Path(args.out_dir) if args.out_dir else (Path(args.run) / "measurement" if args.run else None)
    if out_dir:
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "agent_analytics.json").write_text(json.dumps(rep, indent=2, default=str), encoding="utf-8")
        (out_dir / "agent_analytics.md").write_text(render_md(rep), encoding="utf-8")
    if args.format == "json":
        print(json.dumps(rep, indent=2, default=str))
    else:
        print(render_md(rep))
        if out_dir:
            print(f"-> {out_dir / 'agent_analytics.json'}")
    if args.fail_on and any(SEVERITY_ORDER[f["severity"]] >= SEVERITY_ORDER[args.fail_on] for f in rep["fixes"]):
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
