#!/usr/bin/env python3
"""Send approved audits, follow up, read the replies, and tell you when someone is warm.

  campaign.py check   --config campaign.json                    are the mailboxes and settings ready?
  campaign.py plan    --config campaign.json                    what your daily target needs, and when you reach it
  campaign.py approve --config campaign.json --audits DIR --all-ready       (or name stores: one.com two.com)
  campaign.py tick    --config campaign.json --audits DIR [--live]          one pass; without --live nothing is sent
  campaign.py run     --config campaign.json --audits DIR --live            a pass every 5 minutes until stopped
                                                                add --desk 8080 for a web page that follows along (desk.py),
                                                                and --list stores.csv to audit the list whenever it changes
  campaign.py status  --config campaign.json --audits DIR
  campaign.py stop    --audits DIR someone@store.com            never write to them again (or a domain, or --mailbox)

Rules no setting can switch off:
  - only stores a person approved go out, unless "approval" is "auto", and then only those marked "ready"
  - nobody is written to twice for the same step, even after a crash; one contact per store
  - any reply from a person ends the follow-ups; "no thanks" and "unsubscribe" end them for good
  - no follow-up goes out from a mailbox whose inbox could not be read first
  - every claim is checked again against the live store within a day of sending
  - each mailbox starts small and grows slowly, and pauses itself if too many addresses bounce
Passwords come from environment variables and are never stored. Exit codes: 0 = fine, 1 = something needs you.
"""
from __future__ import annotations

import argparse
import email
import email.policy
import imaplib
import json
import math
import os
import re
import smtplib
import sqlite3
import ssl
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import formataddr, make_msgid, parseaddr
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
import batch  # noqa: E402
import desk  # noqa: E402
import preflight  # noqa: E402
from store_io import PROFILE, jw, rj  # noqa: E402

