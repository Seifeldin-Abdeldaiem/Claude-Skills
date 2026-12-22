#!/usr/bin/env python3
"""Search engine submission executors: Google Search Console, IndexNow, Bing Webmaster.

Connectors / actions:
  gsc       sitemap.submit {site, feedpath}  PUT webmasters/v3/sites/{site}/sitemaps/{feedpath}
            url.inspect    {site, url}       URL Inspection API (read-only, never journalled)
  indexnow  ping           {urls, host?, key_location?}  POST api.indexnow.org/indexnow - IRREVERSIBLE
  bing      url.submit     {site, urls}      Bing Webmaster SubmitUrlBatch - IRREVERSIBLE (uses quota)

A sitemap that was not registered before is deleted again on rollback; a resubmission of an
existing sitemap has nothing to undo. Pings and URL submissions cannot be taken back; they are
journalled as irreversible and reported as such.

Env: GOOGLE_OAUTH_TOKEN (secret, scope webmasters), INDEXNOW_KEY (the key you host at
https://<host>/<key>.txt), BING_WEBMASTER_KEY (secret).

LIVE-VERIFY:
  * ``www.googleapis.com/webmasters/v3/sites/{siteUrl}/sitemaps/{feedpath}`` PUT/GET/DELETE with
    both path segments fully URL-encoded (``sc-domain:`` properties included).
  * ``searchconsole.googleapis.com/v1/urlInspection/index:inspect`` body {inspectionUrl, siteUrl}.
  * Bing ``ssl.bing.com/webmaster/api.svc/json/SubmitUrlBatch?apikey=`` body {siteUrl, urlList}.
"""
from __future__ import annotations

import json
import sys
import urllib.parse
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    __package__ = "connectors"

from .exec_base import ExecConnector, OpError  # noqa: E402

GSC = "https://www.googleapis.com/webmasters/v3"
INSPECT = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect"
INDEXNOW = "https://api.indexnow.org/indexnow"
BING = "https://ssl.bing.com/webmaster/api.svc/json"


def _enc(s: str) -> str:
    return urllib.parse.quote(s, safe="")


class SearchConsoleConnector(ExecConnector):
    name = "gsc"
    actions = ("sitemap.submit", "url.inspect")

    def auth_headers(self):
        return {"Authorization": f"Bearer {self.secret('GOOGLE_OAUTH_TOKEN')}"}

    def _site(self, op):
        p, t = op.get("payload") or {}, op.get("target") or {}
        site = p.get("site") or t.get("site") or self.ctx.get("store_url", "").rstrip("/") + "/"
        return site

    def _sm_url(self, op):
        p = op.get("payload") or {}
        feed = p.get("feedpath") or (self._site(op).rstrip("/") + "/sitemap.xml")
        return f"{GSC}/sites/{_enc(self._site(op))}/sitemaps/{_enc(feed)}"

    def _do_sitemap_submit(self, op):
        url = self._sm_url(op)
        if self.mode == "dry-run":
            self.req("PUT", url, op=op["action"])
            return {}
        cur = self.read("GET", url, op="read:sitemap")
        w = self.req("PUT", url, op=op["action"], headers=self.fault_headers(op))
        if cur.status == 404:
            self.undo(op["op_id"], "DELETE", url, note="unregister the sitemap")
            return {"created": True, "http_status": w.status}
        return {"created": False, "http_status": w.status, "note": "resubmission; nothing to undo"}

    def _do_url_inspect(self, op):
        p = op.get("payload") or {}
        if self.mode == "dry-run":
            return {"note": "read-only inspection; runs on --apply"}
        res = self.read("POST", INSPECT, {"inspectionUrl": p.get("url"), "siteUrl": self._site(op)},
                        op=op["action"], allow=())
        return {"http_status": res.status, "result": res.json().get("inspectionResult")}

    def verify_custom(self, op, vtype, last):
        if op["action"] == "sitemap.submit" and vtype in ("read_back", "graphql_read"):
            res = self.read("GET", self._sm_url(op), op="verify")
            return res.status == 200, f"sitemap GET -> {res.status}"
        return False, f"unknown verify type {vtype}"


class IndexNowConnector(ExecConnector):
    name = "indexnow"
    actions = ("ping",)
    irreversible_actions = ("ping",)

    def _do_ping(self, op):
        p = op.get("payload") or {}
        urls = p.get("urls") or []
        if not urls:
            raise OpError("indexnow ping needs payload.urls")
        host = p.get("host") or urllib.parse.urlsplit(urls[0]).hostname
        key = self.secret("INDEXNOW_KEY")
        body = {"host": host, "key": key, "urlList": urls}
        if p.get("key_location"):
            body["keyLocation"] = p["key_location"]
        w = self.req("POST", INDEXNOW, body, op=op["action"], headers=self.fault_headers(op))
        if w is None:
            return {"urls": len(urls)}
        self.irreversible(op["op_id"], "IndexNow ping cannot be recalled", {"urls": urls})
        return {"urls": len(urls), "http_status": w.status}


class BingWebmasterConnector(ExecConnector):
    name = "bing"
    actions = ("url.submit",)
    irreversible_actions = ("url.submit",)

    def auth_url(self, url):
        return url + ("&" if "?" in url else "?") + "apikey=" + urllib.parse.quote(self.secret("BING_WEBMASTER_KEY"))

    def _do_url_submit(self, op):
        p = op.get("payload") or {}
        site = p.get("site") or self.ctx.get("store_url", "")
        w = self.req("POST", f"{BING}/SubmitUrlBatch", {"siteUrl": site, "urlList": p.get("urls") or []},
                     op=op["action"], headers=self.fault_headers(op))
        if w is None:
            return {"urls": len(p.get("urls") or [])}
        self.irreversible(op["op_id"], "Bing URL submission cannot be recalled (uses daily quota)",
                          {"urls": p.get("urls")})
        return {"urls": len(p.get("urls") or []), "http_status": w.status}


if __name__ == "__main__":
    import argparse
    argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter).parse_args()
    print(json.dumps({c.name: c.actions for c in (SearchConsoleConnector, IndexNowConnector, BingWebmasterConnector)}))
