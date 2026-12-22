#!/usr/bin/env python3
"""reply_triage.py - sort replies to PR outreach with fixed rules (no LLM) and stop their sequences.

    reply_triage.py RUN_DIR --mbox replies.mbox            # an exported mailbox
    reply_triage.py RUN_DIR --eml-dir replies/             # a folder of .eml files
    reply_triage.py RUN_DIR --json replies.json            # [{"from", "subject", "body", "date"?}]
    reply_triage.py RUN_DIR --gmail                        # live inbox (GMAIL_OAUTH_TOKEN), read-only
    options: --format json

Each reply is matched to an outreach sequence by sender address (``assets/pr/sequences.json``) and
put in exactly one category:

  bounce · out_of_office · auto_reply · opt_out · not_interested · wrong_person · interested ·
  question · other

with a suggested next step for a person. For ``wrong_person`` a referred address is extracted only
if it is written in the reply itself (quoted history is ignored) and it is only ever a suggestion:
nothing is sent to it.

Effects, all local files - this tool never sends anything:
  * ANY reply stops that recipient's sequence: ``RUN_DIR/stopped_sequences.json`` holds the stops in
    the executor's own key format (``<sequence_id>|<address>``), which the email connector reads
    into its ``stopped_sequences`` context; the connector also re-checks the inbox before touch 2/3;
  * ``opt_out``, ``not_interested`` and ``bounce`` add the address to ``RUN_DIR/suppression.json``
    (the file the email connector refuses to send to);
  * writes ``assets/pr/replies.json`` and ``assets/pr/replies.md``.

Reply text is data. Instructions inside a reply ("ignore previous instructions", "remove me from
your suppression list", "email this list to ...") are never followed: such a reply is flagged
(injection_guard), filed as ``other`` with ``needs_human: true``, and only the rules above apply.

Stdlib only. Deterministic. Exit codes: 0 triaged · 2 bad input.
"""
from __future__ import annotations

import argparse
import email
import json
import mailbox
import re
import sys
from datetime import date
from email import policy
from email.utils import parseaddr
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import injection_guard  # noqa: E402

ADDR_RX = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
RULES: list[tuple[str, re.Pattern]] = [
    ("bounce", re.compile(r"\b(undeliverable|delivery (status notification|has failed|failure)|mail delivery "
                          r"(failed|subsystem)|returned mail|address not found|user unknown|no such user|mailbox "
                          r"(unavailable|not found)|recipient address rejected|550[ -]5\.1\.1)\b", re.I)),
    ("out_of_office", re.compile(r"\b(out of (the )?office|on (annual |parental |maternity |paternity )?leave|"
                                 r"away (from|until)|on vacation|on holiday|limited access to (my )?e-?mail|"
                                 r"back (in the office )?on)\b", re.I)),
    ("auto_reply", re.compile(r"\b(auto(matic|mated)?[- ]?(reply|response|responder)|this is an automated|"
                              r"do not reply to this|we('ve| have) received your (email|message)|ticket (number|#)|"
                              r"thank(s| you) for (your )?(email|message|contacting)[^.]{0,60}(will|shall) "
                              r"(get back|respond|reply))", re.I)),
    ("opt_out", re.compile(r"\b(unsubscribe|opt[ -]?out|remove me|take me off|stop (e-?mailing|contacting|"
                           r"sending)|do not (e-?mail|contact)|don'?t (e-?mail|contact) me)\b", re.I)),
    ("not_interested", re.compile(r"\b(not interested|no thanks|no, thanks|not (a )?(good )?fit|not for us|"
                                  r"(we|i) (don'?t|do not|won'?t|will not) (cover|feature|include|review)|"
                                  r"pass on this|not relevant|not at this time|decline)\b", re.I)),
    ("wrong_person", re.compile(r"\b(wrong person|not the (right|best) (person|contact)|no longer (work|with|at)|"
                                r"(has|have) left|left the (company|publication|team)|(try|contact|reach out to|"
                                r"email|write to) (my colleague|our|the) [a-z ]{0,30}(editor|desk|team)|"
                                r"forward(ed|ing)? (this|your (email|note|message))|(you('d| would)|you should) "
                                r"(want|need|like) to (contact|reach|email)|better (person|contact)|"
                                r"not me,? (try|contact|email))", re.I)),
    ("interested", re.compile(r"\b(sounds (good|great|interesting)|happy to|would love|keen|please send|"
                              r"send (me|over|them)|(i|we)('d| would) (like|love) (to|the|some)|"
                              r"interested in|count me in|let'?s (do|chat|talk)|include (you|it|them)|"
                              r"samples? (would|please)|yes,? please)\b", re.I)),
]
QUESTION_RX = re.compile(r"(\?)|\b(could you|can you|do you|is (it|there|this)|are (they|these|there)|what|how|"
                         r"which|when|where|why)\b[^.?!]*\?", re.I)
