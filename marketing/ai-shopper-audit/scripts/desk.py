#!/usr/bin/env python3
"""One page to watch the whole thing run: who gets written to and why, what was cut, who replied, what is left to set up.

  desk.py --audits DIR --config campaign.json                 writes DIR/desk/index.html and DIR/desk/reports/
  desk.py --audits DIR --config campaign.json --serve 8080    one web link that updates by itself, behind DESK_PASSWORD

The link must be served over https (a host such as Render adds it). The password needs 12 or more characters.

batch.py and campaign.py write it again by themselves after every pass. It only shows; it never sends or changes
anything. It holds real companies' data, so share it only with people you work with.
"""
from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import math
import os
import re
import sqlite3
import sys
import threading
import time
import urllib.parse
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
from store_io import rj  # noqa: E402

TEMPLATE = Path(__file__).resolve().parent.parent / "assets/desk.html"
MOST = 300                                     # stores shown in full; older ones are only counted
KEEP = {"warm": 0, "replied": 1, "look": 2, "ready": 3, "waiting": 3, "emailed": 4, "finished": 5, "closed": 6, "skipped": 7, "retry": 8}


def cuts(row: dict, fd: dict) -> list[str]:
    """What was found but not sent, in plain words."""
    out = list(row.get("cut") or [])
    for f in fd.get("findings", []):
        if not f["include"]:
            rows = "; ".join(" / ".join(map(str, r)) for r in (f.get("table") or {}).get("rows", [])[:3])
            out.append(f["title"] + (f" ({f['cut']})" if f.get("cut") else f": {rows}" if rows else ""))
    return out


def store(row: dict, root: Path, lead: dict | None, auto: bool) -> dict:
    d, r = root / row["host"], {"host": row["host"], "brand": row.get("brand") or row["host"], "why": row["why"], "score": row["score"], "checked": row["checked"]}
    if lead and lead["status"] not in ("waiting", "approved"):
        r["state"] = {"active": "emailed", "changed": "look"}.get(lead["status"], lead["status"])
        r.update(why=lead["why"], touch=lead["touch"], due=lead["due"])
    elif row["status"] == "ready":
        r["state"] = "ready" if auto or lead and lead["status"] == "approved" else "waiting"
        if lead and lead["why"]:
            r["why"] = lead["why"]
    else:
        r["state"] = {"review": "look", "left out": "skipped"}.get(row["status"], "retry")
    fd = rj(d / "findings.json") if row["status"] in ("ready", "review") else None
    r["cut"] = cuts(row, fd or {})
    hook = next((f for f in (fd or {}).get("findings", []) if f["type"] == fd["hook"]), None)
    mail = d / "email.md"
    if not hook or not mail.exists():
        return r
    head, body = mail.read_text(encoding="utf-8").split("\n\n", 1)
    subject = re.search(r"^\*\*Subject:\*\* (.+)$", head, re.M)
    look = {**(rj(d / "evidence.json") or {"style": {"guess": {}}})["style"]["guess"], **(rj(d / "theme.json") or {})}
    q = (hook.get("quotes") or [{}])[0]
    r.update(q=hook["hook"]["question"], a=hook["hook"]["answer"], says=q.get("quote", ""), url=q.get("url", ""), to=row.get("email", ""),
             points=[f["title"] for f in fd["findings"] if f["include"]], colours=[c for c in (look.get(k) for k in ("dark", "accent", "soft", "paper")) if re.fullmatch(r"#[0-9a-f]{6}", str(c), re.I)],
             note=row.get("note", ""), attach=bool(row.get("attach", True)), mails=[[subject.group(1) if subject else "", body.replace("**", "").strip()]]
             + [["", (d / f"followup{n}.md").read_text(encoding="utf-8").strip()] for n in (1, 2) if (d / f"followup{n}.md").exists()])
    return r


