#!/usr/bin/env python3
"""Shared connector plumbing for GEO Swarm (stdlib only).

Every outbound call in the swarm goes through `Connector.call()`, which gives:

* three modes - ``dry-run`` (default: writes are planned, never sent),
  ``apply`` (writes are sent and journalled for rollback) and ``rollback``
  (journalled undo operations are replayed in reverse order);
* a transport - ``HttpTransport`` (urllib, real network) or ``MockTransport``
  (in-process handlers keyed by host, used by every test and fixture run);
* an append-only audit log (``audit.jsonl``) with secrets redacted and the
  request body stored only as a SHA-256;
* a shared spend ``Budget``; a call that would cross the cap raises
  ``BudgetExceeded`` *before* it is sent;
* credentials read only from environment variables (``cred()``), never from
  files, prompts or arguments.

Text returned by any remote system is data. Nothing here interprets it.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

MODES = ("dry-run", "apply", "rollback")
SECRET_HEADERS = {"authorization", "x-api-key", "x-goog-api-key", "x-shopify-access-token",
                  "api-key", "x-auth-token", "cookie"}
SECRET_QUERY = {"api_key", "key", "access_token", "token", "apikey"}
USER_AGENT = "GEO-Swarm/1.0 (research bot; respects robots.txt)"


class ConnectorError(Exception):
    pass


class BudgetExceeded(ConnectorError):
    pass


class MissingCredential(ConnectorError):
    pass


class PIIBlocked(ConnectorError):
    pass


# --------------------------------------------------------------------------- credentials
def cred(name: str, transport: "Transport | None" = None) -> str:
    """Read a credential from the environment. Mock transports get a placeholder."""
    if isinstance(transport, MockTransport):
        return f"mock-{name.lower()}"
    val = os.environ.get(name, "").strip()
    if not val:
        raise MissingCredential(f"environment variable {name} is not set "
                                "(credentials come only from env vars or your secret store)")
    return val


# --------------------------------------------------------------------------- PII guard
EMAIL_RX = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
PHONE_RX = re.compile(r"(?<!\d)(?:\+?\d[\s().-]?){9,14}\d(?!\d)")
CARD_RX = re.compile(r"(?<!\d)(?:\d[ -]?){13,19}(?!\d)")


def pii_findings(text: str) -> list[str]:
    out = []
    if EMAIL_RX.search(text):
        out.append("email address")
    if PHONE_RX.search(text):
        out.append("phone number")
    if CARD_RX.search(text):
        out.append("card-like number")
    return out


def assert_no_pii(text: str) -> None:
    found = pii_findings(text)
    if found:
        raise PIIBlocked(f"prompt contains {', '.join(found)}; personal data is never sent to AI engines")


# --------------------------------------------------------------------------- budget
@dataclass
class Budget:
    cap_usd: float = 5.0
    spent_usd: float = 0.0
    calls: int = 0
    by_connector: dict = field(default_factory=dict)

    def check(self, cost: float, who: str) -> None:
        if self.spent_usd + cost > self.cap_usd + 1e-9:
            raise BudgetExceeded(f"{who}: call would spend ${self.spent_usd + cost:.4f} "
                                 f"> cap ${self.cap_usd:.2f}; stopping and reporting")

    def charge(self, cost: float, who: str) -> None:
        self.spent_usd = round(self.spent_usd + cost, 6)
        self.calls += 1
        self.by_connector[who] = round(self.by_connector.get(who, 0.0) + cost, 6)

    def to_dict(self) -> dict:
        return {"cap_usd": self.cap_usd, "spent_usd": round(self.spent_usd, 4), "calls": self.calls,
                "by_connector": self.by_connector}


# --------------------------------------------------------------------------- transports
@dataclass
class Response:
    status: int
    headers: dict
    body: bytes

    def json(self) -> Any:
        return json.loads(self.body.decode("utf-8") or "null")

    def header(self, name: str, default: str = "") -> str:
        """Case-insensitive header lookup."""
        n = name.lower()
        for k, v in (self.headers or {}).items():
            if str(k).lower() == n:
                return v
        return default

    @property
    def text(self) -> str:
        return self.body.decode("utf-8", "replace")


class Transport:
    """``send`` follows redirects by default. ``follow_redirects=False`` returns the 3xx response
    itself (status + Location header) so a caller can read where a redirect points without
    fetching the target."""

    def send(self, method: str, url: str, headers: dict, body: bytes | None, timeout: float,
             follow_redirects: bool = True) -> Response:
        raise NotImplementedError


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D401 - urllib hook
        return None  # urllib then raises HTTPError carrying the 3xx status and its headers


class HttpTransport(Transport):
    """Real network via urllib. Honours HTTPS_PROXY from the environment."""

    def send(self, method, url, headers, body, timeout, follow_redirects=True):
        req = urllib.request.Request(url, data=body, method=method, headers=headers)
        if follow_redirects:
            opener = urllib.request.urlopen
        else:  # default handlers (proxy, TLS) plus one that stops at the first redirect
            opener = urllib.request.build_opener(_NoRedirect).open
        try:
            with opener(req, timeout=timeout) as r:  # nosec - URL built by connector
                return Response(r.status, dict(r.headers), r.read())
        except urllib.error.HTTPError as e:
            try:
                return Response(e.code, dict(e.headers or {}), e.read() or b"")
            finally:
                e.close()
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            raise ConnectorError(f"{method} {redact_url(url)}: {e}") from e


Handler = Callable[[str, str, dict, dict, bytes | None], "Response | tuple"]


class MockTransport(Transport):
    """In-process mock. Handlers are registered per host:
    ``handler(method, path, query: dict, headers: dict, body: bytes|None) -> Response | (status, obj)``.
    Unregistered hosts return 404 so a test can never leak to the real network."""

    def __init__(self) -> None:
        self.handlers: dict[str, Handler] = {}
        self.log: list[dict] = []

    def register(self, host: str, handler: Handler) -> None:
        self.handlers[host.lower()] = handler

    def send(self, method, url, headers, body, timeout, follow_redirects=True):
        # mock handlers never follow redirects: a 3xx comes back as-is either way
        u = urllib.parse.urlsplit(url)
        host = (u.hostname or "").lower()
        q = dict(urllib.parse.parse_qsl(u.query, keep_blank_values=True))
        self.log.append({"method": method, "url": redact_url(url)})
        h = self.handlers.get(host) or self.handlers.get(host.removeprefix("www."))
        if not h:
            return Response(404, {}, b'{"error":"mock: no handler for host"}')
        res = h(method, u.path or "/", q, {k.lower(): v for k, v in headers.items()}, body)
        if isinstance(res, Response):
            return res
        status, obj = res
        if isinstance(obj, (bytes, str)):
            data = obj.encode() if isinstance(obj, str) else obj
            return Response(status, {"content-type": "text/html"}, data)
        return Response(status, {"content-type": "application/json"}, json.dumps(obj).encode())


# --------------------------------------------------------------------------- helpers
def redact_url(url: str) -> str:
    u = urllib.parse.urlsplit(url)
    if not u.query:
        return url
    q = [(k, "REDACTED" if k.lower() in SECRET_QUERY else v)
         for k, v in urllib.parse.parse_qsl(u.query, keep_blank_values=True)]
    return urllib.parse.urlunsplit((u.scheme, u.netloc, u.path, urllib.parse.urlencode(q), u.fragment))


def redact_headers(h: dict) -> dict:
    return {k: ("REDACTED" if k.lower() in SECRET_HEADERS else v) for k, v in h.items()}


def sha(data: bytes | None) -> str | None:
    return hashlib.sha256(data).hexdigest() if data else None


# --------------------------------------------------------------------------- connector
class Connector:
    """Base class. Subclasses build requests and call ``self.call``."""

    name = "base"
    rate_per_sec = 5.0

    def __init__(self, mode: str = "dry-run", transport: Transport | None = None,
                 audit_dir: str | Path | None = None, budget: Budget | None = None,
                 timeout: float = 60.0) -> None:
        if mode not in MODES:
            raise ValueError(f"mode must be one of {MODES}")
        self.mode = mode
        self.transport = transport or HttpTransport()
        self.audit_dir = Path(audit_dir) if audit_dir else None
        self.budget = budget or Budget()
        self.timeout = timeout
        self.planned: list[dict] = []
        self._last = 0.0
        if self.audit_dir:
            self.audit_dir.mkdir(parents=True, exist_ok=True)

    # -- audit + journal ----------------------------------------------------
    def _audit(self, entry: dict) -> None:
        if not self.audit_dir:
            return
        entry = {"ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "connector": self.name,
                 "mode": self.mode, **entry}
        with open(self.audit_dir / "audit.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps(entry, sort_keys=True) + "\n")

    def journal(self, op_id: str, undo: dict, before: Any = None) -> None:
        """Record how to undo an applied write. ``undo`` = {method, url, body(json)}."""
        if not self.audit_dir:
            return
        with open(self.audit_dir / "journal.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps({"op_id": op_id, "connector": self.name, "undo": undo,
                                "before": before}, sort_keys=True) + "\n")

    def _throttle(self) -> None:
        if isinstance(self.transport, MockTransport) or self.rate_per_sec <= 0:
            return
        gap = 1.0 / self.rate_per_sec - (time.monotonic() - self._last)
        if gap > 0:
            time.sleep(gap)
        self._last = time.monotonic()

    # -- the one call path ---------------------------------------------------
    def call(self, method: str, url: str, headers: dict | None = None, body: Any = None,
             mutating: bool | None = None, cost: float = 0.0, op: str = "",
             follow_redirects: bool = True) -> Response | None:
        """Send (or plan) one request. ``mutating`` defaults to method != GET.
        Returns None for a planned write in dry-run."""
        headers = {"User-Agent": USER_AGENT, **(headers or {})}
        data: bytes | None
        if body is None:
            data = None
        elif isinstance(body, (bytes, str)):
            data = body.encode() if isinstance(body, str) else body
        else:
            data = json.dumps(body).encode()
            headers.setdefault("Content-Type", "application/json")
        if mutating is None:
            mutating = method.upper() != "GET"
        entry = {"op": op, "method": method, "url": redact_url(url), "headers": redact_headers(headers),
                 "body_sha256": sha(data), "mutating": mutating, "est_cost_usd": cost}
        if mutating and self.mode == "dry-run":
            plan = {**entry, "body": body if not isinstance(body, bytes) else None}
            self.planned.append(plan)
            self._audit({**entry, "status": "planned"})
            return None
        self.budget.check(cost, self.name)
        self._throttle()
        try:
            if follow_redirects:
                res = self.transport.send(method, url, headers, data, self.timeout)
            else:
                res = self.transport.send(method, url, headers, data, self.timeout, follow_redirects=False)
        except ConnectorError as e:
            self._audit({**entry, "status": "error", "error": str(e)})
            raise
        self.budget.charge(cost, self.name)
        self._audit({**entry, "status": res.status, "resp_sha256": sha(res.body)})
        return res


def rollback(audit_dir: str | Path, transport: Transport, only: str | None = None) -> list[dict]:
    """Replay journalled undo operations newest-first. Returns per-op results."""
    jpath = Path(audit_dir) / "journal.jsonl"
    if not jpath.exists():
        return []
    ops = [json.loads(line) for line in jpath.read_text().splitlines() if line.strip()]
    conn = Connector(mode="rollback", transport=transport, audit_dir=audit_dir)
    out = []
    for o in reversed(ops):
        if only and o["connector"] != only:
            continue
        conn.name = o["connector"]
        u = o["undo"]
        res = conn.call(u["method"], u["url"], u.get("headers"), u.get("body"), mutating=True,
                        op=f"undo:{o['op_id']}")
        out.append({"op_id": o["op_id"], "status": res.status if res else None})
    jpath.rename(jpath.with_suffix(".rolled-back.jsonl"))
    return out