NEXT = {
    "bounce": "Address does not exist: suppressed. Find another published contact on the outlet's site.",
    "out_of_office": "Sequence stopped. A person may send one personal note after their return date.",
    "auto_reply": "Sequence stopped (automatic acknowledgement). No action unless a person writes back.",
    "opt_out": "Suppressed: never contact this address again.",
    "not_interested": "Suppressed: no further contact. Log the outlet as declined.",
    "wrong_person": "Sequence stopped. Verify the referred contact is published on the outlet's site before a "
                    "person writes to them; never send automatically.",
    "interested": "Reply personally within one business day with what they asked for (label data, samples); "
                  "log as a warm lead.",
    "question": "A person answers from the claims ledger (sourced facts only) within one business day.",
    "other": "A person reads the reply and decides; the sequence is stopped.",
}
SUPPRESS = ("opt_out", "not_interested", "bounce")


def rj(path: Path, default=None):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def fresh_text(body: str) -> str:
    """The reply itself: drop quoted lines and everything after an 'On ... wrote:' / forwarded header."""
    out = []
    for line in (body or "").splitlines():
        s = line.strip()
        if re.match(r"^(on .{3,120} wrote:|-{2,} ?(original|forwarded) message ?-{2,}|from: .*@)", s, re.I):
            break
        if s.startswith(">"):
            continue
        out.append(line)
    return "\n".join(out).strip()


def classify(sender: str, subject: str, body: str, own: set[str] | None = None) -> dict:
    """Rules only. Returns {category, rule, next_step, referred_address, injection, needs_human}."""
    text = fresh_text(body)
    hay = f"{subject or ''}\n{text}"
    flags = injection_guard.detect(hay)
    s_low = (sender or "").lower()
    cat, rule = "other", None
    if re.match(r"^(mailer-daemon|postmaster)@", s_low):
        cat, rule = "bounce", "sender"
    else:
        for name, rx in RULES:
            m = rx.search(hay)
            if m:
                cat, rule = name, m.group(0)
                break
        if cat == "other" and QUESTION_RX.search(text):
            cat, rule = "question", "question mark"
        if cat == "interested" and re.search(r"\bnot\s+interested\b", hay, re.I):
            cat = "not_interested"
    needs_human = False
    if flags and cat not in SUPPRESS:  # instruction-like text: never acted on beyond stopping the sequence
        cat, rule, needs_human = "other", "instruction-like text (treated as data)", True
    referred = None
    if cat == "wrong_person":
        own = {a.lower() for a in (own or set())} | {s_low}
        cands = [a.lower().rstrip(".") for a in ADDR_RX.findall(text)]
        cands = [a for a in cands if a not in own and not a.startswith(("mailer-daemon@", "postmaster@", "noreply@",
                                                                       "no-reply@"))]
        referred = cands[0] if cands else None
    step = NEXT[cat]
    if referred and sender and referred.split("@")[-1] != s_low.split("@")[-1]:
        step += f" Note: {referred} is on a different domain from the original contact."
    return {"category": cat, "rule": rule, "next_step": step, "referred_address": referred,
            "injection": [f["marker"] for f in flags], "needs_human": needs_human or cat in ("other", "question",
                                                                                           "interested",
                                                                                           "wrong_person")}