def setup(cfg: dict, checked: int, sent: int) -> list[dict]:
    """What still stands between here and the first real email. "real" means not the made-up .example values."""
    def real(x) -> bool:
        return bool(x) and ".example" not in json.dumps(x)
    who, goal = cfg.get("sender", {}), int(cfg.get("per_day", 50))
    boxes = [b for b in cfg.get("mailboxes", []) if real(b)]
    need = math.ceil(goal / int((cfg.get("mailboxes") or [{}])[0].get("max", 40)))
    new = math.ceil(goal / (1 + len(cfg.get("follow_up_days", [3, 5])[:2])))
    note = cfg.get("notify", {})
    return [{"t": "Your name, agency, website and mailing address", "s": "They sign every email. US law asks for the address.", "ok": all(who.get(k) for k in ("name", "agency", "website", "address")) and real(who)},
            {"t": f"Mailboxes: {len(boxes)} of {need}", "s": f"{need} are needed for {goal:,} a day. You can start with fewer. The provider must allow cold business email.", "ok": len(boxes) >= need},
            {"t": "Where warm-lead alerts go", "s": "An email address, or a Slack or Discord channel.", "ok": real(note.get("email")) or bool(os.environ.get(note.get("webhook_env") or "", ""))},
            {"t": "A small computer that is always on", "s": "It sends through the day and reads the replies.", "ok": sent > 0},
            {"t": "A list of stores", "s": f"About {new} good ones a working day at full speed. {checked:,} checked so far.", "ok": checked >= new},
            {"t": "A search account (optional)", "s": "Adds who comes up when buyers search. The rest works without it.", "ok": bool(os.environ.get("BRAVE_SEARCH_KEY"))}]


def collect(root: Path, cfg: dict, now: datetime) -> dict:
    rows, leads, replies, sent, today = rj(root / "batch.json", []), {}, [], 0, 0
    if (root / "campaign.db").exists():
        db = sqlite3.connect(f"{(root / 'campaign.db').resolve().as_uri()}?mode=ro", uri=True, timeout=10)
        db.row_factory = sqlite3.Row
        try:
            leads = {r["host"]: dict(r) for r in db.execute("select * from lead")}
            replies = [dict(r) for r in db.execute("select r.host,r.kind,r.sender,r.body,r.at,r.mailbox,l.brand from reply r join lead l on l.host=r.host where r.kind in ('hot','reply') order by r.id desc limit 200")]
            a = now.astimezone(ZoneInfo(cfg.get("timezone", "UTC"))).replace(hour=0, minute=0, second=0, microsecond=0)
            sent = db.execute("select count(*) from mail where state='sent'").fetchone()[0]
            wrote = db.execute("select count(distinct host) from mail where state='sent'").fetchone()[0]
            today = db.execute("select count(*) from mail where state='sent' and at>=? and at<?", (a.astimezone(timezone.utc).isoformat(), (a + timedelta(days=1)).astimezone(timezone.utc).isoformat())).fetchone()[0]
        except sqlite3.OperationalError:
            wrote = 0                                            # a campaign that has not started yet
        finally:
            db.close()
    else:
        wrote = 0
    auto, warm = cfg.get("approval") == "auto", {r["host"] for r in replies if r["kind"] == "hot"}
    light = [(r, leads.get(r["host"])) for r in rows]
    n = {"checked": len(rows), "good": sum(r["status"] in ("ready", "review") for r in rows), "wrote": wrote, "sent": sent, "today": today,
         "replied": len({r["host"] for r in replies}), "warm": len(warm)}
    full = [store(r, root, le, auto) for r, le in light[-MOST:]]
    kept = {r["host"] for r, _ in light[-MOST:]}
    full += [store(r, root, le, auto) for r, le in light[:-MOST] if r["host"] not in kept and le and le["status"] in ("replied", "active", "approved")][:MOST]
    for s in full:
        s["state"] = "warm" if s["host"] in warm else s["state"]
    full.sort(key=lambda s: (KEEP.get(s["state"], 9), -s["score"]))
    for r in replies:
        r["body"] = r["body"][:1500]
    h = cfg.get("hours", [8, 17])
    return {"agency": cfg.get("sender", {}).get("agency") or "Outreach", "sample": ".example" in json.dumps(cfg.get("sender", {})), "auto": auto, "at": now.isoformat(timespec="minutes"),
            "n": n, "services": [{k: str(x.get(k) or "") for k in ("name", "what", "get")} for x in cfg.get("services", []) if x.get("name")], "stores": full, "replies": replies, "setup": setup(cfg, len(rows), sent), "perDay": int(cfg.get("per_day", 50)), "gaps": cfg.get("follow_up_days", [3, 5])[:2],
            "hours": h, "zone": cfg.get("timezone", "UTC").split("/")[-1].replace("_", " "), "older": len(rows) - len(full)}


