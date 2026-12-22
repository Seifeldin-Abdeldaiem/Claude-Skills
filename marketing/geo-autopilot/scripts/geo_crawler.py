#!/usr/bin/env python3
"""
geo_crawler.py — Polite, bounded crawl of an e-commerce site for GEO analysis.

Collects everything the GEO pipeline needs from a storefront: robots.txt,
sitemaps, llms.txt, the homepage, a sample of product / collection / policy /
content pages, every JSON-LD block, and (on Shopify) the public product
catalog at /products.json. Detects the commerce platform.

Two backends:
  * HTTP     — live site (urllib, stdlib only, bounded page count + delay)
  * --from-dir — an offline mirror: URL path "/products/x" -> DIR/products/x.html,
                 "/" -> DIR/index.html, "/robots.txt" -> DIR/robots.txt

Stdlib only. Writes JSON.

Usage:
    python3 geo_crawler.py https://shop.example.com --out crawl.json
    python3 geo_crawler.py https://shop.example.com --max-pages 40 --delay 1.0
    python3 geo_crawler.py https://shop.example.com --from-dir ../assets/sample-store --out crawl.json

Exit codes: 0 crawl completed, 2 homepage unreachable / bad input.
"""

from __future__ import annotations

import argparse
import gzip
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import injection_guard  # noqa: E402

USER_AGENT = "GEO-Autopilot-Audit/1.0 (+site audit; respects robots.txt)"

PLATFORM_FINGERPRINTS = {
    "shopify": [r"cdn\.shopify\.com", r"Shopify\.theme", r"myshopify\.com"],
    "woocommerce": [r"woocommerce", r"wp-content/plugins/woocommerce"],
    "bigcommerce": [r"cdn\d*\.bigcommerce\.com", r"bigcommerce"],
    "magento": [r"Magento_", r"mage/cookies", r"static/version\d+"],
    "salesforce-commerce": [r"demandware", r"dw/shop"],
    "wix": [r"static\.wixstatic\.com", r"wix-code"],
    "squarespace": [r"static1\.squarespace\.com", r"squarespace-cdn"],
}

PAGE_TYPE_RULES = [
    ("product", re.compile(r"/(products?|p|item|shop/[^/]+/[^/]+)/[^/]+/?$", re.I)),
    ("collection", re.compile(r"/(collections?|category|categories|c|shop)/[^/]+/?$", re.I)),
    ("policy", re.compile(r"/(policies|policy|returns?|refund|shipping|delivery|privacy|terms|warranty)", re.I)),
    ("about", re.compile(r"/(about|our-story|story|who-we-are)", re.I)),
    ("faq", re.compile(r"/(faq|faqs|help|support|questions)", re.I)),
    ("content", re.compile(r"/(blogs?|journal|guides?|learn|articles?|news|vs|compare|best)", re.I)),
    ("contact", re.compile(r"/(contact|contact-us)", re.I)),
]

PRIORITY = {"product": 0, "policy": 1, "about": 1, "faq": 1, "collection": 2, "content": 2, "contact": 3, "other": 4}


# --------------------------------------------------------------------------- fetchers

class FetchResult:
    def __init__(self, url: str, status: int, body: str, content_type: str = "", error: str = ""):
        self.url, self.status, self.body, self.content_type, self.error = url, status, body, content_type, error

    @property
    def ok(self) -> bool:
        return 200 <= self.status < 300


class HttpFetcher:
    def __init__(self, delay: float = 0.5, timeout: float = 15.0):
        self.delay, self.timeout, self._last = delay, timeout, 0.0

    def get(self, url: str) -> FetchResult:
        wait = self.delay - (time.time() - self._last)
        if wait > 0:
            time.sleep(wait)
        self._last = time.time()
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept-Encoding": "gzip"})
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read(25_000_000)
                if resp.headers.get("Content-Encoding") == "gzip" or url.endswith(".gz"):
                    try:
                        raw = gzip.decompress(raw)
                    except OSError:
                        pass
                charset = resp.headers.get_content_charset() or "utf-8"
                return FetchResult(resp.geturl(), resp.status, raw.decode(charset, "replace"),
                                   resp.headers.get("Content-Type", ""))
        except urllib.error.HTTPError as e:
            return FetchResult(url, e.code, "", error=str(e))
        except Exception as e:  # network, TLS, timeout
            return FetchResult(url, 0, "", error=f"{type(e).__name__}: {e}")


