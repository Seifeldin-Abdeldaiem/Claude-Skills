#!/usr/bin/env python3
"""Shared helpers: polite read-only fetching, the store's AI agent tool, and text clean-up.

The agent tool is the MCP endpoint a store advertises at /.well-known/ucp. Only the tools in
READ_ONLY can ever be called, so this skill cannot open a cart, start a checkout or read an order.
"""
from __future__ import annotations

import csv
import html
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from pathlib import Path

UA = "Mozilla/5.0 (compatible; StoreAudit/1.0)"
READ_ONLY = {"ask_business", "search_catalog", "lookup_catalog", "get_product"}
# Shopify's published example profile for testing agents. Pass your own with --agent-profile.
PROFILE = "https://shopify.dev/ucp/agent-profiles/examples/2026-08-25/valid-with-capabilities.json"
SILENT = re.compile(
    r"\b(?:do|does|did)(?:n[’']t| not) (?:\w+ )?(?:specify|say|state|mention|provide|indicate|list|"
    r"(?:include|have|contain) (?:any |enough )?(?:information|details))"
    r"|\bno (?:\w+ )?(?:information|details)\b|\b(?:is|are)(?:n[’']t| not) (?:specified|provided|listed|mentioned|stated)"
    r"|\b(?:could(?:n[’']t| not)|cannot|can[’']t|unable to|not able to) (?:find|confirm|determine|verify|answer)", re.I)

# "Can't be answered right now" is the tool having a bad minute, not the store missing a fact.
BUSY = re.compile(r"\b(?:right now|at the moment|at this time|temporar\w+|try again|unavailable|went wrong|an error)\b", re.I)


def rj(p, default=None):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default
    except ValueError as e:
        sys.exit(f"error: {p} is not valid JSON: {e}")


