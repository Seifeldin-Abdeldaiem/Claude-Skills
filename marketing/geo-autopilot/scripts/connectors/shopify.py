#!/usr/bin/env python3
"""Shopify Admin GraphQL executor (+ minimal WooCommerce / BigCommerce product.update).

Actions (changeset ``connector: "shopify"``):
  theme.create_unpublished   duplicate the live theme as an UNPUBLISHED draft; later ops use target.theme="$draft"
  theme.put_file             {key, value} or {key, render_line, before="</head>"} on target.theme (default "$draft")
  product.update             {handle, title?, descriptionHtml?, seo:{title,description}?}
  product.metafields_set     {handle, metafields:[{namespace,key,type,value}]}
  product.image_alt          {handle, image_src, alt}
  page.upsert                {handle, title, body_html}
  article.upsert             {blog_handle, handle, title, body_html, author?}
  redirect.create            {path, target}
  theme.publish              {theme:"$draft"} - refused unless every earlier shopify op in the run verified

Every write: read the prior state, send the write (apply mode only), journal the exact
inverse (create -> delete, update -> update with prior values, absent file -> delete),
then ``verify_op`` reads the field back (``graphql_read``) or recrawls the storefront
(``recrawl``; draft-theme changes are fetched with ``?preview_theme_id=``).

Credentials / config (env only): SHOPIFY_ADMIN_TOKEN (secret), SHOPIFY_SHOP (the
``<shop>`` in ``<shop>.myshopify.com``), SHOPIFY_API_VERSION (default 2026-10, the latest
stable version as of 2026-12; each version is supported for 12 months, after which Shopify
silently serves the oldest supported one).

Theme write access: themeDuplicate / themeFilesUpsert / themeFilesDelete / themePublish /
themeDelete need the ``write_themes`` scope AND, for a public (App Store) app, Shopify's
theme-modification exemption (requested from Shopify). A custom app created per store in that
store's admin (Settings > Apps > Develop apps) is the supported route here and needs no exemption.
WooCommerce: WOO_SITE_URL, WOO_CONSUMER_KEY, WOO_CONSUMER_SECRET.
BigCommerce: BC_STORE_HASH, BC_ACCESS_TOKEN.

LIVE-VERIFY (check against the Admin API reference for your API version before the
first live run; the offline mock accepts exactly these shapes):
  * ``themeDuplicate(id:, name:) { newTheme { id name role } }`` - availability per API version
    (fallback: ``themeCreate(source:, role: UNPUBLISHED)`` needs a theme zip URL).
  * ``theme(id:) { files(filenames:, first:) { nodes { filename body { ... on
    OnlineStoreThemeFileBodyText { content } } } } }`` and ``themeFilesUpsert`` /
    ``themeFilesDelete`` input shape ``{filename, body:{type: TEXT, value}}``; theme-file
    writes need the ``write_themes`` scope plus Shopify's theme-files exemption.
  * ``themePublish(id:)`` / ``themeDelete(id:)`` payload fields (``theme``, ``deletedThemeId``).
  * ``productUpdate(product: ProductUpdateInput)`` (2024-10+; older versions use ``input:``).
  * ``metafieldsDelete(metafields: [{ownerId, namespace, key}])`` (2024-07+).
  * ``fileUpdate(files: [{id, alt}])`` on the product's MediaImage ids; matching
    ``image_src`` against ``MediaImage.image.url`` ignores query strings only.
  * ``pages(query: "handle:..")``, ``pageCreate(page:)``, ``pageUpdate(id:, page:)``, ``pageDelete``.
  * ``blogs(query: "handle:..")``, ``articles(query: "handle:..") { nodes { blog { id } } }``,
    ``articleCreate(article: {blogId, author:{name}})``, ``articleUpdate``, ``articleDelete``.
  * ``urlRedirects(query: "path:..")``, ``urlRedirectCreate/Update/Delete``.
  * Storefront ``?preview_theme_id=<numeric id>`` serves the draft theme for recrawl verify.
  * WooCommerce ``/wp-json/wc/v3/products?slug=`` and WP ``/wp-json/wp/v2/pages``; BigCommerce
    ``/v3/catalog/products/{id}`` field names (``page_title``, ``meta_description``).
"""
from __future__ import annotations

import base64
import json
import sys
import urllib.parse
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    __package__ = "connectors"

from .exec_base import ExecConnector, OpError, Refused, recrawl_check  # noqa: E402

DEFAULT_API_VERSION = "2026-10"
DRAFT = "$draft"

