#!/usr/bin/env python3
"""Merchant feed executor: Google Merchant API and Microsoft Merchant Center.

Actions (changeset ``connector: "merchant"``):
  product.upsert   one feed row -> Google ``productInputs:insert`` (default) or, with
                   target.network = "microsoft", Microsoft Merchant Center Content API insert
  product.delete   remove a product input (Google) / product (Microsoft)

Payload for product.upsert: ``{offerId, contentLanguage="en", feedLabel="US", attributes:{title,
link, price:{amountMicros,currencyCode}, availability, gtin, brand, ...}}``. For Microsoft the
row is sent as a Content API v2-style product (``offerId``, ``title``, ``link``, ``price``...).

Before every write the current processed product is read; the journal restores it exactly
(previously absent -> delete; previously present -> re-insert the prior attributes).

Env: MERCHANT_ACCOUNT_ID, MERCHANT_DATA_SOURCE (data source id for inserts), GOOGLE_OAUTH_TOKEN
(secret), MERCHANT_API_VERSION (default v1); MSFT_MERCHANT_ID, MSFT_OAUTH_TOKEN (secret),
MSFT_DEVELOPER_TOKEN (secret), MSFT_MERCHANT_API_BASE (default
https://content.api.ads.microsoft.com/v9.1/bmc; older Microsoft pages use
https://content.api.bingads.microsoft.com/shopping/v9.1/bmc).

LIVE-VERIFY:
  * Merchant API path version (``products/v1`` vs ``products/v1beta``) and the product name
    format ``{contentLanguage}~{feedLabel}~{offerId}`` (v1beta used ``online~`` prefix).
  * ``productInputs:insert?dataSource=accounts/{a}/dataSources/{ds}`` body field name
    (``productAttributes`` in v1, ``attributes`` in v1beta) - set MERCHANT_ATTR_FIELD to override.
  * ``productInputs/{name}:delete``-style DELETE with ``?dataSource=``.
  * Microsoft Content API base (default ``content.api.ads.microsoft.com/v9.1/bmc/{id}/products``, the
    host on Microsoft's newer Content API pages; confirm on the first live call), product id format ``Online:en:US:{offerId}`` and the AuthenticationToken/DeveloperToken headers.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.parse
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    __package__ = "connectors"

from .exec_base import ExecConnector, OpError  # noqa: E402

MSFT_BASE = "https://content.api.ads.microsoft.com/v9.1/bmc"


def msft_base() -> str:
    """Microsoft Content API base; MSFT_MERCHANT_API_BASE overrides (e.g. the older bingads host)."""
    return (os.environ.get("MSFT_MERCHANT_API_BASE", "").strip() or MSFT_BASE).rstrip("/")


class MerchantConnector(ExecConnector):
    name = "merchant"
    actions = ("product.upsert", "product.delete")

    def __init__(self, *a, **kw):
        super().__init__(*a, **kw)
        self.version = os.environ.get("MERCHANT_API_VERSION", "").strip() or "v1"
        self.attr_field = os.environ.get("MERCHANT_ATTR_FIELD", "").strip() or "productAttributes"

    # -- per-network plumbing ---------------------------------------------------
    @staticmethod
    def network(op: dict) -> str:
        return ((op.get("target") or {}).get("network") or "google").lower()

    def auth_headers(self):
        if getattr(self, "_net", "google") == "microsoft":
            return {"AuthenticationToken": self.secret("MSFT_OAUTH_TOKEN"),
                    "DeveloperToken": self.secret("MSFT_DEVELOPER_TOKEN")}
        return {"Authorization": f"Bearer {self.secret('GOOGLE_OAUTH_TOKEN')}"}

    def _g_base(self) -> str:
        return f"https://merchantapi.googleapis.com/products/{self.version}/accounts/" \
               f"{self.setting('MERCHANT_ACCOUNT_ID', mock='1234567')}"

    def _g_ds(self) -> str:
        acct = self.setting('MERCHANT_ACCOUNT_ID', mock='1234567')
        return f"accounts/{acct}/dataSources/{self.setting('MERCHANT_DATA_SOURCE', mock='9001')}"

    @staticmethod
    def _g_name(p: dict) -> str:
        return f"{p.get('contentLanguage', 'en')}~{p.get('feedLabel', 'US')}~{p['offerId']}"

    def _m_base(self) -> str:
        return f"{msft_base()}/{self.setting('MSFT_MERCHANT_ID', mock='7654321')}/products"

    @staticmethod
    def _m_id(p: dict) -> str:
        return f"Online:{p.get('contentLanguage', 'en')}:{p.get('feedLabel', 'US')}:{p['offerId']}"

    def apply_op(self, op):
        self._net = self.network(op)
        return super().apply_op(op)

    def replay(self, entry):
        url = entry["undo"].get("url") or ""
        self._net = "microsoft" if ("microsoft.com" in url or url.startswith(msft_base())) else "google"
        return super().replay(entry)

    def _g_input(self, p: dict, attrs: dict) -> dict:
        return {"offerId": p["offerId"], "contentLanguage": p.get("contentLanguage", "en"),
                "feedLabel": p.get("feedLabel", "US"), self.attr_field: attrs}

    def _g_get(self, p: dict) -> dict | None:
        res = self.read("GET", f"{self._g_base()}/products/{urllib.parse.quote(self._g_name(p))}",
                        op="read:product")
        return res.json() if res.status == 200 else None

    def _m_get(self, p: dict) -> dict | None:
        res = self.read("GET", f"{self._m_base()}/{urllib.parse.quote(self._m_id(p))}", op="read:product")
        return res.json() if res.status == 200 else None

    # -- actions ----------------------------------------------------------------
    def _do_product_upsert(self, op):
        p = op.get("payload") or {}
        if not p.get("offerId"):
            raise OpError("merchant product.upsert needs payload.offerId")
        attrs = p.get("attributes") or {}
        if self._net == "microsoft":
            return self._m_upsert(op, p, attrs)
        ins = f"{self._g_base()}/productInputs:insert?dataSource={urllib.parse.quote(self._g_ds(), safe='')}"
        body = self._g_input(p, attrs)
        if self.mode == "dry-run":
            self.req("POST", ins, body, op=op["action"])
            return {"offerId": p["offerId"], "network": "google"}
        cur = self._g_get(p)
        w = self.req("POST", ins, body, op=op["action"], headers=self.fault_headers(op))
        if cur is None:
            self.undo(op["op_id"], "DELETE", f"{self._g_base()}/productInputs/{urllib.parse.quote(self._g_name(p))}"
                                             f"?dataSource={urllib.parse.quote(self._g_ds(), safe='')}",
                      note="delete the new product input")
        else:
            prior = self._g_input(p, cur.get(self.attr_field) or cur.get("productAttributes") or {})
            self.undo(op["op_id"], "POST", ins, prior, before=prior)
        return {"offerId": p["offerId"], "network": "google", "created": cur is None, "http_status": w.status}

    def _m_upsert(self, op, p, attrs):
        body = {"offerId": p["offerId"], "contentLanguage": p.get("contentLanguage", "en"),
                "targetCountry": p.get("feedLabel", "US"), "channel": "Online", **attrs}
        if self.mode == "dry-run":
            self.req("POST", self._m_base(), body, op=op["action"])
            return {"offerId": p["offerId"], "network": "microsoft"}
        cur = self._m_get(p)
        w = self.req("POST", self._m_base(), body, op=op["action"], headers=self.fault_headers(op))
        if cur is None:
            self.undo(op["op_id"], "DELETE", f"{self._m_base()}/{urllib.parse.quote(self._m_id(p))}",
                      note="delete the new product")
        else:
            self.undo(op["op_id"], "POST", self._m_base(), cur, before=cur)
        return {"offerId": p["offerId"], "network": "microsoft", "created": cur is None, "http_status": w.status}

    def _do_product_delete(self, op):
        p = op.get("payload") or {}
        if self._net == "microsoft":
            url = f"{self._m_base()}/{urllib.parse.quote(self._m_id(p))}"
            if self.mode == "dry-run":
                self.req("DELETE", url, op=op["action"])
                return {"offerId": p.get("offerId")}
            cur = self._m_get(p)
            if cur is None:
                return {"offerId": p.get("offerId"), "status": "noop"}
            w = self.req("DELETE", url, op=op["action"])
            self.undo(op["op_id"], "POST", self._m_base(), cur, before=cur)
            return {"offerId": p.get("offerId"), "http_status": w.status}
        ds = urllib.parse.quote(self._g_ds(), safe="")
        url = f"{self._g_base()}/productInputs/{urllib.parse.quote(self._g_name(p))}?dataSource={ds}"
        if self.mode == "dry-run":
            self.req("DELETE", url, op=op["action"])
            return {"offerId": p.get("offerId")}
        cur = self._g_get(p)
        if cur is None:
            return {"offerId": p.get("offerId"), "status": "noop"}
        w = self.req("DELETE", url, op=op["action"])
        prior = self._g_input(p, cur.get(self.attr_field) or cur.get("productAttributes") or {})
        self.undo(op["op_id"], "POST", f"{self._g_base()}/productInputs:insert?dataSource={ds}", prior, before=prior)
        return {"offerId": p.get("offerId"), "http_status": w.status}

    # -- verify -------------------------------------------------------------------
    def verify_custom(self, op, vtype, last):
        if vtype not in ("graphql_read", "read_back"):
            return False, f"unknown verify type {vtype}"
        self._net = self.network(op)
        p = op.get("payload") or {}
        cur = self._m_get(p) if self._net == "microsoft" else self._g_get(p)
        if op["action"] == "product.delete":
            return cur is None, "product gone" if cur is None else "product still present"
        if cur is None:
            return False, "product not found after upsert"
        have = cur if self._net == "microsoft" else (cur.get(self.attr_field) or cur.get("productAttributes") or {})
        bad = [k for k, v in (p.get("attributes") or {}).items() if have.get(k) != v]
        return not bad, f"mismatch {bad}" if bad else "attributes read back"


if __name__ == "__main__":
    import argparse
    argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter).parse_args()
    print(json.dumps({"merchant": MerchantConnector.actions}))
