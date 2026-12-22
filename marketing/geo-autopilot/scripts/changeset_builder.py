#!/usr/bin/env python3
"""changeset_builder.py - turn a run's READY assets into the executor changeset (Click 2 input).

    changeset_builder.py RUN_DIR [--format json]

Reads the written assets of a Click-1 run and writes ``RUN_DIR/changeset.json`` (the exact list of
operations ``executor.py`` would perform) plus ``RUN_DIR/preview/`` (before/after pages for every
site change, linked from the approval packet).

Rules:
  * only assets with status ``ready`` become operations; held assets never do, whatever the approval;
  * a byline that still needs confirmation is replaced by the brand (Organization) until confirmed;
  * site changes go to an unpublished copy of the live theme first; the copy is published last and
    only if every earlier Shopify op verified (the executor enforces this);
  * outbound email only for PR sequences with status ``ready`` (published business contact on the
    outlet's own domain); each touch carries its ``send_after`` date and stops on reply;
  * irreversible ops (email, IndexNow) are flagged ``irreversible: true`` for the packet;
  * month 2+: ``RUN_DIR/carryover.json`` (written by geo_autopilot.py --previous-run) lists work
    already shipped in earlier months; a content page, data page, product rewrite or PR target in it
    never becomes an operation again, suppressed addresses are never emailed, and last month's
    deferred outreach wave is sent first;
  * steps that cannot be automated safely (llms.txt hosting on Shopify, review apps that are not
    connected, GTINs, Reddit/forums, paid placements) are listed under ``human_steps``.

Exit codes: 0 written · 2 bad input (not a run directory).
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import html
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

GA4_AI_REGEX = (r"(chatgpt\.com|chat\.openai\.com|perplexity\.ai|gemini\.google\.com|copilot\.microsoft\.com|"
                r"claude\.ai|you\.com|phind\.com)")
REVIEW_FLOW_PROVIDERS = ("klaviyo", "judgeme", "okendo", "yotpo")
try:  # click paths for review apps without an API switch (single source: connectors/reviews.py)
    from connectors.reviews import MANUAL_STEPS as REVIEW_MANUAL_STEPS, PROVIDER_NAMES as REVIEW_PROVIDER_NAMES
except ImportError:  # pragma: no cover - changeset_builder imported outside scripts/
    REVIEW_MANUAL_STEPS, REVIEW_PROVIDER_NAMES = {}, {}


def rj(path: Path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def strip_draft_comment(s: str) -> str:
    return re.sub(r"^\s*<!--.*?-->\s*", "", s, count=1, flags=re.S)


def unconfirmed_byline(body: str, brand: str) -> str:
    """Swap a Person author awaiting confirmation for the brand Organization."""
    org = json.dumps({"@type": "Organization", "name": brand})
    return re.sub(r'"author":\s*\{"@type":\s*"Person",\s*"name":\s*"[^"]*"\}', '"author": ' + org, body)


def first_text(body: str, n: int = 50) -> str:
    """Verification needle: the start of the first paragraph (theme markup never splits it)."""
    t = ""
    for m in re.finditer(r"<(p|li|td)[^>]*>(.*?)</\1>", body or "", re.S):
        inner = m.group(2)
        if "<" not in inner and "&" not in inner and len(inner.strip()) >= 25:
            t = re.sub(r"\s+", " ", inner.strip())
            break
    if not t:   # any text node between tags, as it appears in the HTML
        nodes = [x.strip() for x in re.findall(r">([^<>]+)<", body or "") if "&" not in x]
        t = next((re.sub(r"\s+", " ", x) for x in nodes if len(x) >= 25), plain(body))
    return t[:n].rsplit(" ", 1)[0] if len(t) > n else t


def drop_h1(body: str) -> str:
    """The theme renders the title as the H1; a second H1 in the body would duplicate it."""
    return re.sub(r"^\s*<h1[^>]*>.*?</h1>\s*", "", body, count=1, flags=re.S)


def plain(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


class Builder:
    def __init__(self, rd: Path):
        self.rd = rd
        self.crawl = rj(rd / "crawl.json")
        if not isinstance(self.crawl, dict):
            raise ValueError(f"{rd} is not a run directory (no crawl.json)")
        self.host = self.crawl["host"]
        self.base = f"https://{self.host}"
        prof = rj(rd / "brand_profile.json", {}) or {}
        self.brand = prof.get("brand") or self.host
        self.research = rj(rd / "research.json", {}) or {}
        self.ops: list[dict] = []
        self.changes: list[dict] = []   # for the packet: what changes, with before/after
        self.human: list[dict] = []
        self.urls: list[str] = []
        self.deferred_outreach: list[dict] = []
        self.pages = {p.get("url"): p for p in self.crawl.get("pages", [])}
        self.carry = rj(rd / "carryover.json", {}) or {}
        sh = self.carry.get("shipped") or {}
        self.done_content = set(sh.get("content") or [])
        self.done_data = set(sh.get("data") or [])
        self.done_catalog = set(sh.get("catalog") or [])
        self.done_outlets = {x.get("outlet") for x in sh.get("pr_targets") or [] if x.get("outlet")}
        sup = rj(rd / "suppression.json", []) or []
        sup = sup.get("addresses", []) if isinstance(sup, dict) else sup
        self.no_email = {str(a).lower() for a in sup} | {
            (x.get("to") or "").lower() for x in sh.get("pr_targets") or [] if x.get("to")}
        self.first_outlets = [d.get("outlet") for d in (self.carry.get("carried") or {}).get("deferred_outreach", [])]
        self.skipped_repeats: list[dict] = []

    def op(self, connector, action, task, payload, verify, target=None, irreversible=False, note=""):
        o = {"op_id": f"op-{len(self.ops) + 1:03d}", "task_id": task, "connector": connector, "action": action,
             "target": target or {}, "payload": payload, "verify": verify}
        if irreversible:
            o["irreversible"] = True
        if note:
            o["note"] = note
        self.ops.append(o)
        return o

    def preview(self, name: str, title: str, before: str, after_html: str) -> str:
        d = self.rd / "preview"
        d.mkdir(exist_ok=True)
        page = (f"<!doctype html><html lang='en'><head><meta charset='utf-8'><title>{html.escape(title)}</title>"
                "<style>body{font:15px/1.55 system-ui,sans-serif;margin:0;color:#1c1f24}"
                ".grid{display:grid;grid-template-columns:1fr 1fr;gap:0}.col{padding:1rem 1.4rem}"
                ".before{background:#fbf3f2}.after{background:#f1f8f3}h1{font-size:1.2rem;padding:1rem 1.4rem;margin:0;"
                "border-bottom:1px solid #ddd}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:.3rem}"
                "@media(max-width:800px){.grid{grid-template-columns:1fr}}</style></head><body>"
                f"<h1>{html.escape(title)}</h1><div class='grid'><div class='col before'><h2>Now</h2>"
                f"<p>{html.escape(before) if before else '<em>(page does not exist yet)</em>'}</p></div>"
                f"<div class='col after'><h2>After approval</h2>{after_html}</div></div></body></html>\n")
        (d / f"{name}.html").write_text(page, encoding="utf-8")
        return f"preview/{name}.html"

    # -- theme: robots.txt + schema snippets ---------------------------------------------------
    def theme(self):
        robots = self.rd / "assets" / "technical" / "robots.txt"
        sch = rj(self.rd / "assets" / "schema_v2" / "manifest.json", {}) or {}
        snippets = sorted((self.rd / "assets" / "schema_v2" / "snippets").glob("*.liquid"))
        if not (robots.exists() or snippets):
            return
        if self.crawl.get("platform") != "shopify":
            self.human.append({"what": "Install robots.txt and JSON-LD snippets",
                               "why": f"platform is {self.crawl.get('platform') or 'unknown'}; only Shopify themes "
                                      "are written automatically", "files": ["assets/technical/robots.txt",
                                                                             "assets/schema_v2/snippets/"]})
            return
        self.op("shopify", "theme.create_unpublished", "technical", {"name": "GEO Swarm draft"},
                {"type": "graphql_read"}, note="copy of the live theme; your live theme is untouched until the end")
        if robots.exists():
            txt = robots.read_text(encoding="utf-8")
            live = (self.crawl.get("robots_txt") or {})
            live = live.get("text", "") if isinstance(live, dict) else str(live or "")
            self.op("shopify", "theme.put_file", "technical", {"key": "templates/robots.txt.liquid", "value": txt},
                    {"type": "recrawl", "url": "/robots.txt", "expect": "User-agent"}, target={"theme": "$draft"})
            self.changes.append({"kind": "robots.txt", "url": f"{self.base}/robots.txt",
                                 "summary": "Allow AI search and retrieval crawlers",
                                 "preview": self.preview("robots", "robots.txt", live[:1500],
                                                         f"<pre>{html.escape(txt)}</pre>")})
        rendered = []
        for f in snippets:
            self.op("shopify", "theme.put_file", "schema", {"key": f"snippets/{f.name}",
                                                            "value": f.read_text(encoding="utf-8")},
                    {"type": "graphql_read"}, target={"theme": "$draft"})
            rendered.append(f.stem)
        if rendered:
            wrapper = ["{%- comment -%} GEO Swarm: renders the sourced JSON-LD snippets. {%- endcomment -%}"]
            for s in rendered:
                if s == "geo-product":
                    wrapper.append("{%- if template.name == 'product' -%}{% render 'geo-product', product: product %}"
                                   "{%- endif -%}")
                elif s == "geo-article":
                    wrapper.append("{%- if template.name == 'article' -%}{% render 'geo-article', article: article %}"
                                   "{%- endif -%}")
                else:
                    wrapper.append(f"{{% render '{s}' %}}")
            self.op("shopify", "theme.put_file", "schema", {"key": "snippets/geo-schema.liquid",
                                                            "value": "\n".join(wrapper) + "\n"},
                    {"type": "graphql_read"}, target={"theme": "$draft"})
            prod = next((u for u in self.pages if "/products/" in (u or "")), None)
            v = {"type": "recrawl", "url": urlparse(prod).path, "jsonld_type": "Product"} if prod else \
                {"type": "graphql_read"}
            self.op("shopify", "theme.put_file", "schema", {"key": "layout/theme.liquid",
                                                            "render_line": "{% render 'geo-schema' %}",
                                                            "before": "</head>"}, v, target={"theme": "$draft"})
            n = (sch.get("counts") or {}).get("ready", len(rendered))
            self.changes.append({"kind": "structured data", "url": self.base,
                                 "summary": f"{len(rendered)} JSON-LD snippets ({n} sourced entities); "
                                            f"{len(sch.get('held') or [])} unsourced properties left out",
                                 "preview": None})
            dup = [p for p in self.crawl.get("pages", []) if "Product" in (p.get("jsonld_types") or [])]
            if dup:
                self.human.append({"what": "Check for duplicate Product JSON-LD",
                                   "why": f"{len(dup)} product page(s) already publish Product markup from the theme "
                                          "or an app; after go-live, remove the older block if the Rich Results "
                                          "test shows two products", "files": []})

    # -- catalogue ------------------------------------------------------------------------------
    def catalog(self):
        idx = rj(self.rd / "assets" / "catalog" / "rewrites" / "index.json", {}) or {}
        cat = {p["handle"]: p for p in self.crawl.get("catalog", []) if p.get("handle")}
        for item in idx.get("products", []):
            if item.get("status") != "ready":
                continue
            h = item["handle"]
            if h in self.done_catalog:
                self.skipped_repeats.append({"kind": "product", "id": h, "why": "rewritten and live in an earlier month"})
                continue
            rec = rj(self.rd / "assets" / "catalog" / "rewrites" / f"{h}.json", {}) or {}
            body = strip_draft_comment((self.rd / "assets" / "catalog" / "rewrites" / f"{h}.html")
                                       .read_text(encoding="utf-8"))
            payload = {"handle": h, "descriptionHtml": body,
                       "seo": {"title": rec.get("title", ""), "description": rec.get("meta_description", "")}}
            if self.crawl.get("platform") == "shopify":
                self.op("shopify", "product.update", f"catalog:{h}", payload,
                        {"type": "recrawl", "url": f"/products/{h}", "expect": first_text(body)})
                alts = rec.get("image_alt") or []
                for i, alt in enumerate(alts if isinstance(alts, list) else []):
                    imgs = cat.get(h, {}).get("images") or []
                    if i < len(imgs) and alt:
                        src = imgs[i] if isinstance(imgs[i], str) else (imgs[i] or {}).get("src", "")
                        self.op("shopify", "product.image_alt", f"catalog:{h}",
                                {"handle": h, "image_src": src, "alt": alt}, {"type": "graphql_read"})
            else:
                self.human.append({"what": f"Paste the rewrite for {h}", "why": "store platform is not connected",
                                   "files": [f"assets/catalog/rewrites/{h}.html"]})
            url = rec.get("url") or f"{self.base}/products/{h}"
            self.urls.append(url)
            old = cat.get(h, {})
            self.changes.append({
                "kind": "product", "url": url, "handle": h,
                "summary": f"score {item.get('score_before')} → {item.get('score_after')}, "
                           f"{item.get('words')} words, voice {item.get('voice')}",
                "title_before": (self.pages.get(url) or {}).get("title") or old.get("title", ""),
                "title_after": rec.get("title", ""),
                "meta_before": (self.pages.get(url) or {}).get("meta_description", ""),
                "meta_after": rec.get("meta_description", ""),
                "words_before": old.get("body_words"), "words_after": item.get("words"),
                "preview": self.preview(f"product-{h}", old.get("title") or h, old.get("body_text", ""), body)})

    def feed(self):
        path = self.rd / "assets" / "catalog" / "merchant_feed.csv"
        if not path.exists():
            return
        excl = rj(self.rd / "assets" / "catalog" / "feed_exclusions.json", []) or []
        excluded = {e.get("id") for e in (excl if isinstance(excl, list) else excl.get("excluded", []))
                    if isinstance(e, dict)}
        ready = {c["handle"] for c in self.changes if c["kind"] == "product"}
        n = 0
        with open(path, encoding="utf-8") as fh:
            for row in csv.DictReader(fh):
                if row["id"] in excluded or not row.get("price") or row["price"].startswith("0"):
                    continue
                handle = urlparse(row["link"]).path.rstrip("/").split("/")[-1]
                attrs = {k: row[k] for k in ("title", "description", "link", "image_link", "availability", "price",
                                             "brand", "gtin", "mpn", "identifier_exists", "product_type",
                                             "condition", "item_group_id", "unit_pricing_measure",
                                             "unit_pricing_base_measure") if row.get(k)}
                if handle in ready:
                    rec = rj(self.rd / "assets" / "catalog" / "rewrites" / f"{handle}.json", {}) or {}
                    if rec.get("meta_description"):
                        attrs["description"] = rec["meta_description"]
                self.op("merchant", "product.upsert", "feed", {"offerId": row["id"], "attributes": attrs},
                        {"type": "read_back"})
                n += 1
        if n:
            self.changes.append({"kind": "merchant feed", "url": "Google Merchant Center",
                                 "summary": f"{n} offers upserted (correct variant prices; $0 and excluded rows left "
                                            f"out: {len(excluded)})", "preview": None})

    # -- content --------------------------------------------------------------------------------
    def content(self):
        idx = rj(self.rd / "assets" / "content" / "pages" / "index.json", {}) or {}
        for a in idx.get("assets", []):
            if a.get("status") != "ready":
                continue
            if a["id"] in self.done_content:
                self.skipped_repeats.append({"kind": "content", "id": a["id"], "why": "published in an earlier month"})
                continue
            rec = rj(self.rd / "assets" / "content" / "pages" / f"{a['id']}.json", {}) or {}
            body = strip_draft_comment((self.rd / "assets" / "content" / "pages" / f"{a['id']}.html")
                                       .read_text(encoding="utf-8"))
            note = ""
            if rec.get("author_needs_confirmation"):
                body = unconfirmed_byline(body, self.brand)
                note = f"byline '{rec.get('author')}' waits for confirmation; published under {self.brand}"
            url = a.get("target_url") or f"{self.base}/pages/{a['id']}"
            path = urlparse(url).path.rstrip("/")
            parts = [x for x in path.split("/") if x]
            handle = parts[-1]
            title = rec.get("title") or a["id"]
            body = drop_h1(body)
            if self.crawl.get("platform") == "shopify":
                verify = {"type": "recrawl", "url": path, "expect": first_text(body)}
                if len(parts) == 3 and parts[0] == "blogs":
                    author = rec.get("author") if not rec.get("author_needs_confirmation") else self.brand
                    self.op("shopify", "article.upsert", f"content:{a['id']}",
                            {"blog_handle": parts[1], "handle": handle, "title": title, "body_html": body,
                             "author": author}, verify, note=note)
                else:
                    self.op("shopify", "page.upsert", f"content:{a['id']}",
                            {"handle": handle, "title": title, "body_html": body}, verify, note=note)
            else:
                self.human.append({"what": f"Publish {title}", "why": "store platform is not connected",
                                   "files": [f"assets/content/pages/{a['id']}.html"]})
            self.urls.append(url)
            old = self.pages.get(url) or {}
            self.changes.append({"kind": "page " + a.get("mode", "create"), "url": url, "id": a["id"], "title": title,
                                 "summary": f"{title}: {a.get('words')} words, {a['claims']['claims_sourced']}/"
                                            f"{a['claims']['claim_sentences']} claims sourced, voice {a.get('voice')}"
                                            + (f" — {note}" if note else ""),
                                 "preview": self.preview(f"page-{a['id']}", title, old.get("text_excerpt", ""), body)})
        data = self.rd / "assets" / "data"
        for j in sorted(data.glob("*.json")) if data.exists() else []:
            rec = rj(j, {}) or {}
            if rec.get("status") != "ready" or not (data / f"{j.stem}.html").exists():
                continue
            if j.stem in self.done_data:
                self.skipped_repeats.append({"kind": "data page", "id": j.stem, "why": "published in an earlier month"})
                continue
            body = (data / f"{j.stem}.html").read_text(encoding="utf-8")
            body = drop_h1(re.sub(r"(?is)^.*?<body[^>]*>|</body>.*$", "", body))
            title = rec.get("title") or j.stem.replace("-", " ").capitalize()
            if self.crawl.get("platform") == "shopify":
                self.op("shopify", "page.upsert", f"data:{j.stem}", {"handle": j.stem, "title": title,
                                                                    "body_html": body},
                        {"type": "recrawl", "url": f"/pages/{j.stem}", "expect": first_text(body) or title})
            url = f"{self.base}/pages/{j.stem}"
            self.urls.append(url)
            self.changes.append({"kind": "data page", "url": url, "summary": title, "title": title,
                                 "preview": self.preview(f"data-{j.stem}", title, "", body)})

    # -- discovery, measurement, reviews --------------------------------------------------------
    def discovery(self):
        if self.urls:
            self.op("indexnow", "ping", "indexing", {"urls": sorted(set(self.urls))}, {"type": "status_ok"},
                    irreversible=True, note="tells Bing/Copilot and other IndexNow engines the pages changed")
        sms = self.crawl.get("sitemaps") or {}
        read = sms.get("read") if isinstance(sms, dict) else sms
        if read:
            sm = read[0] if isinstance(read[0], str) else read[0].get("url", f"{self.base}/sitemap.xml")
            self.op("gsc", "sitemap.submit", "indexing", {"site": f"sc-domain:{self.host}", "sitemap": sm},
                    {"type": "read_back"})

    def measurement(self):
        self.op("ga4", "channel_group.create", "measurement",
                {"display_name": "AI Assistants", "regex": GA4_AI_REGEX}, {"type": "read_back"},
                note="separates visits from AI assistants in GA4 reports")
        self.changes.append({"kind": "analytics", "url": "GA4",
                             "summary": "New 'AI Assistants' channel group (ChatGPT, Perplexity, Gemini, Copilot, "
                                        "Claude)", "preview": None})
        provider = (self.research.get("analytics") or {}).get("review_provider") or \
            (self.research.get("facts") or {}).get("review_provider")
        flow = (self.research.get("analytics") or {}).get("review_flow_id")
        prov_key = str(provider or "").lower().replace(".", "").replace("_", "").replace("-", "")
        if prov_key == "klaviyo" and flow:
            self.op("reviews", "flow.enable", "reviews", {"provider": prov_key, "flow_id": flow},
                    {"type": "read_back"}, note="asks real buyers for a review after delivery; never writes reviews")
        elif prov_key in REVIEW_MANUAL_STEPS:
            # Judge.me / Okendo / Yotpo document no store-wide switch: the merchant turns it on in the app
            self.human.append({"what": f"Turn on review requests in {REVIEW_PROVIDER_NAMES.get(prov_key, prov_key)} "
                                       "(in the app; it has no API switch)",
                               "why": REVIEW_MANUAL_STEPS[prov_key], "files": []})
        else:
            self.human.append({"what": "Turn on a post-purchase review request",
                               "why": "no review app is connected; reviews are never written or estimated by the "
                                      "system", "files": []})

    # -- outreach -------------------------------------------------------------------------------
    def outreach(self, max_recipients: int = 8):
        """Outreach goes in waves: the top targets this month, the rest in next month's packet."""
        seq = rj(self.rd / "assets" / "pr" / "sequences.json", {}) or {}
        ready = []
        for s in seq.get("sequences", []):
            if s.get("status") != "ready" or not s.get("to"):
                continue
            if s.get("outlet") in self.done_outlets or s["to"].lower() in self.no_email:
                self.skipped_repeats.append({"kind": "pr target", "id": s.get("outlet"),
                                             "why": "pitched in an earlier month or suppressed"})
                continue
            ready.append(s)
        first = {o: i for i, o in enumerate(self.first_outlets)}  # last month's deferred wave goes first
        ready.sort(key=lambda s: (0 if s.get("outlet") in first else 1, first.get(s.get("outlet"), 0),
                                  s.get("priority") or "Z", s["sequence_id"]))
        self.deferred_outreach = [{"sequence_id": s["sequence_id"], "outlet": s.get("outlet"),
                                   "priority": s.get("priority")} for s in ready[max_recipients:]]
        for s in ready[:max_recipients]:
            for t in s.get("touches", []):
                self.op("email", "send", f"pr:{s['sequence_id']}",
                        {"to": s["to"], "subject": t["subject"], "body": t["body"], "sequence_id": s["sequence_id"],
                         "touch": t["touch"], "send_after": t.get("send_after"), "from_name": seq.get("sender"),
                         "reply_to": seq.get("reply_to")}, {"type": "status_ok"}, irreversible=True,
                        note=f"contact published at {s.get('contact_source')}; stops if they reply or opt out")

    def finish(self):
        if any(o["connector"] == "shopify" and o["action"] == "theme.create_unpublished" for o in self.ops):
            # publish last among shopify ops; executor refuses it unless every earlier shopify op verified
            idx = max(i for i, o in enumerate(self.ops) if o["connector"] == "shopify") + 1
            pub = {"op_id": "", "task_id": "technical", "connector": "shopify", "action": "theme.publish",
                   "target": {"theme": "$draft"}, "payload": {}, "verify": {"type": "graphql_read"},
                   "note": "makes the checked draft theme live; rollback republishes your current theme"}
            self.ops.insert(idx, pub)
            for i, o in enumerate(self.ops):
                o["op_id"] = f"op-{i + 1:03d}"
        self.human += [
            {"what": "Host llms.txt at the site root" if self.crawl.get("platform") == "shopify" else
             "Upload llms.txt to the site root",
             "why": "Shopify themes cannot serve /llms.txt; use a URL redirect to a file in Content → Files",
             "files": ["assets/technical/llms.txt"]},
            {"what": "Forum and community posts (Reddit, Quora, specialist forums)",
             "why": "drafted only, with a disclosure line; posting as the brand is a human decision",
             "files": ["assets/offsite/community_brief.md"]},
        ]
        aa = rj(self.rd / "measurement" / "answer_audit.json", {}) or {}
        for f in aa.get("fix_list", [])[:3]:
            truth = (f.get("correct_sourced_value") or [{}])[0].get("value", "?")
            self.human.append({"what": f"Correct AI misinformation: {f['field']}: AI says {f['ai_says']}, sourced {truth}"[:160],
                               "why": "engines repeat a wrong fact; fix the listed page/schema/feed field and ask the "
                                      "cited third-party source for a correction",
                               "files": ["measurement/answer_audit.md"]})

    def ai_programs(self):
        """Applying to AI shopping programmes and fixing crawler blocks found in the logs are people's steps."""
        rf = rj(self.rd / "assets" / "feeds" / "ai_feeds_readiness.json", {}) or {}
        progs = rf.get("programs") or {}
        for name, prog in (progs.items() if isinstance(progs, dict) else enumerate(progs)):
            reqs = {r.get("id"): r for r in (prog or {}).get("requirements", []) if isinstance(r, dict)}
            for step in (prog or {}).get("human_steps", [])[:2]:
                r = reqs.get(step, {}) if isinstance(step, str) else step
                what = r.get("action") or r.get("requirement") or str(step)
                self.human.append({"what": f"{prog.get('name', name)}: {what}"[:160],
                                   "why": "needs the client's application or approval by the platform",
                                   "files": ["assets/feeds/"]})
        chk = rj(self.rd / "measurement" / "salesperson_check.json", {}) or {}
        if chk and (self.rd / "assets" / "salesperson" / "widget.js").exists():
            self.human.append({"what": "AI salesperson: try it, then install it if the client wants it",
                               "why": f"it can answer {len(chk['questions']) - len(chk['unanswered'])} of {len(chk['questions'])} everyday "
                                      "questions today; the rest go to the team",
                               "files": ["assets/salesperson/try-it.html", "assets/salesperson/INSTALL.md"]})
        ar = rj(self.rd / "measurement" / "agent_ready.json", {}) or {}
        robots_fix = any(o["action"] == "theme.put_file" and "robots" in str(o["payload"].get("key")) for o in self.ops)
        for c in ar.get("fixes", []):
            if c["id"] == "AG-01" and robots_fix:
                continue        # the robots.txt op in this changeset fixes it
            if c["severity"] in ("critical", "high") or c["id"] in ("AG-07",):
                self.human.append({"what": f"AI shopping agents: {c['title'].lower()} ({c['id']})",
                                   "why": c["fix"], "files": ["measurement/agent_ready.md"]})
        aa = rj(self.rd / "measurement" / "agent_analytics.json", {}) or {}
        robots_op = any(o["action"] == "theme.put_file" and "robots" in str(o["payload"].get("key")) for o in self.ops)
        for fx in [f for f in aa.get("fixes", []) if f.get("severity") == "high"
                   and not (robots_op and "robots.txt" in str(f.get("fix", "")))][:3]:
            self.human.append({"what": str(fx.get("fix") or fx.get("title") or fx)[:160],
                               "why": "found in the server logs: AI crawlers are blocked or erroring",
                               "files": ["measurement/agent_analytics.md"]})

    def build(self) -> dict:
        self.theme()
        self.catalog()
        self.feed()
        self.content()
        self.discovery()
        self.measurement()
        self.outreach()
        self.ai_programs()
        self.finish()
        return {"run": self.rd.name, "store_url": self.base, "platform": self.crawl.get("platform"),
                "ops": self.ops, "changes": self.changes, "human_steps": self.human,
                "deferred_outreach": self.deferred_outreach,
                **({"skipped_repeats": self.skipped_repeats} if self.carry else {}),
                "counts": {"ops": len(self.ops),
                           "irreversible": sum(1 for o in self.ops if o.get("irreversible")),
                           "emails": sum(1 for o in self.ops if o["connector"] == "email"),
                           "site_changes": sum(1 for c in self.changes if c["kind"].startswith(("product", "page",
                                                                                                "data")))}}


def build(rd: Path) -> dict:
    cs = Builder(Path(rd)).build()
    (Path(rd) / "changeset.json").write_text(json.dumps(cs, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return cs


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Build changeset.json from a run's ready assets.")
    ap.add_argument("run_dir")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    try:
        cs = build(Path(a.run_dir))
    except (ValueError, OSError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    if a.format == "json":
        print(json.dumps(cs["counts"]))
        return 0
    by = {}
    for o in cs["ops"]:
        by[f"{o['connector']}:{o['action']}"] = by.get(f"{o['connector']}:{o['action']}", 0) + 1
    print(f"changeset: {cs['counts']['ops']} ops ({cs['counts']['irreversible']} irreversible, "
          f"{cs['counts']['emails']} emails), {len(cs['human_steps'])} human steps")
    for k, v in sorted(by.items()):
        print(f"  {v:3d}  {k}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