Q_THEMES = "query GeoThemes { themes(first: 50) { nodes { id name role } } }"
Q_THEME_FILES = ("query GeoThemeFiles($id: ID!, $names: [String!]) { theme(id: $id) { id name role "
                 "files(filenames: $names, first: 50) { nodes { filename body { ... on "
                 "OnlineStoreThemeFileBodyText { content } } } } } }")
M_THEME_DUP = ("mutation GeoThemeDuplicate($id: ID!, $name: String) { themeDuplicate(id: $id, name: $name) "
               "{ newTheme { id name role } userErrors { field message } } }")
M_FILES_UPSERT = ("mutation GeoFilesUpsert($themeId: ID!, $files: [OnlineStoreThemeFilesUpsertFileInput!]!) "
                  "{ themeFilesUpsert(themeId: $themeId, files: $files) { upsertedThemeFiles { filename } "
                  "userErrors { field message } } }")
M_FILES_DELETE = ("mutation GeoFilesDelete($themeId: ID!, $files: [String!]!) { themeFilesDelete(themeId: "
                  "$themeId, files: $files) { deletedThemeFiles { filename } userErrors { field message } } }")
M_THEME_PUBLISH = ("mutation GeoThemePublish($id: ID!) { themePublish(id: $id) { theme { id role } "
                   "userErrors { field message } } }")
M_THEME_DELETE = ("mutation GeoThemeDelete($id: ID!) { themeDelete(id: $id) { deletedThemeId "
                  "userErrors { field message } } }")
Q_PRODUCT = ("query GeoProduct($q: String!) { products(first: 1, query: $q) { nodes { id handle title "
             "descriptionHtml seo { title description } metafields(first: 100) { nodes { namespace key type "
             "value } } media(first: 50) { nodes { id alt ... on MediaImage { image { url } } } } } } }")
M_PRODUCT_UPDATE = ("mutation GeoProductUpdate($product: ProductUpdateInput!) { productUpdate(product: $product) "
                    "{ product { id } userErrors { field message } } }")
M_METAFIELDS_SET = ("mutation GeoMetafieldsSet($metafields: [MetafieldsSetInput!]!) { metafieldsSet(metafields: "
                    "$metafields) { metafields { namespace key } userErrors { field message } } }")
M_METAFIELDS_DELETE = ("mutation GeoMetafieldsDelete($metafields: [MetafieldIdentifierInput!]!) { "
                       "metafieldsDelete(metafields: $metafields) { deletedMetafields { namespace key } "
                       "userErrors { field message } } }")
M_FILE_UPDATE = ("mutation GeoFileUpdate($files: [FileUpdateInput!]!) { fileUpdate(files: $files) { files "
                 "{ id alt } userErrors { field message } } }")
Q_PAGES = "query GeoPages($q: String!) { pages(first: 1, query: $q) { nodes { id handle title body } } }"
M_PAGE_CREATE = ("mutation GeoPageCreate($page: PageCreateInput!) { pageCreate(page: $page) { page { id } "
                 "userErrors { field message } } }")
M_PAGE_UPDATE = ("mutation GeoPageUpdate($id: ID!, $page: PageUpdateInput!) { pageUpdate(id: $id, page: $page) "
                 "{ page { id } userErrors { field message } } }")
M_PAGE_DELETE = ("mutation GeoPageDelete($id: ID!) { pageDelete(id: $id) { deletedPageId "
                 "userErrors { field message } } }")
Q_BLOGS = "query GeoBlogs($q: String!) { blogs(first: 1, query: $q) { nodes { id handle title } } }"
Q_ARTICLES = ("query GeoArticles($q: String!) { articles(first: 10, query: $q) { nodes { id handle title body "
              "blog { id } } } }")
M_ARTICLE_CREATE = ("mutation GeoArticleCreate($article: ArticleCreateInput!) { articleCreate(article: $article) "
                    "{ article { id } userErrors { field message } } }")
M_ARTICLE_UPDATE = ("mutation GeoArticleUpdate($id: ID!, $article: ArticleUpdateInput!) { articleUpdate(id: $id, "
                    "article: $article) { article { id } userErrors { field message } } }")
M_ARTICLE_DELETE = ("mutation GeoArticleDelete($id: ID!) { articleDelete(id: $id) { deletedArticleId "
                    "userErrors { field message } } }")