def write(root: Path, cfg: dict, now: datetime | None = None) -> Path:
    data = collect(root, cfg, now or datetime.now(timezone.utc))
    out = root / "desk"
    (out / "reports").mkdir(parents=True, exist_ok=True)
    for s in data["stores"]:
        src, dst = root / s["host"] / "report.html", out / "reports" / f"{s['host']}.html"
        if s.get("mails") and src.exists():
            if not dst.exists() or dst.stat().st_mtime < src.stat().st_mtime:
                dst.write_bytes(src.read_bytes())
            s["report"] = f"reports/{dst.name}"
    page = out / "index.html"
    text = json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")      # so nothing a store wrote can end the script tag
    tmp = page.with_suffix(f".{os.getpid()}-{threading.get_ident()}.tmp")      # batch and campaign may both be writing
    tmp.write_text(TEMPLATE.read_text(encoding="utf-8").replace("__DATA__", text), encoding="utf-8")
    tmp.replace(page)
    return page


SIGNED_IN = 30 * 86400
LOGIN = """<body><div class="desktop"><form method="post" action="/login" class="tile" style="cursor:default;width:min(320px,100%);gap:14px;padding:26px;margin:18vh auto 0">
<div class="side-brand" style="padding:0"><div class="app-icon" aria-hidden="true"></div><div><b>Outreach</b><span>Private page</span></div></div>
<label for="p">Password</label><input id="p" name="p" type="password" autocomplete="current-password" required autofocus style="font-size:16px;border:0;border-radius:10px;padding:10px 12px;background:var(--fill);width:100%">
__WRONG__<button class="btn primary" style="min-height:40px">Open</button></form></div></body></html>"""


class Desk:
    """The page as it is right now, drawn again at most every 20 seconds however many people have it open."""

    def __init__(self, root: Path, cfg: dict, password: str):
        if len(password) < 12:
            raise SystemExit("error: set DESK_PASSWORD to 12 or more characters. The page holds real companies' data")
        self.root, self.cfg, self.key = root, cfg, hashlib.scrypt(password.encode(), salt=b"outreach-desk", n=2**14, r=8, p=1)
        self.password, self.lock, self.slow, self.at = password.encode(), threading.Lock(), threading.Lock(), 0.0

    def fresh(self) -> None:
        with self.lock:
            if time.monotonic() - self.at > 20 or not self.at:
                write(self.root, self.cfg)
                self.at = time.monotonic()

    def page(self) -> str:
        self.fresh()
        return (self.root / "desk/index.html").read_text(encoding="utf-8")

    def ticket(self, until: int) -> str:
        return f"{until}.{hmac.new(self.key, str(until).encode(), 'sha256').hexdigest()}"

    def known(self, cookies: str) -> bool:
        m = re.search(r"(?:^|;\s*)desk=(\d{1,12})\.([0-9a-f]{64})(?:;|$)", cookies or "")
        return bool(m) and int(m.group(1)) > time.time() and hmac.compare_digest(self.ticket(int(m.group(1))), f"{m.group(1)}.{m.group(2)}")

    def right(self, guess: str) -> bool:
        with self.slow:                                          # one guess a second for everyone together, so guessing is hopeless
            time.sleep(1)
            return hmac.compare_digest(guess.encode(), self.password)