class DirFetcher:
    """Offline mirror. Maps URL paths onto files under a directory."""

    def __init__(self, root: Path):
        self.root = root

    def get(self, url: str) -> FetchResult:
        path = urllib.parse.urlparse(url).path or "/"
        candidates = []
        if path in ("", "/"):
            candidates = ["index.html"]
        else:
            rel = path.strip("/")
            candidates = [rel, rel + ".html", rel + "/index.html"]
        for c in candidates:
            f = self.root / c
            if f.is_file():
                return FetchResult(url, 200, f.read_text(encoding="utf-8", errors="replace"))
        return FetchResult(url, 404, "", error="not in mirror")


# --------------------------------------------------------------------------- HTML parsing

# Site chrome and widgets: their text is not the page's own copy (nav, cart drawer, banners, reviews).
CHROME_TAGS = {"nav", "header", "footer", "aside", "form", "dialog", "template"}
CHROME_RX = re.compile(r"(?:^|[-_\s])(?:nav|navbar|menu|header|footer|drawer|cart|minicart|mini-cart|announcement|marquee|"
                       r"ticker|newsletter|cookie|popup|modal|breadcrumbs?|search|predictive|social|"
                       r"reviews?|testimonials?|jdgm|yotpo|okendo|stamped|loox|ratings?)(?:[-_\s]|$)", re.I)
VOID_TAGS = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}