Q_REDIRECTS = ("query GeoRedirects($q: String!) { urlRedirects(first: 5, query: $q) { nodes { id path target } } }")
M_REDIRECT_CREATE = ("mutation GeoRedirectCreate($r: UrlRedirectInput!) { urlRedirectCreate(urlRedirect: $r) "
                     "{ urlRedirect { id path target } userErrors { field message } } }")
M_REDIRECT_UPDATE = ("mutation GeoRedirectUpdate($id: ID!, $r: UrlRedirectInput!) { urlRedirectUpdate(id: $id, "
                     "urlRedirect: $r) { urlRedirect { id } userErrors { field message } } }")
M_REDIRECT_DELETE = ("mutation GeoRedirectDelete($id: ID!) { urlRedirectDelete(id: $id) { deletedUrlRedirectId "
                     "userErrors { field message } } }")


def _num(gid: str) -> str:
    return str(gid).rsplit("/", 1)[-1]


def _q(v: str) -> str:
    return '"' + str(v).replace('"', '\\"') + '"'


class ShopifyConnector(ExecConnector):
    name = "shopify"
    rate_per_sec = 2.0
    actions = ("theme.create_unpublished", "theme.put_file", "product.update", "product.metafields_set",
               "product.image_alt", "page.upsert", "article.upsert", "redirect.create", "theme.publish")

    def __init__(self, *a, api_version: str | None = None, **kw):
        super().__init__(*a, **kw)
        import os
        self.api_version = api_version or os.environ.get("SHOPIFY_API_VERSION", "").strip() or DEFAULT_API_VERSION
        self.history: list[dict] = []   # [{op_id, action, verified}]

    # -- plumbing -----------------------------------------------------------
    @property
    def endpoint(self) -> str:
        shop = self.setting("SHOPIFY_SHOP", mock="geo-mock")
        shop = shop.replace("https://", "").split(".myshopify.com")[0].strip("/")
        return f"https://{shop}.myshopify.com/admin/api/{self.api_version}/graphql.json"

    def auth_headers(self) -> dict:
        return {"X-Shopify-Access-Token": self.secret("SHOPIFY_ADMIN_TOKEN")}

    def gql(self, query: str, variables: dict | None = None, *, write: bool = False, op: str = "",
            headers: dict | None = None) -> dict | None:
        body = {"query": query, "variables": variables or {}}
        res = self.req("POST", self.endpoint, body, mutating=write, op=op, headers=headers, ok=(200,))
        if res is None:
            return None
        errs = self._graphql_errors(res)
        if errs:
            raise OpError(f"shopify {op}: {json.dumps(errs)[:300]}")
        return res.json().get("data") or {}

    def mutate(self, op: dict, query: str, variables: dict, undo_query: str | None = None,
               undo_vars: dict | None = None, before=None, note: str = "") -> dict | None:
        data = self.gql(query, variables, write=True, op=op.get("action", ""), headers=self.fault_headers(op))
        if data is not None and undo_query:
            self.undo(op["op_id"], "POST", self.endpoint, {"query": undo_query, "variables": undo_vars or {}},
                      before=before, note=note)
        return data

    def theme_id(self, ref: str | None) -> str:
        ref = ref or DRAFT
        if ref == DRAFT:
            tid = self.ctx.get("draft_theme")
            if not tid:
                if self.mode == "dry-run":
                    return DRAFT
                raise OpError("target.theme is $draft but no theme.create_unpublished op ran first")
            return tid
        if ref in ("live", "main"):
            return self.main_theme()["id"]
        return ref

    def main_theme(self) -> dict:
        nodes = (self.gql(Q_THEMES, op="read:themes") or {}).get("themes", {}).get("nodes", [])
        main = [t for t in nodes if t.get("role") == "MAIN"]
        if not main:
            raise OpError("no published (MAIN) theme found")
        return main[0]

    def read_file(self, theme: str, key: str) -> str | None:
        th = (self.gql(Q_THEME_FILES, {"id": theme, "names": [key]}, op="read:theme_file") or {}).get("theme")
        if not th:
            raise OpError(f"theme {theme} not found")
        for n in (th.get("files") or {}).get("nodes", []):
            if n.get("filename") == key:
                return (n.get("body") or {}).get("content")
        return None

    def product(self, handle: str) -> dict:
        nodes = (self.gql(Q_PRODUCT, {"q": f"handle:{_q(handle)}"}, op="read:product") or {}) \
            .get("products", {}).get("nodes", [])
        nodes = [n for n in nodes if n.get("handle") == handle]
        if not nodes:
            raise OpError(f"product {handle!r} not found")
        return nodes[0]

    def page(self, handle: str) -> dict | None:
        nodes = (self.gql(Q_PAGES, {"q": f"handle:{_q(handle)}"}, op="read:page") or {}) \
            .get("pages", {}).get("nodes", [])
        nodes = [n for n in nodes if n.get("handle") == handle]
        return nodes[0] if nodes else None

    def blog(self, handle: str) -> dict:
        nodes = (self.gql(Q_BLOGS, {"q": f"handle:{_q(handle)}"}, op="read:blog") or {}) \
            .get("blogs", {}).get("nodes", [])
        nodes = [n for n in nodes if n.get("handle") == handle]
        if not nodes:
            raise OpError(f"blog {handle!r} not found")
        return nodes[0]

    def article(self, blog_id: str, handle: str) -> dict | None:
        nodes = (self.gql(Q_ARTICLES, {"q": f"handle:{_q(handle)}"}, op="read:article") or {}) \
            .get("articles", {}).get("nodes", [])
        nodes = [n for n in nodes if n.get("handle") == handle and (n.get("blog") or {}).get("id") == blog_id]
        return nodes[0] if nodes else None

    def redirect(self, path: str) -> dict | None:
        nodes = (self.gql(Q_REDIRECTS, {"q": f"path:{_q(path)}"}, op="read:redirect") or {}) \
            .get("urlRedirects", {}).get("nodes", [])
        nodes = [n for n in nodes if n.get("path") == path]
        return nodes[0] if nodes else None

    def mark(self, op_id: str, action: str, verified: bool) -> None:
        self.history.append({"op_id": op_id, "action": action, "verified": verified})

    @property
    def dry(self) -> bool:
        return self.mode == "dry-run"

    # -- actions --------------------------------------------------------------
    def _do_theme_create_unpublished(self, op):
        p = op.get("payload") or {}
        name = p.get("name") or f"GEO draft {op.get('task_id') or op['op_id']}"
        if self.dry:
            self.gql(M_THEME_DUP, {"id": "<live theme id>", "name": name}, write=True, op=op["action"])
            return {"theme": DRAFT, "before": {"main_theme": "(read at apply time)"}}
        main = self.main_theme()
        data = self.gql(M_THEME_DUP, {"id": main["id"], "name": name}, write=True, op=op["action"],
                        headers=self.fault_headers(op))
        new = data["themeDuplicate"]["newTheme"]
        self.undo(op["op_id"], "POST", self.endpoint, {"query": M_THEME_DELETE, "variables": {"id": new["id"]}},
                  before={"main_theme": main["id"]}, note="delete the draft theme")
        self.ctx["draft_theme"] = new["id"]
        return {"theme": new["id"], "copied_from": main["id"], "http_status": 200}

    def _new_file_content(self, theme: str, p: dict, prior: str | None) -> str:
        if "value" in p:
            return p["value"]
        line = p.get("render_line")
        if not line:
            raise OpError("theme.put_file needs payload.value or payload.render_line")
        base = prior or ""
        if line in base:
            return base
        marker = p.get("before", "</head>")
        if marker in base:
            return base.replace(marker, f"{line}\n{marker}", 1)
        return base + ("\n" if base and not base.endswith("\n") else "") + line + "\n"

    def _do_theme_put_file(self, op):
        p, t = op.get("payload") or {}, op.get("target") or {}
        key = p.get("key")
        if not key:
            raise OpError("theme.put_file needs payload.key")
        theme = self.theme_id(t.get("theme"))
        if self.dry:
            val = p.get("value", f"(insert {p.get('render_line')!r} before {p.get('before', '</head>')!r})")
            self.gql(M_FILES_UPSERT, {"themeId": theme, "files": [{"filename": key, "body": {"type": "TEXT",
                                                                                          "value": val}}]},
                     write=True, op=op["action"])
            return {"theme": theme, "key": key}
        prior = self.read_file(theme, key)
        value = self._new_file_content(theme, p, prior)
        if prior is None:
            uq, uv = M_FILES_DELETE, {"themeId": theme, "files": [key]}
        else:
            uq, uv = M_FILES_UPSERT, {"themeId": theme, "files": [{"filename": key, "body": {"type": "TEXT",
                                                                                         "value": prior}}]}
        self.mutate(op, M_FILES_UPSERT, {"themeId": theme, "files": [{"filename": key, "body": {"type": "TEXT",
                                                                                              "value": value}}]},
                    uq, uv, before={"existed": prior is not None, "length": len(prior or "")})
        self.ctx.setdefault("expected_files", {})[op["op_id"]] = value
        return {"theme": theme, "key": key, "created": prior is None, "http_status": 200}

    def _do_product_update(self, op):
        p = op.get("payload") or {}
        handle = p.get("handle") or (op.get("target") or {}).get("handle")
        fields = {k: p[k] for k in ("title", "descriptionHtml", "seo") if k in p}
        if not fields:
            raise OpError("product.update needs title, descriptionHtml or seo")
        if self.dry:
            self.gql(M_PRODUCT_UPDATE, {"product": {"id": f"<{handle}>", **fields}}, write=True, op=op["action"])
            return {"handle": handle}
        prod = self.product(handle)
        prior = {"id": prod["id"]}
        for k in fields:
            prior[k] = prod.get(k) if k != "seo" else {"title": (prod.get("seo") or {}).get("title"),
                                                         "description": (prod.get("seo") or {}).get("description")}
        self.mutate(op, M_PRODUCT_UPDATE, {"product": {"id": prod["id"], **fields}}, M_PRODUCT_UPDATE,
                    {"product": prior}, before=prior)
        return {"handle": handle, "product_id": prod["id"], "http_status": 200}

    def _do_product_metafields_set(self, op):
        p = op.get("payload") or {}
        handle, mfs = p.get("handle"), p.get("metafields") or []
        if not mfs:
            raise OpError("product.metafields_set needs metafields")
        if self.dry:
            self.gql(M_METAFIELDS_SET, {"metafields": [{"ownerId": f"<{handle}>", **m} for m in mfs]}, write=True,
                     op=op["action"])
            return {"handle": handle}
        prod = self.product(handle)
        have = {(m["namespace"], m["key"]): m for m in (prod.get("metafields") or {}).get("nodes", [])}
        restore, delete = [], []
        for m in mfs:
            old = have.get((m["namespace"], m["key"]))
            if old:
                restore.append({"ownerId": prod["id"], "namespace": old["namespace"], "key": old["key"],
                                "type": old["type"], "value": old["value"]})
            else:
                delete.append({"ownerId": prod["id"], "namespace": m["namespace"], "key": m["key"]})
        self.mutate(op, M_METAFIELDS_SET, {"metafields": [{"ownerId": prod["id"], **m} for m in mfs]})
        # two undo entries (replayed newest-first): restore old values, delete new keys
        if delete:
            self.undo(op["op_id"], "POST", self.endpoint, {"query": M_METAFIELDS_DELETE,
                                                           "variables": {"metafields": delete}}, before=None)
        if restore:
            self.undo(op["op_id"], "POST", self.endpoint, {"query": M_METAFIELDS_SET,
                                                           "variables": {"metafields": restore}}, before=restore)
        return {"handle": handle, "product_id": prod["id"], "http_status": 200}

    def _do_product_image_alt(self, op):
        p = op.get("payload") or {}
        handle, src, alt = p.get("handle"), p.get("image_src", ""), p.get("alt", "")
        if self.dry:
            self.gql(M_FILE_UPDATE, {"files": [{"id": f"<media for {src}>", "alt": alt}]}, write=True,
                     op=op["action"])
            return {"handle": handle}
        prod = self.product(handle)
        want = src.split("?")[0]
        media = [m for m in (prod.get("media") or {}).get("nodes", [])
                 if ((m.get("image") or {}).get("url") or "").split("?")[0] == want]
        if not media:
            raise OpError(f"image {src} not found on product {handle}")
        m = media[0]
        self.mutate(op, M_FILE_UPDATE, {"files": [{"id": m["id"], "alt": alt}]}, M_FILE_UPDATE,
                    {"files": [{"id": m["id"], "alt": m.get("alt")}]}, before={"alt": m.get("alt")})
        return {"handle": handle, "media_id": m["id"], "http_status": 200}

    def _do_page_upsert(self, op):
        p = op.get("payload") or {}
        handle = p.get("handle")
        page_in = {"title": p.get("title"), "handle": handle, "body": p.get("body_html", "")}
        if self.dry:
            self.gql(M_PAGE_CREATE, {"page": {**page_in, "isPublished": True}}, write=True, op=op["action"])
            return {"handle": handle}
        cur = self.page(handle)
        if cur:
            prior = {"title": cur.get("title"), "body": cur.get("body")}
            self.mutate(op, M_PAGE_UPDATE, {"id": cur["id"], "page": {"title": page_in["title"],
                                                                      "body": page_in["body"]}},
                        M_PAGE_UPDATE, {"id": cur["id"], "page": prior}, before=prior)
            return {"handle": handle, "page_id": cur["id"], "created": False, "http_status": 200}
        data = self.gql(M_PAGE_CREATE, {"page": {**page_in, "isPublished": True}}, write=True, op=op["action"],
                        headers=self.fault_headers(op))
        pid = data["pageCreate"]["page"]["id"]
        self.undo(op["op_id"], "POST", self.endpoint, {"query": M_PAGE_DELETE, "variables": {"id": pid}},
                  before=None, note="delete the created page")
        return {"handle": handle, "page_id": pid, "created": True, "http_status": 200}

    def _do_article_upsert(self, op):
        p = op.get("payload") or {}
        handle = p.get("handle")
        art = {"title": p.get("title"), "handle": handle, "body": p.get("body_html", "")}
        if self.dry:
            self.gql(M_ARTICLE_CREATE, {"article": {"blogId": f"<{p.get('blog_handle')}>", **art}}, write=True,
                     op=op["action"])
            return {"handle": handle}
        blog = self.blog(p.get("blog_handle", "news"))
        cur = self.article(blog["id"], handle)
        if cur:
            prior = {"title": cur.get("title"), "body": cur.get("body")}
            self.mutate(op, M_ARTICLE_UPDATE, {"id": cur["id"], "article": {"title": art["title"],
                                                                            "body": art["body"]}},
                        M_ARTICLE_UPDATE, {"id": cur["id"], "article": prior}, before=prior)
            return {"handle": handle, "article_id": cur["id"], "created": False, "http_status": 200}
        data = self.gql(M_ARTICLE_CREATE, {"article": {"blogId": blog["id"], **art, "isPublished": True,
                                                       "author": {"name": p.get("author") or "Store team"}}},
                        write=True, op=op["action"], headers=self.fault_headers(op))
        aid = data["articleCreate"]["article"]["id"]
        self.undo(op["op_id"], "POST", self.endpoint, {"query": M_ARTICLE_DELETE, "variables": {"id": aid}},
                  note="delete the created article")
        return {"handle": handle, "article_id": aid, "created": True, "http_status": 200}

    def _do_redirect_create(self, op):
        p = op.get("payload") or {}
        r = {"path": p.get("path"), "target": p.get("target")}
        if self.dry:
            self.gql(M_REDIRECT_CREATE, {"r": r}, write=True, op=op["action"])
            return {"path": r["path"]}
        cur = self.redirect(r["path"])
        if cur:
            if cur.get("target") == r["target"]:
                return {"path": r["path"], "redirect_id": cur["id"], "status": "noop", "http_status": 200}
            self.mutate(op, M_REDIRECT_UPDATE, {"id": cur["id"], "r": r}, M_REDIRECT_UPDATE,
                        {"id": cur["id"], "r": {"path": cur["path"], "target": cur["target"]}}, before=cur)
            return {"path": r["path"], "redirect_id": cur["id"], "created": False, "http_status": 200}
        data = self.gql(M_REDIRECT_CREATE, {"r": r}, write=True, op=op["action"], headers=self.fault_headers(op))
        rid = data["urlRedirectCreate"]["urlRedirect"]["id"]
        self.undo(op["op_id"], "POST", self.endpoint, {"query": M_REDIRECT_DELETE, "variables": {"id": rid}},
                  note="delete the created redirect")
        return {"path": r["path"], "redirect_id": rid, "created": True, "http_status": 200}

    def _do_theme_publish(self, op):
        bad = [h for h in self.history if not h["verified"]] + \
              [{"op_id": o} for o in self.ctx.get("shopify_failed", [])]
        if bad:
            raise Refused(f"theme.publish refused: earlier shopify op(s) did not verify: "
                          f"{sorted({b['op_id'] for b in bad})}")
        theme = self.theme_id((op.get("target") or {}).get("theme") or (op.get("payload") or {}).get("theme"))
        if self.dry:
            self.gql(M_THEME_PUBLISH, {"id": theme}, write=True, op=op["action"])
            return {"theme": theme}
        main = self.main_theme()
        self.mutate(op, M_THEME_PUBLISH, {"id": theme}, M_THEME_PUBLISH, {"id": main["id"]},
                    before={"main_theme": main["id"]}, note="re-publish the previous live theme")
        return {"theme": theme, "previous_main": main["id"], "http_status": 200}

    def apply_op(self, op):
        try:
            return super().apply_op(op)
        except Exception:
            self.ctx.setdefault("shopify_failed", []).append(op.get("op_id"))
            raise

    # -- verify ---------------------------------------------------------------
    def storefront(self, path_or_url: str, theme: str | None = None) -> str:
        base = (self.ctx.get("store_url") or "").rstrip("/")
        url = path_or_url if path_or_url.startswith("http") else f"{base}{path_or_url}"
        if theme and theme != DRAFT and self.ctx.get("draft_theme") == theme:
            url += ("&" if "?" in url else "?") + "preview_theme_id=" + _num(theme)
        return url

    def verify_custom(self, op, vtype, last):
        action, p, v = op["action"], op.get("payload") or {}, op.get("verify") or {}
        if vtype == "recrawl":
            url = v.get("url") or self._default_url(op, last)
            if not url:
                return False, "recrawl verify needs verify.url"
            theme = last.get("theme") if action == "theme.put_file" else None
            return recrawl_check(self, self.storefront(url, theme), v)
        if vtype != "graphql_read":
            return False, f"unknown verify type {vtype}"
        if action == "theme.create_unpublished":
            ids = {t["id"]: t["role"] for t in (self.gql(Q_THEMES, op="verify") or {})["themes"]["nodes"]}
            return ids.get(last.get("theme")) == "UNPUBLISHED", f"draft role {ids.get(last.get('theme'))}"
        if action == "theme.put_file":
            got = self.read_file(last["theme"], p["key"])
            want = self.ctx.get("expected_files", {}).get(op["op_id"])
            return got == want, f"{p['key']} read back {'matches' if got == want else 'differs'}"
        if action == "product.update":
            prod = self.product(last["handle"])
            bad = [k for k in ("title", "descriptionHtml") if k in p and prod.get(k) != p[k]]
            if "seo" in p:
                bad += [f"seo.{k}" for k, val in p["seo"].items() if (prod.get("seo") or {}).get(k) != val]
            return not bad, f"mismatch {bad}" if bad else "fields read back"
        if action == "product.metafields_set":
            have = {(m["namespace"], m["key"]): m["value"]
                    for m in (self.product(p["handle"]).get("metafields") or {}).get("nodes", [])}
            bad = [m["key"] for m in p["metafields"] if have.get((m["namespace"], m["key"])) != m["value"]]
            return not bad, f"mismatch {bad}" if bad else "metafields read back"
        if action == "product.image_alt":
            media = {m["id"]: m.get("alt") for m in (self.product(p["handle"]).get("media") or {}).get("nodes", [])}
            got = media.get(last.get("media_id"))
            return got == p.get("alt"), f"alt read back {got!r}"
        if action == "page.upsert":
            pg = self.page(p["handle"]) or {}
            ok = pg.get("title") == p.get("title") and pg.get("body") == p.get("body_html", "")
            return ok, "page read back" if ok else "page differs"
        if action == "article.upsert":
            a = self.article(self.blog(p.get("blog_handle", "news"))["id"], p["handle"]) or {}
            ok = a.get("title") == p.get("title") and a.get("body") == p.get("body_html", "")
            return ok, "article read back" if ok else "article differs"
        if action == "redirect.create":
            r = self.redirect(p["path"]) or {}
            return r.get("target") == p.get("target"), f"redirect -> {r.get('target')}"
        if action == "theme.publish":
            return self.main_theme()["id"] == last.get("theme"), "draft is now MAIN"
        return False, f"no graphql_read for {action}"

    def _default_url(self, op, last):
        p = op.get("payload") or {}
        if op["action"] in ("product.update", "product.metafields_set", "product.image_alt"):
            return f"/products/{p.get('handle')}"
        if op["action"] == "page.upsert":
            return f"/pages/{p.get('handle')}"
        if op["action"] == "article.upsert":
            return f"/blogs/{p.get('blog_handle', 'news')}/{p.get('handle')}"
        if op["action"] == "redirect.create":
            return p.get("path")
        if op["action"] == "theme.put_file" and p.get("key") == "templates/robots.txt.liquid":
            return "/robots.txt"
        return "/" if op["action"] in ("theme.put_file", "theme.publish") else None


