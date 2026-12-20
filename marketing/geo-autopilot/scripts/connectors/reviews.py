#!/usr/bin/env python3
"""Review-request flow executor: Judge.me, Okendo, Yotpo, Klaviyo.

The ONLY action is ``flow.enable``: switch on an existing, merchant-built review-REQUEST flow
(the post-purchase "how was it?" email) so every buyer is asked. This connector never creates,
edits, imports, buys, filters or gates reviews, never offers incentives, and refuses any other
action or any payload that tries to (rating filters, incentives, "only happy customers").
That is both platform policy and the law (FTC 16 CFR 465, EU Omnibus Directive, UK DMCC Act).

Payload: ``{provider: "klaviyo"|"judgeme"|"okendo"|"yotpo", flow_id?}``.

* Klaviyo: the flow must already exist and its name must contain "review"; it is set to ``live``
  (``PATCH a.klaviyo.com/api/flows/{id}``, ``revision: 2026-10-15``, ``attributes.status``
  draft|manual|live) and rollback restores the prior status.
* Judge.me, Okendo, Yotpo: none of them documents an endpoint that switches store-wide review-request
  emails on (checked 2026-12, references/api-verification-2026-12.md §10). Judge.me's
  ``send_manual_review_request`` is per order, not a switch. So these providers make NO HTTP call:
  ``flow.enable`` returns status ``manual`` with the exact click path for the merchant
  (``MANUAL_STEPS``), and the changeset lists it as a human step instead of an op.

Env: KLAVIYO_API_KEY (secret).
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
KLAVIYO_REVISION = "2026-10-15"
FORBIDDEN_KEYS = {"rating_filter", "min_rating", "only_positive", "gate", "gating", "incentive", "discount",
                  "coupon", "reward", "review_text", "reviews", "rating", "body", "import", "purchase"}
# Providers without a documented store-wide switch: the merchant turns requests on in the app.
# Menu labels are the apps' admin UI as of 2026-12 and can be renamed by the vendor.
MANUAL_STEPS = {
    "judgeme": ("Judge.me: Shopify admin > Apps > Judge.me Product Reviews > Requests > Review request "
                "settings > turn on 'Send review request emails' (send after fulfilment / delivery), then Save. "
                "Leave rating filters and incentives off: requests go to every buyer."),
    "okendo": ("Okendo: Shopify admin > Apps > Okendo > Reviews > Review Requests (Sequences) > open the "
               "post-purchase sequence > set it to Active, then Save. Leave incentives and rating-based "
               "branching off: requests go to every buyer."),
    "yotpo": ("Yotpo: Yotpo admin > Reviews > Emails & SMS (Requests) > Review Request > switch the review "
              "request email on and set it to send after delivery, then Save. Leave incentives off: "
              "requests go to every buyer."),
}
PROVIDER_NAMES = {"klaviyo": "Klaviyo", "judgeme": "Judge.me", "okendo": "Okendo", "yotpo": "Yotpo"}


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
            prov = prov.lower().replace(".", "").replace("_", "").replace("-", "")
        else:
            prov = "klaviyo"  # the only provider that journals an HTTP undo
        if prov not in ("klaviyo", *MANUAL_STEPS):
            raise OpError(f"reviews: unknown provider {prov!r} (klaviyo, judgeme, okendo, yotpo)")
        return prov

    def auth_headers(self):
        prov = getattr(self, "_prov", "klaviyo")
        if prov != "klaviyo":  # manual providers never make a request
            return {}
        return {"Authorization": f"Klaviyo-API-Key {self.secret('KLAVIYO_API_KEY')}",
                "revision": KLAVIYO_REVISION, "Accept": "application/vnd.api+json"}

    def replay(self, entry):
        self._prov = self._provider(url=entry["undo"].get("url") or "")
        return super().replay(entry)

    @staticmethod
    def manual_result(prov: str) -> dict:
        return {"provider": prov, "status": "manual", "http_status": None, "instructions": MANUAL_STEPS[prov],
                "reason": f"{PROVIDER_NAMES[prov]} has no documented API switch for review-request emails; "
                          "the merchant turns it on in the app (no request sent)"}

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
        return self.manual_result(prov)

    def verify_custom(self, op, vtype, last):
        if vtype not in ("graphql_read", "read_back"):
            return False, f"unknown verify type {vtype}"
        self._prov = prov = self._provider(op)
        if prov == "klaviyo":
            res = self.read("GET", f"{KLAVIYO}/flows/{(op.get('payload') or {}).get('flow_id')}", op="verify")
            st = ((res.json().get("data") or {}).get("attributes") or {}).get("status")
            return st == "live", f"flow status {st}"
        return True, "not sent: manual step for the merchant (" + MANUAL_STEPS[prov].split(":")[0] + ")"


if __name__ == "__main__":
    import argparse
    argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter).parse_args()
    print(json.dumps({"reviews": ReviewsConnector.actions}))