def handler(desk: Desk) -> type:
    class H(BaseHTTPRequestHandler):
        server_version, sys_version, timeout = "desk", "", 20

        def reply(self, code: int, body: str | bytes = b"", kind: str = "text/html; charset=utf-8", **more) -> None:
            body = body.encode() if isinstance(body, str) else body
            self.send_response(code)
            for k, v in {"Content-Type": kind, "Content-Length": str(len(body)), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN",
                         "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow", "Strict-Transport-Security": "max-age=31536000",
                         "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-src 'self'; form-action 'self'; base-uri 'none'",
                         **{k.replace("_", "-"): v for k, v in more.items()}}.items():
                self.send_header(k, v)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def login(self, wrong: bool = False) -> None:
            head = TEMPLATE.read_text(encoding="utf-8").split("</head>")[0]
            self.reply(401 if wrong else 200, head + "</head>" + LOGIN.replace("__WRONG__", '<p role="alert" style="margin:0;color:var(--red)">That’s not it. Try again.</p>' if wrong else ""))

        def do_GET(self) -> None:
            path = urllib.parse.urlsplit(self.path).path
            if path == "/health":
                return self.reply(200, "ok", "text/plain")
            if not desk.known(self.headers.get("Cookie", "")):
                return self.login() if path == "/" else self.reply(401, "sign in first", "text/plain")
            if path == "/":
                return self.reply(200, desk.page().replace('<html lang="en">', '<html lang="en" data-live="1">', 1))
            if path == "/data.json":
                return self.reply(200, desk.page().split('id="data">', 1)[1].split("</script>", 1)[0], "application/json")
            m = re.fullmatch(r"/reports/([a-z0-9][a-z0-9.-]*\.html)", path)
            f = desk.root / "desk/reports" / m.group(1) if m else None
            return self.reply(200, f.read_bytes()) if f and f.is_file() else self.reply(404, "not here", "text/plain")
        do_HEAD = do_GET

        def do_POST(self) -> None:
            n = self.headers.get("Content-Length", "")
            if self.path != "/login" or not n.isdigit() or int(n) > 2000:
                return self.reply(404, "not here", "text/plain")
            guess = urllib.parse.parse_qs(self.rfile.read(int(n)).decode("utf-8", "replace")).get("p", [""])[0]
            if not desk.right(guess):
                return self.login(wrong=True)
            return self.reply(303, Location="/", Set_Cookie=f"desk={desk.ticket(int(time.time()) + SIGNED_IN)}; Max-Age={SIGNED_IN}; Path=/; HttpOnly; Secure; SameSite=Strict")

        def log_message(self, *a) -> None:                       # addresses of the people who look stay out of the logs
            pass
    return H


def serve(root: Path, cfg: dict, port: int) -> ThreadingHTTPServer:
    """Starts answering in the background and returns the server."""
    s = ThreadingHTTPServer(("0.0.0.0", port), handler(Desk(root, cfg, os.environ.get("DESK_PASSWORD", ""))))
    s.daemon_threads = True
    threading.Thread(target=s.serve_forever, daemon=True).start()
    print(f"desk page: port {s.server_port}", flush=True)
    return s


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--audits", type=Path, required=True, help="the folder batch.py filled")
    ap.add_argument("--config", type=Path)
    ap.add_argument("--json", action="store_true", help="print the page's data instead")
    ap.add_argument("--serve", type=int, metavar="PORT", help="keep the page online and up to date until stopped")
    a = ap.parse_args()
    cfg = (rj(a.config) if a.config else {}) or {}
    if a.serve is not None:
        serve(a.audits, cfg, a.serve)
        threading.Event().wait()
    if not (a.audits / "batch.json").exists():
        ap.error(f"no batch.json in {a.audits}: run batch.py first")
    print(json.dumps(collect(a.audits, cfg, datetime.now(timezone.utc)), indent=1, ensure_ascii=False) if a.json else write(a.audits, cfg))
    return 0


if __name__ == "__main__":
    sys.exit(main())
