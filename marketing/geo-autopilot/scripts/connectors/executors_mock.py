#!/usr/bin/env python3
"""Stateful in-memory mock servers for the Click-2 executors (offline, deterministic).

``register(transport, fixture_dir)`` seeds one shared state from the fixture's spec.json and
registers handlers for every host the executors talk to:

  geo-mock.myshopify.com            Shopify Admin GraphQL (routed by root field name)
  <spec host>                       the storefront, rendered from the Shopify state
                                    (``?preview_theme_id=`` renders an unpublished theme)
  merchantapi.googleapis.com        Google Merchant API (productInputs / products)
  content.api.ads.microsoft.com     Microsoft Merchant Center Content API (+ the older bingads host)
  www.googleapis.com                Search Console sitemaps
  searchconsole.googleapis.com      URL Inspection
  api.indexnow.org, ssl.bing.com    IndexNow / Bing SubmitUrlBatch (logged as events)
  analyticsadmin.googleapis.com     GA4 Admin channelGroups / customDimensions
  analyticsdata.googleapis.com      GA4 Data runReport
  a.klaviyo.com                     Klaviyo review-request flows (revision header required)
  judge.me, api.okendo.io, api.yotpo.com   always 404: no store-wide switch exists (manual step)
  gmail.googleapis.com              Gmail send (outbox event) + replies store

Fault injection: a write carrying the ``X-Geo-Mock-Fault`` header is accepted but stored
mangled (strings truncated and prefixed ``[mock-fault]``), so the executor's read-back verify fails.

``state_snapshot(transport)`` returns canonical JSON (sorted keys) of everything a rollback
must restore. Irreversible side effects (sent mail, pings) live under ``events`` and id
counters under ``_seq``; both are excluded from the snapshot and exposed by ``events()``.
``add_reply(transport, address, snippet)`` plants an inbound reply for sequence tests.
"""
from __future__ import annotations

import base64
import copy
import json
import re
import urllib.parse
from email import message_from_bytes
from pathlib import Path

import sys

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    __package__ = "connectors"

from .base import MockTransport  # noqa: E402
from . import liquid_mini  # noqa: E402

SHOP_HOST = "geo-mock.myshopify.com"
FAULT = "x-geo-mock-fault"
GID = "gid://shopify"


