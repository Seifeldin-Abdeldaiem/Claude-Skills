#!/usr/bin/env python3
"""Outbound email executor for approved PR / outreach sequences (SMTP or Gmail API).

Action (changeset ``connector: "email"``):
  send  {to, subject, body, sequence_id, touch, from_name, reply_to, send_after?}

Rules enforced on every send - none can be switched off by a changeset:
  * refuse in apply mode unless the sender domain passes SPF/DKIM: payload
    ``sender_domain_verified: true`` or env ``SENDER_DOMAIN_VERIFIED=1`` (dry-run always allowed);
  * never send to an address on ``RUN_DIR/suppression.json`` (list of addresses, or
    ``{"addresses": [...]}``), case-insensitive;
  * before every touch > 1, read the inbox for replies from the recipient; any reply STOPS the
    sequence, and a reply asking to stop is added to suppression.json;
  * rate limit (default 20 per rolling hour, ``--email-rate``); hitting it stops the run (exit 3);
  * every message carries a ``List-Unsubscribe`` header and a plain-language opt-out line;
  * emails cannot be unsent: each send is journalled as IRREVERSIBLE and reported as such.

Transport: Gmail API when ``GMAIL_OAUTH_TOKEN`` is set (or ``GEO_EMAIL_TRANSPORT=gmail``; always in
tests), else SMTP with STARTTLS (``SMTP_HOST``, ``SMTP_PORT``=587, ``SMTP_USER``, ``SMTP_PASSWORD``).
SMTP reply checks use IMAP over TLS (``IMAP_HOST``, same user/password). Sender address:
``GEO_SENDER_EMAIL`` (else SMTP_USER).

Threading (Gmail joins a sent message to a thread only when threadId is set, In-Reply-To and
References follow RFC 2822, and the Subject matches): every message gets a Message-ID we
generate; ``execution/email_threads.json`` keeps, per sequence and recipient, the Gmail thread
id, the base subject and the Message-IDs sent so far. Touch > 1 carries ``In-Reply-To`` (the
previous message, which for touch 2 is the first) and ``References`` (every earlier Message-ID,
first message first), and the first touch's subject prefixed ``Re: `` exactly once.

LIVE-VERIFY:
  * Gmail keeps the client-set Message-ID on ``messages/send`` (checked on the first live sequence).
  * Gmail ``users/me/messages/send`` with ``{raw, threadId}`` and ``users/me/messages?q=from:addr``
    + ``messages/{id}?format=metadata`` ``snippet`` field (scopes gmail.send + gmail.readonly).
  * IMAP ``SEARCH FROM`` against your provider; some providers need an app password.
"""
from __future__ import annotations

import base64
import json
import os
import re
import sys
import time
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    __package__ = "connectors"

from .base import sha  # noqa: E402
from .exec_base import ExecConnector, OpError, RateLimited, Refused, load_json  # noqa: E402

GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me"
OPT_OUT_LINE = ("If you'd rather not hear from me again, just reply \"unsubscribe\" and I won't "
                "contact you again.")
OPT_OUT_RX = re.compile(r"\b(unsubscribe|opt[ -]?out|stop (emailing|contacting)|remove me|no thanks|"
                        r"not interested|do not (email|contact))\b", re.I)


