#!/usr/bin/env python3
"""Google Analytics 4 executor (Admin API + Data API).

Actions (changeset ``connector: "ga4"``):
  channel_group.create      {display_name="AI Assistants", regex, description?}
                            custom channel group with an "AI Assistants" channel whose rule is
                            session source matching ``regex`` (the AI referrer list from the plan),
                            followed by the default channel group as fallback
  custom_dimension.create   {parameter_name, display_name, scope="EVENT", description?}
  report.run                {body}  Data API runReport (read-only, never journalled)

An existing channel group / custom dimension with the same name is left alone (noop).
Rollback deletes a created channel group. GA4 cannot delete custom dimensions: rollback
ARCHIVES it, which frees nothing in the quota - the report says so.

Env: GA4_PROPERTY_ID, GOOGLE_OAUTH_TOKEN (secret, analytics.edit / analytics.readonly).

LIVE-VERIFY:
  * Admin API ``v1alpha/properties/{p}/channelGroups`` (channel groups are alpha-only) and the
    ``groupingRule[].expression`` shape: ``{andGroup:{filterExpressions:[{orGroup:{filterExpressions:
    [{filter:{fieldName:"eachScopeSource", stringFilter:{matchType:"FULL_REGEXP", value}}}]}}]}}``.
  * Whether a custom channel group must restate the default channels (the fallback rules here
    use ``eachScopeDefaultChannelGroup`` matching ``.*``) and the 50-rule limit.
  * ``v1beta/properties/{p}/customDimensions`` + ``:archive``.
  * Data API ``v1beta/properties/{p}:runReport``.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    __package__ = "connectors"

from .exec_base import ExecConnector, OpError  # noqa: E402

ADMIN = "https://analyticsadmin.googleapis.com"
DATA = "https://analyticsdata.googleapis.com/v1beta"


def channel_group_body(name: str, regex: str, description: str = "") -> dict:
    # CAVEAT (references/api-verification-2026-12.md §8, checklist #13): the structure (displayName,
    # groupingRule[{displayName, expression}], andGroup/orGroup/filter{fieldName, stringFilter}) matches the
    # v1alpha reference, but the fieldName values "eachScopeSource" and "eachScopeDefaultChannelGroup" could
    # not be confirmed from the docs. Before the first live create, run `live_check.py --run --only ga4`: it
    # reads the property's system-defined channel group and prints the fieldName values it uses; copy that
    # vocabulary here if it differs. Never set "primary" (it would unset the property's primary group).
    return {
        "displayName": name,
        "description": description or "Sessions referred by AI assistants (GEO Swarm)",
        "groupingRule": [
            {"displayName": "AI Assistants",
             "expression": {"andGroup": {"filterExpressions": [{"orGroup": {"filterExpressions": [
                 {"filter": {"fieldName": "eachScopeSource",
                             "stringFilter": {"matchType": "FULL_REGEXP", "value": regex}}}]}}]}}},
            {"displayName": "Everything else (default channels)",
             "expression": {"andGroup": {"filterExpressions": [{"orGroup": {"filterExpressions": [
                 {"filter": {"fieldName": "eachScopeDefaultChannelGroup",
                             "stringFilter": {"matchType": "FULL_REGEXP", "value": ".*"}}}]}}]}}},
        ],
    }


class GA4Connector(ExecConnector):
    name = "ga4"
    actions = ("channel_group.create", "custom_dimension.create", "report.run")

    def auth_headers(self):
        return {"Authorization": f"Bearer {self.secret('GOOGLE_OAUTH_TOKEN')}"}

    @property
    def prop(self) -> str:
        return "properties/" + self.setting("GA4_PROPERTY_ID", mock="400000001")

    def _cg_url(self):
        return f"{ADMIN}/v1alpha/{self.prop}/channelGroups"

    def _cd_url(self):
        return f"{ADMIN}/v1beta/{self.prop}/customDimensions"

    def _list(self, url, key):
        res = self.read("GET", url, op="read:list")
        return (res.json() or {}).get(key, []) if res.status == 200 else []

    def _do_channel_group_create(self, op):
        p = op.get("payload") or {}
        regex = p.get("regex")
        if not regex:
            raise OpError("channel_group.create needs payload.regex (AI referrer pattern)")
        name = p.get("display_name", "AI Assistants")
        body = channel_group_body(name, regex, p.get("description", ""))
        if self.mode == "dry-run":
            self.req("POST", self._cg_url(), body, op=op["action"])
            return {"display_name": name}
        have = [g for g in self._list(self._cg_url(), "channelGroups") if g.get("displayName") == name]
        if have:
            return {"display_name": name, "name": have[0]["name"], "status": "noop",
                    "note": "a channel group with this name already exists"}
        w = self.req("POST", self._cg_url(), body, op=op["action"], headers=self.fault_headers(op))
        gname = w.json()["name"]
        self.undo(op["op_id"], "DELETE", f"{ADMIN}/v1alpha/{gname}", note="delete the channel group")
        return {"display_name": name, "name": gname, "http_status": w.status}

    def _do_custom_dimension_create(self, op):
        p = op.get("payload") or {}
        body = {"parameterName": p.get("parameter_name"), "displayName": p.get("display_name"),
                "scope": p.get("scope", "EVENT"), "description": p.get("description", "")}
        if self.mode == "dry-run":
            self.req("POST", self._cd_url(), body, op=op["action"])
            return {"parameter_name": body["parameterName"]}
        have = [d for d in self._list(self._cd_url(), "customDimensions")
                if d.get("parameterName") == body["parameterName"] and not d.get("archived")]
        if have:
            return {"parameter_name": body["parameterName"], "name": have[0]["name"], "status": "noop"}
        w = self.req("POST", self._cd_url(), body, op=op["action"], headers=self.fault_headers(op))
        dname = w.json()["name"]
        self.undo(op["op_id"], "POST", f"{ADMIN}/v1beta/{dname}:archive", {},
                  note="GA4 cannot delete custom dimensions: rollback archives it (partial undo)")
        return {"parameter_name": body["parameterName"], "name": dname, "http_status": w.status,
                "rollback": "archive only"}

    def _do_report_run(self, op):
        if self.mode == "dry-run":
            return {"note": "read-only report; runs on --apply"}
        p = op.get("payload") or {}
        res = self.read("POST", f"{DATA}/{self.prop}:runReport", p.get("body") or {}, op=op["action"], allow=())
        data = res.json() or {}
        return {"http_status": res.status, "row_count": data.get("rowCount", len(data.get("rows") or [])),
                "rows": data.get("rows", [])[:50]}

    def verify_custom(self, op, vtype, last):
        if vtype not in ("graphql_read", "read_back"):
            return False, f"unknown verify type {vtype}"
        if op["action"] == "channel_group.create":
            res = self.read("GET", f"{ADMIN}/v1alpha/{last.get('name')}", op="verify")
            if res.status != 200:
                return False, f"channel group GET -> {res.status}"
            rule = json.dumps(res.json().get("groupingRule", []))
            want = json.dumps((op.get("payload") or {}).get("regex"))[1:-1]
            return want in rule, "AI referrer regex read back" if want in rule else "regex missing"
        if op["action"] == "custom_dimension.create":
            res = self.read("GET", f"{ADMIN}/v1beta/{last.get('name')}", op="verify")
            return res.status == 200, f"custom dimension GET -> {res.status}"
        return False, f"no read-back for {op['action']}"


if __name__ == "__main__":
    import argparse
    argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter).parse_args()
    print(json.dumps({"ga4": GA4Connector.actions}))