# --------------------------------------------------------------------------- state
def _seed(spec: dict) -> dict:
    products, pages = {}, {}
    n = 7000
    for i, p in enumerate(spec.get("products", []), 1):
        pid = f"{GID}/Product/{1000 + i}"
        media = []
        for j, img in enumerate(p.get("images", []), 1):
            n += 1
            media.append({"id": f"{GID}/MediaImage/{n}", "alt": img.get("alt"), "url": img.get("src")})
        products[pid] = {"id": pid, "handle": p["handle"], "title": p.get("title"),
                         "descriptionHtml": p.get("body_html", ""), "seo": {"title": None, "description": None},
                         "metafields": {}, "media": media,
                         "variants": [{"sku": v.get("sku"), "price": v.get("price"), "title": v.get("title")}
                                      for v in p.get("variants", [])]}
    blogs = {f"{GID}/Blog/301": {"id": f"{GID}/Blog/301", "handle": "news", "title": "News"}}
    articles = {}
    for i, pg in enumerate(spec.get("pages", []), 1):
        parts = [x for x in pg["path"].split("/") if x]
        handle = parts[-1] if parts else ""
        if len(parts) == 3 and parts[0] == "blogs":   # an existing blog post is an article, not a page
            bid = next((k for k, b in blogs.items() if b["handle"] == parts[1]), None)
            if not bid:
                bid = f"{GID}/Blog/{301 + len(blogs)}"
                blogs[bid] = {"id": bid, "handle": parts[1], "title": parts[1].capitalize()}
            aid = f"{GID}/Article/{700 + i}"
            articles[aid] = {"id": aid, "blogId": bid, "handle": handle, "title": pg.get("h1") or pg.get("title"),
                             "body": pg.get("body_html", ""), "author": {"name": "Store team"}}
            continue
        gid = f"{GID}/Page/{500 + i}"
        pages[gid] = {"id": gid, "handle": handle, "title": pg.get("h1") or pg.get("title"),
                      "body": pg.get("body_html", "")}
    layout = ("<!doctype html>\n<html>\n<head>\n<title>{{ page_title }}</title>\n{{ content_for_header }}\n"
              "{% render 'meta-tags' %}\n</head>\n<body>\n{{ content_for_layout }}\n</body>\n</html>\n")
    live_files = {"layout/theme.liquid": layout,
                  "snippets/meta-tags.liquid": '<meta property="og:site_name" content="{{ shop.name }}">',
                  "snippets/product-card.liquid": "<div class=\"card\">{{ product.title }}</div>",
                  "templates/product.json": json.dumps({"sections": {"main": {"type": "main-product"}}}),
                  "config/settings_data.json": json.dumps({"current": "Default"})}
    themes = {f"{GID}/OnlineStoreTheme/1001": {"id": f"{GID}/OnlineStoreTheme/1001", "name": "Dawn",
                                               "role": "MAIN", "files": live_files},
              f"{GID}/OnlineStoreTheme/1002": {"id": f"{GID}/OnlineStoreTheme/1002", "name": "Dawn (backup)",
                                               "role": "UNPUBLISHED",
                                               "files": {"layout/theme.liquid": layout}}}
    merchant = {}
    for p in spec.get("products", []):
        for v in p.get("variants", []):
            if not v.get("sku"):
                continue
            name = f"en~US~{v['sku']}"
            merchant[name] = {"name": name, "offerId": v["sku"], "contentLanguage": "en", "feedLabel": "US",
                              "productAttributes": {"title": f"{p.get('title')} - {v.get('title')}",
                                                    "price": {"amountMicros": str(int(float(v.get('price') or 0)
                                                                                      * 1_000_000)),
                                                              "currencyCode": spec.get("currency", "USD")},
                                                    "availability": "in_stock" if v.get("available", True)
                                                    else "out_of_stock"}}
    return {
        "shop": {"name": spec.get("brand", "Store"), "host": spec.get("host"),
                 "robots_default": spec.get("robots_txt", "User-agent: *\nDisallow: /cart\n"),
                 "home": spec.get("home", {}), "themes": themes, "products": products, "pages": pages,
                 "blogs": blogs, "articles": articles, "redirects": {}},
        "merchant": {"google": merchant, "microsoft": {}},
        "gsc": {"sitemaps": {}},
        "ga4": {"channelGroups": {}, "customDimensions": {}},
        "reviews": {"klaviyo_flows": {
            "RvwReq01": {"id": "RvwReq01", "name": "Review request - post-purchase", "status": "draft"},
            "Welc01": {"id": "Welc01", "name": "Welcome series", "status": "live"}}},
        "gmail": {"replies": {}},
        "events": {"outbox": [], "indexnow": [], "bing": [], "gsc_inspections": 0},
        "_seq": {"n": 9000},
    }


def _next(state: dict) -> int:
    state["_seq"]["n"] += 1
    return state["_seq"]["n"]


