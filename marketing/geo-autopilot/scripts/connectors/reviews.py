#!/usr/bin/env python3
"""Review-request flow executor: Judge.me, Okendo, Yotpo, Klaviyo.

The ONLY action is ``flow.enable``: switch on an existing, merchant-built review-REQUEST flow
(the post-purchase "how was it?" email) so every buyer is asked. This connector never creates,
edits, imports, buys, filters or gates reviews, never offers incentives, and refuses any other
action or any payload that tries to (rating filters, incentives, "only happy customers").
That is both platform policy and the law (FTC 16 CFR 465, EU Omnibus Directive, UK DMCC Act).

Payload: ``{provider: "klaviyo"|"judgeme"|"okendo"|"yotpo", flow_id?}``. For Klaviyo the flow
must already exist and its name must contain "review"; it is set to ``live`` and rollback
restores the prior status. For the others the store-level "send review requests" switch
is turned on and rollback restores the prior value.

Env: KLAVIYO_API_KEY, JUDGEME_API_TOKEN + JUDGEME_SHOP_DOMAIN, OKENDO_API_KEY + OKENDO_STORE_ID,
YOTPO_API_TOKEN + YOTPO_STORE_ID (all secrets except the ids).

LIVE-VERIFY:
  * Klaviyo ``GET/PATCH a.klaviyo.com/api/flows/{id}`` with ``revision: 2025-10-15`` and
    ``attributes.status`` values draft|manual|live.
  * Judge.me / Okendo / Yotpo: no confirmed public endpoint toggles review-request emails.
    The URLs below (``.../review_request_settings``, ``enabled`` boolean) are PLACEHOLDERS -
    confirm with the vendor or enable the flow by hand and drop the op.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    __package__ = "connectors"

from .exec_base import ExecConnector, OpError, Refused  # noqa: E402

KLAVIYO = "https://a.klaviyo.com/api"
KLAVIYO_REVISION = "2025-10-15"
FORBIDDEN_KEYS = {"rating_filter", "min_rating", "only_positive", "gate", "gating", "incentive", "discount",
                  "coupon", "reward", "review_text", "reviews", "rating", "body", "import", "purchase"}
SETTINGS = {  # provider -> (url template, secret env, id env)   *** LIVE-VERIFY: placeholders ***
    "judgeme": ("https://judge.me/api/v1/review_request_settings?shop_domain={id}", "JUDGEME_API_TOKEN",
                "JUDGEME_SHOP_DOMAIN"),
    "okendo": ("https://api.okendo.io/v1/stores/{id}/review_request_settings", "OKENDO_API_KEY", "OKENDO_STORE_ID"),
    "yotpo": ("https://api.yotpo.com/core/v3/stores/{id}/review_request_settings", "YOTPO_API_TOKEN",
              "YOTPO_STORE_ID"),
}
AUTH_HEADER = {"judgeme": "X-Api-Token", "okendo": "Okendo-Api-Key", "yotpo": "X-Yotpo-Token"}


class ReviewsConnector(ExecConnector):
    name = "reviews"
    actions = ("flow.enable",)

    def check_action(self, op):
        action = op.get("action", "")
        if action != "flow.enable":
            raise Refused(f"reviews: action {action!r} refused - this connector only enables existing "
                          "review-request flows; it never creates, edits, buys or gates reviews")
        bad = sorted(FORBIDDEN_KEYS & set((op.get("payload") or {}).keys()))
        if bad:
            raise Refused(f"reviews: payload keys {bad} refused - review requests go to every buyer, "
                          "with no rating filter or incentive")
        return action

    def _provider(self, op=None, url: str = "") -> str:
        if op is not None:
            prov = ((op.get("payload") or {}).get("provider") or (op.get("target") or {}).get("provider") or "")
            prov = prov.lower().replace(".", "").replace("_", "")
        else:
            prov = next((k for k, v in SETTINGS.items() if v[0].split("/")[2] in url), "klaviyo")
        if prov not in ("klaviyo", *SETTINGS):
            raise OpError(f"reviews: unknown provider {prov!r} (klaviyo, judgeme, okendo, yotpo)")
        return prov

    def auth_headers(self):
        prov = getattr(self, "_prov", "klaviyo")
        if prov == "klaviyo":
            return {"Authorization": f"Klaviyo-API-Key {self.secret('KLAVIYO_API_KEY')}",
                    "revision": KLAVIYO_REVISION, "Accept": "application/vnd.api+json"}
        return {AUTH_HEADER[prov]: self.secret(SETTINGS[prov][1])}

    def replay(self, entry):
        self._prov = self._provider(url=entry["undo"].get("url") or "")
        return super().replay(entry)

    def _settings_url(self, prov):
        tpl, _, id_env = SETTINGS[prov]
        return tpl.format(id=self.setting(id_env, mock="geo-mock"))

    def _do_flow_enable(self, op):
        self._prov = prov = self._provider(op)
        p = op.get("payload") or {}
        if prov == "klaviyo":
            fid = p.get("flow_id")
            if not fid:
                raise OpError("klaviyo flow.enable needs payload.flow_id")
            url = f"{KLAVIYO}/flows/{fid}"
            body = {"data": {"type": "flow", "id": fid, "attributes": {"status": "live"}}}
            if self.mode == "dry-run":
                self.req("PATCH", url, body, op=op["action"])
                return {"provider": prov, "flow_id": fid}
            res = self.read("GET", url, op="read:flow", allow=())
            attrs = (res.json().get("data") or {}).get("attributes") or {}
            if "review" not in (attrs.get("name") or "").lower():
                raise Refused(f"klaviyo flow {fid} ({attrs.get('name')!r}) is not a review-request flow; refused")
            prior = attrs.get("status")
            if prior == "live":
                return {"provider": prov, "flow_id": fid, "status": "noop", "http_status": 200}
            w = self.req("PATCH", url, body, op=op["action"], headers=self.fault_headers(op))
            self.undo(op["op_id"], "PATCH", url, {"data": {"type": "flow", "id": fid,
                                                           "attributes": {"status": prior}}}, before=prior)
            return {"provider": prov, "flow_id": fid, "previous": prior, "http_status": w.status}
        url = self._settings_url(prov)
        if self.mode == "dry-run":
            self.req("PUT", url, {"enabled": True}, op=op["action"])
            return {"provider": prov}
        cur = self.read("GET", url, op="read:settings", allow=()).json() or {}
        if cur.get("enabled") is True:
            return {"provider": prov, "status": "noop", "http_status": 200}
        w = self.req("PUT", url, {"enabled": True}, op=op["action"], headers=self.fault_headers(op))
        self.undo(op["op_id"], "PUT", url, {"enabled": cur.get("enabled", False)}, before=cur)
        return {"provider": prov, "previous": cur.get("enabled"), "http_status": w.status}

    def verify_custom(self, op, vtype, last):
        if vtype not in ("graphql_read", "read_back"):
            return False, f"unknown verify type {vtype}"
        self._prov = prov = self._provider(op)
        if prov == "klaviyo":
            res = self.read("GET", f"{KLAVIYO}/flows/{(op.get('payload') or {}).get('flow_id')}", op="verify")
            st = ((res.json().get("data") or {}).get("attributes") or {}).get("status")
            return st == "live", f"flow status {st}"
        cur = self.read("GET", self._settings_url(prov), op="verify").json() or {}
        return cur.get("enabled") is True, f"enabled={cur.get('enabled')}"


if __name__ == "__main__":
    import argparse
    argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter).parse_args()
    print(json.dumps({"reviews": ReviewsConnector.actions}))