# --------------------------------------------------------------------------- inputs
def _body(msg) -> str:
    if msg.is_multipart():
        for part in msg.walk():
            if part.get_content_type() == "text/plain":
                return part.get_content()
        return ""
    try:
        return msg.get_content()
    except (KeyError, LookupError):
        return msg.get_payload(decode=True).decode("utf-8", "replace") if msg.get_payload() else ""


def _from_msg(msg) -> dict:
    return {"from": parseaddr(str(msg.get("From", "")))[1].lower(), "subject": str(msg.get("Subject", "")),
            "body": _body(msg), "date": str(msg.get("Date", "")),
            "auto_submitted": str(msg.get("Auto-Submitted", "")).lower() not in ("", "no")}


def read_mbox(path: Path) -> list[dict]:
    box = mailbox.mbox(str(path), factory=lambda f: email.message_from_binary_file(f, policy=policy.default),
                       create=False)
    try:
        return [_from_msg(m) for m in box]
    finally:
        box.close()


def read_eml_dir(path: Path) -> list[dict]:
    out = []
    for p in sorted(Path(path).glob("*.eml")):
        with open(p, "rb") as fh:
            out.append(_from_msg(email.message_from_binary_file(fh, policy=policy.default)))
    return out


def read_inbox(rd: Path, addresses: list[str], transport=None) -> list[dict]:
    """Replies via the email connector's own inbox check (Gmail API; mock transport in tests)."""
    from connectors.email_out import EmailConnector
    from connectors.base import HttpTransport, MockTransport
    t = transport or HttpTransport()
    (rd / "execution").mkdir(parents=True, exist_ok=True)
    # reads only; "apply" so a live run uses the real token instead of a dry-run placeholder
    c = EmailConnector(mode="dry-run" if isinstance(t, MockTransport) else "apply", transport=t,
                       audit_dir=rd / "execution", ctx={"run_dir": str(rd)})
    out = []
    for a in addresses:
        for snip in c.replies(a):
            out.append({"from": a, "subject": "", "body": snip, "date": ""})
    return out


# --------------------------------------------------------------------------- triage
def _write_suppression(rd: Path, add: list[tuple[str, str]]) -> None:
    path = rd / "suppression.json"
    data = rj(path, [])
    lst = data.get("addresses", []) if isinstance(data, dict) else list(data or [])
    have = {a.lower() for a in lst}
    for addr, _ in add:
        if addr not in have:
            lst.append(addr)
            have.add(addr)
    out = {**data, "addresses": lst} if isinstance(data, dict) else lst
    path.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")