def _mangle(obj, skip=("id", "themeId", "ownerId", "blogId", "namespace", "key", "type", "filename", "handle",
                       "path", "offerId", "contentLanguage", "feedLabel", "name", "parameterName")):
    if isinstance(obj, dict):
        return {k: (v if k in skip else _mangle(v, skip)) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_mangle(v, skip) for v in obj]
    if isinstance(obj, str) and not obj.startswith(GID):
        return "[mock-fault] " + obj[: len(obj) // 2]
    return obj


def _json(body: bytes | None):
    try:
        return json.loads(body or b"null")
    except ValueError:
        return None


def _qparse(q: str) -> dict:
    return {m.group(1): m.group(2) for m in re.finditer(r'(\w+):"?([^"\s]+)"?', q or "")}


# --------------------------------------------------------------------------- shopify graphql
def _shopify(state: dict):
    s = state["shop"]

    def ue(msg):
        return [{"field": None, "message": msg}]

    def product_node(p):
        return {"id": p["id"], "handle": p["handle"], "title": p["title"], "descriptionHtml": p["descriptionHtml"],
                "seo": dict(p["seo"]),
                "metafields": {"nodes": [dict(m) for _, m in sorted(p["metafields"].items())]},
                "media": {"nodes": [{"id": m["id"], "alt": m["alt"], "image": {"url": m["url"]}} for m in p["media"]]}}

    def handler(method, path, q, h, body):
        if method != "POST" or not path.endswith("/graphql.json"):
            return 404, {"errors": [{"message": "not found"}]}
        if not h.get("x-shopify-access-token"):
            return 401, {"errors": "missing access token"}
        req = _json(body) or {}
        query, v = req.get("query", ""), req.get("variables") or {}
        m = re.search(r"\{\s*(\w+)", query)
        root = m.group(1) if m else ""
        fault = bool(h.get(FAULT))
        if fault:
            v = _mangle(v)
        themes = s["themes"]
        d: dict
        if root == "themes":
            d = {"nodes": [{k: t[k] for k in ("id", "name", "role")} for _, t in sorted(themes.items())]}
        elif root == "theme":
            t = themes.get(v.get("id"))
            d = None if not t else {"id": t["id"], "name": t["name"], "role": t["role"], "files": {"nodes": [
                {"filename": f, "body": {"content": t["files"][f]}} for f in (v.get("names") or sorted(t["files"]))
                if f in t["files"]]}}
        elif root == "themeDuplicate":
            src = themes.get(v.get("id"))
            if not src:
                d = {"newTheme": None, "userErrors": ue("theme not found")}
            else:
                nid = f"{GID}/OnlineStoreTheme/{_next(state)}"
                themes[nid] = {"id": nid, "name": v.get("name") or f"Copy of {src['name']}", "role": "UNPUBLISHED",
                               "files": copy.deepcopy(src["files"])}
                d = {"newTheme": {k: themes[nid][k] for k in ("id", "name", "role")}, "userErrors": []}
        elif root == "themeFilesUpsert":
            t = themes.get(v.get("themeId"))
            if not t:
                d = {"upsertedThemeFiles": [], "userErrors": ue("theme not found")}
            else:
                for f in v.get("files", []):
                    t["files"][f["filename"]] = f["body"]["value"]
                d = {"upsertedThemeFiles": [{"filename": f["filename"]} for f in v.get("files", [])], "userErrors": []}
        elif root == "themeFilesDelete":
            t = themes.get(v.get("themeId"))
            for f in v.get("files", []):
                (t or {}).get("files", {}).pop(f, None)
            d = {"deletedThemeFiles": [{"filename": f} for f in v.get("files", [])],
                 "userErrors": [] if t else ue("theme not found")}
        elif root == "themePublish":
            t = themes.get(v.get("id"))
            if not t:
                d = {"theme": None, "userErrors": ue("theme not found")}
            else:
                for o in themes.values():
                    if o["role"] == "MAIN":
                        o["role"] = "UNPUBLISHED"
                t["role"] = "MAIN"
                d = {"theme": {"id": t["id"], "role": "MAIN"}, "userErrors": []}
        elif root == "themeDelete":
            t = themes.get(v.get("id"))
            if not t or t["role"] == "MAIN":
                d = {"deletedThemeId": None, "userErrors": ue("cannot delete: not found or published")}
            else:
                del themes[t["id"]]
                d = {"deletedThemeId": t["id"], "userErrors": []}
        elif root == "products":
            want = _qparse(v.get("q", "")).get("handle")
            d = {"nodes": [product_node(p) for _, p in sorted(s["products"].items()) if p["handle"] == want]}
        elif root == "productUpdate":
            inp = v.get("product") or {}
            p = s["products"].get(inp.get("id"))
            if not p:
                d = {"product": None, "userErrors": ue("product not found")}
            else:
                for k in ("title", "descriptionHtml"):
                    if k in inp:
                        p[k] = inp[k]
                if "seo" in inp:
                    p["seo"].update(inp["seo"] or {})
                d = {"product": {"id": p["id"]}, "userErrors": []}
        elif root in ("metafieldsSet", "metafieldsDelete"):
            errs = []
            for mf in v.get("metafields", []):
                p = s["products"].get(mf.get("ownerId"))
                if not p:
                    errs += ue(f"owner {mf.get('ownerId')} not found")
                    continue
                k = f"{mf['namespace']}.{mf['key']}"
                if root == "metafieldsSet":
                    p["metafields"][k] = {"namespace": mf["namespace"], "key": mf["key"], "type": mf["type"],
                                          "value": mf["value"]}
                else:
                    p["metafields"].pop(k, None)
            d = {"metafields" if root == "metafieldsSet" else "deletedMetafields": [], "userErrors": errs}
        elif root == "fileUpdate":
            done = []
            for f in v.get("files", []):
                for p in s["products"].values():
                    for m_ in p["media"]:
                        if m_["id"] == f.get("id"):
                            m_["alt"] = f.get("alt")
                            done.append({"id": m_["id"], "alt": m_["alt"]})
            d = {"files": done, "userErrors": [] if done else ue("file not found")}
        elif root == "pages":
            want = _qparse(v.get("q", "")).get("handle")
            d = {"nodes": [dict(p) for _, p in sorted(s["pages"].items()) if p["handle"] == want]}
        elif root == "pageCreate":
            pg = v.get("page") or {}
            gid = f"{GID}/Page/{_next(state)}"
            s["pages"][gid] = {"id": gid, "handle": pg.get("handle"), "title": pg.get("title"),
                               "body": pg.get("body", "")}
            d = {"page": {"id": gid}, "userErrors": []}
        elif root == "pageUpdate":
            p = s["pages"].get(v.get("id"))
            if p:
                p.update({k: val for k, val in (v.get("page") or {}).items() if k in ("title", "body", "handle")})
            d = {"page": {"id": v.get("id")} if p else None, "userErrors": [] if p else ue("page not found")}
        elif root == "pageDelete":
            ok = s["pages"].pop(v.get("id"), None)
            d = {"deletedPageId": v.get("id") if ok else None, "userErrors": [] if ok else ue("page not found")}
        elif root == "blogs":
            want = _qparse(v.get("q", "")).get("handle")
            d = {"nodes": [dict(b) for _, b in sorted(s["blogs"].items()) if b["handle"] == want]}
        elif root == "articles":
            want = _qparse(v.get("q", "")).get("handle")
            d = {"nodes": [{"id": a["id"], "handle": a["handle"], "title": a["title"], "body": a["body"],
                            "blog": {"id": a["blogId"]}} for _, a in sorted(s["articles"].items())
                           if a["handle"] == want]}
        elif root == "articleCreate":
            a = v.get("article") or {}
            if a.get("blogId") not in s["blogs"]:
                d = {"article": None, "userErrors": ue("blog not found")}
            else:
                gid = f"{GID}/Article/{_next(state)}"
                s["articles"][gid] = {"id": gid, "blogId": a["blogId"], "handle": a.get("handle"),
                                      "title": a.get("title"), "body": a.get("body", "")}
                d = {"article": {"id": gid}, "userErrors": []}
        elif root == "articleUpdate":
            a = s["articles"].get(v.get("id"))
            if a:
                a.update({k: val for k, val in (v.get("article") or {}).items() if k in ("title", "body")})
            d = {"article": {"id": v.get("id")} if a else None, "userErrors": [] if a else ue("not found")}
        elif root == "articleDelete":
            ok = s["articles"].pop(v.get("id"), None)
            d = {"deletedArticleId": v.get("id") if ok else None, "userErrors": [] if ok else ue("not found")}
        elif root == "urlRedirects":
            want = _qparse(v.get("q", "")).get("path")
            d = {"nodes": [dict(r) for _, r in sorted(s["redirects"].items()) if r["path"] == want]}
        elif root == "urlRedirectCreate":
            r = v.get("r") or {}
            if any(x["path"] == r.get("path") for x in s["redirects"].values()):
                d = {"urlRedirect": None, "userErrors": ue("path already redirected")}
            else:
                gid = f"{GID}/UrlRedirect/{_next(state)}"
                s["redirects"][gid] = {"id": gid, "path": r.get("path"), "target": r.get("target")}
                d = {"urlRedirect": dict(s["redirects"][gid]), "userErrors": []}
        elif root == "urlRedirectUpdate":
            r = s["redirects"].get(v.get("id"))
            if r:
                r.update({k: val for k, val in (v.get("r") or {}).items() if k in ("path", "target")})
            d = {"urlRedirect": {"id": v.get("id")} if r else None, "userErrors": [] if r else ue("not found")}
        elif root == "urlRedirectDelete":
            ok = s["redirects"].pop(v.get("id"), None)
            d = {"deletedUrlRedirectId": v.get("id") if ok else None, "userErrors": [] if ok else ue("not found")}
        else:
            return 200, {"errors": [{"message": f"mock: unsupported root field {root!r}"}]}
        return 200, {"data": {root: d}}
    return handler


# --------------------------------------------------------------------------- storefront
def _liquid(text: str, files: dict, ctx: dict) -> str:
    return liquid_mini.render(text, ctx, files)


def _storefront(state: dict):
    s = state["shop"]

    def handler(method, path, q, h, body):
        if method != "GET":
            return 405, "read-only storefront"
        themes = s["themes"]
        if q.get("preview_theme_id"):
            theme = themes.get(f"{GID}/OnlineStoreTheme/{q['preview_theme_id']}")
            if not theme:
                return 404, "no such preview theme"
        else:
            theme = next(t for t in themes.values() if t["role"] == "MAIN")
        files = theme["files"]
        path = urllib.parse.unquote(path)
        ctx = {"shop": {"name": s["name"], "url": f"https://{s.get('host', '')}"}, "content_for_header": "",
               "template": {"name": "index"}, "cart": {"currency": {"iso_code": "USD"}}}
        if path == "/robots.txt":
            tpl = files.get("templates/robots.txt.liquid")
            if tpl is None:
                return 200, s["robots_default"]
            ctx["robots"] = {"default_groups": s["robots_default"]}
            return 200, _liquid(tpl, files, ctx)
        redirect = next((r for r in s["redirects"].values() if r["path"] == path), None)
        if redirect:
            path = redirect["target"]
        parts = [x for x in path.split("/") if x]
        content = None
        if not parts:
            home = s.get("home") or {}
            ctx["page_title"] = home.get("title", s["name"])
            content = f"<h1>{home.get('h1', '')}</h1>{home.get('html', '')}"
        elif parts[0] == "products" and len(parts) == 2:
            p = next((p for p in s["products"].values() if p["handle"] == parts[1]), None)
            if p:
                vs = p.get("variants") or [{}]
                v0 = vs[0]
                url = f"/products/{p['handle']}"
                ctx.update({"template": {"name": "product"}, "page_title": p["seo"].get("title") or p["title"],
                            "product": {"title": p["title"], "handle": p["handle"], "url": url,
                                        "vendor": s["name"], "description": p["descriptionHtml"],
                                        "featured_image": (p["media"][0]["url"] if p["media"] else None),
                                        "selected_or_first_available_variant": {
                                            "sku": v0.get("sku"), "barcode": v0.get("barcode") or "",
                                            "price": round(float(v0.get("price") or 0) * 100),
                                            "available": True, "url": url}}})
                imgs = "".join(f'<img src="{m["url"]}" alt="{m["alt"] or ""}">' for m in p["media"])
                content = f"<h1>{p['title']}</h1>{p['descriptionHtml']}{imgs}"
                if p["seo"].get("description"):
                    ctx["content_for_header"] = f'<meta name="description" content="{p["seo"]["description"]}">'
        elif parts[0] == "pages" and len(parts) == 2:
            pg = next((x for x in s["pages"].values() if x["handle"] == parts[1]), None)
            if pg:
                ctx.update({"page_title": pg["title"], "template": {"name": "page"}})
                content = f"<h1>{pg['title']}</h1>{pg['body']}"
        elif parts[0] == "blogs" and len(parts) == 3:
            blog = next((b for b in s["blogs"].values() if b["handle"] == parts[1]), None)
            a = blog and next((a for a in s["articles"].values()
                               if a["blogId"] == blog["id"] and a["handle"] == parts[2]), None)
            if a:
                ctx.update({"page_title": a["title"], "template": {"name": "article"},
                            "article": {"title": a["title"], "url": path}})
                content = f"<h1>{a['title']}</h1>{a['body']}"
        if content is None:
            return 404, "<html><body>Not found</body></html>"
        ctx["content_for_layout"] = content
        return 200, _liquid(files.get("layout/theme.liquid", "{{ content_for_layout }}"), files, ctx)
    return handler


# --------------------------------------------------------------------------- REST mocks
def _merchant_google(state: dict):
    g = state["merchant"]["google"]

    def handler(method, path, q, h, body):
        path = urllib.parse.unquote(path)
        if not h.get("authorization"):
            return 401, {"error": "unauthenticated"}
        if method == "POST" and path.endswith("/productInputs:insert"):
            b = _json(body) or {}
            if h.get(FAULT):
                b = _mangle(b)
            name = f"{b.get('contentLanguage', 'en')}~{b.get('feedLabel', 'US')}~{b.get('offerId')}"
            attrs = b.get("productAttributes") or b.get("attributes") or {}
            g[name] = {"name": name, "offerId": b.get("offerId"), "contentLanguage": b.get("contentLanguage", "en"),
                       "feedLabel": b.get("feedLabel", "US"), "productAttributes": attrs}
            return 200, {**g[name], "product": name}
        m = re.search(r"/(products|productInputs)/([^/]+)$", path)
        if not m:
            return 404, {"error": "not found"}
        name = m.group(2)
        if method == "GET" and m.group(1) == "products":
            return (200, g[name]) if name in g else (404, {"error": {"code": 404}})
        if method == "DELETE" and m.group(1) == "productInputs":
            return (200, {}) if g.pop(name, None) else (404, {"error": {"code": 404}})
        return 405, {"error": "method"}
    return handler


def _merchant_msft(state: dict):
    ms = state["merchant"]["microsoft"]

    def handler(method, path, q, h, body):
        path = urllib.parse.unquote(path)
        if not h.get("authenticationtoken"):
            return 401, {"error": "unauthenticated"}
        if method == "POST" and path.endswith("/products"):
            b = _json(body) or {}
            if h.get(FAULT):
                b = _mangle(b)
            pid = f"Online:{b.get('contentLanguage', 'en')}:{b.get('targetCountry', 'US')}:{b.get('offerId')}"
            ms[pid] = {**b, "id": pid}
            return 200, ms[pid]
        m = re.search(r"/products/([^/]+)$", path)
        if not m:
            return 404, {"error": "not found"}
        pid = m.group(1)
        if method == "GET":
            return (200, ms[pid]) if pid in ms else (404, {"error": "not found"})
        if method == "DELETE":
            return (204, b"") if ms.pop(pid, None) else (404, {"error": "not found"})
        return 405, {"error": "method"}
    return handler


def _gsc(state: dict):
    sm = state["gsc"]["sitemaps"]

    def handler(method, path, q, h, body):
        if not h.get("authorization"):
            return 401, {"error": "unauthenticated"}
        m = re.match(r"/webmasters/v3/sites/([^/]+)/sitemaps/([^/]+)$", path)
        if not m:
            return 404, {"error": "not found"}
        site, feed = urllib.parse.unquote(m.group(1)), urllib.parse.unquote(m.group(2))
        key = f"{site}|{feed}"
        if method == "GET":
            return (200, sm[key]) if key in sm else (404, {"error": {"code": 404}})
        if method == "PUT":
            sm[key] = {"path": feed + (" [mock-fault]" if h.get(FAULT) else ""), "isPending": True}
            return 204, b""
        if method == "DELETE":
            return (204, b"") if sm.pop(key, None) else (404, {"error": {"code": 404}})
        return 405, {}
    return handler


def _inspect(state: dict):
    def handler(method, path, q, h, body):
        state["events"]["gsc_inspections"] += 1
        b = _json(body) or {}
        return 200, {"inspectionResult": {"inspectionResultLink": "https://search.google.com/mock",
                                          "indexStatusResult": {"verdict": "PASS", "coverageState":
                                                                "Submitted and indexed",
                                                                "url": b.get("inspectionUrl")}}}
    return handler


def _indexnow(state: dict):
    def handler(method, path, q, h, body):
        b = _json(body) or {}
        if method != "POST" or not b.get("key") or not b.get("urlList"):
            return 400, {"error": "bad request"}
        state["events"]["indexnow"].append({"host": b.get("host"), "urls": b["urlList"]})
        return (500 if h.get(FAULT) else 200), {}
    return handler


def _bing(state: dict):
    def handler(method, path, q, h, body):
        if not q.get("apikey"):
            return 401, {"ErrorCode": 3, "Message": "InvalidApiKey"}
        b = _json(body) or {}
        state["events"]["bing"].append({"site": b.get("siteUrl"), "urls": b.get("urlList")})
        return (500 if h.get(FAULT) else 200), {"d": None}
    return handler


# The property's built-in group, as the v1alpha list returns it (read-only; not part of the snapshot).
# Its fieldName values are the mock's assumption: live_check reports the real ones on go-live.
GA4_SYSTEM_GROUP = {
    "name": "properties/400000001/channelGroups/system-default", "displayName": "Default Channel Group",
    "systemDefined": True, "primary": True,
    "groupingRule": [{"displayName": "Organic Search", "expression": {"andGroup": {"filterExpressions": [
        {"orGroup": {"filterExpressions": [
            {"filter": {"fieldName": "eachScopeMedium", "stringFilter": {"matchType": "EXACT", "value": "organic"}}},
            {"filter": {"fieldName": "eachScopeSource",
                        "stringFilter": {"matchType": "FULL_REGEXP", "value": "google|bing"}}}]}}]}}}],
}


def _ga4_admin(state: dict):
    ga = state["ga4"]

    def handler(method, path, q, h, body):
        if not h.get("authorization"):
            return 401, {"error": "unauthenticated"}
        m = re.match(r"/v1(?:alpha|beta)/(properties/\d+)/(channelGroups|customDimensions)(?:/([^/:]+))?(:archive)?$",
                     path)
        if not m:
            return 404, {"error": "not found"}
        prop, coll, ident, archive = m.groups()
        store = ga[coll]
        if ident is None:
            if method == "GET":
                sysg = [GA4_SYSTEM_GROUP] if coll == "channelGroups" else []
                return 200, {coll: sysg + [v for _, v in sorted(store.items())]}
            if method == "POST":
                b = _json(body) or {}
                if h.get(FAULT):
                    b = _mangle(b)
                name = f"{prop}/{coll}/{_next(state)}"
                store[name] = {**b, "name": name}
                return 200, store[name]
            return 405, {}
        name = f"{prop}/{coll}/{ident}"
        if name not in store:
            return 404, {"error": {"code": 404}}
        if archive and method == "POST":
            store[name]["archived"] = True
            return 200, {}
        if method == "GET":
            return 200, store[name]
        if method == "DELETE" and coll == "channelGroups":
            del store[name]
            return 200, {}
        return 405, {}
    return handler


def _ga4_data(state: dict):
    def handler(method, path, q, h, body):
        if method != "POST" or not path.endswith(":runReport"):
            return 404, {}
        return 200, {"rows": [{"dimensionValues": [{"value": "chatgpt.com"}], "metricValues": [{"value": "12"}]},
                              {"dimensionValues": [{"value": "perplexity.ai"}], "metricValues": [{"value": "5"}]}],
                     "rowCount": 2}
    return handler


def _klaviyo(state: dict):
    flows = state["reviews"]["klaviyo_flows"]

    def handler(method, path, q, h, body):
        if not (h.get("authorization") or "").startswith("Klaviyo-API-Key"):
            return 401, {"errors": [{"detail": "unauthenticated"}]}
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}(\.pre)?", h.get("revision") or ""):
            return 400, {"errors": [{"detail": "revision header required"}]}
        m = re.match(r"/api/flows/([^/]+)/?$", path)
        if not m or m.group(1) not in flows:
            return 404, {"errors": [{"detail": "not found"}]}
        f = flows[m.group(1)]
        if method == "PATCH":
            st = ((_json(body) or {}).get("data") or {}).get("attributes", {}).get("status")
            f["status"] = "manual" if h.get(FAULT) else st
        elif method != "GET":
            return 405, {}
        return 200, {"data": {"type": "flow", "id": f["id"], "attributes": {"name": f["name"], "status": f["status"]}}}
    return handler