class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.title = ""
        self.meta: dict[str, str] = {}
        self.canonical = ""
        self.lang = ""
        self.hreflang = 0
        self.headings: list[tuple[str, str]] = []
        self.jsonld_raw: list[str] = []
        self.links: list[str] = []
        self.images = 0
        self.images_no_alt = 0
        self.tables = 0
        self.list_items = 0
        self.text_parts: list[str] = []
        self.main_parts: list[str] = []      # text outside site chrome and widgets
        self._open: list[tuple[str, bool]] = []
        self.script_bytes = 0
        self._stack: list[str] = []
        self._cur_heading: str | None = None
        self._heading_buf: list[str] = []
        self._in_title = False
        self._in_jsonld = False
        self._jsonld_buf: list[str] = []
        self._skip = 0
        # what an AI shopping agent needs to act on the page
        self.cart_forms = 0          # <form action=".../cart/add"> or similar
        self.buy_buttons: list[str] = []
        self.selects = 0
        self.labelled_selects = 0
        self.label_for: set[str] = set()
        self.select_ids: list[str] = []
        self.captcha = ""
        self._btn: list[str] | None = None

    def handle_starttag(self, tag: str, attrs_list: list) -> None:
        attrs = {k.lower(): (v or "") for k, v in attrs_list}
        if tag not in VOID_TAGS:
            names = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", " ".join((attrs.get("class", ""), attrs.get("id", ""),
                                                                 attrs.get("role", "").replace("navigation", "nav"))))
            chrome = tag in CHROME_TAGS or bool(CHROME_RX.search(" " + names + " "))
            self._open.append((tag, chrome))
        if tag == "form" and re.search(r"/cart(/add)?\b|add[-_]?to[-_]?cart|checkout", attrs.get("action", ""), re.I):
            self.cart_forms += 1
        if tag in ("button", "input") and (tag == "button" or attrs.get("type") in ("submit", "button")):
            label = attrs.get("aria-label") or attrs.get("value") or ""
            if tag == "button":
                self._btn = [label]
            elif label:
                self.buy_buttons.append(label)
        if tag == "select":
            self.selects += 1
            if attrs.get("aria-label") or attrs.get("aria-labelledby"):
                self.labelled_selects += 1
            elif attrs.get("id"):
                self.select_ids.append(attrs["id"])
        if tag == "label" and attrs.get("for"):
            self.label_for.add(attrs["for"])
        if not self.captcha:
            blob = " ".join(attrs.values()).lower()
            for mark, name in (("g-recaptcha", "reCAPTCHA"), ("recaptcha/api", "reCAPTCHA"), ("h-captcha", "hCaptcha"),
                               ("hcaptcha.com", "hCaptcha"), ("cf-turnstile", "Turnstile"),
                               ("challenge-platform", "Cloudflare challenge"), ("px-captcha", "PerimeterX")):
                if mark in blob:
                    self.captcha = name
                    break
        if tag == "html":
            self.lang = attrs.get("lang", "")
        elif tag == "title":
            self._in_title = True
        elif tag == "meta":
            key = (attrs.get("name") or attrs.get("property") or "").lower()
            if key:
                self.meta[key] = attrs.get("content", "")
        elif tag == "link" and "canonical" in attrs.get("rel", "").lower():
            self.canonical = attrs.get("href", "")
        elif tag == "link" and "alternate" in attrs.get("rel", "").lower() and attrs.get("hreflang"):
            self.hreflang += 1
        elif tag == "a" and attrs.get("href"):
            self.links.append(attrs["href"])
        elif tag == "img":
            self.images += 1
            if not attrs.get("alt", "").strip():
                self.images_no_alt += 1
        elif tag == "table":
            self.tables += 1
        elif tag in ("li", "dt"):
            self.list_items += 1
        elif tag in ("h1", "h2", "h3"):
            self._cur_heading, self._heading_buf = tag, []
        elif tag == "script":
            if "ld+json" in attrs.get("type", "").lower():
                self._in_jsonld, self._jsonld_buf = True, []
            else:
                self._skip += 1
        elif tag in ("style", "noscript", "svg"):
            self._skip += 1

    def handle_endtag(self, tag: str) -> None:
        if tag == "button" and self._btn is not None:
            label = " ".join(" ".join(self._btn).split())
            if label:
                self.buy_buttons.append(label[:60])
            self._btn = None
        for i in range(len(self._open) - 1, max(-1, len(self._open) - 12), -1):   # tolerate unclosed tags
            if self._open[i][0] == tag:
                del self._open[i:]
                break
        if tag == "title":
            self._in_title = False
        elif tag == "script":
            if self._in_jsonld:
                self.jsonld_raw.append("".join(self._jsonld_buf))
                self._in_jsonld = False
            elif self._skip:
                self._skip -= 1
        elif tag in ("style", "noscript", "svg") and self._skip:
            self._skip -= 1
        elif tag == self._cur_heading:
            self.headings.append((tag, " ".join("".join(self._heading_buf).split())))
            self._cur_heading = None

    def handle_data(self, data: str) -> None:
        if self._in_jsonld:
            self._jsonld_buf.append(data)
            return
        if self._skip:
            self.script_bytes += len(data)
            return
        if self._in_title:
            self.title += data
        if self._cur_heading:
            self._heading_buf.append(data)
        if self._btn is not None:
            self._btn.append(data)
        if data.strip():
            self.text_parts.append(data.strip())
            if not self._in_title and not any(c for _, c in self._open):
                self.main_parts.append(data.strip())


def parse_jsonld(raw_blocks: list[str]) -> tuple[list[dict], int]:
    """Return flattened JSON-LD nodes and count of blocks that failed to parse."""
    nodes: list[dict] = []
    errors = 0

    def walk(obj: Any) -> None:
        if isinstance(obj, list):
            for o in obj:
                walk(o)
        elif isinstance(obj, dict):
            if "@graph" in obj:
                walk(obj["@graph"])
            if "@type" in obj:
                nodes.append(obj)

    for raw in raw_blocks:
        try:
            walk(json.loads(raw.strip()))
        except (json.JSONDecodeError, ValueError):
            errors += 1
    return nodes, errors