FREE = {"gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "yahoo.com", "icloud.com", "aol.com", "live.com", "proton.me", "protonmail.com", "me.com", "msn.com"}
SCHEMA = """
create table if not exists lead(host text primary key, brand text, addr text unique, dir text, status text, why text default '', mailbox text default '',
  touch integer default 0, due text default '', subject text default '', checked text default '', attach integer default 1, score integer default 0);
create table if not exists mail(id integer primary key, host text, touch integer, mailbox text, message_id text unique, state text, at text, unique(host, touch));
create table if not exists reply(id integer primary key, host text, mailbox text, kind text, sender text, subject text, body text, at text, told integer default 0, message_id text unique);
create table if not exists never(who text primary key, why text, at text);
create table if not exists box(mailbox text primary key, paused text default '', uid integer default 0, validity text default '');
create table if not exists alert(id integer primary key, subject text, body text, told integer default 0);
"""
# What a reply means. Order matters: a clear "stop" beats everything, and anything unclear goes to a person.
STOP = re.compile(r"\bunsubscribe (?:me|us|this)\b|^\W*(?:please )?unsubscribe\b|\bopt(?:ing)?[ -]?(?:me |us )?out\b|\b(?:remove|take) (?:me|us|this address)\b|\bstop (?:e-?mailing|contacting|writing|messaging|sending)\b"
                  r"|\b(?:do not|don'?t|never) (?:e-?mail|contact|write|message)\b|\breport(?:ed|ing)? (?:you |this )?(?:as |for )?spam\b|^\W*stop\W*$", re.I | re.M)
NO = re.compile(r"\bnot (?:interested|a (?:good )?fit|for us|looking)\b|\bno,? (?:thanks|thank you)\b|\bwe(?:'ll| will)? pass\b(?! (?:this|it|that|your|along|on))|\bwe'?re (?:all )?(?:set|good)\b|\bnot at this time\b|^\W*no\W*$", re.I | re.M)
AUTO_SUBJECT = re.compile(r"^\s*(?:automatic reply|auto(?:matic)?[- ]?(?:reply|response)|autosvar|out of (?:the )?office|on (?:vacation|holiday|leave))\b", re.I)
AUTO_BODY = re.compile(r"\bwe(?:'ve| have)? (?:just )?received your (?:message|e-?mail|request|inquiry|enquiry)\b|\byour (?:message|e-?mail|request|ticket)(?: \(?#?\d+\)?)? (?:has been|was) received\b"
                       r"|\b(?:ticket|case|request) (?:number|id|#|no\.)|\bthis is an automat|\bout of (?:the )?office\b|\b(?:we|team|someone|agent|representative)(?:'ll| will) (?:get back|respond|reply) to (?:you|your message) (?:within|as soon as)\b", re.I)
HOT = re.compile(r"\binterested\b|\b(?:call|chat|meeting|zoom|calendar|demo|schedule|available|pric(?:e|es|ing)|cost|charge|quote|proposal)\b|\bhow much\b|\btell me more\b|\bsounds? (?:good|great|interesting)\b"
                 r"|\blet'?s\b|\bsend (?:it|the report|me)\b|\bshow (?:me|us)\b|^\W*yes\b", re.I | re.M)


def utc() -> datetime:
    return datetime.now(timezone.utc)


def said(text: str) -> str:
    """Only the new words of a reply: our own quoted email must never be read as theirs."""
    text = text.replace("\r", "").replace("’", "'")
    text = re.split(r"\n\s*(?:On\b[^\n]*(?:\n[^\n]*)?\bwrote:|-{2,} ?Original Message ?-{2,}|From:\s[^\n]+\n(?:Sent|Date|To):)", "\n" + text, maxsplit=1)[0]
    return "\n".join(x for x in text.split("\n") if not x.lstrip().startswith(">")).strip()


def kind_of(msg) -> tuple[str, str]:
    """(bounce | auto | stop | no | hot | reply, the words they wrote)."""
    frm = parseaddr(str(msg.get("From", "")))[1].lower()
    part = msg.get_body(preferencelist=("plain", "html")) if hasattr(msg, "get_body") else None
    try:
        raw = part.get_content() if part else ""
    except (LookupError, ValueError):
        raw = (part.get_payload(decode=True) or b"").decode("utf-8", "replace")
    if part is not None and part.get_content_type() == "text/html":
        raw = re.sub(r"<blockquote.*|<div class=\"gmail_quote.*", " ", raw, flags=re.S | re.I)
        raw = re.sub(r"<(style|script)\b.*?</\1>", " ", raw, flags=re.S | re.I)
        raw = re.sub(r"[ \t]+", " ", re.sub(r"<br\s*/?>|</p>|</div>", "\n", raw, flags=re.I))
        import html
        raw = html.unescape(re.sub(r"<[^>]+>", " ", raw))
    if msg.get_content_type() == "multipart/report" or frm.startswith(("mailer-daemon@", "postmaster@")):
        return "bounce", raw[:2000]
    words = said(raw)[:4000]
    if (str(msg.get("Auto-Submitted", "no")).lower() not in ("no", "") or msg.get("X-Autoreply") or msg.get("X-Autorespond")
            or AUTO_SUBJECT.search(str(msg.get("Subject", "")))):
        return "auto", words
    if STOP.search(words) or re.match(r"\s*(?:please )?unsubscribe\b", str(msg.get("Subject", "")), re.I):
        return "stop", words
    if AUTO_BODY.search(words) and not re.search(r"\binterested\b|\blet'?s\b|\bhow much\b", words, re.I):
        return "auto", words
    if NO.search(words):                                          # "no, but how much is it?" is for a person to read
        return ("reply" if "?" in words or HOT.search(NO.sub(" ", words)) else "no"), words
    return ("hot" if HOT.search(words) else "reply"), words


class Mailbox:
    """One real mailbox: SMTP to send, IMAP to read. Swapped for a stand-in in the tests."""

    def __init__(self, cfg: dict):
        self.cfg, self.addr = cfg, cfg["email"].lower()

    def _password(self) -> str:
        p = os.environ.get(self.cfg.get("password_env", ""), "")
        if not p:
            raise RuntimeError(f"{self.addr}: environment variable {self.cfg.get('password_env') or '(password_env not set)'} is empty")
        return p

    def connect(self):
        port, tls = int(self.cfg.get("smtp_port", 587)), ssl.create_default_context()
        s = smtplib.SMTP_SSL(self.cfg["smtp"], port, timeout=30, context=tls) if port == 465 else smtplib.SMTP(self.cfg["smtp"], port, timeout=30)
        if port != 465:
            s.starttls(context=tls)
        s.login(self.cfg.get("user", self.addr), self._password())
        return s

    def send(self, msg: EmailMessage) -> str:
        """sent | later (nothing went out) | refused (bad address) | unsure (the line dropped: never try again)."""
        try:
            s = self.connect()
        except (OSError, smtplib.SMTPException) as e:
            print(f"warning: {self.addr}: could not connect: {e}", file=sys.stderr)
            return "later"
        try:
            s.send_message(msg)
            return "sent"
        except smtplib.SMTPRecipientsRefused as e:
            return "refused" if all(c >= 500 for c, _ in e.recipients.values()) else "later"
        except smtplib.SMTPResponseException as e:
            print(f"warning: {self.addr}: {e.smtp_code} {e.smtp_error!r}", file=sys.stderr)
            return "later"
        except (OSError, smtplib.SMTPException) as e:
            print(f"warning: {self.addr}: connection lost while sending: {e}", file=sys.stderr)
            return "unsure"
        finally:
            try:
                s.quit()
            except (OSError, smtplib.SMTPException):
                pass

    def inbox(self, after: int, validity: str, look_only: bool = False) -> tuple[list[tuple[int, object]], str]:
        """New messages since the last look. The first look starts from today, so old mail is never read."""
        with imaplib.IMAP4_SSL(self.cfg["imap"], int(self.cfg.get("imap_port", 993)), ssl_context=ssl.create_default_context(), timeout=30) as im:
            im.login(self.cfg.get("user", self.addr), self._password())
            im.select("INBOX", readonly=True)
            now = (im.response("UIDVALIDITY")[1] or [b""])[0]
            now = now.decode() if isinstance(now, bytes) else str(now or "")
            if now != validity:
                after = 0
            crit = f"UID {after + 1}:*" if after else f"SINCE {(utc() - timedelta(days=3)).strftime('%d-%b-%Y')}"
            typ, data = im.uid("search", None, crit)
            if typ != "OK":
                raise OSError("inbox search failed")
            out = []
            if look_only:
                return out, now
            for u in [int(x) for x in (data[0] or b"").split() if int(x) > after][:200]:
                typ, d = im.uid("fetch", str(u), "(BODY.PEEK[])")
                raw = next((x[1] for x in d or [] if isinstance(x, tuple)), None)
                if typ != "OK" or raw is None:
                    raise OSError(f"could not read message {u}")
                out.append((u, email.message_from_bytes(raw, policy=email.policy.default)))
            return out, now


class Campaign:
    def __init__(self, cfg: dict, root: Path, boxes: dict | None = None, now=None, checker=None, tell=None):
        self.cfg, self.root, self.now = cfg, root, now or utc()
        self.boxes = boxes if boxes is not None else {b["email"].lower(): Mailbox(b) for b in cfg.get("mailboxes", [])}
        self.box_cfg = {b["email"].lower(): b for b in cfg.get("mailboxes", [])}
        self.checker, self.tell = checker or self.recheck, tell or self.notify
        root.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(root / "campaign.db", timeout=30)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(SCHEMA)
        for b in self.box_cfg:
            self.db.execute("insert or ignore into box(mailbox) values(?)", (b,))
        self.db.commit()
        self.tz = ZoneInfo(cfg.get("timezone", "UTC"))
        self.gaps = [int(x) for x in cfg.get("follow_up_days", [3, 5])][:2]
        self.log: list[str] = []

    def q(self, sql: str, *a) -> list[sqlite3.Row]:
        return self.db.execute(sql, a).fetchall()

    def do(self, sql: str, *a) -> None:
        self.db.execute(sql, a)
        self.db.commit()

    def say(self, s: str) -> None:
        self.log.append(s)
        print(s, flush=True)

    # --- stores ------------------------------------------------------------------------------
    def load(self) -> None:
        for r in rj(self.root / "batch.json", []):
            if r["status"] not in ("ready", "review") or "@" not in r.get("email", "") or not r.get("pdf"):
                continue
            state = "approved" if self.cfg.get("approval") == "auto" and r["status"] == "ready" else "waiting"
            if self.q("select 1 from lead where addr=? and host!=?", r["email"].lower(), r["host"]):
                continue                                          # the same person runs two stores: one conversation
            self.db.execute("insert or ignore into lead(host,brand,addr,dir,status,why,checked,attach,score) values(?,?,?,?,?,?,?,?,?)", (
                r["host"], r.get("brand", r["host"]), r["email"].lower(), r["host"], state, r["why"] if r["status"] == "review" else "", "",
                int(r.get("attach", True)), r["score"]))
            if state == "approved":                               # it was waiting before you switched to automatic, or before it was confirmed
                self.db.execute("update lead set status='approved', why='' where host=? and status='waiting'", (r["host"],))
        self.db.commit()

    def approve(self, hosts: list[str], all_ready: bool) -> int:
        rows = self.q("select * from lead where status='waiting'")
        pick = [r["host"] for r in rows if r["host"] in hosts or all_ready and not r["why"]]
        for h in pick:
            d = self.root / h / "findings.json"                   # naming a store means you looked at it
            fd = rj(d)
            for f in fd["findings"] if fd and h in hosts else []:
                f["needs_review"] = f["needs_review"] and not f["include"]
            if fd and h in hosts:
                jw(d, fd)
            self.do("update lead set status='approved' where host=?", h)
        for h in set(hosts) - {r["host"] for r in rows}:
            self.say(f"not waiting for approval: {h}")
        return len(pick)

    def blocked(self, addr: str) -> bool:
        dom = addr.rsplit("@", 1)[-1]
        return bool(self.q("select 1 from never where who in (?,?)", addr, dom if dom not in FREE else addr))

    def never(self, who: str, why: str) -> None:
        self.do("insert or ignore into never values(?,?,?)", who.lower(), why, self.now.isoformat())
        self.do("update lead set status='closed', why=? where (addr=? or addr like ? or host=?) and status not in ('replied','closed')", why, who.lower(), "%@" + who.lower(), who.lower())

    def recheck(self, d: Path, touch: int = 1) -> list[str]:
        """What no longer holds. In automatic mode a section that changed is cut and the rest still goes; only a lost main point stops it."""
        try:
            bad = [c for c in preflight.check(d, None, .4, PROFILE) if not c["ok"]]
            if bad and self.cfg.get("approval") == "auto" and not any("try again later" in c["detail"] for c in bad) and batch.cut(d, bad, touch == 1):
                bad = [c for c in preflight.check(d, None, .4, PROFILE) if not c["ok"]]
            return [f"{c['check']}: {c['detail']}" for c in bad]
        except (Exception, SystemExit) as e:
            return [f"could not check: {e}"]

    # --- replies -----------------------------------------------------------------------------
    def owner(self, msg) -> sqlite3.Row | None:
        """Whose reply is this? By the thread first, then the address, then the company's own domain."""
        refs = re.findall(r"<[^<>\s]+>", f"{msg.get('In-Reply-To', '')} {msg.get('References', '')}")
        if msg.get_content_type() == "multipart/report" or "mailer-daemon" in str(msg.get("From", "")).lower():
            refs += re.findall(r"<[^<>\s]+@[^<>\s]+>", msg.as_string()[:60000])
        for x in refs:
            r = self.q("select l.* from lead l join mail m on m.host=l.host where m.message_id=?", x)
            if r:
                return r[0]
        frm = parseaddr(str(msg.get("From", "")))[1].lower()
        dom = frm.rsplit("@", 1)[-1]
        r = self.q("select * from lead where addr=? and touch>0", frm)
        if not r and dom and dom not in FREE:
            r = self.q("select * from lead where (host=? or addr like ?) and touch>0", dom, "%@" + dom)
        return r[0] if r else None

    def read(self, addr: str) -> bool:
        b = self.q("select * from box where mailbox=?", addr)[0]
        try:
            msgs, validity = self.boxes[addr].inbox(b["uid"], b["validity"])
        except (OSError, imaplib.IMAP4.error, RuntimeError) as e:
            self.say(f"could not read {addr}: {e}. No follow-ups from it this time")
            return False
        for uid, msg in msgs:
            frm = parseaddr(str(msg.get("From", "")))[1].lower()
            lead = None if frm in self.box_cfg else self.owner(msg)
            if lead:
                self.handle(lead, addr, msg, frm)
            elif frm and frm not in self.box_cfg and kind_of(msg)[0] == "stop":
                self.never(frm, "asked us to stop")               # they may write from an address we don't know
            self.db.execute("update box set uid=?, validity=? where mailbox=?", (uid, validity, addr))
            self.db.commit()
        self.do("update box set validity=? where mailbox=?", validity, addr)
        return True

    def handle(self, lead: sqlite3.Row, addr: str, msg, frm: str) -> None:
        kind, words = kind_of(msg)
        mid = str(msg.get("Message-ID", "")) or f"{addr}/{frm}/{msg.get('Date', '')}"
        if self.q("select 1 from reply where message_id=?", mid):
            return
        self.db.execute("insert into reply(host,mailbox,kind,sender,subject,body,at,message_id,told) values(?,?,?,?,?,?,?,?,?)", (
            lead["host"], addr, kind, frm, str(msg.get("Subject", "")), words, self.now.isoformat(), mid, int(kind not in ("hot", "reply"))))
        if kind == "bounce":
            if re.search(r"\b4\.\d\.\d|delay|will retry|temporar", words, re.I) and not re.search(r"\b5\.\d\.\d", words + msg.as_string()[:20000]):
                self.db.commit()
                return                                            # a delay notice, not a failure
            self.db.execute("update lead set status='closed', why='address bounced' where host=?", (lead["host"],))
            self.db.execute("insert or ignore into never values(?,?,?)", (lead["addr"], "bounced", self.now.isoformat()))
        elif kind in ("stop", "no"):
            why = "asked us to stop" if kind == "stop" else "said no thanks"
            self.db.execute("update lead set status='closed', why=? where host=?", (why, lead["host"]))
            for who in {lead["addr"], frm} - {""}:
                self.db.execute("insert or ignore into never values(?,?,?)", (who, why, self.now.isoformat()))
        elif kind != "auto":
            self.db.execute("update lead set status='replied', why='' where host=?", (lead["host"],))
        self.db.commit()
        self.say(f"{'WARM' if kind == 'hot' else kind}: {lead['brand']} ({frm})")

    # --- telling you -------------------------------------------------------------------------
    def notify(self, subject: str, body: str) -> bool:
        n, ok = self.cfg.get("notify", {}), False
        hook = os.environ.get(n.get("webhook_env") or "", "")
        if hook.startswith("https://"):
            try:
                data = json.dumps({"text": f"*{subject}*\n{body}", "content": f"**{subject}**\n{body}"[:1900]}).encode()
                with urllib.request.urlopen(urllib.request.Request(hook, data, {"Content-Type": "application/json"}), timeout=20):
                    ok = True
            except (OSError, ValueError) as e:
                print(f"warning: webhook failed: {e}", file=sys.stderr)
        if n.get("email"):
            for box in self.boxes.values():
                m = EmailMessage()
                m["From"], m["To"], m["Subject"], m["Message-ID"] = box.addr, n["email"], " ".join(subject.split()), make_msgid()
                m.set_content(body)
                if box.send(m) == "sent":
                    return True
        return ok

    def tell_all(self) -> None:
        """Alerts are saved before they are sent, so a failed one is tried again on the next pass."""
        for r in self.q("select r.*, l.brand, l.addr, l.dir from reply r join lead l on l.host=r.host where r.told=0"):
            top = "Warm lead" if r["kind"] == "hot" else "New reply"
            body = (f"{r['brand']} ({r['sender']}) wrote:\n\n{r['body'][:1500]}\n\nAnswer from {r['mailbox']}, in the same thread. Follow-ups have stopped.\n"
                    f"Store: https://{r['host']}\nTheir audit: {(self.root / r['dir']).resolve()}\n")
            if self.tell(f"{top}: {r['brand']} replied", body):
                self.do("update reply set told=1 where id=?", r["id"])
            else:
                self.say(f"COULD NOT TELL YOU about a reply from {r['brand']}; will try again")
        for r in self.q("select * from alert where told=0"):
            if self.tell(r["subject"], r["body"]):
                self.do("update alert set told=1 where id=?", r["id"])

    # --- limits ------------------------------------------------------------------------------
    def day(self) -> tuple[str, str]:
        a = self.now.astimezone(self.tz).replace(hour=0, minute=0, second=0, microsecond=0)
        return a.astimezone(timezone.utc).isoformat(), (a + timedelta(days=1)).astimezone(timezone.utc).isoformat()

    def cap(self, addr: str) -> int:
        """Grows with the days a mailbox has really sent, so a break never causes a jump."""
        c = self.box_cfg[addr]
        days = self.q("select count(distinct substr(at,1,10)) n from mail where mailbox=? and at<?", addr, self.day()[0])[0]["n"]
        return min(int(c.get("max", 40)), int(c.get("start", 10)) + int(c.get("add_per_week", 10)) * (days // 5))

    def sent_today(self, addr: str | None = None) -> int:
        a, b = self.day()
        return self.q("select count(*) n from mail where at>=? and at<? and state!='failed'" + (" and mailbox=?" if addr else ""), a, b, *([addr] if addr else []))[0]["n"]

    def health(self, addr: str) -> None:
        last = self.q("select host from mail where mailbox=? and state!='failed' order by id desc limit 100", addr)
        hosts = {r["host"] for r in last}
        bad = sum(r["host"] in hosts for r in self.q("select distinct host from reply where kind='bounce' and mailbox=?", addr))
        bad += self.q("select count(*) n from (select * from mail where mailbox=? order by id desc limit 100) where state='failed'", addr)[0]["n"]
        if bad >= 3 and bad / max(1, len(last)) > .05 and not self.q("select paused from box where mailbox=?", addr)[0]["paused"]:
            self.do("update box set paused=? where mailbox=?", f"{bad} of the last {len(last)} addresses bounced", addr)
            self.do("insert into alert(subject,body) values(?,?)", f"Paused {addr}: too many bounces",
                    f"{bad} of its last {len(last)} emails bounced. Clean the list, then run: campaign.py resume {addr}")
            self.say(f"PAUSED {addr}: too many bounces")

    def open_now(self) -> bool:
        t, (a, b) = self.now.astimezone(self.tz), self.cfg.get("hours", [8, 17])
        return t.weekday() < 5 and a <= t.hour < b

    # --- sending -----------------------------------------------------------------------------
    def message(self, lead: sqlite3.Row, touch: int, addr: str) -> EmailMessage:
        d, who = self.root / lead["dir"], self.cfg["sender"]
        first = (d / "email.md").read_text(encoding="utf-8")
        head, body = first.split("\n\n", 1)
        subject = re.search(r"^\*\*Subject:\*\* (.+)$", head, re.M).group(1).strip()
        m = EmailMessage()
        m["From"], m["To"] = formataddr((f"{who['name']} from {who['agency']}", addr)), lead["addr"]
        m["Message-ID"] = make_msgid(domain=addr.rsplit("@", 1)[-1])
        m["List-Unsubscribe"] = f"<mailto:{addr}?subject=unsubscribe>"
        if touch > 1:
            body = (d / f"followup{touch - 1}.md").read_text(encoding="utf-8")
            ids = [r["message_id"] for r in self.q("select message_id from mail where host=? order by touch", lead["host"])]
            m["In-Reply-To"], m["References"] = ids[-1], " ".join(ids)
            subject = "Re: " + (lead["subject"] or subject)
        m["Subject"] = subject
        body = body.replace("**", "").strip() + "\n"
        if who["address"] not in body:
            raise ValueError("the business address is missing from the email")
        m.set_content(body)
        if touch == 1:
            f = re.search(r"^\*\*Attach:\*\* (.+)$", head, re.M)
            if f:
                p = d / Path(f.group(1).strip()).name
                m.add_attachment(p.read_bytes(), maintype="application", subtype="pdf", filename=p.name)
        return m

    def pick(self, readable: set[str]) -> list[tuple[sqlite3.Row, int, str]]:
        """At most one email per mailbox per pass, spread over the day. Follow-ups first, from the same mailbox."""
        a, b = self.cfg.get("hours", [8, 17])
        left = int(self.cfg.get("per_day", 50)) - self.sent_today()
        out, used = [], set()
        for addr in sorted(readable, key=self.sent_today):
            if len(out) >= left or self.q("select paused from box where mailbox=?", addr)[0]["paused"]:
                continue
            cap, last = self.cap(addr), self.q("select max(at) t from mail where mailbox=?", addr)[0]["t"]
            if self.sent_today(addr) >= cap or last and self.now - datetime.fromisoformat(last) < timedelta(minutes=(b - a) * 60 / cap * .9):
                continue
            rows = self.q("select * from lead where status='active' and mailbox=? and due<=? order by due", addr, self.now.isoformat())
            rows += self.q("select * from lead where status='approved' and due<=? order by score desc, host", self.now.isoformat())
            for r in rows:
                if r["host"] in used:
                    continue
                if self.blocked(r["addr"]):
                    self.do("update lead set status='closed', why='on the do-not-write list' where host=?", r["host"])
                    continue
                used.add(r["host"])
                out.append((r, r["touch"] + 1, addr))
                break
        return out

    def send_due(self, live: bool, readable: set[str]) -> int:
        todo = self.pick(readable)

        def fresh(t) -> list[str]:
            old = t[0]["checked"]
            return [] if old and self.now - datetime.fromisoformat(old) < timedelta(hours=24) else self.checker(self.root / t[0]["dir"], t[1])
        with ThreadPoolExecutor(6) as ex:                         # different stores, so no one site gets more traffic
            checks = list(ex.map(fresh, todo))
        n = 0
        for (lead, touch, addr), bad in zip(todo, checks):
            if bad:
                state = lead["status"] if all(re.search(r"could not|try again later", x) for x in bad) else "changed"    # a bad minute is not a change
                self.do("update lead set status=?, why=?, due=? where host=?", state, bad[0][:300], (self.now + timedelta(days=1)).isoformat(), lead["host"])
                self.say(f"held back: {lead['brand']}: {bad[0][:140]}")
                continue
            try:
                m = self.message(lead, touch, addr)
            except (OSError, ValueError, AttributeError) as e:
                self.do("update lead set status='changed', why=? where host=?", f"could not build the email: {e}", lead["host"])
                self.say(f"held back: {lead['brand']}: {e}")
                continue
            what = "first email" if touch == 1 else f"follow-up {touch - 1}"
            if not live:
                p = self.root / "outbox" / f"{lead['host']}-{touch}.eml"
                p.parent.mkdir(exist_ok=True)
                p.write_bytes(m.as_bytes())
                self.say(f"would send {what} to {lead['addr']} from {addr}: {p}")
                n += 1
                continue
            # written down before it goes: after a crash it reads as sent, and is never repeated
            self.do("insert into mail(host,touch,mailbox,message_id,state,at) values(?,?,?,?,?,?)", lead["host"], touch, addr, m["Message-ID"], "sending", self.now.isoformat())
            due = (self.now + timedelta(days=self.gaps[touch - 1])).isoformat() if touch <= len(self.gaps) else ""
            self.do("update lead set status=?, touch=?, mailbox=?, subject=?, due=?, checked=? where host=?", "active" if due else "finished", touch, addr,
                    lead["subject"] or m["Subject"], due, self.now.isoformat(), lead["host"])
            got = self.boxes[addr].send(m)
            if got == "later":                                    # nothing left the building: put it back as it was
                self.do("delete from mail where message_id=?", m["Message-ID"])
                self.do("update lead set status=?, touch=?, mailbox=?, subject=?, due=? where host=?", lead["status"], lead["touch"], lead["mailbox"], lead["subject"],
                        lead["due"], lead["host"])
                self.say(f"could not send to {lead['brand']} yet; will try again")
                continue
            self.do("update mail set state=? where message_id=?", {"sent": "sent", "refused": "failed", "unsure": "unsure"}[got], m["Message-ID"])
            if got == "refused":
                self.never(lead["addr"], "address refused")
            elif got == "unsure":
                self.do("update lead set status='changed', why='the connection dropped while sending; check the Sent folder' where host=?", lead["host"])
            n += got == "sent"
            self.say(f"{got}: {what} to {lead['brand']} from {addr}")
        return n

    def tick(self, live: bool) -> int:
        lock = sqlite3.connect(self.root / "campaign.lock", timeout=0)
        try:
            lock.execute("begin exclusive")                       # freed by the system if this program dies
        except sqlite3.OperationalError:
            self.say("another pass is still running; leaving it to finish")
            return 0
        try:
            self.load()
            if live:
                readable = {a for a in self.box_cfg if self.read(a)}
                for a in self.box_cfg:
                    self.health(a)
                self.tell_all()
            else:
                readable = set(self.box_cfg)
            if not self.open_now() and live:
                return 0
            return self.send_due(live, readable)
        finally:
            try:
                desk.write(self.root, self.cfg, self.now)
            except (OSError, ValueError, KeyError) as e:         # a page that can't be drawn must not stop the sending
                print(f"warning: could not update the desk page: {e}", file=sys.stderr)
            lock.close()

    # --- numbers -----------------------------------------------------------------------------
    def status(self) -> dict:
        def count(sql: str, *a) -> int:
            return self.q("select count(*) n from " + sql, *a)[0]["n"]
        arms = {}
        for name, v in (("attached", 1), ("offered", 0)):
            n = count("lead where attach=? and touch>0", v)
            if n:
                arms[name] = {"written to": n, "people who replied": count("lead where attach=? and status='replied'", v)}
        return {"waiting for your yes": count("lead where status='waiting'"), "approved, not sent yet": count("lead where status='approved'"),
                "in conversation (follow-ups due)": count("lead where status='active'"), "replied": count("lead where status='replied'"),
                "finished, no reply": count("lead where status='finished'"), "closed (no, stop or bounced)": count("lead where status='closed'"),
                "held back, need a look": [f"{r['host']}: {r['why']}" for r in self.q("select * from lead where status='changed'")],
                "sent today": self.sent_today(), "sent in total": count("mail where state='sent'"), "PDF test": arms,
                "mailboxes": {a: {"today": self.sent_today(a), "limit today": self.cap(a), "paused": self.q("select paused from box where mailbox=?", a)[0]["paused"] or "no"}
                              for a in self.box_cfg}}


def plan(cfg: dict) -> dict:
    """The arithmetic behind a daily target. Three emails a store means a third of the day is new stores."""
    goal, steps = int(cfg.get("per_day", 50)), 1 + len(cfg.get("follow_up_days", [3, 5])[:2])
    b = (cfg.get("mailboxes") or [{}])[0]
    top, start, add = int(b.get("max", 40)), int(b.get("start", 10)), int(b.get("add_per_week", 10))
    need, have = math.ceil(goal / top), len(cfg.get("mailboxes", []))
    weeks = math.ceil(max(0, top - start) / max(1, add))
    now = sum(min(int(x.get("max", 40)), 10**6) for x in cfg.get("mailboxes", []))
    return {"daily target": goal, "emails per store": steps, "new stores needed each working day": math.ceil(goal / steps), "mailboxes needed": need, "mailboxes set up": have,
            "most you can send a day with those": min(goal, now), "sending domains needed at 3 mailboxes each": math.ceil(need / 3),
            "day one with every mailbox": need * start, "working weeks to reach full speed": weeks}


def dns(name: str, kind: str) -> list[str]:
    url = "https://dns.google/resolve?" + urllib.parse.urlencode({"name": name, "type": kind})
    with urllib.request.urlopen(url, timeout=15) as r:
        return [a["data"].replace('" "', "").strip('"') for a in json.load(r).get("Answer", [])]


def setup_problems(cfg: dict, online: bool = True) -> list[str]:
    bad = []
    who = cfg.get("sender", {})
    bad += [f"sender.{k} is missing" for k in ("name", "agency", "website", "address") if not who.get(k)]
    if not cfg.get("mailboxes"):
        bad.append("no mailboxes")
    if not cfg.get("notify", {}).get("email") and not os.environ.get(cfg.get("notify", {}).get("webhook_env") or "", ""):
        bad.append("notify: nowhere to tell you about a warm lead")
    if ".example" in json.dumps(cfg):
        return bad + ["the config still has made-up .example addresses"]
    for b in cfg.get("mailboxes", []):
        addr, dom = b["email"], b["email"].rsplit("@", 1)[-1]
        if int(b.get("max", 40)) > 50:
            bad.append(f"{addr}: max is over 50 a day, which risks the mailbox")
        if re.search(r"gmail|google|outlook|office365", b.get("smtp", "")) and int(cfg.get("per_day", 50)) > 100:
            bad.append(f"{addr}: Google and Microsoft ban unsolicited bulk mail in their terms. At this volume use a provider that allows business outreach")
        if not online:
            continue
        try:
            Mailbox(b).connect().quit()
            Mailbox(b).inbox(0, "", look_only=True)
        except (OSError, smtplib.SMTPException, imaplib.IMAP4.error, RuntimeError, KeyError) as e:
            bad.append(f"{addr}: could not sign in: {e}")
        try:
            if not any("v=spf1" in x for x in dns(dom, "TXT")):
                bad.append(f"{dom}: no SPF record, so mail will land in spam")
            if not any("v=DMARC1" in x for x in dns("_dmarc." + dom, "TXT")):
                bad.append(f"{dom}: no DMARC record")
            if b.get("dkim_selector") and not dns(f"{b['dkim_selector']}._domainkey.{dom}", "TXT"):
                bad.append(f"{dom}: no DKIM record for {b['dkim_selector']}")
            elif not b.get("dkim_selector"):
                bad.append(f"{addr}: set dkim_selector (your mail provider gives it) so DKIM can be checked")
        except (OSError, ValueError, KeyError) as e:
            bad.append(f"{dom}: could not look up its mail records: {e}")
    return bad


def show(d: dict) -> None:
    for k, v in d.items():
        if isinstance(v, dict):
            print(f"{k}:")
            for a, b in v.items():
                print(f"  {a}: " + (", ".join(f"{x} {y}" for x, y in b.items()) if isinstance(b, dict) else str(b)))
        elif isinstance(v, list):
            print(f"{k}: {len(v)}" + "".join(f"\n  {x}" for x in v[:20]))
        else:
            print(f"{k}: {v}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["check", "plan", "approve", "tick", "run", "status", "stop", "resume"])
    ap.add_argument("who", nargs="*", help="stores to approve, people to stop, or mailboxes to resume")
    ap.add_argument("--config", type=Path)
    ap.add_argument("--audits", type=Path, help="the folder batch.py filled")
    ap.add_argument("--all-ready", action="store_true", help="approve every store marked ready")
    ap.add_argument("--live", action="store_true", help="really send. Without it, emails are written to DIR/outbox")
    ap.add_argument("--every", type=int, default=5, help="minutes between passes for run (default 5)")
    ap.add_argument("--desk", type=int, metavar="PORT", help="with run: also serve the desk page, behind DESK_PASSWORD")
    ap.add_argument("--list", type=Path, help="with run: a list of stores to audit now, and again whenever the file changes")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    cfg = (rj(a.config) if a.config else {}) or {}
    if a.cmd != "stop" and not cfg:
        ap.error("--config is needed")
    if a.cmd == "plan":
        p = plan(cfg)
        print(json.dumps(p, indent=1)) if a.json else show(p)
        return 0
    if a.cmd == "check":
        bad = setup_problems(cfg)
        print(json.dumps({"ready": not bad, "problems": bad}, indent=1) if a.json else "\n".join(f"FIX  {x}" for x in bad) or "ready to send")
        return 1 if bad else 0
    if not a.audits:
        ap.error("--audits is needed")
    c = Campaign(cfg, a.audits)
    if a.cmd == "approve":
        c.load()
        if not a.who and not a.all_ready:
            for r in c.q("select * from lead where status='waiting' order by score desc"):
                print(f"{r['host']}  {r['addr']}  {'look first: ' + r['why'][:120] if r['why'] else 'ready'}")
            return 0
        print(f"{c.approve(a.who, a.all_ready)} approved. Nothing has been sent yet.")
    elif a.cmd == "stop":
        for w in a.who:
            c.never(w, "stopped by hand")
            print(f"never again: {w}")
    elif a.cmd == "resume":
        for w in a.who:
            c.do("update box set paused='' where mailbox=?", w.lower())
            print(f"resumed: {w}")
    elif a.cmd == "status":
        s = c.status()
        print(json.dumps(s, indent=1, ensure_ascii=False)) if a.json else show(s)
    else:
        if a.live:
            bad = setup_problems(cfg, online=False)
            if bad:
                print("not sending:\n" + "\n".join(f"FIX  {x}" for x in bad), file=sys.stderr)
                if a.desk is None:
                    return 1
                a.live = False                                    # keep the page up; nothing goes out
        if a.desk is not None and a.cmd == "run":
            desk.serve(a.audits, cfg, a.desk)
        audit, seen = None, 0.0
        while True:
            c.now = utc()
            if a.cmd == "run" and a.list and a.list.exists() and a.list.stat().st_mtime != seen and (audit is None or audit.poll() is not None):
                seen = a.list.stat().st_mtime
                audit = subprocess.Popen([sys.executable, str(Path(__file__).with_name("batch.py")), "--list", str(a.list), "--out", str(a.audits), "--config", str(a.config)])
            if a.live or a.desk is None:
                c.tick(a.live)
            else:
                c.load()                                          # only showing: don't question the stores every few minutes
            if a.cmd == "tick":
                break
            time.sleep(max(1, a.every) * 60)
    return 0


if __name__ == "__main__":
    sys.exit(main())