# --------------------------------------------------------------------------- WooCommerce / BigCommerce
class WooCommerceConnector(ExecConnector):
    """product.update (WooCommerce REST v3) and page.upsert (WP REST v2)."""
    name = "woocommerce"
    actions = ("product.update", "page.upsert")

    @property
    def site(self) -> str:
        return self.setting("WOO_SITE_URL").rstrip("/")

    def auth_headers(self):
        raw = f"{self.secret('WOO_CONSUMER_KEY')}:{self.secret('WOO_CONSUMER_SECRET')}".encode()
        return {"Authorization": "Basic " + base64.b64encode(raw).decode()}

    def _do_product_update(self, op):
        p = op.get("payload") or {}
        body = {k2: p[k1] for k1, k2 in (("title", "name"), ("descriptionHtml", "description")) if k1 in p}
        if self.dry:
            self.req("PUT", f"{self.site}/wp-json/wc/v3/products/<{p.get('handle')}>", body, op=op["action"])
            return {"handle": p.get("handle")}
        res = self.read("GET", f"{self.site}/wp-json/wc/v3/products?slug={urllib.parse.quote(p.get('handle', ''))}")
        items = res.json() if res.status == 200 else []
        if not items:
            raise OpError(f"woocommerce product {p.get('handle')!r} not found")
        cur = items[0]
        url = f"{self.site}/wp-json/wc/v3/products/{cur['id']}"
        prior = {k: cur.get(k) for k in body}
        w = self.req("PUT", url, body, op=op["action"], headers=self.fault_headers(op))
        self.undo(op["op_id"], "PUT", url, prior, before=prior)
        return {"handle": p.get("handle"), "product_id": cur["id"], "http_status": w.status}

    def _do_page_upsert(self, op):
        p = op.get("payload") or {}
        body = {"title": p.get("title"), "slug": p.get("handle"), "content": p.get("body_html", ""),
                "status": "publish"}
        if self.dry:
            self.req("POST", f"{self.site}/wp-json/wp/v2/pages", body, op=op["action"])
            return {"handle": p.get("handle")}
        res = self.read("GET", f"{self.site}/wp-json/wp/v2/pages?slug={urllib.parse.quote(p.get('handle', ''))}"
                               "&context=edit")
        items = res.json() if res.status == 200 else []
        if items:
            cur = items[0]
            url = f"{self.site}/wp-json/wp/v2/pages/{cur['id']}"
            prior = {"title": (cur.get("title") or {}).get("raw"), "content": (cur.get("content") or {}).get("raw")}
            w = self.req("POST", url, body, op=op["action"])
            self.undo(op["op_id"], "POST", url, prior, before=prior)
            return {"handle": p.get("handle"), "page_id": cur["id"], "http_status": w.status}
        w = self.req("POST", f"{self.site}/wp-json/wp/v2/pages", body, op=op["action"])
        pid = w.json()["id"]
        self.undo(op["op_id"], "DELETE", f"{self.site}/wp-json/wp/v2/pages/{pid}?force=true",
                  note="delete the created page")
        return {"handle": p.get("handle"), "page_id": pid, "created": True, "http_status": w.status}