def node_types(nodes: list[dict]) -> list[str]:
    out: list[str] = []
    for n in nodes:
        t = n.get("@type")
        out.extend(t if isinstance(t, list) else [t])
    return sorted({str(t) for t in out if t})


QUESTION_RE = re.compile(r"^(how|what|why|which|is|are|can|does|do|should|when|where|who)\b.*\??$", re.I)
DATE_RE = re.compile(r"\b(updated|last updated|published)[^0-9]{0,15}(20\d{2}-\d{2}-\d{2}|\w+ \d{1,2},? 20\d{2})", re.I)
PRICE_RE = re.compile(r"(?:[$€£¥]\s?\d[\d,]*(?:\.\d{2})?|\d[\d,]*(?:\.\d{2})?\s?(?:USD|EUR|GBP))")
REVIEW_RE = re.compile(r"\b(\d+(?:\.\d)?)\s*(?:out of 5|/5|stars?)\b|\b\d+\s+reviews?\b", re.I)


def analyse_page(url: str, html: str, page_type: str, final_url: str = "") -> dict[str, Any]:
    p = PageParser()
    try:
        p.feed(html)
    except Exception:  # malformed HTML: keep what we have
        pass
    text = " ".join(p.text_parts)
    words = len(text.split())
    nodes, jsonld_errors = parse_jsonld(p.jsonld_raw)
    headings = [{"level": lvl, "text": t} for lvl, t in p.headings if t]
    question_headings = [h["text"] for h in headings if QUESTION_RE.match(h["text"])]
    total_bytes = max(len(html), 1)
    return {
        "url": url,
        "type": page_type,
        "title": " ".join(p.title.split()),
        "meta_description": p.meta.get("description", ""),
        "og": {k: v for k, v in p.meta.items() if k.startswith("og:")},
        "robots_meta": p.meta.get("robots", ""),
        "canonical": p.canonical,
        "final_url": final_url or url,
        "lang": p.lang,
        "hreflang_count": p.hreflang,
        "viewport": bool(p.meta.get("viewport")),
        "twitter_card": bool(p.meta.get("twitter:card")),
        "html_bytes": len(html.encode("utf-8", "replace")),
        "headings": headings,
        "h1_count": sum(1 for h in headings if h["level"] == "h1"),
        "question_headings": question_headings,
        "word_count": words,
        "text_excerpt": text[:12000],
        "main_text": " ".join(p.main_parts)[:12000],
        "tables": p.tables,
        "list_items": p.list_items,
        "images": p.images,
        "images_missing_alt": p.images_no_alt,
        "jsonld": nodes,
        "jsonld_types": node_types(nodes),
        "jsonld_parse_errors": jsonld_errors,
        "has_price_text": bool(PRICE_RE.search(text)),
        "has_review_text": bool(REVIEW_RE.search(text)),
        "freshness_marker": bool(DATE_RE.search(text)),
        "script_ratio": round(p.script_bytes / total_bytes, 3),
        "agent": {"cart_forms": p.cart_forms,
                  "buy_buttons": [b for b in p.buy_buttons if re.search(r"add to (cart|bag|basket)|buy|checkout|order",
                                                                       b, re.I)][:5],
                  "selects": p.selects,
                  "labelled_selects": p.labelled_selects + sum(1 for i in p.select_ids if i in p.label_for),
                  "captcha": p.captcha,
                  "price_in_html": bool(PRICE_RE.search(" ".join(p.main_parts) or text))},
        "links": p.links,
    }


# --------------------------------------------------------------------------- sitemap / robots

LOC_RE = re.compile(r"<loc>\s*([^<\s]+)\s*</loc>", re.I)


