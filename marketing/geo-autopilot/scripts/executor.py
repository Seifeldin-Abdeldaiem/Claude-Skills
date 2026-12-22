#!/usr/bin/env python3
"""executor.py - Click 2 execution layer: run an approved changeset through the connectors.

    executor.py RUN_DIR [--changeset changeset.json]               # dry-run: print the plan, send nothing
    executor.py RUN_DIR --apply [--fixture assets/fixtures/food]   # execute, verify, auto-rollback on failure
    executor.py RUN_DIR --rollback                                 # replay the journal newest-first
    options: --only shopify   --format json   --email-rate 20   --store-url https://shop.example

Changeset (``RUN_DIR/changeset.json`` by default)::

    {"run": "...", "store_url": "https://...", "ops": [
       {"op_id": "op-001", "task_id": "...", "connector": "shopify|merchant|gsc|indexnow|bing|ga4|reviews|email",
        "action": "...", "target": {...}, "payload": {...}, "verify": {"type": "recrawl|graphql_read|status_ok"}}]}

Contract:
  * dry-run (default) prints every op, every planned write and every outbound email verbatim
    (recipient, headers, body). Reads are not sent either, so no credentials are needed.
  * ``--apply`` is refused unless ``RUN_DIR/approval.json`` has ``"status": "approved"`` and its
    ``plan_sha256`` equals the SHA-256 of ``RUN_DIR/plan.json`` (the Click-2 approval).
  * each op: GET-before, write, journal the exact undo, verify. The first failed verify (or
    error) of a connector replays that connector's journal newest-first and refuses its
    remaining ops; ``theme.publish`` only runs if every earlier shopify op verified.
  * emails and pings are irreversible; they are journalled and reported as such.
  * writes ``RUN_DIR/execution/report.json`` (``dry-run.json`` in dry-run), ``audit.jsonl``
    (secrets redacted, bodies hashed) and ``journal.jsonl``.

Exit codes: 0 ok · 1 verify failed and rolled back, op refused, or apply refused ·
2 bad input · 3 spend cap or rate limit reached (stopped and reported).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from connectors.base import Budget, BudgetExceeded, ConnectorError, HttpTransport, Transport  # noqa: E402
from connectors.email_out import EmailConnector  # noqa: E402
from connectors.exec_base import ExecConnector, RateLimited, Refused  # noqa: E402
from connectors.ga4 import GA4Connector  # noqa: E402
from connectors.merchant import MerchantConnector  # noqa: E402
from connectors.reviews import ReviewsConnector  # noqa: E402
from connectors.search_console import BingWebmasterConnector, IndexNowConnector, SearchConsoleConnector  # noqa: E402
from connectors.shopify import BigCommerceConnector, ShopifyConnector, WooCommerceConnector  # noqa: E402

CONNECTORS: dict[str, type[ExecConnector]] = {
    "shopify": ShopifyConnector, "woocommerce": WooCommerceConnector, "bigcommerce": BigCommerceConnector,
    "merchant": MerchantConnector, "gsc": SearchConsoleConnector, "indexnow": IndexNowConnector,
    "bing": BingWebmasterConnector, "ga4": GA4Connector, "reviews": ReviewsConnector, "email": EmailConnector,
}
VERIFY_TYPES = ("recrawl", "graphql_read", "status_ok", "read_back")
NOT_SENT = ("noop", "suppressed", "sequence_stopped", "scheduled_later", "already_sent", "manual")


class BadInput(Exception):
    pass


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_changeset(path: Path) -> dict:
    try:
        cs = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise BadInput(f"cannot read changeset {path}: {e}") from e
    ops = cs.get("ops") if isinstance(cs, dict) else None
    if not isinstance(ops, list):
        raise BadInput("changeset needs an 'ops' list")
    seen = set()
    for i, op in enumerate(ops):
        if not isinstance(op, dict):
            raise BadInput(f"ops[{i}] is not an object")
        for k in ("op_id", "connector", "action"):
            if not op.get(k):
                raise BadInput(f"ops[{i}] missing {k}")
        if op["op_id"] in seen:
            raise BadInput(f"duplicate op_id {op['op_id']}")
        seen.add(op["op_id"])
        if op["connector"] not in CONNECTORS:
            raise BadInput(f"{op['op_id']}: unknown connector {op['connector']!r} ({', '.join(CONNECTORS)})")
        vt = (op.get("verify") or {}).get("type", "status_ok")
        if vt not in VERIFY_TYPES:
            raise BadInput(f"{op['op_id']}: unknown verify.type {vt!r} ({', '.join(VERIFY_TYPES)})")
    return cs


def check_approval(run_dir: Path) -> str | None:
    """Return a refusal reason, or None when the Click-2 approval is valid."""
    ap, plan = run_dir / "approval.json", run_dir / "plan.json"
    if not ap.exists():
        return "no approval.json in the run dir (Click 2 has not happened)"
    if not plan.exists():
        return "no plan.json in the run dir"
    try:
        a = json.loads(ap.read_text(encoding="utf-8"))
    except ValueError:
        return "approval.json is not valid JSON"
    if a.get("status") != "approved":
        return f"approval status is {a.get('status')!r}, not 'approved'"
    if a.get("plan_sha256") != sha256_file(plan):
        return "plan.json changed after approval (plan_sha256 mismatch)"
    cs = run_dir / "changeset.json"
    if a.get("changeset_sha256") and cs.exists() and a["changeset_sha256"] != sha256_file(cs):
        return "changeset.json changed after approval (changeset_sha256 mismatch)"
    return None


class Executor:
    def __init__(self, run_dir: Path, changeset: dict, mode: str = "dry-run", transport: Transport | None = None,
                 only: str | None = None, store_url: str = "", email_rate: int = 20, budget: Budget | None = None):
        self.run_dir = Path(run_dir)
        self.exec_dir = self.run_dir / "execution"
        self.cs = changeset
        self.mode = mode
        self.transport = transport or HttpTransport()
        self.only = only
        self.budget = budget or Budget()
        self.ctx = {"run_dir": str(self.run_dir), "email_rate": email_rate,
                    "store_url": store_url or changeset.get("store_url") or os.environ.get("GEO_STORE_URL", "")}
        self.conns: dict[str, ExecConnector] = {}

    def conn(self, name: str, mode: str | None = None) -> ExecConnector:
        if name not in self.conns:
            self.conns[name] = CONNECTORS[name](mode=mode or self.mode, transport=self.transport,
                                                audit_dir=self.exec_dir, budget=self.budget, ctx=self.ctx)
        return self.conns[name]

    # -- journal ----------------------------------------------------------------
    def _journal(self) -> list[dict]:
        p = self.exec_dir / "journal.jsonl"
        if not p.exists():
            return []
        return [json.loads(x) for x in p.read_text(encoding="utf-8").splitlines() if x.strip()]

    def rollback(self, only: str | None = None) -> list[dict]:
        """Replay journal entries newest-first (all, or one connector's) and archive them."""
        entries = self._journal()
        todo = [e for e in entries if only is None or e["connector"] == only]
        keep = [e for e in entries if not (only is None or e["connector"] == only)]
        out = []
        for e in reversed(todo):
            c = self.conn(e["connector"])
            prev, c.mode = c.mode, "rollback"
            try:
                out.append(c.replay(e))
            except ConnectorError as err:
                out.append({"op_id": e["op_id"], "connector": e["connector"], "status": f"error:{err}"})
            finally:
                c.mode = prev
        if todo:
            with open(self.exec_dir / "journal.rolled-back.jsonl", "a", encoding="utf-8") as f:
                for e in todo:
                    f.write(json.dumps(e, sort_keys=True) + "\n")
            (self.exec_dir / "journal.jsonl").write_text(
                "".join(json.dumps(e, sort_keys=True) + "\n" for e in keep), encoding="utf-8")
        return out

    # -- run ----------------------------------------------------------------------
    def run(self) -> tuple[dict, int]:
        self.exec_dir.mkdir(parents=True, exist_ok=True)
        results, rolled, failed = [], [], {}
        code = 0
        stopped = False
        for op in self.cs["ops"]:
            name = op["connector"]
            base = {"op_id": op["op_id"], "task_id": op.get("task_id"), "connector": name, "action": op["action"]}
            if stopped:
                results.append({**base, "status": "not_run", "reason": "run stopped (spend cap / rate limit)"})
                continue
            if self.only and name != self.only:
                results.append({**base, "status": "skipped", "reason": f"--only {self.only}"})
                continue
            if name in failed:
                results.append({**base, "status": "refused",
                                "reason": f"{name} was rolled back after {failed[name]} failed"})
                code = max(code, 1)
                continue
            c = self.conn(name)
            try:
                res = c.apply_op(op)
            except Refused as e:
                results.append({**base, "status": "refused", "reason": str(e)})
                code = max(code, 1)
                continue
            except (RateLimited, BudgetExceeded) as e:
                results.append({**base, "status": "stopped", "reason": str(e)})
                code, stopped = 3, True
                continue
            except (ConnectorError, KeyError, TypeError, ValueError) as e:
                res = {**base, "status": "error", "reason": f"{type(e).__name__}: {e}"}
                if self.mode == "apply":
                    rolled += self.rollback(only=name)
                    res["rolled_back"] = True
                    failed[name] = op["op_id"]
                results.append(res)
                code = max(code, 1)
                continue
            res = {**base, **res}
            if self.mode == "apply":
                try:
                    ok, detail = c.verify_op(op)
                except (ConnectorError, KeyError, TypeError, ValueError) as e:
                    ok, detail = False, f"verify error: {type(e).__name__}: {e}"
                if isinstance(c, ShopifyConnector):
                    c.mark(op["op_id"], op["action"], ok)
                res["verify"] = {"type": (op.get("verify") or {}).get("type", "status_ok"), "ok": ok,
                                 "detail": detail}
                if ok:
                    if res.get("status") not in NOT_SENT:
                        res["status"] = "verified"
                else:
                    res["status"] = "verify_failed"
                    rolled += self.rollback(only=name)
                    res["rolled_back"] = True
                    failed[name] = op["op_id"]
                    code = max(code, 1)
            results.append(res)
        irreversible = [r["op_id"] for r in results if r.get("irreversible") and r.get("status") == "verified"]
        report = {
            "run": self.cs.get("run"), "mode": self.mode, "only": self.only,
            "finished": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "exit_code": code,
            "summary": _summary(results), "ops": results, "rolled_back": rolled,
            "failed_connectors": failed, "irreversible_ops": irreversible,
            "irreversible_note": "emails, IndexNow pings and Bing submissions cannot be rolled back" if irreversible
            else "", "budget": self.budget.to_dict(),
        }
        if self.mode == "dry-run":
            report["planned_requests"] = [p for c in self.conns.values() for p in c.planned]
        name = "dry-run.json" if self.mode == "dry-run" else "report.json"
        (self.exec_dir / name).write_text(json.dumps(report, indent=2, sort_keys=True, default=str) + "\n",
                                          encoding="utf-8")
        return report, code


def _summary(results: list[dict]) -> dict:
    out: dict[str, int] = {}
    for r in results:
        out[r["status"]] = out.get(r["status"], 0) + 1
    return out


def human(report: dict, cs: dict) -> str:
    lines = [f"GEO executor - {report['mode']} - run {report.get('run')}", ""]
    for r in report["ops"]:
        lines.append(f"[{r['op_id']}] {r['connector']:<9} {r['action']:<26} {r['status']}"
                     + (f"  ({r['reason']})" if r.get("reason") else "")
                     + (f"  verify: {r['verify']['detail']}" if r.get("verify") else "")
                     + ("  IRREVERSIBLE" if r.get("irreversible") else ""))
        em = r.get("email")
        if em:
            lines.append("    ---- email (verbatim) ----")
            for k, v in em["headers"].items():
                if v:
                    lines.append(f"    {k}: {v}")
            lines.append("")
            lines += ["    " + x for x in em["body"].splitlines()]
            lines.append("    --------------------------")
    if report.get("planned_requests"):
        lines += ["", "Planned writes (nothing was sent):"]
        for p in report["planned_requests"]:
            body = p.get("body") or {}
            what = ""
            if isinstance(body, dict) and "query" in body:
                what = " " + body["query"].split("(", 1)[0].replace("mutation ", "")
            lines.append(f"  {p['method']:<6} {p['url']}{what}")
    if report["rolled_back"]:
        lines += ["", "Rolled back:"] + [f"  {x['op_id']} {x['connector']} {x['status']}" for x in report["rolled_back"]]
    if report["irreversible_ops"]:
        lines += ["", f"Irreversible (cannot be rolled back): {', '.join(report['irreversible_ops'])}"]
    lines += ["", f"summary: {report['summary']}  exit={report['exit_code']}"]
    return "\n".join(lines)


def main(argv=None, transport: Transport | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir", help="the Click-1 run directory (holds plan.json and approval.json)")
    ap.add_argument("--changeset", help="changeset JSON (default RUN_DIR/changeset.json)")
    mx = ap.add_mutually_exclusive_group()
    mx.add_argument("--apply", action="store_true", help="execute (requires approval.json matching plan.json)")
    mx.add_argument("--rollback", action="store_true", help="replay RUN_DIR/execution/journal.jsonl newest-first")
    ap.add_argument("--fixture", help="offline: answer every API from a fixture's mock servers")
    ap.add_argument("--only", choices=sorted(CONNECTORS), help="run one connector's ops")
    ap.add_argument("--store-url", default="", help="storefront base URL for recrawl verification")
    ap.add_argument("--email-rate", type=int, default=20, help="max emails per rolling hour (default 20)")
    ap.add_argument("--today", help="YYYY-MM-DD used for email send dates (default: today, UTC)")
    ap.add_argument("--format", choices=("text", "json"), default="text")
    a = ap.parse_args(argv)

    run_dir = Path(a.run_dir)
    if not run_dir.is_dir():
        print(f"error: run dir {run_dir} not found", file=sys.stderr)
        return 2
    store_url = a.store_url
    if transport is None:
        if a.fixture:
            from connectors.mocks import fixture_transport
            transport = fixture_transport(a.fixture)
        else:
            transport = HttpTransport()
    if a.fixture and not store_url:
        spec = Path(a.fixture) / "spec.json"
        if spec.exists():
            store_url = "https://" + json.loads(spec.read_text(encoding="utf-8"))["host"]

    if a.rollback:
        ex = Executor(run_dir, {"ops": []}, mode="rollback", transport=transport, only=a.only, store_url=store_url)
        res = ex.rollback(only=a.only)
        irr = [r["op_id"] for r in res if r["status"] == "irreversible"]
        bad = [r for r in res if str(r["status"]).startswith("error")]
        out = {"mode": "rollback", "replayed": res, "irreversible": irr, "errors": len(bad)}
        print(json.dumps(out, indent=2) if a.format == "json" else
              "\n".join([f"[{r['op_id']}] {r['connector']} {r['status']}" for r in res] +
                        ([f"Irreversible (not undone): {', '.join(irr)}"] if irr else []) +
                        [f"{len(res)} journal entries replayed, {len(bad)} errors"]))
        return 1 if bad else 0

    cs_path = Path(a.changeset) if a.changeset else run_dir / "changeset.json"
    try:
        cs = load_changeset(cs_path)
    except BadInput as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    mode = "apply" if a.apply else "dry-run"
    if a.apply:
        why = check_approval(run_dir)
        if why:
            print(f"REFUSED: {why}. Approve the plan first (geo_autopilot.py approve).", file=sys.stderr)
            return 1
    ex = Executor(run_dir, cs, mode=mode, transport=transport, only=a.only, store_url=store_url,
                  email_rate=a.email_rate)
    if a.today:
        ex.ctx["today"] = a.today
    report, code = ex.run()
    print(json.dumps(report, indent=2, sort_keys=True, default=str) if a.format == "json" else human(report, cs))
    return code


if __name__ == "__main__":
    sys.exit(main())
