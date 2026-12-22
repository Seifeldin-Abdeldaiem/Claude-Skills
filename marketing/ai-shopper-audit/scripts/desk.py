#!/usr/bin/env python3
"""One page to watch the whole thing run: who gets written to and why, what was cut, who replied, what is left to set up.

  desk.py --audits DIR --config campaign.json       writes DIR/desk/index.html and DIR/desk/reports/

batch.py and campaign.py write it again by themselves after every pass. It only shows; it never sends or changes
anything. It holds real companies' data, so share it only with people you work with.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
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
            "n": n, "stores": full, "replies": replies, "setup": setup(cfg, len(rows), sent), "perDay": int(cfg.get("per_day", 50)), "gaps": cfg.get("follow_up_days", [3, 5])[:2],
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
    tmp = page.with_suffix(".tmp")
    tmp.write_text(TEMPLATE.read_text(encoding="utf-8").replace("__DATA__", text), encoding="utf-8")
    tmp.replace(page)
    return page


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--audits", type=Path, required=True, help="the folder batch.py filled")
    ap.add_argument("--config", type=Path)
    ap.add_argument("--json", action="store_true", help="print the page's data instead")
    a = ap.parse_args()
    cfg = (rj(a.config) if a.config else {}) or {}
    if not (a.audits / "batch.json").exists():
        ap.error(f"no batch.json in {a.audits}: run batch.py first")
    print(json.dumps(collect(a.audits, cfg, datetime.now(timezone.utc)), indent=1, ensure_ascii=False) if a.json else write(a.audits, cfg))
    return 0


if __name__ == "__main__":
    sys.exit(main())