def classify(url: str, base_host: str) -> str:
    parsed = urllib.parse.urlparse(url)
    if parsed.netloc and parsed.netloc != base_host:
        return "external"
    path = parsed.path or "/"
    if path in ("", "/"):
        return "home"
    for name, rx in PAGE_TYPE_RULES:
        if rx.search(path):
            return name
    return "other"


def detect_platform(html: str) -> str:
    for name, pats in PLATFORM_FINGERPRINTS.items():
        if any(re.search(p, html, re.I) for p in pats):
            return name
    return "unknown"


def collect_sitemap_urls(fetcher, start_urls: list[str], limit: int = 10000) -> tuple[list[str], list[str]]:
    seen_maps: list[str] = []
    urls: list[str] = []
    queue = list(dict.fromkeys(start_urls))
    while queue and len(seen_maps) < 25 and len(urls) < limit:
        sm = queue.pop(0)
        if sm in seen_maps:
            continue
        r = fetcher.get(sm)
        if not r.ok or "<" not in r.body:
            continue
        seen_maps.append(sm)
        locs = LOC_RE.findall(r.body)
        if "<sitemapindex" in r.body.lower():
            # policy, FAQ and collection pages are few and easily crowded out by thousands of products
            locs.sort(key=lambda u: 1 if "product" in u.lower() else 0)
            queue.extend(locs)
        else:
            urls.extend(locs)
    return list(dict.fromkeys(urls))[:limit], seen_maps


# --------------------------------------------------------------------------- catalogue

def _num(v: Any) -> float:
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0.0


def catalog_entry(prod: dict) -> dict:
    """One Shopify product with EVERY variant kept: feeds are per variant, and the cheapest variant
    is not the product's price (a 3-pack listed first is not the 12-pack the page sells)."""
    variants = []
    for v in prod.get("variants") or []:
        variants.append({"id": v.get("id"), "title": v.get("title") or "Default Title", "price": _num(v.get("price")),
                         "compare_at_price": _num(v.get("compare_at_price")) or None, "sku": v.get("sku") or "",
                         "barcode": v.get("barcode") or "", "available": bool(v.get("available", True)),
                         "grams": v.get("grams")})
    priced = [v["price"] for v in variants if v["price"] > 0]
    body = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", prod.get("body_html") or "")).strip()
    first = variants[0] if variants else {}
    return {
        "handle": prod.get("handle"),
        "title": prod.get("title"),
        "product_type": prod.get("product_type"),
        "vendor": prod.get("vendor"),
        "tags": prod.get("tags") if isinstance(prod.get("tags"), list)
                else [t.strip() for t in str(prod.get("tags", "")).split(",") if t.strip()],
        "variants": variants,
        "price_min": min(priced) if priced else None,
        "price_max": max(priced) if priced else None,
        "sku": first.get("sku"),
        "barcode": first.get("barcode"),
        "available": any(v["available"] and v["price"] > 0 for v in variants),
        "body_words": len(body.split()),
        "body_text": body[:8000],
        "image": ((prod.get("images") or [{}])[0] or {}).get("src"),
        "images": [{"src": i.get("src"), "alt": i.get("alt") or ""} for i in prod.get("images") or [] if isinstance(i, dict)],
    }


# Standard policy / agent-file locations. Probed directly: a policy that exists but is not linked
# from the theme is still a policy (the fix is "link it", not "write it").
POLICY_PROBES = {
    "shopify": ["/policies/refund-policy", "/policies/shipping-policy", "/policies/privacy-policy",
                "/policies/terms-of-service", "/policies/contact-information"],
    "woocommerce": ["/refund_returns", "/refund-policy", "/shipping-policy", "/privacy-policy", "/terms-and-conditions"],
    "bigcommerce": ["/shipping-returns/", "/privacy-policy/", "/terms-conditions/"],
    "*": ["/returns", "/shipping", "/privacy-policy", "/pages/returns", "/pages/shipping", "/pages/refund-policy",
          "/pages/shipping-policy"],
}
MAX_CATALOG_PAGES = 20      # 250 products each: stores with more than 5,000 are sampled
AGENT_FILES = ["/agents.md", "/AGENTS.md", "/.well-known/agents.md", "/.well-known/ai-plugin.json"]