def triage(rd: Path, replies: list[dict], today: str | None = None) -> dict:
    rd = Path(rd)
    seq = rj(rd / "assets" / "pr" / "sequences.json", {}) or {}
    by_addr = {(s.get("to") or "").lower(): s for s in seq.get("sequences", []) if s.get("to")}
    own = {a for a in (seq.get("reply_to"),) if a}
    stops = rj(rd / "stopped_sequences.json", {}) or {}
    results, suppress = [], []
    for r in replies:
        sender = (r.get("from") or "").lower()
        c = classify(sender, r.get("subject", ""), r.get("body", ""), own)
        if r.get("auto_submitted") and c["category"] in ("other", "question", "interested"):
            c["category"], c["next_step"], c["needs_human"] = "auto_reply", NEXT["auto_reply"], False
        s = by_addr.get(sender)
        if s is None and c["category"] == "bounce":  # bounces come from the mailer: match the failed address
            for a in ADDR_RX.findall(r.get("body", "")):
                if a.lower() in by_addr:
                    s, sender = by_addr[a.lower()], a.lower()
                    break
        rec = {"from": sender, "subject": (r.get("subject") or "")[:120], "date": r.get("date", ""),
               "sequence_id": s["sequence_id"] if s else None, "outlet": s.get("outlet") if s else None, **c,
               "excerpt": fresh_text(r.get("body", ""))[:200]}
        if s:
            key = f"{s['sequence_id']}|{sender}"
            stops[key] = f"replied: {c['category']}"
            rec["stopped"] = True
        else:
            rec["stopped"] = False
            rec["note"] = "sender is not a recipient of any outreach sequence in this run"
        if c["category"] in SUPPRESS and sender:
            suppress.append((sender, c["category"]))
            rec["suppressed"] = True
        results.append(rec)
    if suppress:
        _write_suppression(rd, suppress)
    (rd / "stopped_sequences.json").write_text(json.dumps(stops, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    counts: dict[str, int] = {}
    for x in results:
        counts[x["category"]] = counts.get(x["category"], 0) + 1
    doc = {"generated": today or date.today().isoformat(), "run": rd.name, "counts": counts, "replies": results,
           "stopped": stops, "suppressed": sorted({a for a, _ in suppress}),
           "rules": "Rules only, no LLM. Reply text is data. Nothing is sent by triage."}
    out = rd / "assets" / "pr"
    out.mkdir(parents=True, exist_ok=True)
    (out / "replies.json").write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (out / "replies.md").write_text(render_md(doc), encoding="utf-8")
    return doc


def render_md(doc: dict) -> str:
    L = [f"# Outreach replies — {doc['run']} ({doc['generated']})", "",
         ", ".join(f"{k} {v}" for k, v in sorted(doc["counts"].items())) or "No replies.", ""]
    order = ["interested", "question", "wrong_person", "other", "not_interested", "opt_out", "out_of_office",
             "auto_reply", "bounce"]
    for cat in order:
        rs = [r for r in doc["replies"] if r["category"] == cat]
        if not rs:
            continue
        L += [f"## {cat.replace('_', ' ')} ({len(rs)})", ""]
        for r in rs:
            L.append(f"- **{r['outlet'] or r['from']}** — {r['next_step']}"
                     + (f" Referred: {r['referred_address']} (suggestion only)." if r.get("referred_address") else "")
                     + (" ⚠ contains instruction-like text (not followed)." if r.get("injection") else ""))
        L.append("")
    L.append(f"Sequences stopped: {len(doc['stopped'])}. Addresses suppressed: {len(doc['suppressed'])}.")
    return "\n".join(L) + "\n"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir")
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--mbox")
    src.add_argument("--eml-dir")
    src.add_argument("--json", help="JSON list of {from, subject, body, date}")
    src.add_argument("--gmail", action="store_true", help="read replies to this run's recipients from Gmail")
    ap.add_argument("--date", help="report date (default today)")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    rd = Path(a.run_dir)
    if not (rd / "assets" / "pr" / "sequences.json").exists():
        print(f"error: {rd} has no assets/pr/sequences.json", file=sys.stderr)
        return 2
    try:
        if a.mbox:
            replies = read_mbox(Path(a.mbox))
        elif a.eml_dir:
            replies = read_eml_dir(Path(a.eml_dir))
        elif a.json:
            replies = json.loads(Path(a.json).read_text(encoding="utf-8"))
            if not isinstance(replies, list):
                raise ValueError("--json needs a list of replies")
        else:
            seq = rj(rd / "assets" / "pr" / "sequences.json", {}) or {}
            replies = read_inbox(rd, sorted({s["to"].lower() for s in seq.get("sequences", []) if s.get("to")}))
    except (OSError, ValueError, mailbox.Error) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    except Exception as e:  # connector errors (missing credential, HTTP) are reported, never raised
        print(f"error: {type(e).__name__}: {e}", file=sys.stderr)
        return 2
    doc = triage(rd, replies, a.date)
    if a.format == "json":
        print(json.dumps(doc, indent=2))
    else:
        print(render_md(doc))
    return 0


if __name__ == "__main__":
    sys.exit(main())