def jw(p, d) -> None:
    Path(p).parent.mkdir(parents=True, exist_ok=True)
    tmp = Path(f"{p}.{os.getpid()}-{threading.get_ident()}.tmp")       # swapped in whole, so a reader never sees half a file
    tmp.write_text(json.dumps(d, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(p)


def read_list(p: Path) -> list[dict]:
    """Stores from a text file (one address a line) or a CSV (store, and optionally email, first_name, note, country)."""
    lines = [x for x in p.read_text(encoding="utf-8-sig").splitlines() if x.strip() and not x.lstrip().startswith("#")]
    if lines and re.search(r"\b(?:store|website|url|domain)\b", lines[0].lower()) and "." not in lines[0]:
        rows = [{(k or "").strip().lower().replace(" ", "_"): (v or "").strip() for k, v in r.items() if isinstance(v, str)} for r in csv.DictReader(lines)]
        rows = [{**r, "store": next((r[k] for k in ("store", "website", "url", "domain") if r.get(k)), "")} for r in rows]
    else:
        rows = [{"store": x.split(",")[0].strip()} for x in lines]
    return list({r["store"].lower(): r for r in rows if r["store"]}.values())


def visible_text(raw: str) -> str:
    """Text a simple crawler gets: tags stripped, scripts dropped, elements hidden by CSS still included."""
    raw = re.sub(r"<!--.*?-->|<(script|style|noscript|template)\b.*?</\1\s*>", " ", raw, flags=re.S | re.I)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", raw))).strip()


def norm(s: str) -> str:
    """Compare quotes without tripping over curly quotes, dashes, spacing or case."""
    for a, b in (("’", "'"), ("‘", "'"), ("“", '"'), ("”", '"'), ("–", "-"), ("—", "-"), ("\u00a0", " ")):
        s = s.replace(a, b)
    return re.sub(r"\s+", " ", s).strip().lower()


def silent(answer: str, site_says: str = "") -> bool:
    """True when the tool said it does not know. An answer that also gives the site's value is an answer."""
    if site_says and norm(site_says) in norm(answer) and not re.search(r"\bwhether\b", answer, re.I):
        return False
    return bool(SILENT.search(answer or ""))


def busy(answer: str) -> bool:
    """A short 'not now' reply. A real answer can mention stock being unavailable, so facts and links don't count."""
    return bool(BUSY.search(answer) and len(answer) < 120 and not re.search(r"\d|specif|@", answer))


class Store:
    """One store, live or from a fixture file ({"pages": {url: body}, "answers": {question: answer}})."""

    def __init__(self, url: str, fixture: str | None = None, delay: float = 0.5, profile: str = PROFILE):
        p = urllib.parse.urlparse(url if "//" in url else "https://" + url)
        if p.scheme not in ("http", "https") or not p.hostname:
            raise ValueError(f"not a store address: {url}")
        self.root, self.host = f"{p.scheme}://{p.netloc}", p.hostname.removeprefix("www.")
        self.fx = rj(fixture) if fixture else None
        if fixture and self.fx is None:
            raise ValueError(f"fixture not found: {fixture}")
        self.delay, self.profile, self._robots, self._last = delay, profile, None, 0.0

    def _open(self, req) -> tuple[int, str]:
        time.sleep(max(0.0, self.delay - (time.time() - self._last)))
        self._last = time.time()
        try:
            with urllib.request.urlopen(req, timeout=25) as r:
                return r.status, r.read(6_000_000).decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            return e.code, ""
        except (urllib.error.URLError, OSError, ValueError) as e:
            print(f"warning: {getattr(req, 'full_url', req)}: {e}", file=sys.stderr)
            return 0, ""

    def allowed(self, url: str) -> bool:
        if self._robots is None:
            self._robots = urllib.robotparser.RobotFileParser()
            code, body = self.get("/robots.txt", check=False)
            self._robots.parse(body.splitlines() if code == 200 else [])
        return self._robots.can_fetch(UA, url)

    def get(self, path: str, check: bool = True) -> tuple[int, str]:
        url = urllib.parse.urljoin(self.root + "/", path)
        if (urllib.parse.urlparse(url).hostname or "").removeprefix("www.") != self.host:
            return 0, ""                       # never wander off the store
        if self.fx is not None:
            b = self.fx["pages"].get(url)
            return (404, "") if b is None else (200, b if isinstance(b, str) else json.dumps(b))
        if check and not self.allowed(url):
            print(f"skipped (robots.txt): {url}", file=sys.stderr)
            return 0, ""
        return self._open(urllib.request.Request(url, headers={"User-Agent": UA}))

    def products(self, most: int = 1000) -> list[dict]:
        """The public catalogue. A page too big to read whole is asked for again in smaller pieces."""
        out, page, size = [], 1, 250
        while len(out) < most:
            body = self.get(f"/products.json?limit={size}&page={page}")[1]
            try:
                batch = json.loads(body or "{}").get("products", [])
            except ValueError:
                if size == 250 and page == 1 and len(body) > 1_000_000:
                    size = 50
                    continue
                break
            out += batch
            if len(batch) < size:
                break
            page += 1
        return out

    # --- the store's own AI agent tool -------------------------------------------------------
    def agent_tools(self) -> list[str]:
        if self.fx is not None:
            return ["ask_business"] if self.fx.get("answers") else []
        code, body = self.get("/.well-known/ucp", check=False)
        if code != 200 or "mcp" not in body:
            return []
        try:
            return [t["name"] for t in self._rpc("tools/list", {})["result"]["tools"]]
        except (KeyError, TypeError):
            return []

    def _rpc(self, method: str, params: dict) -> dict:
        body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
        _, out = self._open(urllib.request.Request(self.root + "/api/ucp/mcp", body, {
            "Content-Type": "application/json", "Accept": "application/json, text/event-stream", "User-Agent": UA}))
        m = re.search(r"^data:\s*(\{.*)$", out, re.M)      # server-sent-event framing
        try:
            return json.loads(m.group(1) if m else out)
        except ValueError:
            return {}

    def call(self, tool: str, args: dict) -> dict:
        if tool not in READ_ONLY:
            raise PermissionError(f"{tool} is not a read-only tool; this skill never touches carts, checkouts or orders")
        r = self._rpc("tools/call", {"name": tool, "arguments": {"meta": {"ucp-agent": {"profile": self.profile}}, **args}})
        res = r.get("result") or {}
        if res.get("structuredContent"):
            return res["structuredContent"]
        try:
            return json.loads(res["content"][0]["text"])
        except (KeyError, IndexError, TypeError, ValueError):
            return {}

    def ask(self, question: str, product: str = "") -> str:
        """The tool's word-for-word answer, or '' when it gave none (an error is not a finding).

        product: a Shopify product id. Without it the tool answers from store information only and says "not
        specified" about facts that are in the product data, so a product question asked without it proves nothing.
        """
        if self.fx is not None:
            a = self.fx.get("answers", {}).get(question, "")
            return "" if busy(a) else a
        for wait in (0, 3, 6):
            time.sleep(wait)
            q = {"query": question, **({"ids": [f"gid://shopify/Product/{product}"]} if product else {})}
            a = self.call("ask_business", {"ask": q}).get("answer") or {}
            a = (a.get("plain") or "") if isinstance(a, dict) else str(a)
            if a and not busy(a):
                return a
        return ""
