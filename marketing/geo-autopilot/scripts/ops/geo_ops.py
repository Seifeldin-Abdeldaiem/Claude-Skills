#!/usr/bin/env python3
"""geo_ops.py - the operator CLI that runs GEO Swarm for every client on a schedule.

    geo_ops.py tick   [--now ISO] [--client NAME] [--tasks decisions,exec,monthly,weekly] [--force-monthly]
                      [--format json]
    geo_ops.py status [--now ISO] [--format json]
    geo_ops.py backup [--keep N]
    geo_ops.py restore ARCHIVE [--to DIR]
    geo_ops.py notify --client NAME --kind KIND --text "..." [--to ADDR]
    common: --home DIR (default env GEO_HOME, else the skill dir)

Layout under GEO_HOME:
    clients/<name>/client.json     what to run and when (no secrets; see client_config.py)
    $GEO_SECRETS_DIR/<name>.env    that client's grants (default GEO_HOME/secrets), mode 600
    runs/<name>/state.json         run ledger: runs, month, spend, weekly re-measures
    runs/<name>/ops.log            JSON lines, one per event
    runs/<name>/<run-id>/<host>-<date>/   one Click-1 run (unique per tick, never overwritten)
    outbox/*.eml                   operator notifications   backups/*.tar.gz   archives

`tick` (hourly from cron/systemd) does, per client, under a per-client file lock so two ticks
never overlap:
  1. decisions - a client decision file dropped at RUN_DIR/decision.json (from the approval
     app's submit URL) is verified and accepted via approval_app.py accept (Click 2).
  2. exec      - an approved run that was never applied is applied once
     (execute_after_approval, default true), with outreach filtered to the client's settings;
     afterwards only email ops whose send_after date has arrived and that were never sent are
     executed. Sent ops are read from execution/email_sent.jsonl and the journal, so a
     re-tick never sends an email twice. Verify failures are rolled back by the executor and
     notified.
  3. monthly   - Click 1 (`geo_autopilot.py run`) on schedule.monthly_run_day, with
     --previous-run (latest run), --answers (latest confirmed answers) and --cap =
     min(cap_usd.per_run, what is left of cap_usd.per_month). A month whose cap is spent is
     blocked and notified.
  4. weekly    - the weekly re-measure on schedule.weekly_remeasure_weekday, by calling
     scripts/weekly_loop.py RUN_DIR --cap N if it exists; otherwise skipped with a note.
Notifications (.eml in outbox/, SMTP when GEO_NOTIFY_SMTP=1): Click 1 ready for approval, gate
blocked, run failed, spend cap hit, verify failed + rolled back, execution stopped, applied.

Exit codes: 0 ok (or nothing due) · 1 at least one client had a failure (invalid config, run
failed or blocked, verify failed, refused, spend cap hit) · 2 bad input (no clients dir, bad
--now, unreadable archive).
"""
from __future__ import annotations

import argparse
import contextlib
import io
import json
import os
import subprocess
import sys
import tarfile
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPTS = HERE.parent
SKILL_DIR = SCRIPTS.parent
sys.path.insert(0, str(SCRIPTS))
sys.path.insert(0, str(HERE))

import client_config  # noqa: E402
import envspec  # noqa: E402
import google_oauth  # noqa: E402
import notify as notify_mod  # noqa: E402

try:
    import fcntl  # POSIX
except ImportError:  # pragma: no cover - Windows: O_EXCL lock file fallback
    fcntl = None

TASKS = ("decisions", "exec", "monthly", "weekly")
FINAL_EMAIL = {"verified", "suppressed", "sequence_stopped", "refused", "error", "verify_failed", "filtered_by_ops"}
CLICK1_TIMEOUT = 3 * 3600
WEEKDAYS = client_config.WEEKDAYS


class Locked(Exception):
    pass


# --------------------------------------------------------------------------- basics
def geo_home(arg: str | None = None) -> Path:
    return Path(arg or os.environ.get("GEO_HOME", "").strip() or SKILL_DIR).resolve()


def parse_now(s: str | None) -> datetime:
    if not s:
        return datetime.now(timezone.utc)
    d = datetime.fromisoformat(s.replace("Z", "+00:00"))
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def local_now(now: datetime, tz: str | None) -> datetime:
    try:
        from zoneinfo import ZoneInfo
        return now.astimezone(ZoneInfo(tz or "UTC"))
    except Exception:  # noqa: BLE001 - unknown zone / no tzdata: UTC
        return now.astimezone(timezone.utc)


def month_key(d: datetime | date) -> str:
    return f"{d.year:04d}-{d.month:02d}"


def jload(p: Path, default=None):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def jdump(p: Path, obj) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(p.suffix + ".tmp")
    tmp.write_text(json.dumps(obj, indent=2, sort_keys=True, default=str) + "\n", encoding="utf-8")
    os.replace(tmp, p)


def client_names(home: Path) -> list[str]:
    cdir = home / "clients"
    return sorted(d.name for d in cdir.iterdir()
                  if d.is_dir() and not d.name.startswith(("_", ".")) and (d / "client.json").exists())


