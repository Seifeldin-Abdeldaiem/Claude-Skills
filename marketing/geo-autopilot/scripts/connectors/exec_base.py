#!/usr/bin/env python3
"""Execution-layer plumbing shared by the Click-2 connectors (stdlib only).

``ExecConnector`` extends ``Connector`` with the write contract every executor
connector follows for one changeset op:

    1. read the current state (GET-before; skipped in dry-run so a plan needs no network),
    2. send the write (planned only in dry-run, by ``Connector.call``),
    3. ``journal()`` an undo op that restores the exact prior state,
    4. ``verify_op()`` reads the result back,
    5. the executor replays this connector's journal if verify fails.

Journal entries never contain credentials: URLs and headers are stored without
auth, and ``auth_headers()`` / ``auth_url()`` are added again at replay time.
Irreversible ops (an email, an IndexNow ping) are journalled with
``{"irreversible": true}`` so rollback can say so instead of pretending.
"""
from __future__ import annotations

import json
import os
import re
import urllib.parse
from pathlib import Path
from typing import Any

from .base import Connector, ConnectorError, MockTransport, Response, cred

# headers / query keys / body keys that are credentials, on top of base.SECRET_HEADERS / SECRET_QUERY
EXTRA_SECRET_HEADERS = {"authenticationtoken", "developertoken", "x-api-token", "x-yotpo-token",
                        "okendo-api-key"}
EXTRA_SECRET_QUERY = {"api_token", "apikey", "utoken", "access_token", "key", "token", "api_key"}
SECRET_BODY_KEYS = {"key", "api_token", "password", "token", "access_token"}
MOCK_FAULT_HEADER = "X-Geo-Mock-Fault"


class OpError(ConnectorError):
    """The remote system rejected the op or the target was not found."""


class Refused(ConnectorError):
    """The op is outside what this connector is allowed to do (nothing was sent)."""


class RateLimited(ConnectorError):
    """A self-imposed rate limit was reached (exit code 3)."""


def _scrub_url(url: str) -> str:
    u = urllib.parse.urlsplit(url or "")
    if not u.query:
        return url
    q = [(k, "REDACTED" if k.lower() in EXTRA_SECRET_QUERY else v)
         for k, v in urllib.parse.parse_qsl(u.query, keep_blank_values=True)]
    return urllib.parse.urlunsplit((u.scheme, u.netloc, u.path, urllib.parse.urlencode(q), u.fragment))


