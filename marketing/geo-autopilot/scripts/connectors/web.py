#!/usr/bin/env python3
"""Research fetcher: GETs public pages for the Source Mapper and PR Researcher.

* Checks robots.txt for every host (urllib.robotparser) and skips disallowed URLs.
* One request per host per ``min_interval`` seconds.
* Page text is data. It is returned as-is and never interpreted as instructions.

``mock_web(transport, web_dir)`` serves a fixture's ``web/<host>/<path>.html``
tree (plus an optional ``robots.txt`` per host) so research runs offline.
"""
from __future__ import annotations

import time
import urllib.parse
import urllib.robotparser
from pathlib import Path

from .base import Connector, MockTransport, Transport, USER_AGENT


class WebFetcher(Connector):
    name = "web"

    def __init__(self, transport: Transport | None = None, audit_dir=None, min_interval: float = 2.0,
                 budget=None):
        super().__init__(mode="dry-run", transport=transport, audit_dir=audit_dir, budget=budget)
        self.min_interval = 0.0 if isinstance(self.transport, MockTransport) else min_interval
        self.robots: dict[str, urllib.robotparser.RobotFileParser | None] = {}
        self.last_hit: dict[str, float] = {}
        self.skipped: list[dict] = []

    def _robots(self, scheme: str, host: str):
        if host not in self.robots:
            rp = urllib.robotparser.RobotFileParser()
            res = self.call("GET", f"{scheme}://{host}/robots.txt", op="robots")
            if res is not None and res.status == 200:
                rp.parse(res.text.splitlines())
            elif res is not None and res.status in (401, 403):
                rp.disallow_all = True
            else:
                rp.allow_all = True
            self.robots[host] = rp
        return self.robots[host]

    def allowed(self, url: str) -> bool:
        u = urllib.parse.urlsplit(url)
        rp = self._robots(u.scheme or "https", u.netloc)
        return rp.can_fetch(USER_AGENT.split("/")[0], url) if rp else True

    def get(self, url: str) -> dict:
        u = urllib.parse.urlsplit(url)
        if u.scheme not in ("http", "https"):
            return {"url": url, "status": "skipped", "reason": "not http(s)"}
        if not self.allowed(url):
            self.skipped.append({"url": url, "reason": "robots.txt disallows"})
            return {"url": url, "status": "skipped", "reason": "robots.txt disallows"}
        wait = self.min_interval - (time.monotonic() - self.last_hit.get(u.netloc, -1e9))
        if wait > 0:
            time.sleep(wait)
        self.last_hit[u.netloc] = time.monotonic()
        res = self.call("GET", url, op="fetch")
        if res is None:
            return {"url": url, "status": "error"}
        return {"url": url, "status": res.status, "html": res.text if res.status == 200 else ""}


def mock_web(transport: MockTransport, web_dir: str | Path) -> list[str]:
    """Serve fixture pages. Returns the hosts registered."""
    root = Path(web_dir)
    hosts = []
    if not root.is_dir():
        return hosts
    for hdir in sorted(p for p in root.iterdir() if p.is_dir()):
        host = hdir.name

        def handler(method, path, q, h, body, hdir=hdir):
            if method != "GET":
                return 405, {"error": "read-only mock"}
            if path == "/robots.txt":
                f = hdir / "robots.txt"
                return (200, f.read_text()) if f.exists() else (404, "")
            rel = path.strip("/") or "index"
            for cand in (hdir / f"{rel}.html", hdir / rel / "index.html", hdir / rel):
                if cand.is_file():
                    return 200, cand.read_text()
            return 404, "<html><body>Not found</body></html>"
        transport.register(host, handler)
        hosts.append(host)
    return hosts