def _review_app_no_switch(method, path, q, h, body):
    """Judge.me / Okendo / Yotpo document no store-wide review-request switch: any call is a bug."""
    return 404, {"error": "mock: no review-request settings endpoint exists for this provider"}


def _gmail(state: dict):
    gm = state["gmail"]

    def handler(method, path, q, h, body):
        if not h.get("authorization"):
            return 401, {"error": "unauthenticated"}
        if method == "POST" and path.endswith("/messages/send"):
            b = _json(body) or {}
            raw = b.get("raw", "")
            msg = message_from_bytes(base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)))
            n = _next(state)
            tid = b.get("threadId") or ""
            if tid:  # Gmail's rule: threadId + RFC 2822 In-Reply-To/References + matching Subject
                prior = [o for o in state["events"]["outbox"] if o["threadId"] == tid]
                ids = {o.get("message_id") for o in prior}
                refs = set((msg["References"] or "").split()) | {msg["In-Reply-To"] or ""}
                base = lambda x: re.sub(r"^(?:\s*re:\s*)+", "", x or "", flags=re.I).strip()  # noqa: E731
                if not (prior and ids & refs and base(msg["Subject"]) == base(prior[0]["subject"])):
                    tid = ""
            tid = tid or f"t{n}"
            state["events"]["outbox"].append({"id": f"m{n}", "threadId": tid, "to": msg["To"],
                                              "subject": msg["Subject"], "message_id": msg["Message-ID"],
                                              "in_reply_to": msg["In-Reply-To"], "references": msg["References"],
                                              "list_unsubscribe": msg["List-Unsubscribe"],
                                              "body": msg.get_payload(decode=True).decode("utf-8", "replace")})
            if h.get(FAULT):
                return 500, {"error": "mock fault"}
            return 200, {"id": f"m{n}", "threadId": tid, "labelIds": ["SENT"]}
        if method == "GET" and path.endswith("/messages"):
            addr = (q.get("q", "").split("from:", 1) + [""])[1].strip().lower()
            msgs = gm["replies"].get(addr, [])
            return 200, {"messages": [{"id": f"r-{addr}-{i}", "threadId": "t"} for i in range(len(msgs))],
                         "resultSizeEstimate": len(msgs)}
        m = re.search(r"/messages/r-(.+)-(\d+)$", path)
        if method == "GET" and m:
            msgs = gm["replies"].get(m.group(1), [])
            i = int(m.group(2))
            return (200, {"id": f"r-{m.group(1)}-{i}", "snippet": msgs[i]}) if i < len(msgs) else (404, {})
        return 404, {"error": "not found"}
    return handler