# --------------------------------------------------------------------------- crawl

def crawl(base_url: str, fetcher, max_pages: int = 25) -> dict[str, Any]:
    if not re.match(r"^https?://", base_url):
        base_url = "https://" + base_url
    parsed = urllib.parse.urlparse(base_url)
    origin = f"{parsed.scheme}://{parsed.netloc}"
    host = parsed.netloc

    home = fetcher.get(origin + "/")
    if not home.ok:
        return {"error": f"homepage unreachable: status={home.status} {home.error}", "url": origin}

    robots = fetcher.get(origin + "/robots.txt")
    llms = fetcher.get(origin + "/llms.txt")
    llms_full = fetcher.get(origin + "/llms-full.txt")

    sitemap_refs = re.findall(r"(?im)^\s*sitemap:\s*(\S+)", robots.body) if robots.ok else []
    sitemap_starts = sitemap_refs or [origin + "/sitemap.xml"]
    sitemap_urls, sitemaps_read = collect_sitemap_urls(fetcher, sitemap_starts)

    platform = detect_platform(home.body)
    catalog: list[dict] = []
    if platform == "shopify":
        pj = fetcher.get(origin + "/products.json?limit=250")
        if not pj.ok:
            pj = fetcher.get(origin + "/products.json")
        if pj.ok:
            try:
                seen: set = set()
                for n in range(2, MAX_CATALOG_PAGES + 2):
                    batch = [x for x in json.loads(pj.body).get("products", []) if (x.get("id") or x.get("handle")) not in seen]
                    seen |= {x.get("id") or x.get("handle") for x in batch}
                    catalog.extend(catalog_entry(x) for x in batch)
                    if len(batch) < 250 or n > MAX_CATALOG_PAGES:   # a short or repeated page is the last one
                        break
                    pj = fetcher.get(f"{origin}/products.json?limit=250&page={n}")
                    if not pj.ok:
                        break
            except (json.JSONDecodeError, AttributeError, TypeError, ValueError):
                pass

    home_page = analyse_page(origin + "/", home.body, "home", home.url)

    # candidate pages: sitemap + homepage links, ranked by GEO relevance
    candidates: dict[str, str] = {}
    for u in sitemap_urls + [urllib.parse.urljoin(origin + "/", h) for h in home_page["links"]]:
        u = u.split("#")[0].split("?")[0]
        t = classify(u, host)
        if t in ("external", "home"):
            continue
        candidates.setdefault(u, t)

    by_type: dict[str, list[str]] = {}
    for u, t in candidates.items():
        by_type.setdefault(t, []).append(u)
    quotas = {"product": 0.45, "collection": 0.15, "policy": 0.12, "about": 0.05, "faq": 0.06,
              "content": 0.12, "contact": 0.03, "other": 0.02}
    picked: list[str] = []
    for t, share in sorted(quotas.items(), key=lambda kv: PRIORITY.get(kv[0], 9)):
        picked.extend(by_type.get(t, [])[: max(1, int(round(max_pages * share)))])
    for t in sorted(by_type, key=lambda k: PRIORITY.get(k, 9)):  # fill leftover budget
        for u in by_type[t]:
            if len(picked) >= max_pages:
                break
            if u not in picked:
                picked.append(u)
    picked = picked[:max_pages]

    linked = {urllib.parse.urljoin(origin + "/", h).split("#")[0].split("?")[0].rstrip("/")
              for h in home_page["links"]}
    in_sitemap = {u.rstrip("/") for u in sitemap_urls}
    pages = [home_page]
    failures = []
    for u in picked:
        r = fetcher.get(u)
        if not r.ok:
            failures.append({"url": u, "status": r.status, "error": r.error})
            continue
        pg = analyse_page(u, r.body, candidates[u], r.url)
        pg["discovered_via"] = "sitemap" if u.rstrip("/") in in_sitemap else "link"
        pages.append(pg)

    # probe standard policy URLs the theme may not link (defect: "missing" policies that exist)
    have = {p["url"].rstrip("/") for p in pages}
    probes = POLICY_PROBES.get(platform, []) + POLICY_PROBES["*"]
    policy_probe = []
    for path in dict.fromkeys(probes):
        u = origin + path
        if u.rstrip("/") in have:
            policy_probe.append({"path": path, "status": 200, "already_crawled": True})
            continue
        r = fetcher.get(u)
        policy_probe.append({"path": path, "status": r.status})
        if r.ok and len(r.body) > 200:
            pg = analyse_page(u, r.body, "policy", r.url)
            pg["discovered_via"] = "probe"
            pages.append(pg)
            have.add(u.rstrip("/"))
    for pg in pages:
        pg["linked_from_home"] = pg["url"].rstrip("/") in linked or pg["type"] == "home"
        pg["in_sitemap"] = pg["url"].rstrip("/") in in_sitemap

    agent_files = {}
    for path in AGENT_FILES:
        r = fetcher.get(origin + path)
        if r.ok and r.body.strip() and "<html" not in r.body[:200].lower():
            agent_files[path] = r.body[:20000]

    for pg in pages:  # links are bulky and only needed during discovery
        pg.pop("links", None)

    result = {
        "url": origin,
        "host": host,
        "crawled_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "platform": platform,
        "robots_txt": {"status": robots.status, "body": robots.body if robots.ok else ""},
        "llms_txt": {"status": llms.status, "present": llms.ok and len(llms.body.strip()) > 0,
                     "body": llms.body[:5000] if llms.ok else ""},
        "llms_full_txt": {"present": llms_full.ok and len(llms_full.body.strip()) > 0},
        "sitemaps": {"referenced_in_robots": bool(sitemap_refs), "read": sitemaps_read,
                     "url_count": len(sitemap_urls),
                     "by_type": {t: len(v) for t, v in by_type.items()}},
        "catalog": catalog,
        "https": parsed.scheme == "https",
        "sitemap_urls_sample": sitemap_urls[:500],
        "pages": pages,
        "failures": failures,
        "policy_probe": policy_probe,
        "agent_files": agent_files,
    }
    result["untrusted_instructions"] = injection_guard.scan_crawl(result)
    return result