class BigCommerceConnector(ExecConnector):
    """product.update via the BigCommerce catalog API (target.id or payload.product_id required)."""
    name = "bigcommerce"
    actions = ("product.update",)

    def auth_headers(self):
        return {"X-Auth-Token": self.secret("BC_ACCESS_TOKEN"), "Accept": "application/json"}

    def _do_product_update(self, op):
        p, t = op.get("payload") or {}, op.get("target") or {}
        pid = t.get("id") or p.get("product_id")
        if not pid:
            raise OpError("bigcommerce product.update needs target.id (catalog product id)")
        url = f"https://api.bigcommerce.com/stores/{self.setting('BC_STORE_HASH')}/v3/catalog/products/{pid}"
        body = {}
        if "title" in p:
            body["name"] = p["title"]
        if "descriptionHtml" in p:
            body["description"] = p["descriptionHtml"]
        if "seo" in p:
            body.update({"page_title": p["seo"].get("title"), "meta_description": p["seo"].get("description")})
        if self.dry:
            self.req("PUT", url, body, op=op["action"])
            return {"product_id": pid}
        cur = self.read("GET", url).json().get("data") or {}
        prior = {k: cur.get(k) for k in body}
        w = self.req("PUT", url, body, op=op["action"], headers=self.fault_headers(op))
        self.undo(op["op_id"], "PUT", url, prior, before=prior)
        return {"product_id": pid, "http_status": w.status}


def main(argv=None) -> int:
    import argparse
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--list-actions", action="store_true", help="print supported actions as JSON")
    a = ap.parse_args(argv)
    print(json.dumps({"shopify": ShopifyConnector.actions, "woocommerce": WooCommerceConnector.actions,
                      "bigcommerce": BigCommerceConnector.actions}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