# --------------------------------------------------------------------------- public API
def register(transport: MockTransport, fixture_dir: str | Path) -> dict:
    spec_path = Path(fixture_dir) / "spec.json"
    spec = json.loads(spec_path.read_text(encoding="utf-8")) if spec_path.exists() else {}
    state = _seed(spec)
    transport.exec_state = state  # type: ignore[attr-defined]
    transport.register(SHOP_HOST, _shopify(state))
    if spec.get("host"):
        transport.register(spec["host"], _storefront(state))
    transport.register("merchantapi.googleapis.com", _merchant_google(state))
    transport.register("content.api.ads.microsoft.com", _merchant_msft(state))
    transport.register("content.api.bingads.microsoft.com", _merchant_msft(state))  # older documented host
    transport.register("www.googleapis.com", _gsc(state))
    transport.register("searchconsole.googleapis.com", _inspect(state))
    transport.register("api.indexnow.org", _indexnow(state))
    transport.register("ssl.bing.com", _bing(state))
    transport.register("analyticsadmin.googleapis.com", _ga4_admin(state))
    transport.register("analyticsdata.googleapis.com", _ga4_data(state))
    transport.register("a.klaviyo.com", _klaviyo(state))
    for host in ("judge.me", "api.okendo.io", "api.yotpo.com"):
        transport.register(host, _review_app_no_switch)
    transport.register("gmail.googleapis.com", _gmail(state))
    return state


def state_snapshot(transport: MockTransport) -> bytes:
    state = getattr(transport, "exec_state")
    keep = {k: v for k, v in state.items() if k not in ("events", "_seq")}
    return json.dumps(keep, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def events(transport: MockTransport) -> dict:
    return copy.deepcopy(getattr(transport, "exec_state")["events"])


def add_reply(transport: MockTransport, address: str, snippet: str) -> None:
    getattr(transport, "exec_state")["gmail"]["replies"].setdefault(address.lower(), []).append(snippet)


def main(argv=None) -> int:
    import argparse
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("fixture", nargs="?", help="fixture dir: print the seeded mock state snapshot (JSON)")
    a = ap.parse_args(argv)
    if not a.fixture:
        ap.print_help()
        return 0
    t = MockTransport()
    register(t, a.fixture)
    print(json.dumps(json.loads(state_snapshot(t)), indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