def main() -> int:
    ap = argparse.ArgumentParser(description="Bounded GEO crawl of an e-commerce site.")
    ap.add_argument("url", help="Store URL, e.g. https://shop.example.com")
    ap.add_argument("--out", default="crawl.json", help="Output JSON path (default crawl.json)")
    ap.add_argument("--max-pages", type=int, default=25, help="Max pages beyond homepage (default 25)")
    ap.add_argument("--delay", type=float, default=0.5, help="Seconds between requests (default 0.5)")
    ap.add_argument("--from-dir", help="Read an offline mirror instead of the live site")
    args = ap.parse_args()

    fetcher = DirFetcher(Path(args.from_dir)) if args.from_dir else HttpFetcher(delay=args.delay)
    result = crawl(args.url, fetcher, args.max_pages)
    Path(args.out).write_text(json.dumps(result, indent=2), encoding="utf-8")
    if "error" in result:
        print(f"ERROR: {result['error']}", file=sys.stderr)
        return 2
    types: dict[str, int] = {}
    for p in result["pages"]:
        types[p["type"]] = types.get(p["type"], 0) + 1
    if result.get("untrusted_instructions"):
        print(f"NOTE: {len(result['untrusted_instructions'])} passage(s) of site text address AI agents; "
              "recorded as data, not followed.")
    print(f"Crawled {len(result['pages'])} pages on {result['host']} (platform: {result['platform']}); "
          f"types={types}; catalog={len(result['catalog'])} products -> {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
