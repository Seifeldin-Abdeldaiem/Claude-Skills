#!/usr/bin/env python3
"""notify.py - operator notifications for GEO Swarm (stdlib only).

Every notification is written as an RFC 5322 .eml file to GEO_HOME/outbox/ (open it in any mail
client, or let a mail-forwarder pick it up). It is ALSO sent by SMTP only when GEO_NOTIFY_SMTP=1
and GEO_NOTIFY_SMTP_HOST / _USER / _PASSWORD are set (STARTTLS, port GEO_NOTIFY_SMTP_PORT or 587).
These are the operator's own notification credentials, separate from any client's outreach
mailbox. Notifications carry paths, counts and statuses - never credentials.

    notify.py --home DIR --to ops@agency.example --kind ready --client acme --text "..."

Kinds: ready, blocked, spend_cap, verify_failed, run_failed, executed, stopped, error, custom.

Exit codes: 0 written (and sent, if enabled) · 1 written but SMTP send failed · 2 bad arguments.
"""
from __future__ import annotations

import argparse
import os
import re
import smtplib
import ssl
import sys
import time
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from pathlib import Path

SUBJECTS = {
    "ready": "Click 1 ready for approval: {client}",
    "blocked": "Gate blocked: {client}",
    "spend_cap": "Spend cap hit: {client}",
    "verify_failed": "Verify failed, rolled back: {client}",
    "run_failed": "Click 1 run failed: {client}",
    "executed": "Changes applied: {client}",
    "stopped": "Execution stopped (rate limit / cap): {client}",
    "error": "GEO ops error: {client}",
    "custom": "GEO ops: {client}",
}


def _slug(s: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "-", s or "ops").strip("-")[:60] or "ops"


def notify(home: Path, to: str, kind: str, client: str, text: str, subject: str | None = None,
           env: dict | None = None, smtp_factory=smtplib.SMTP) -> dict:
    env = dict(os.environ if env is None else env)
    if kind not in SUBJECTS:
        raise ValueError(f"unknown kind {kind!r} ({', '.join(SUBJECTS)})")
    to = to or env.get("GEO_OPERATOR_EMAIL", "").strip() or "operator@localhost"
    frm = env.get("GEO_NOTIFY_FROM", "").strip() or env.get("GEO_NOTIFY_SMTP_USER", "").strip() or "geo-ops@localhost"
    m = EmailMessage()
    m["From"] = frm
    m["To"] = to
    m["Subject"] = subject or ("[GEO] " + SUBJECTS[kind].format(client=client or "ops"))
    m["Date"] = formatdate(localtime=False)
    m["Message-ID"] = make_msgid(domain="geo-ops.local")
    m["X-GEO-Kind"] = kind
    m["X-GEO-Client"] = client or ""
    m.set_content(text.rstrip() + "\n\n-- \nGEO ops (automated). Nothing in this message needs a reply.\n", cte="8bit")
    outbox = Path(home) / "outbox"
    outbox.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    path = outbox / f"{stamp}-{_slug(client)}-{kind}.eml"
    n = 1
    while path.exists():
        path = outbox / f"{stamp}-{_slug(client)}-{kind}-{n}.eml"
        n += 1
    path.write_bytes(m.as_bytes())
    res = {"eml": str(path), "to": to, "subject": m["Subject"], "sent": False}
    if env.get("GEO_NOTIFY_SMTP", "").strip() == "1":
        host = env.get("GEO_NOTIFY_SMTP_HOST", "").strip()
        user = env.get("GEO_NOTIFY_SMTP_USER", "").strip()
        pw = env.get("GEO_NOTIFY_SMTP_PASSWORD", "")
        if not (host and user and pw):
            res["error"] = "GEO_NOTIFY_SMTP=1 but GEO_NOTIFY_SMTP_HOST/_USER/_PASSWORD are not all set"
            return res
        try:
            with smtp_factory(host, int(env.get("GEO_NOTIFY_SMTP_PORT") or 587), timeout=30) as s:
                s.starttls(context=ssl.create_default_context())
                s.login(user, pw)
                s.send_message(m)
            res["sent"] = True
        except (smtplib.SMTPException, OSError) as e:
            res["error"] = f"SMTP send failed: {type(e).__name__}"
    return res


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--home", default=os.environ.get("GEO_HOME") or str(Path(__file__).resolve().parents[2]))
    ap.add_argument("--to", default="")
    ap.add_argument("--kind", default="custom", choices=sorted(SUBJECTS))
    ap.add_argument("--client", default="ops")
    ap.add_argument("--subject")
    ap.add_argument("--text", required=True)
    a = ap.parse_args(argv)
    res = notify(Path(a.home), a.to, a.kind, a.client, a.text, a.subject)
    print(f"wrote {res['eml']}" + (" and sent" if res["sent"] else "") + (f" ({res['error']})" if res.get("error") else ""))
    return 1 if res.get("error") else 0


if __name__ == "__main__":
    sys.exit(main())