class EmailConnector(ExecConnector):
    name = "email"
    actions = ("send",)
    irreversible_actions = ("send",)
    rate_per_sec = 0  # the hourly limit below governs pacing

    def __init__(self, *a, rate_per_hour: int | None = None, **kw):
        super().__init__(*a, **kw)
        self.rate_per_hour = int(rate_per_hour or self.ctx.get("email_rate") or 20)
        self.run_dir = Path(self.ctx["run_dir"]) if self.ctx.get("run_dir") else None
        self.stopped: dict[str, str] = self.ctx.setdefault("stopped_sequences", {})
        # seq_key -> {"thread_id", "subject", "message_ids": [...]} (older runs stored a bare thread id)
        self.threads: dict[str, dict] = self.ctx.setdefault("email_threads", {})
        # state that must survive between executor runs: triage stops, thread ids, what already went out
        if self.run_dir:
            for k, v in (load_json(self.run_dir / "stopped_sequences.json", {}) or {}).items():
                self.stopped.setdefault(k, v if isinstance(v, str) else (v or {}).get("why", "stopped"))
        for k, v in (load_json(self._threads_path(), {}) or {}).items() if self._threads_path() else []:
            self.threads.setdefault(k, _thread_rec(v))

    def _threads_path(self) -> Path | None:
        return Path(self.audit_dir) / "email_threads.json" if self.audit_dir else None

    def already_sent(self) -> set[str]:
        if not self.audit_dir or not (Path(self.audit_dir) / "email_sent.jsonl").exists():
            return set()
        out = set()
        for line in (Path(self.audit_dir) / "email_sent.jsonl").read_text(encoding="utf-8").splitlines():
            try:
                out.add(json.loads(line)["op_id"])
            except (ValueError, KeyError):
                continue
        return out

    def today(self) -> str:
        return self.ctx.get("today") or os.environ.get("GEO_TODAY", "").strip() or time.strftime("%Y-%m-%d", time.gmtime())

    # -- config ---------------------------------------------------------------
    @property
    def via(self) -> str:
        if self.is_mock:
            return "gmail"
        want = os.environ.get("GEO_EMAIL_TRANSPORT", "").strip().lower()
        if want in ("gmail", "smtp"):
            return want
        return "gmail" if os.environ.get("GMAIL_OAUTH_TOKEN") else "smtp"

    def auth_headers(self):
        return {"Authorization": f"Bearer {self.secret('GMAIL_OAUTH_TOKEN')}"} if self.via == "gmail" else {}

    def sender(self) -> str:
        return os.environ.get("GEO_SENDER_EMAIL") or os.environ.get("SMTP_USER") or \
            ("outreach@store.example" if self.is_mock else "")

    def suppression(self) -> set[str]:
        if not self.run_dir:
            return set()
        data = load_json(self.run_dir / "suppression.json", [])
        if isinstance(data, dict):
            data = data.get("addresses", [])
        return {str(a).strip().lower() for a in data}

    def suppress(self, addr: str, reason: str) -> None:
        if not self.run_dir:
            return
        path = self.run_dir / "suppression.json"
        data = load_json(path, [])
        lst = data.get("addresses", []) if isinstance(data, dict) else data
        if addr.lower() not in {a.lower() for a in lst}:
            lst.append(addr.lower())
        out = {**data, "addresses": lst} if isinstance(data, dict) else lst
        path.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
        self._audit({"op": "suppress", "method": "LOCAL", "url": "suppression.json", "mutating": True,
                     "status": "added", "reason": reason, "body_sha256": sha(addr.lower().encode())})

    # -- message --------------------------------------------------------------
    def render(self, op: dict) -> dict:
        p = op.get("payload") or {}
        for k in ("to", "subject", "body"):
            if not p.get(k):
                raise OpError(f"email send needs payload.{k}")
        reply_to = p.get("reply_to") or self.sender()
        body = p["body"].rstrip()
        if "unsubscribe" not in body.lower() and not OPT_OUT_RX.search(body):
            body += "\n\n" + OPT_OUT_LINE
        unsub = f"<mailto:{reply_to}?subject=unsubscribe>" if reply_to else ""
        headers = {"To": p["to"], "Subject": p["subject"], "List-Unsubscribe": unsub}
        if reply_to:
            headers["Reply-To"] = reply_to
        frm = self.sender()
        if frm:
            headers["From"] = formataddr((p.get("from_name") or "", frm))
        dom = (frm.rsplit("@", 1)[-1] if "@" in (frm or "") else "") or None
        return {"to": p["to"], "subject": p["subject"], "headers": headers, "body": body + "\n",
                "sequence_id": p.get("sequence_id"), "touch": int(p.get("touch") or 1),
                "message_id": make_msgid(domain=dom)}

    def thread(self, msg: dict, seq_key: str) -> dict:
        """Follow-up touches: same subject with one "Re: ", In-Reply-To / References to earlier messages."""
        if msg["touch"] <= 1:
            return msg
        rec = _thread_rec(self.threads.get(seq_key))
        base = _strip_re(rec.get("subject") or msg["subject"])
        msg["subject"] = msg["headers"]["Subject"] = f"Re: {base}"
        ids = [i for i in rec.get("message_ids") or [] if i]
        if ids:
            msg["headers"]["In-Reply-To"] = ids[-1]
            msg["headers"]["References"] = " ".join(ids)
        return msg

    def _remember(self, seq_key: str, msg: dict, thread_id: str | None) -> None:
        rec = _thread_rec(self.threads.get(seq_key))
        if thread_id:
            rec["thread_id"] = thread_id
        if not rec.get("subject"):
            rec["subject"] = _strip_re(msg["subject"])
        rec.setdefault("message_ids", []).append(msg["message_id"])
        self.threads[seq_key] = rec
        if self._threads_path():
            self._threads_path().write_text(json.dumps(self.threads, indent=2, sort_keys=True) + "\n",
                                            encoding="utf-8")

    @staticmethod
    def mime(msg: dict) -> EmailMessage:
        m = EmailMessage()
        for k, v in msg["headers"].items():
            if v:
                m[k] = v
        m["Message-ID"] = msg.get("message_id") or make_msgid()
        m.set_content(msg["body"])
        return m

    # -- inbox checks -----------------------------------------------------------
    def replies(self, addr: str) -> list[str]:
        """Snippets of messages received from ``addr``."""
        if self.via == "gmail":
            res = self.read("GET", f"{GMAIL}/messages?q=" + _q(f"from:{addr}"), op="read:replies", allow=())
            out = []
            for m in (res.json() or {}).get("messages", [])[:10]:
                r = self.read("GET", f"{GMAIL}/messages/{m['id']}?format=metadata", op="read:reply", allow=())
                out.append((r.json() or {}).get("snippet", ""))
            return out
        host = os.environ.get("IMAP_HOST", "").strip()
        if not host:
            raise Refused("touch > 1 needs an inbox check: set IMAP_HOST (SMTP mode) or GMAIL_OAUTH_TOKEN")
        import imaplib
        with imaplib.IMAP4_SSL(host) as im:
            im.login(self.secret("SMTP_USER"), self.secret("SMTP_PASSWORD"))
            im.select("INBOX", readonly=True)
            _, data = im.search(None, "FROM", f'"{addr}"')
            ids = (data[0] or b"").split()[-10:]
            out = []
            for i in ids:
                _, msg = im.fetch(i, "(BODY.PEEK[TEXT]<0.500>)")
                out.append(b"".join(x[1] for x in msg if isinstance(x, tuple)).decode("utf-8", "replace"))
            return out

    def sent_last_hour(self) -> int:
        if not self.audit_dir:
            return 0
        path = self.audit_dir / "email_sent.jsonl"
        if not path.exists():
            return 0
        now = time.time()
        return sum(1 for line in path.read_text().splitlines()
                   if line.strip() and now - json.loads(line)["t"] < 3600)

    def _record_sent(self, op_id: str) -> None:
        if self.audit_dir:
            with open(self.audit_dir / "email_sent.jsonl", "a", encoding="utf-8") as f:
                f.write(json.dumps({"t": time.time(), "op_id": op_id}) + "\n")

    # -- the action -----------------------------------------------------------------
    def _do_send(self, op):
        p = op.get("payload") or {}
        msg = self.render(op)
        addr = msg["to"].strip().lower()
        seq_key = f"{msg['sequence_id']}|{addr}"
        msg = self.thread(msg, seq_key)
        base = {"email": msg}
        if op.get("op_id") in self.already_sent():
            return {**base, "status": "already_sent", "note": "this email went out in an earlier run; not sent again"}
        if addr in self.suppression():
            return {**base, "status": "suppressed", "note": "recipient is on suppression.json; not sent"}
        if seq_key in self.stopped:
            return {**base, "status": "sequence_stopped", "note": f"sequence stopped: {self.stopped[seq_key]}"}
        after = p.get("send_after")
        if after and after > self.today():
            return {**base, "status": "scheduled_later", "note": f"due {after}; run again then"}
        if self.mode == "dry-run":
            self.call("POST", f"{GMAIL}/messages/send" if self.via == "gmail" else
                      f"smtp://{os.environ.get('SMTP_HOST', '<SMTP_HOST>')}", {}, {"to": msg["to"]},
                      mutating=True, op="send")
            return base
        verified = p.get("sender_domain_verified") is True or os.environ.get("SENDER_DOMAIN_VERIFIED") == "1"
        if not verified:
            raise Refused("email send refused: sender domain SPF/DKIM not confirmed "
                          "(set SENDER_DOMAIN_VERIFIED=1 after checking DNS)")
        if msg["touch"] > 1:
            got = self.replies(addr)
            if got:
                why = "opted out" if any(OPT_OUT_RX.search(s or "") for s in got) else "recipient replied"
                self.stopped[seq_key] = why
                if why == "opted out":
                    self.suppress(addr, why)
                return {**base, "status": "sequence_stopped", "note": f"sequence stopped: {why}"}
        if self.sent_last_hour() >= self.rate_per_hour:
            raise RateLimited(f"email rate limit reached ({self.rate_per_hour}/hour); stopping")
        if self.via == "gmail":
            raw = base64.urlsafe_b64encode(self.mime(msg).as_bytes()).decode().rstrip("=")
            body = {"raw": raw}
            tid = _thread_rec(self.threads.get(seq_key)).get("thread_id")
            if tid and msg["touch"] > 1:
                body["threadId"] = tid
            w = self.req("POST", f"{GMAIL}/messages/send", body, op="send", headers=self.fault_headers(op))
            data = w.json() or {}
            self._remember(seq_key, msg, data.get("threadId"))
            status, msg_id = w.status, data.get("id")
        else:
            status, msg_id = self._smtp(msg)
            self._remember(seq_key, msg, None)
        self._record_sent(op["op_id"])
        self.irreversible(op["op_id"], "email sent; it cannot be unsent", {"to_sha256": sha(addr.encode()),
                                                                          "message_id": msg_id})
        return {**base, "http_status": status, "message_id": msg_id,
                "note": "IRREVERSIBLE: sent emails cannot be rolled back"}

    def _smtp(self, msg: dict) -> tuple[int, str]:
        import smtplib
        import ssl
        host = self.setting("SMTP_HOST")
        port = int(os.environ.get("SMTP_PORT", "587"))
        m = self.mime(msg)
        entry = {"op": "send", "method": "SMTP", "url": f"smtp://{host}:{port}", "mutating": True,
                 "body_sha256": sha(m.as_bytes())}
        try:
            with smtplib.SMTP(host, port, timeout=self.timeout) as s:
                s.starttls(context=ssl.create_default_context())
                s.login(self.secret("SMTP_USER"), self.secret("SMTP_PASSWORD"))
                s.send_message(m)
        except (smtplib.SMTPException, OSError) as e:
            self._audit({**entry, "status": "error", "error": str(e)[:200]})
            raise OpError(f"SMTP send failed: {e}") from e
        self._audit({**entry, "status": 250})
        return 250, m["Message-ID"]

    def verify_op(self, op):
        last = self.last.get(op.get("op_id", ""), {})
        if last.get("status") in ("suppressed", "sequence_stopped", "scheduled_later", "already_sent"):
            return True, last["status"]
        st = last.get("http_status")
        return st in (200, 250), f"send status {st}"


_RE_RX = re.compile(r"^\s*(?:(?:re|aw|sv|fw|fwd)\s*:\s*)+", re.I)


def _strip_re(subject: str) -> str:
    return _RE_RX.sub("", subject or "").strip()


def _thread_rec(v) -> dict:
    """email_threads.json entry; older runs stored the bare Gmail thread id."""
    if isinstance(v, dict):
        return {"thread_id": v.get("thread_id") or "", "subject": v.get("subject") or "",
                "message_ids": list(v.get("message_ids") or [])}
    return {"thread_id": v or "", "subject": "", "message_ids": []}


def _q(s: str) -> str:
    import urllib.parse
    return urllib.parse.quote(s, safe="")


if __name__ == "__main__":
    import argparse
    argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter).parse_args()
    print(json.dumps({"email": EmailConnector.actions}))