def _scrub_obj(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {k: ("REDACTED" if k.lower() in SECRET_BODY_KEYS else _scrub_obj(v)) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_scrub_obj(v) for v in obj]
    return obj


def _scrub_entry(e: dict) -> dict:
    e = dict(e)
    if "url" in e:
        e["url"] = _scrub_url(e["url"])
    if isinstance(e.get("headers"), dict):
        e["headers"] = {k: ("REDACTED" if k.lower() in EXTRA_SECRET_HEADERS else v)
                        for k, v in e["headers"].items()}
    if "body" in e:
        e["body"] = _scrub_obj(e["body"])
    return e


class ExecConnector(Connector):
    """Base for connectors that execute changeset ops."""

    actions: tuple = ()
    irreversible_actions: tuple = ()

    def __init__(self, mode="dry-run", transport=None, audit_dir=None, budget=None, timeout=60.0,
                 ctx: dict | None = None):
        super().__init__(mode=mode, transport=transport, audit_dir=audit_dir, budget=budget, timeout=timeout)
        self.ctx = ctx if ctx is not None else {}
        self.last: dict[str, Any] = {}       # op_id -> last write response summary
        self.failed_ops: list[str] = []

    # -- credentials / config ---------------------------------------------
    @property
    def is_mock(self) -> bool:
        return isinstance(self.transport, MockTransport)

    def secret(self, name: str) -> str:
        """Credential from env. In dry-run a missing credential becomes a placeholder
        so a plan can be printed without any keys."""
        if self.mode == "dry-run" and not self.is_mock and not os.environ.get(name, "").strip():
            return f"<{name}>"
        return cred(name, self.transport)

    def setting(self, name: str, default: str = "", mock: str = "") -> str:
        """Non-secret configuration (account ids, shop name) from env."""
        val = os.environ.get(name, "").strip()
        if val:
            return val
        if self.is_mock and mock:
            return mock
        if default:
            return default
        if self.mode == "dry-run":
            return f"<{name}>"
        raise ConnectorError(f"set environment variable {name}")

    def auth_headers(self) -> dict:
        return {}

    def auth_url(self, url: str) -> str:
        return url

    # -- audit hardening ----------------------------------------------------
    def _audit(self, entry: dict) -> None:
        super()._audit(_scrub_entry(entry))

    def call(self, method, url, headers=None, body=None, mutating=None, cost=0.0, op=""):
        n = len(self.planned)
        res = super().call(method, url, headers, body, mutating, cost, op)
        if len(self.planned) > n:
            self.planned[-1] = _scrub_entry(self.planned[-1])
        return res

    # -- request helpers ----------------------------------------------------
    def fault_headers(self, op: dict) -> dict:
        """Mock-only fault injection: op['_mock_fault'] / payload['_mock_fault'] or
        env GEO_MOCK_FAIL=<action>. Never sent to a real system."""
        if not self.is_mock:
            return {}
        want = os.environ.get("GEO_MOCK_FAIL", "").strip()
        if op.get("_mock_fault") or (op.get("payload") or {}).get("_mock_fault") or \
                (want and want in (op.get("action"), op.get("op_id"))):
            return {MOCK_FAULT_HEADER: "1"}
        return {}

    def req(self, method: str, url: str, body: Any = None, *, mutating: bool | None = None,
            op: str = "", headers: dict | None = None, ok=(200, 201, 202, 204),
            allow: tuple = ()) -> Response | None:
        res = self.call(method, self.auth_url(url), {**self.auth_headers(), **(headers or {})}, body,
                        mutating=mutating, op=op)
        if res is None:
            return None
        if res.status not in ok and res.status not in allow:
            raise OpError(f"{method} {_scrub_url(url)} -> HTTP {res.status}: {res.text[:300]}")
        return res

    def read(self, method: str, url: str, body: Any = None, op: str = "", allow=(404,)) -> Response:
        """A read that is sent in every mode (never planned)."""
        return self.req(method, url, body, mutating=False, op=op, allow=allow)

    def undo(self, op_id: str, method: str, url: str, body: Any = None, before: Any = None,
             note: str = "") -> None:
        u = {"method": method, "url": url, "body": body}
        if note:
            u["note"] = note
        self.journal(op_id, u, before=before)

    def irreversible(self, op_id: str, what: str, detail: Any = None) -> None:
        self.journal(op_id, {"irreversible": True, "method": None, "url": None, "note": what}, before=detail)

    def replay(self, entry: dict) -> dict:
        """Replay one journal entry (rollback mode)."""
        u = entry["undo"]
        if u.get("irreversible"):
            return {"op_id": entry["op_id"], "connector": self.name, "status": "irreversible",
                    "note": u.get("note")}
        res = self.call(u["method"], self.auth_url(u["url"]), {**self.auth_headers(), **(u.get("headers") or {})},
                        u.get("body"), mutating=True, op=f"undo:{entry['op_id']}")
        st = res.status if res is not None else None
        ok = st is not None and 200 <= st < 300
        if ok and res is not None and res.body and self._graphql_errors(res):
            ok = False
        return {"op_id": entry["op_id"], "connector": self.name, "status": "restored" if ok else f"error:{st}",
                "note": u.get("note")}

    @staticmethod
    def _graphql_errors(res: Response) -> list:
        try:
            data = res.json()
        except (ValueError, UnicodeDecodeError):
            return []
        if not isinstance(data, dict):
            return []
        errs = list(data.get("errors") or [])
        for v in (data.get("data") or {}).values():
            if isinstance(v, dict) and v.get("userErrors"):
                errs += v["userErrors"]
        return errs

    # -- the contract -------------------------------------------------------
    def check_action(self, op: dict) -> str:
        action = op.get("action", "")
        if action not in self.actions:
            raise Refused(f"{self.name}: unsupported action {action!r} (supported: {', '.join(self.actions)})")
        return action

    def apply_op(self, op: dict) -> dict:
        action = self.check_action(op)
        fn = getattr(self, "_do_" + action.replace(".", "_"))
        out = fn(op) or {}
        status = "planned" if self.mode == "dry-run" else "applied"
        res = {"op_id": op.get("op_id"), "connector": self.name, "action": action, "status": status,
               "irreversible": action in self.irreversible_actions, **out}
        self.last[op.get("op_id", "")] = res
        return res

    def verify_op(self, op: dict) -> tuple[bool, str]:
        """Default verify: status_ok on the last write. Subclasses add read-backs."""
        v = (op.get("verify") or {}).get("type", "status_ok")
        last = self.last.get(op.get("op_id", ""), {})
        if v == "status_ok":
            st = last.get("http_status")
            ok = st is None and last.get("status") in ("noop", "skipped") or (st is not None and 200 <= st < 300)
            return ok, f"HTTP {st}"
        return self.verify_custom(op, v, last)

    def verify_custom(self, op: dict, vtype: str, last: dict) -> tuple[bool, str]:
        return False, f"verify type {vtype!r} not supported by {self.name}"


def recrawl_check(conn: Connector, url: str, verify: dict) -> tuple[bool, str]:
    """Fetch a storefront URL through the connector's transport and check that the
    expected text (``expect``: str or list) and/or JSON-LD @type (``jsonld_type``) are present."""
    res = conn.call("GET", url, mutating=False, op="verify:recrawl")
    if res is None or res.status != 200:
        return False, f"recrawl {url}: HTTP {res.status if res else None}"
    text = res.text
    expect = verify.get("expect") or []
    if isinstance(expect, str):
        expect = [expect]
    missing = [e for e in expect if e not in text]
    if missing:
        return False, f"recrawl {url}: missing {missing[:3]}"
    want_type = verify.get("jsonld_type")
    if want_type:
        types = []
        for block in re.findall(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', text, re.S | re.I):
            try:
                data = json.loads(block)
            except ValueError:
                continue
            for d in (data if isinstance(data, list) else [data]):
                if isinstance(d, dict):
                    t = d.get("@type")
                    types += t if isinstance(t, list) else [t]
        if want_type not in types:
            return False, f"recrawl {url}: JSON-LD @type {want_type} not found (found {types})"
    return True, f"recrawl {url}: ok"


def load_json(path: Path, default: Any) -> Any:
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default