def runs_dir(home: Path, name: str) -> Path:
    return home / "runs" / name


def load_state(home: Path, name: str) -> dict:
    st = jload(runs_dir(home, name) / "state.json", {}) or {}
    st.setdefault("runs", [])
    st.setdefault("weekly", {"last": None, "runs": []})
    st.setdefault("notified", {})
    return st


def save_state(home: Path, name: str, st: dict) -> None:
    jdump(runs_dir(home, name) / "state.json", st)


class OpsLog:
    """JSON-lines log in runs/<client>/ops.log; events are also kept for the tick summary."""

    def __init__(self, home: Path, name: str, now: datetime):
        self.path = runs_dir(home, name) / "ops.log"
        self.name, self.now = name, now
        self.events: list[dict] = []

    def __call__(self, event: str, **kw) -> dict:
        e = {"ts": datetime.now(timezone.utc).isoformat(timespec="seconds"), "tick_now": self.now.isoformat(
            timespec="seconds"), "client": self.name, "event": event, **kw}
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with open(self.path, "a", encoding="utf-8") as f:
            f.write(json.dumps(e, sort_keys=True, default=str) + "\n")
        self.events.append(e)
        return e


@contextlib.contextmanager
def client_lock(home: Path, name: str):
    """Exclusive, non-blocking per-client lock. Raises Locked if another tick holds it.
    flock is released by the kernel if the holder dies, so a crash never leaves a stale lock."""
    d = runs_dir(home, name)
    d.mkdir(parents=True, exist_ok=True)
    p = d / ".lock"
    if fcntl is not None:
        fh = open(p, "a+", encoding="utf-8")
        try:
            fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            fh.close()
            raise Locked(f"{name}: another tick holds {p}")
        try:
            fh.seek(0)
            fh.truncate()
            fh.write(f"{os.getpid()}\n")
            fh.flush()
            yield p
        finally:
            fcntl.flock(fh.fileno(), fcntl.LOCK_UN)
            fh.close()
    else:  # pragma: no cover
        try:
            fd = os.open(str(p) + ".x", os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        except FileExistsError:
            raise Locked(f"{name}: lock file {p}.x exists")
        try:
            yield p
        finally:
            os.close(fd)
            os.unlink(str(p) + ".x")


@contextlib.contextmanager
def client_env(home: Path, name: str, cfg: dict, log, post=None):
    """Overlay the client's secrets file on os.environ (and mint fresh Google access tokens
    from refresh tokens) for the duration of this client's work; restore afterwards."""
    extra, notes = envspec.load_client_env(home, name)
    extra = {k: v for k, v in extra.items() if v}
    for n in notes:
        log("secrets_warning", note=n)
    if not cfg.get("fixture"):
        merged = {**os.environ, **extra}
        toks, errs = google_oauth.refreshed_env(merged, **({"post": post} if post else {}))
        extra.update(toks)
        for e in errs:
            log("oauth_refresh_failed", note=e)
    saved = {k: os.environ.get(k) for k in extra}
    os.environ.update(extra)
    try:
        yield
    finally:
        for k, v in saved.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v


# --------------------------------------------------------------------------- run helpers
def run_dir_of(rec: dict) -> Path:
    return Path(rec["dir"])


def latest_run(st: dict) -> dict | None:
    ok = [r for r in st["runs"] if r.get("dir") and Path(r["dir"]).is_dir()]
    return ok[-1] if ok else None


def month_spend(st: dict, month: str) -> float:
    s = sum(float(r.get("spend_usd") or 0) for r in st["runs"] if r.get("month") == month)
    s += sum(float(w.get("spend_usd") or 0) for w in st["weekly"].get("runs", []) if w.get("month") == month)
    return round(s, 4)


def run_spend(rd: Path) -> tuple[float, str | None]:
    info = jload(rd / "run.json", {}) or {}
    return float((info.get("spend") or {}).get("spent_usd") or 0.0), info.get("stopped")


def link(cfg: dict, home: Path, p: Path) -> str:
    base = cfg.get("portal_base_url")
    if base:
        try:
            return base.rstrip("/") + "/" + str(p.relative_to(home / "runs")).replace(os.sep, "/")
        except ValueError:
            pass
    return str(p)


def operator_to(cfg: dict) -> str:
    return cfg.get("operator_email") or os.environ.get("GEO_OPERATOR_EMAIL", "")


def send_note(home: Path, cfg: dict, name: str, kind: str, text: str, log) -> dict:
    res = notify_mod.notify(home, operator_to(cfg), kind, name, text)
    log("notified", kind=kind, eml=res["eml"], sent=res["sent"], **({"error": res["error"]} if res.get("error") else {}))
    return res


# --------------------------------------------------------------------------- 1. decisions
def do_decisions(home, name, cfg, st, log) -> bool:
    rec = latest_run(st)
    if not rec:
        return True
    rd = run_dir_of(rec)
    dec = rd / "decision.json"
    if not dec.exists():
        return True
    cmd = [sys.executable, str(SCRIPTS / "approval_app.py"), "accept", str(rd), str(dec), "--json"]
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    try:
        res = json.loads(p.stdout)
    except ValueError:
        res = {"accepted": False, "problems": [p.stderr.strip()[-300:]]}
    dec.rename(rd / f"decision.processed-{int(time.time())}.json")
    log("decision", accepted=res.get("accepted"), decision=res.get("decision"), problems=res.get("problems"))
    if not res.get("accepted"):
        send_note(home, cfg, name, "error", f"A client decision for {rd} was rejected:\n- " +
                  "\n- ".join(res.get("problems") or ["unknown"]), log)
        return False
    if res.get("decision") == "changes":
        send_note(home, cfg, name, "custom", f"The client requested changes on {rd}. Notes are in "
                  f"{rd / 'client-decision.json'}; re-run Click 1 after addressing them.", log)
    return True


# --------------------------------------------------------------------------- 2. exec
def sent_op_ids(rd: Path) -> set[str]:
    ex = rd / "execution"
    ids = set()
    p = ex / "email_sent.jsonl"
    if p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            if line.strip():
                ids.add(json.loads(line).get("op_id"))
    for j in ex.glob("journal*.jsonl"):
        for line in j.read_text(encoding="utf-8").splitlines():
            if line.strip():
                e = json.loads(line)
                if e.get("connector") == "email" and (e.get("undo") or {}).get("irreversible"):
                    ids.add(e.get("op_id"))
    ids.discard(None)
    return ids


def filter_ops(cs: dict, cfg: dict) -> tuple[list[dict], list[str]]:
    """Ops to apply on the first execution: outreach off drops every email; max_recipients keeps
    emails to the first N distinct recipients (changeset order). Returns (ops, filtered op_ids)."""
    out = cfg.get("outreach") or {}
    keep, dropped, allowed = [], [], []
    for op in cs["ops"]:
        if op.get("connector") != "email":
            keep.append(op)
            continue
        if not out.get("enabled", True):
            dropped.append(op["op_id"])
            continue
        to = str((op.get("payload") or {}).get("to", "")).strip().lower()
        if to not in allowed and len(allowed) >= int(out.get("max_recipients", 10**6)):
            dropped.append(op["op_id"])
            continue
        if to not in allowed:
            allowed.append(to)
        keep.append(op)
    return keep, dropped


def stopped_sequences(rd: Path | None) -> set[str]:
    """``<sequence_id>|<address>`` keys written by reply_triage.py (any reply stops a sequence)."""
    data = jload(rd / "stopped_sequences.json", {}) if rd else {}
    return {str(k).lower() for k in (data or {})}


def due_emails(cs: dict, xs: dict, sent: set[str], today: str, rd: Path | None = None,
               cfg: dict | None = None) -> list[dict]:
    """Email ops that are due, never sent, not finished, not stopped by a reply and (with cfg)
    still inside the client's outreach settings - re-checked every time, so a lost ledger can
    never widen what is sent."""
    due = []
    stops = stopped_sequences(rd)
    allowed = {o["op_id"] for o in filter_ops(cs, cfg)[0]} if cfg is not None else None
    for op in cs["ops"]:
        if op.get("connector") != "email" or op["op_id"] in sent:
            continue
        if allowed is not None and op["op_id"] not in allowed:
            continue
        p = op.get("payload") or {}
        if f"{p.get('sequence_id')}|{str(p.get('to', '')).strip()}".lower() in stops:
            continue
        status = (xs.get("ops") or {}).get(op["op_id"])
        if status in FINAL_EMAIL:
            continue
        after = (op.get("payload") or {}).get("send_after") or ""
        if after and after > today:
            continue
        due.append(op)
    return due


def triage_replies(rd: Path, cfg: dict, log) -> None:
    """Before follow-ups go out, file new replies (live Gmail only): any reply stops that
    recipient's sequence, opt-outs are suppressed. Best effort; the email connector also
    re-checks the inbox before every touch > 1."""
    hook = SCRIPTS / "reply_triage.py"
    if cfg.get("fixture") or not hook.exists() or not os.environ.get("GMAIL_OAUTH_TOKEN"):
        return
    p = subprocess.run([sys.executable, str(hook), str(rd), "--gmail", "--format", "json"], capture_output=True,
                       text=True, timeout=600, env=dict(os.environ))
    log("reply_triage", exit=p.returncode)


def run_executor(rd: Path, ops: list[dict], cs: dict, kind: str, cfg: dict, transport_factory, stamp: str) -> tuple[int, dict]:
    import executor  # local import: keeps `geo_ops.py --help` fast
    sub = {"run": cs.get("run"), "store_url": cs.get("store_url"), "platform": cs.get("platform"), "ops": ops}
    path = rd / "execution" / f"ops-{kind}-{stamp}.json"
    jdump(path, sub)
    args = [str(rd), "--apply", "--changeset", str(path), "--format", "json"]
    if cfg.get("fixture"):
        args += ["--fixture", str(cfg["fixture"])]
    transport = transport_factory(cfg) if transport_factory else None
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = executor.main(args, transport=transport)
    (rd / "execution" / f"ops-{kind}-{stamp}.log").write_text(out.getvalue() + err.getvalue(), encoding="utf-8")
    report = jload(rd / "execution" / "report.json", {}) or {}
    if report:
        jdump(rd / "execution" / "reports" / f"{stamp}-{kind}.json", report)
    if code == 1 and not report.get("ops"):
        report = {"ops": [], "refused": err.getvalue().strip()[-400:]}
    return code, report


def do_exec(home, name, cfg, st, log, now, transport_factory) -> bool:
    ok = True
    today = now.astimezone(timezone.utc).date().isoformat()  # the email connector compares UTC dates
    stamp = now.strftime("%Y%m%dT%H%M%SZ")
    for rec in [r for r in st["runs"] if r.get("dir")][-3:]:
        rd = run_dir_of(rec)
        approval = jload(rd / "approval.json", {}) or {}
        cs = jload(rd / "changeset.json")
        if approval.get("status") != "approved" or not isinstance(cs, dict) or not cs.get("ops"):
            continue
        xs_path = rd / "execution" / "ops_state.json"
        xs = jload(xs_path, {"applied": False, "ops": {}}) or {"applied": False, "ops": {}}
        if not xs.get("applied"):
            if not cfg.get("execute_after_approval", True):
                if not xs.get("waiting_noted"):
                    log("exec_waiting", run=str(rd), note="approved; execute_after_approval is false - apply by hand")
                    xs["waiting_noted"] = True
                    jdump(xs_path, xs)
                continue
            ops, dropped = filter_ops(cs, cfg)
            kind = "apply"
            for d in dropped:
                xs["ops"][d] = "filtered_by_ops"
        else:
            if not due_emails(cs, xs, sent_op_ids(rd), today, rd, cfg):
                continue
            triage_replies(rd, cfg, log)
            ops = due_emails(cs, xs, sent_op_ids(rd), today, rd, cfg)
            kind = "emails"
            if not ops:
                continue
        before = sent_op_ids(rd)
        code, rep = run_executor(rd, ops, cs, kind, cfg, transport_factory, stamp)
        for r in rep.get("ops", []):
            xs["ops"][r["op_id"]] = r["status"]
        if kind == "apply" and (rep.get("ops") or code != 1):
            xs["applied"] = True
            xs["applied_at"] = now.isoformat(timespec="seconds")
        xs.setdefault("history", []).append({"at": now.isoformat(timespec="seconds"), "kind": kind, "exit": code,
                                             "summary": rep.get("summary")})
        jdump(xs_path, xs)
        newly = sorted(sent_op_ids(rd) - before)
        pending = len(due_emails(cs, xs, sent_op_ids(rd), "9999-12-31", rd, cfg))
        log("exec", run=str(rd), kind=kind, exit=code, summary=rep.get("summary"), emails_sent=len(newly),
            emails_pending=pending)
        if code == 0:
            if kind == "apply":
                send_note(home, cfg, name, "executed", f"Approved changes applied for {name}.\nRun: {rd}\n"
                          f"Summary: {rep.get('summary')}\nEmails sent now: {len(newly)}; scheduled for later: {pending}\n"
                          f"Report: {rd / 'execution' / 'report.json'}", log)
            continue
        ok = False
        if code == 3:
            send_note(home, cfg, name, "stopped", f"Execution stopped for {name} (email rate limit or spend cap).\n"
                      f"Run: {rd}\nSummary: {rep.get('summary')}\nUnsent emails are retried on the next tick.", log)
        elif rep.get("refused"):
            send_note(home, cfg, name, "error", f"The executor refused to apply {rd}:\n{rep['refused']}", log)
        else:
            failed = rep.get("failed_connectors") or {}
            rolled = rep.get("rolled_back") or []
            refused = [r for r in rep.get("ops", []) if r.get("status") == "refused"]
            send_note(home, cfg, name, "verify_failed",
                      f"Verification failed for {name}; the executor rolled the affected connector(s) back.\n"
                      f"Run: {rd}\nFailed connectors (first failing op): {failed}\n"
                      f"Rolled back: {len(rolled)} op(s)\nRefused ops: {[r['op_id'] for r in refused]}\n"
                      f"Report: {rd / 'execution' / 'report.json'}\n\nTo roll back everything that was applied:\n"
                      f"  python3 {SCRIPTS / 'executor.py'} {rd} --rollback\n"
                      "Fix the cause, then re-apply only the failed connector by hand "
                      f"(executor.py {rd} --apply --only <connector>) - never re-run the full changeset, "
                      "it would resend emails.", log)
    return ok


# --------------------------------------------------------------------------- 3. monthly
def monthly_due(cfg: dict, st: dict, lnow: datetime) -> bool:
    last = latest_run(st)
    if last is None:
        return True  # onboarding: first run right away
    sch = cfg.get("schedule") or {}
    return (last.get("month") != month_key(lnow) and lnow.day >= int(sch.get("monthly_run_day", 1))
            and lnow.hour >= int(sch.get("hour", 0)))


def click1_args(home: Path, name: str, cfg: dict, st: dict, out: Path, cap: float) -> list[str]:
    cdir = home / "clients" / name
    eng = cfg.get("engines")
    a = [sys.executable, str(SCRIPTS / "geo_autopilot.py"), "run", cfg["store_url"], "--out", str(out),
         "--cap", f"{cap:.2f}", "--runs", str(cfg.get("runs_per_prompt", 3)), "--prompts", str(cfg.get("prompts", 150)),
         "--engines", "auto" if eng in (None, "auto") else ",".join(eng)]
    if cfg.get("content_assets"):   # the sold tier's monthly pages and products
        a += ["--content-assets", str(cfg["content_assets"])]
    if cfg.get("catalog_batch"):
        a += ["--catalog-batch", str(cfg["catalog_batch"])]
    logs = cfg.get("logs") or {}
    if logs.get("paths"):   # AI crawler analytics from the client's log exports
        a += ["--logs", *[str(cdir / x) if not Path(x).is_absolute() else x for x in logs["paths"]]]
        if logs.get("ip_ranges"):
            a += ["--ip-ranges", str(logs["ip_ranges"])]
    if cfg.get("vertical"):
        a += ["--vertical", cfg["vertical"]]
    if cfg.get("agent_checkout") in ("allow", "block"):
        a += ["--agent-checkout", cfg["agent_checkout"]]
    if cfg.get("proof"):
        a += ["--proof", cfg["proof"]]
    if cfg.get("research"):
        rp = cdir / cfg["research"] if (cdir / cfg["research"]).exists() else Path(cfg["research"])
        a += ["--research", str(rp)]
    last = latest_run(st)
    if last:
        a += ["--previous-run", last["dir"]]
        ans = Path(last["dir"]) / "answers.json"
        if ans.exists():
            a += ["--answers", str(ans)]
    rev = cfg.get("revenue_inputs") or {}
    if rev.get("analytics_csv") and rev.get("orders_csv"):
        a += ["--analytics", str(cdir / rev["analytics_csv"]), "--orders", str(cdir / rev["orders_csv"])]
        if rev.get("geo_cost_usd") is not None:
            a += ["--geo-cost", str(rev["geo_cost_usd"])]
    if cfg.get("fixture"):
        a += ["--fixture", str(cfg["fixture"])]
    return a


def do_monthly(home, name, cfg, st, log, now, lnow, force: bool = False) -> bool:
    if not force and not monthly_due(cfg, st, lnow):
        return True
    month = month_key(lnow)
    cap = cfg.get("cap_usd") or {}
    spent = month_spend(st, month)
    remaining = round(float(cap.get("per_month", 0)) - spent, 4)
    if remaining < 0.01:
        log("spend_cap_blocked", month=month, spent_usd=spent, cap_usd=cap.get("per_month"))
        key = f"spend_cap:{month}"
        if not st["notified"].get(key):
            send_note(home, cfg, name, "spend_cap", f"The monthly spend cap for {name} is used up "
                      f"(${spent:.2f} of ${cap.get('per_month')}) - the {month} Click 1 run was NOT started.\n"
                      "Raise cap_usd.per_month in client.json to run it, or wait for next month.", log)
            st["notified"][key] = now.isoformat(timespec="seconds")
        return False
    run_cap = min(float(cap.get("per_run", remaining)), remaining)
    run_id = now.strftime("%Y%m%dT%H%M%SZ")
    out = runs_dir(home, name) / run_id
    out.mkdir(parents=True, exist_ok=True)
    args = click1_args(home, name, cfg, st, out, run_cap)
    log("click1_start", run_id=run_id, cap_usd=run_cap, month=month, previous_run=(latest_run(st) or {}).get("dir"))
    try:
        p = subprocess.run(args, capture_output=True, text=True, timeout=CLICK1_TIMEOUT, env=dict(os.environ))
        code, text = p.returncode, p.stdout + p.stderr
    except subprocess.TimeoutExpired as e:
        code, text = 124, f"timeout after {CLICK1_TIMEOUT}s: {e}"
    (out / "click1.log").write_text(text, encoding="utf-8")
    rds = sorted(d for d in out.iterdir() if d.is_dir() and (d / "intake.json").exists())
    rd = rds[0] if rds else out
    spend, stopped = run_spend(rd)
    rec = {"id": run_id, "dir": str(rd) if rds else None, "started": now.isoformat(timespec="seconds"),
           "month": month, "exit": code, "spend_usd": spend, "cap_usd": run_cap}
    st["runs"].append(rec)
    log("click1_done", run_id=run_id, exit=code, run_dir=rec["dir"], spend_usd=spend, stopped=stopped)
    if stopped:
        send_note(home, cfg, name, "spend_cap", f"Click 1 for {name} hit its run cap (${run_cap:.2f}) and stopped "
                  f"measuring early: {stopped}\nThe packet was still written with what was measured.\nRun: {rd}", log)
    gate = (jload(rd / "gate.json", {}) or {})
    appr = cfg.get("approver") or {}
    if code == 0:
        send_note(home, cfg, name, "ready",
                  f"Click 1 is ready for approval: {name}\n\nApproval app: {link(cfg, home, rd / 'approval-app.html')}\n"
                  f"Client view:  {link(cfg, home, rd / 'client.html')}\nPacket:       {rd / 'APPROVAL.md'}\n"
                  f"Spend: ${spend:.2f} (run cap ${run_cap:.2f}; month so far ${month_spend(st, month):.2f} of "
                  f"${cap.get('per_month')})\n\nReview it, then send the approval app to {appr.get('name')} "
                  f"<{appr.get('email')}>. Their decision file goes to {rd / 'decision.json'}; the next tick applies it.",
                  log)
        return True
    if code == 1:
        send_note(home, cfg, name, "blocked", f"Click 1 for {name} finished but the quality gate is BLOCKED.\n"
                  f"Blockers:\n- " + "\n- ".join(gate.get("blockers") or ["see APPROVAL.md"]) +
                  f"\n\nPacket: {rd / 'APPROVAL.md'}", log)
        return False
    send_note(home, cfg, name, "run_failed", f"Click 1 for {name} failed with exit {code}.\nLog: {out / 'click1.log'}\n"
              f"Last lines:\n{text.strip()[-1200:]}", log)
    return False


# --------------------------------------------------------------------------- 4. weekly
def do_weekly(home, name, cfg, st, log, now, lnow, ran_monthly: bool) -> bool:
    sch = cfg.get("schedule") or {}
    day = str(sch.get("weekly_remeasure_weekday", "monday")).lower()
    today = lnow.date().isoformat()
    if WEEKDAYS[lnow.weekday()] != day or lnow.hour < int(sch.get("hour", 0)) or st["weekly"].get("last") == today:
        return True
    rec = latest_run(st)
    if ran_monthly or not rec or (jload(Path(rec["dir"]) / "approval.json", {}) or {}).get("status") != "approved":
        return True
    hook = SCRIPTS / "weekly_loop.py"
    st["weekly"]["last"] = today
    if not hook.exists():
        log("weekly_skipped", note="scripts/weekly_loop.py is not installed; weekly re-measure skipped")
        return True
    month = month_key(lnow)
    cap = cfg.get("cap_usd") or {}
    remaining = round(float(cap.get("per_month", 0)) - month_spend(st, month), 4)
    if remaining < 0.01:
        log("spend_cap_blocked", task="weekly", month=month)
        return False
    # weekly_loop charges every pass to the RUN's cap net of Click 1 + earlier passes, so the cap we
    # pass is the run total: what this run already spent + what the month still allows (<= run cap).
    run_spent = float(rec.get("spend_usd") or 0) + sum(float(w.get("spend_usd") or 0) for w in st["weekly"]["runs"]
                                                       if w.get("run_id") == rec.get("id"))
    wcap = min(float(rec.get("cap_usd") or cap.get("per_run", remaining)), run_spent + remaining)
    args = [sys.executable, str(hook), rec["dir"], "--cap", f"{wcap:.2f}", "--date", today, "--format", "json"]
    if cfg.get("fixture"):
        args += ["--fixture", str(cfg["fixture"])]
    p = subprocess.run(args, capture_output=True, text=True, timeout=CLICK1_TIMEOUT, env=dict(os.environ))
    try:
        out = json.loads(p.stdout)
        spend = float((out.get("spend") or {}).get("this_pass_usd") or 0)
    except (ValueError, AttributeError, TypeError):
        out, spend = {}, 0.0
    st["weekly"]["runs"].append({"date": today, "month": month, "run_id": rec.get("id"), "exit": p.returncode,
                                 "spend_usd": spend})
    log("weekly_done", exit=p.returncode, spend_usd=spend, cap_usd=wcap)
    if p.returncode == 3:
        send_note(home, cfg, name, "spend_cap", f"The weekly re-measure for {name} reached its cap (${wcap:.2f}) "
                  f"and stopped early: {out.get('stopped')}\nRun: {rec['dir']}", log)
        return False
    if p.returncode != 0:
        send_note(home, cfg, name, "error", f"Weekly re-measure for {name} failed (exit {p.returncode}).\n"
                  f"{(p.stdout + p.stderr).strip()[-1200:]}", log)
        return False
    return True


# --------------------------------------------------------------------------- tick
def tick_client(home: Path, name: str, now: datetime, tasks=TASKS, transport_factory=None, oauth_post=None,
                force_monthly: bool = False) -> dict:
    log = OpsLog(home, name, now)
    cpath = home / "clients" / name / "client.json"
    try:
        cfg = client_config.load(cpath)
        errors, _ = client_config.validate(cfg, cpath.parent)
    except client_config.ConfigError as e:
        cfg, errors = {}, [str(e)]
    if errors:
        log("config_invalid", errors=errors)
        if cfg:
            send_note(home, cfg, name, "error", "client.json is invalid:\n- " + "\n- ".join(errors), log)
        return {"client": name, "ok": False, "events": log.events}
    try:
        with client_lock(home, name):
            st = load_state(home, name)
            lnow = local_now(now, cfg.get("timezone"))
            ok = True
            with client_env(home, name, cfg, log, oauth_post):
                if "decisions" in tasks:
                    ok &= do_decisions(home, name, cfg, st, log)
                if "exec" in tasks:
                    ok &= do_exec(home, name, cfg, st, log, now, transport_factory)
                n_before = len(st["runs"])
                if "monthly" in tasks:
                    ok &= do_monthly(home, name, cfg, st, log, now, lnow, force_monthly)
                save_state(home, name, st)
                if "weekly" in tasks:
                    ok &= do_weekly(home, name, cfg, st, log, now, lnow, len(st["runs"]) > n_before)
            save_state(home, name, st)
            if not log.events:
                log("idle", note="nothing due")
            return {"client": name, "ok": bool(ok), "events": log.events}
    except Locked as e:
        log("locked", note=str(e))
        return {"client": name, "ok": True, "locked": True, "events": log.events}


def cmd_tick(home: Path, now: datetime, only: str | None, tasks, transport_factory=None, oauth_post=None,
             force_monthly: bool = False) -> tuple[int, list]:
    if not (home / "clients").is_dir():
        raise FileNotFoundError(f"no clients/ directory under {home}")
    names = [only] if only else client_names(home)
    out = [tick_client(home, n, now, tasks, transport_factory, oauth_post, force_monthly) for n in names]
    return (0 if all(r["ok"] for r in out) else 1), out


# --------------------------------------------------------------------------- status
def next_monthly(cfg: dict, st: dict, lnow: datetime) -> str:
    if latest_run(st) is None:
        return "next tick (onboarding)"
    day = int((cfg.get("schedule") or {}).get("monthly_run_day", 1))
    last = latest_run(st)
    if last.get("month") != month_key(lnow):
        d = lnow.date().replace(day=day)
        return "next tick" if lnow.date() >= d else d.isoformat()
    y, m = (lnow.year + 1, 1) if lnow.month == 12 else (lnow.year, lnow.month + 1)
    return date(y, m, day).isoformat()


def client_status(home: Path, name: str, now: datetime) -> dict:
    try:
        cfg = client_config.load(home / "clients" / name / "client.json")
    except client_config.ConfigError as e:
        return {"client": name, "error": str(e)}
    st = load_state(home, name)
    lnow = local_now(now, cfg.get("timezone"))
    rec = latest_run(st)
    row = {"client": name, "last_run": rec["id"] if rec else None, "gate": None, "approval": None,
           "emails_pending": 0, "next_monthly": next_monthly(cfg, st, lnow),
           "spend_month_usd": month_spend(st, month_key(lnow)), "cap_month_usd": (cfg.get("cap_usd") or {}).get("per_month")}
    if rec:
        rd = Path(rec["dir"])
        row["gate"] = (jload(rd / "gate.json", {}) or {}).get("status")
        row["approval"] = (jload(rd / "approval.json", {}) or {}).get("status")
        cs = jload(rd / "changeset.json")
        xs = jload(rd / "execution" / "ops_state.json", {}) or {}
        if isinstance(cs, dict) and xs.get("applied"):
            row["emails_pending"] = len(due_emails(cs, xs, sent_op_ids(rd), "9999-12-31", rd, cfg))
        row["applied"] = bool(xs.get("applied"))
    return row


def status_table(rows: list[dict]) -> str:
    hdr = f"{'client':<18} {'last run':<17} {'gate':<8} {'approval':<9} {'applied':<7} {'emails':>6} " \
          f"{'spend/cap (month)':<18} next monthly"
    lines = [hdr, "-" * len(hdr)]
    for r in rows:
        if r.get("error"):
            lines.append(f"{r['client']:<18} ERROR {r['error']}")
            continue
        lines.append(f"{r['client']:<18} {str(r['last_run'] or '-'):<17} {str(r['gate'] or '-'):<8} "
                     f"{str(r['approval'] or '-'):<9} {('yes' if r.get('applied') else 'no'):<7} {r['emails_pending']:>6} "
                     f"{'$' + format(r['spend_month_usd'], '.2f') + ' / $' + str(r['cap_month_usd']):<18} {r['next_monthly']}")
    return "\n".join(lines)


# --------------------------------------------------------------------------- backup / restore
def cmd_backup(home: Path, keep: int) -> dict:
    bdir = home / "backups"
    bdir.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    path = bdir / f"geo-backup-{stamp}.tar.gz"

    def flt(ti: tarfile.TarInfo):
        base = os.path.basename(ti.name)
        return None if base in (".lock", ".lock.x") or base.endswith(".tmp") else ti

    with tarfile.open(path, "w:gz") as tar:
        for sub in ("clients", "runs"):
            if (home / sub).exists():
                tar.add(home / sub, arcname=sub, filter=flt)
    olds = sorted(bdir.glob("geo-backup-*.tar.gz"))
    removed = []
    for p in olds[:-keep] if keep > 0 else []:
        p.unlink()
        removed.append(p.name)
    return {"backup": str(path), "bytes": path.stat().st_size, "removed": removed, "kept": min(len(olds), keep)}


def cmd_restore(archive: Path, to: Path) -> dict:
    to.mkdir(parents=True, exist_ok=True)
    with tarfile.open(archive, "r:gz") as tar:
        members = tar.getmembers()
        for m in members:
            if m.name.startswith(("/", "..")) or ".." in Path(m.name).parts or not m.name.split("/")[0] in ("clients", "runs") \
                    or m.issym() or m.islnk() or m.isdev():
                raise ValueError(f"refusing unsafe archive member {m.name!r}")
        try:
            tar.extractall(to, members=members, filter="data")
        except TypeError:  # Python < 3.12
            tar.extractall(to, members=members)
    return {"restored_to": str(to), "members": len(members)}


# --------------------------------------------------------------------------- CLI
def main(argv=None, transport_factory=None, oauth_post=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--home", help="GEO_HOME (default env GEO_HOME, else the skill dir)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("tick", help="do everything that is due, for every client")
    t.add_argument("--now", help="ISO time to act as (default: now, UTC)")
    t.add_argument("--client", help="only this client")
    t.add_argument("--tasks", default=",".join(TASKS), help=f"comma list of {', '.join(TASKS)}")
    t.add_argument("--force-monthly", action="store_true",
                   help="start Click 1 now even if this month already ran (needs --client; caps still apply)")
    t.add_argument("--format", choices=("text", "json"), default="text")
    s = sub.add_parser("status", help="table of clients")
    s.add_argument("--now")
    s.add_argument("--format", choices=("text", "json"), default="text")
    b = sub.add_parser("backup", help="tar.gz of clients/ and runs/ into backups/")
    b.add_argument("--keep", type=int, default=14, help="archives to keep (default 14)")
    b.add_argument("--format", choices=("text", "json"), default="text")
    r = sub.add_parser("restore", help="extract a backup archive")
    r.add_argument("archive")
    r.add_argument("--to", help="target dir (default GEO_HOME)")
    n = sub.add_parser("notify", help="write (and optionally send) an operator notification")
    n.add_argument("--client", default="ops")
    n.add_argument("--kind", default="custom", choices=sorted(notify_mod.SUBJECTS))
    n.add_argument("--text", required=True)
    n.add_argument("--to", default="")
    a = ap.parse_args(argv)
    home = geo_home(a.home)
    if a.cmd == "tick":
        tasks = tuple(x.strip() for x in a.tasks.split(",") if x.strip())
        bad = [x for x in tasks if x not in TASKS]
        try:
            now = parse_now(a.now)
        except ValueError as e:
            print(f"error: --now: {e}", file=sys.stderr)
            return 2
        if bad:
            print(f"error: unknown task(s) {bad}", file=sys.stderr)
            return 2
        if a.force_monthly and not a.client:
            print("error: --force-monthly needs --client", file=sys.stderr)
            return 2
        if a.client and not (home / "clients" / a.client / "client.json").exists():
            print(f"error: no clients/{a.client}/client.json under {home}", file=sys.stderr)
            return 2
        try:
            code, res = cmd_tick(home, now, a.client, tasks, transport_factory, oauth_post, a.force_monthly)
        except FileNotFoundError as e:
            print(f"error: {e}", file=sys.stderr)
            return 2
        if a.format == "json":
            print(json.dumps({"now": now.isoformat(), "exit": code, "clients": res}, indent=2, default=str))
        else:
            for c in res:
                flag = "LOCKED" if c.get("locked") else ("ok" if c["ok"] else "ATTENTION")
                print(f"{c['client']}: {flag}")
                for e in c["events"]:
                    extra = {k: v for k, v in e.items() if k not in ("ts", "tick_now", "client", "event")}
                    print(f"  - {e['event']} {json.dumps(extra, default=str)[:300]}")
        return code
    if a.cmd == "status":
        try:
            now = parse_now(a.now)
        except ValueError as e:
            print(f"error: --now: {e}", file=sys.stderr)
            return 2
        if not (home / "clients").is_dir():
            print(f"error: no clients/ directory under {home}", file=sys.stderr)
            return 2
        rows = [client_status(home, x, now) for x in client_names(home)]
        print(json.dumps(rows, indent=2) if a.format == "json" else status_table(rows))
        return 0
    if a.cmd == "backup":
        res = cmd_backup(home, a.keep)
        print(json.dumps(res, indent=2) if a.format == "json" else
              f"backup {res['backup']} ({res['bytes']} bytes); removed {len(res['removed'])} old archive(s)")
        return 0
    if a.cmd == "restore":
        try:
            res = cmd_restore(Path(a.archive), Path(a.to) if a.to else home)
        except (OSError, tarfile.TarError, ValueError) as e:
            print(f"error: {e}", file=sys.stderr)
            return 2
        print(f"restored {res['members']} entries to {res['restored_to']}")
        return 0
    cfg = {}
    if a.client and (home / "clients" / a.client / "client.json").exists():
        with contextlib.suppress(client_config.ConfigError):
            cfg = client_config.load(home / "clients" / a.client / "client.json")
    res = notify_mod.notify(home, a.to or operator_to(cfg), a.kind, a.client, a.text)
    print(f"wrote {res['eml']}" + (" and sent" if res["sent"] else "") + (f" ({res['error']})" if res.get("error") else ""))
    return 1 if res.get("error") else 0


if __name__ == "__main__":
    sys.exit(main())
