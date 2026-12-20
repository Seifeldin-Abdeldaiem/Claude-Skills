#!/usr/bin/env python3
"""Offline tests for the operations layer (stdlib unittest, no network).

    python3 -W error::ResourceWarning -m unittest tests/test_ops.py

Covers: the env-var registry is exhaustive (fails if a connector reads a variable preflight
does not know); preflight is READY with every variable set to a dummy and lists exactly the
missing ones otherwise, never printing values; client configs validate and never hold secrets;
`geo_ops tick` runs a fixture client end to end (Click 1 -> client decision -> apply -> due
emails) and a second tick neither re-runs nor double-sends; the per-client lock prevents
overlap; the monthly spend cap blocks a run; notify writes an .eml; backup/restore round-trip.
"""
from __future__ import annotations

import contextlib
import io
import json
import os
import re
import shutil
import sys
import tarfile
import tempfile
import time
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
OPS = SCRIPTS / "ops"
FIX = ROOT / "assets" / "fixtures"
sys.path.insert(0, str(SCRIPTS))
sys.path.insert(0, str(OPS))

import client_config  # noqa: E402
import envspec  # noqa: E402
import geo_ops  # noqa: E402
import google_oauth  # noqa: E402
import notify  # noqa: E402
import preflight  # noqa: E402
from connectors import executors_mock  # noqa: E402
from connectors.mocks import fixture_transport  # noqa: E402

ENV_LITERAL = re.compile(r"[\"']([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)[\"']")
ENV_ACCESS = re.compile(r"(?:environ\.get|getenv|environ\[|secret|setting|cred)\(?\s*[\"']([A-Z][A-Z0-9_]+)[\"']")
NON_ENV = {"FULL_REGEXP"}  # GA4 filter match type, not an env var
TEMPLATE = ROOT / "clients" / "_template" / "client.json"


class Env:
    """Set/unset env vars for a block and restore them afterwards."""

    def __init__(self, **kv):
        self.kv, self.old = kv, {}

    def __enter__(self):
        for k, v in self.kv.items():
            self.old[k] = os.environ.get(k)
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        return self

    def __exit__(self, *a):
        for k, v in self.old.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v


def isolated_env(**extra) -> Env:
    """Every GEO variable unset (so the developer's shell cannot leak in), plus `extra`.
    Proxies point at a closed port so any accidental real request fails instead of leaking."""
    kv = {v.name: None for v in envspec.VARS}
    kv.update(HTTPS_PROXY="http://127.0.0.1:9", HTTP_PROXY="http://127.0.0.1:9", https_proxy="http://127.0.0.1:9",
              http_proxy="http://127.0.0.1:9", NO_PROXY=None, no_proxy=None)
    kv.update(extra)
    return Env(**kv)


def dummy_env() -> dict:
    env = {v.name: f"dummy-{v.name.lower()}-value" for v in envspec.VARS if v.who != "test"}
    env["SENDER_DOMAIN_VERIFIED"] = "1"
    env["GEO_NOTIFY_SMTP"] = ""
    return env


def make_home() -> Path:
    home = Path(tempfile.mkdtemp(prefix="geo-ops-"))
    (home / "clients").mkdir()
    return home


def write_client(home: Path, name: str, **over) -> Path:
    cfg = json.loads(TEMPLATE.read_text())
    cfg.pop("_comment", None)
    cfg.update(over)
    d = home / "clients" / name
    d.mkdir(parents=True, exist_ok=True)
    (d / "client.json").write_text(json.dumps(cfg, indent=2))
    return d / "client.json"


def fixture_client(home: Path, name: str = "demo", **over) -> Path:
    base = dict(store_url="https://demo-store.example", engines="auto", fixture=str(FIX / "food"))
    base.update(over)
    return write_client(home, name, **base)


def run_ops(home: Path, *argv, transport_factory=None) -> tuple[int, str]:
    out = io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
        code = geo_ops.main(["--home", str(home), *argv], transport_factory=transport_factory)
    return code, out.getvalue()


@contextlib.contextmanager
def frozen_utc(when: datetime):
    """The email connector decides 'due' from time.gmtime(); freeze it for scheduled-send tests."""
    real = time.gmtime
    ts = when.timestamp()
    with mock.patch("time.gmtime", lambda secs=None: real(ts if secs is None else secs)):
        yield


# =========================================================================== env registry
class TestEnvCoverage(unittest.TestCase):
    def scan(self) -> set[str]:
        names: set[str] = set()
        files = list((SCRIPTS / "connectors").glob("*.py")) + [SCRIPTS / "executor.py", SCRIPTS / "geo_autopilot.py"] \
            + list(OPS.glob("*.py"))
        for f in files:
            names |= set(ENV_LITERAL.findall(f.read_text(encoding="utf-8")))
        for f in SCRIPTS.rglob("*.py"):
            names |= set(ENV_ACCESS.findall(f.read_text(encoding="utf-8")))
        return names - NON_ENV

    def test_every_env_var_read_by_code_is_registered(self):
        found = self.scan()
        self.assertIn("SHOPIFY_ADMIN_TOKEN", found, "scanner is broken (found nothing)")
        self.assertIn("GEO_OPENAI_MODEL", found)
        missing = sorted(found - set(envspec.BY_NAME))
        self.assertEqual(missing, [], f"connectors read env vars preflight does not know: {missing} - add them "
                                      "to scripts/ops/envspec.py VARS")

    def test_engine_map_matches_connectors(self):
        from connectors.engines import ENGINES, MODEL_ENV
        self.assertEqual(sorted(envspec.ENGINE_VARS), sorted(ENGINES))
        for e, env in MODEL_ENV.items():
            self.assertEqual(envspec.ENGINE_VARS[e][1], env)
        self.assertEqual(sorted(client_config.ENGINES), sorted(ENGINES))

    def test_geo_env_example_lists_every_var_with_empty_values(self):
        text = (ROOT / "deploy" / "geo.env.example").read_text()
        self.assertEqual(text.strip(), envspec.example_env().strip(), "regenerate: envspec.py --example")
        for v in envspec.VARS:
            self.assertRegex(text, rf"(?m)^{v.name}=$")

    def test_env_file_parser(self):
        d = Path(tempfile.mkdtemp())
        try:
            (d / "x.env").write_text("# c\nexport A=1\nB='two'\nC=\"3\"\n\nbad line\n")
            self.assertEqual(envspec.parse_env_file(d / "x.env"), {"A": "1", "B": "two", "C": "3"})
        finally:
            shutil.rmtree(d)


# =========================================================================== preflight
class TestPreflight(unittest.TestCase):
    def setUp(self):
        self.home = make_home()
        self.cfg = write_client(self.home, "acme", engines=["chatgpt", "claude", "google-ai-overview"],
                                integrations={"search_console": True, "ga4": True, "merchant": "google",
                                              "indexnow": True, "bing": True, "reviews": "klaviyo"})
        self.env = isolated_env(GEO_SECRETS_DIR=None)
        self.env.__enter__()

    def tearDown(self):
        self.env.__exit__()
        shutil.rmtree(self.home)

    def pf(self, env, *extra, **kw):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            code = preflight.main(["--home", str(self.home), "--client", str(self.cfg), *extra], env=env, **kw)
        return code, out.getvalue()

    def test_ready_with_all_dummy_values_and_no_value_printed(self):
        env = dummy_env()
        code, out = self.pf(env)
        self.assertEqual(code, 0, out)
        self.assertIn("RESULT: READY", out)
        code, js = self.pf(env, "--format", "json")
        rep = json.loads(js)
        self.assertTrue(rep["ready"])
        self.assertEqual(rep["missing_vars"], [])
        for v in env.values():
            if v.startswith("dummy-"):
                self.assertNotIn(v, out + js, "a credential value was printed")

    def test_lists_exactly_the_missing_vars(self):
        env = dummy_env()
        gone = ["OPENAI_API_KEY", "GEO_ANTHROPIC_MODEL", "SHOPIFY_ADMIN_TOKEN", "KLAVIYO_API_KEY"]
        for g in gone:
            env.pop(g)
        code, js = self.pf(env, "--format", "json")
        rep = json.loads(js)
        self.assertEqual(code, 1)
        self.assertEqual(rep["missing_vars"], sorted(gone))
        acct = {v for i in rep["groups"]["NEEDS ACCOUNT"] for v in i["missing"]}
        client = {v for i in rep["groups"]["NEEDS CLIENT"] for v in i["missing"]}
        self.assertEqual(acct, {"OPENAI_API_KEY", "GEO_ANTHROPIC_MODEL"})
        self.assertEqual(client, {"SHOPIFY_ADMIN_TOKEN", "KLAVIYO_API_KEY"})

    def test_alternatives_and_sender_flag(self):
        env = dummy_env()
        for k in ("GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET", "GOOGLE_OAUTH_REFRESH_TOKEN"):
            env.pop(k)  # a raw access token alone satisfies Google, with a warning
        for k in ("GMAIL_OAUTH_REFRESH_TOKEN", "GMAIL_OAUTH_TOKEN"):
            env.pop(k)  # SMTP + IMAP satisfies the mailbox
        env["SENDER_DOMAIN_VERIFIED"] = "yes"
        code, js = self.pf(env, "--format", "json")
        rep = json.loads(js)
        self.assertEqual(rep["missing_vars"], ["SENDER_DOMAIN_VERIFIED"])
        g = [i for i in rep["groups"]["READY"] if i["label"].startswith("Google access")][0]
        self.assertIn("expires", g["detail"])

    def test_client_secrets_file_overlay_and_permissions(self):
        env = dummy_env()
        env.pop("SHOPIFY_ADMIN_TOKEN")
        sdir = self.home / "secrets"
        sdir.mkdir()
        sf = sdir / "acme.env"
        sf.write_text("SHOPIFY_ADMIN_TOKEN=shpat_from_file_not_printed\n")
        os.chmod(sf, 0o600)
        code, out = self.pf(env)
        self.assertEqual(code, 0, out)
        self.assertNotIn("shpat_from_file_not_printed", out)
        os.chmod(sf, 0o644)
        code, out = self.pf(env)
        self.assertEqual(code, 1)
        self.assertIn("chmod 600", out)

    def test_outreach_off_and_auto_engines(self):
        self.cfg = write_client(self.home, "lean", engines="auto", outreach={"enabled": False, "max_recipients": 0},
                                integrations={"search_console": False, "ga4": False, "merchant": "off",
                                              "indexnow": False})
        env = {"OPENAI_API_KEY": "x", "GEO_OPENAI_MODEL": "m", "SHOPIFY_SHOP": "s", "SHOPIFY_ADMIN_TOKEN": "t"}
        code, out = self.pf(env)
        self.assertEqual(code, 0, out)

    def test_test_switches_block_production(self):
        env = dummy_env()
        env["GEO_MOCK_FAIL"] = "send"
        self.assertEqual(self.pf(env)[0], 1)

    def test_online_reports_but_never_fails(self):
        def head(url, timeout):
            if "openai" in url:
                raise OSError("connection refused")
            return "HTTP 404"
        code, js = self.pf(dummy_env(), "--online", "--format", "json", head=head, tcp=lambda h, p, t: "TCP open")
        rep = json.loads(js)
        self.assertEqual(code, 0)
        bad = [n for n in rep["online"] if not n["ok"]]
        self.assertEqual([n["target"] for n in bad], ["api.openai.com"])
        self.assertIn("dummy-shopify_shop-value.myshopify.com", [n["target"] for n in rep["online"]])

    def test_bad_client_file_exit_2(self):
        (self.home / "clients" / "acme" / "client.json").write_text("{not json")
        self.assertEqual(self.pf(dummy_env())[0], 2)

    def test_help(self):
        for mod in (preflight, geo_ops, client_config, envspec, notify, google_oauth):
            with self.assertRaises(SystemExit) as cm, contextlib.redirect_stdout(io.StringIO()):
                mod.main(["--help"])
            self.assertEqual(cm.exception.code, 0)


# =========================================================================== client config
class TestClientConfig(unittest.TestCase):
    def test_template_is_valid(self):
        cfg = client_config.load(TEMPLATE)
        errors, _ = client_config.validate(cfg, TEMPLATE.parent)
        self.assertEqual(errors, [])

    def test_no_key_like_values_in_any_committed_client_config(self):
        for p in (ROOT / "clients").glob("*/client.json"):
            self.assertEqual(client_config.secret_findings(json.loads(p.read_text())), [], p)

    def test_secrets_rejected(self):
        cfg = client_config.load(TEMPLATE)
        for bad in ({"brand": "sk-" + "a1" * 12}, {"notes": "shpat_" + "0f" * 12}, {"shopify_token": "abc"},
                    {"notes": "ya29." + "x1" * 15}, {"approver": {"name": "A", "email": "a@b.example",
                                                                   "password": "hunter2"}}):
            errors, _ = client_config.validate({**cfg, **bad})
            self.assertTrue(any("no secrets" in e for e in errors), bad)

    def test_field_errors(self):
        cfg = client_config.load(TEMPLATE)
        cases = {"store_url": "shop", "prompts": 50, "runs_per_prompt": 1, "engines": ["bard"], "platform": "wix",
                 "cap_usd": {"per_run": 20, "per_month": 10}, "operator_email": "nope",
                 "schedule": {"monthly_run_day": 31, "weekly_remeasure_weekday": "monday"},
                 "integrations": {"merchant": "amazon"}, "outreach": {"enabled": "yes"}}
        for k, v in cases.items():
            errors, _ = client_config.validate({**cfg, k: v})
            self.assertTrue(errors, k)

    def test_fixture_is_flagged_test_only(self):
        cfg = client_config.load(TEMPLATE)
        _, warnings = client_config.validate({**cfg, "fixture": "x"})
        self.assertTrue(any("TEST ONLY" in w for w in warnings))

    def test_cli_exit_codes(self):
        d = Path(tempfile.mkdtemp())
        try:
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(client_config.main([str(TEMPLATE)]), 0)
                (d / "client.json").write_text(json.dumps({"brand": "x"}))
                self.assertEqual(client_config.main([str(d / "client.json")]), 1)
                self.assertEqual(client_config.main([str(d / "missing.json")]), 2)
        finally:
            shutil.rmtree(d)


# =========================================================================== tick
class TestTick(unittest.TestCase):
    def setUp(self):
        self.home = make_home()
        self.env = isolated_env(GEO_HOME=None, GEO_SECRETS_DIR=None, SENDER_DOMAIN_VERIFIED="1")
        self.env.__enter__()

    def tearDown(self):
        self.env.__exit__()
        shutil.rmtree(self.home)

    def run_dirs(self, name="demo"):
        return sorted(p.parent for p in (self.home / "runs" / name).glob("*/*/intake.json"))

    def outbox(self, kind=None):
        return sorted(p.name for p in (self.home / "outbox").glob("*.eml") if not kind or p.stem.endswith(kind))

    def test_end_to_end_no_rerun_no_double_send(self):
        fixture_client(self.home, outreach={"enabled": True, "max_recipients": 3})
        now = datetime.now(timezone.utc).replace(microsecond=0)
        # tick 1: onboarding Click 1
        code, out = run_ops(self.home, "tick", "--now", now.isoformat())
        self.assertEqual(code, 0, out)
        rds = self.run_dirs()
        self.assertEqual(len(rds), 1)
        rd = rds[0]
        self.assertEqual(json.loads((rd / "approval.json").read_text())["status"], "pending")
        self.assertEqual(len(self.outbox("ready")), 1)
        st = json.loads((self.home / "runs" / "demo" / "state.json").read_text())
        self.assertGreater(st["runs"][0]["spend_usd"], 0)
        log = [json.loads(x) for x in (self.home / "runs" / "demo" / "ops.log").read_text().splitlines()]
        self.assertIn("click1_done", [e["event"] for e in log])
        # tick 2, same time: nothing due, no second run, nothing applied
        code, out = run_ops(self.home, "tick", "--now", (now + timedelta(minutes=5)).isoformat())
        self.assertEqual(code, 0, out)
        self.assertEqual(len(self.run_dirs()), 1)
        self.assertFalse((rd / "execution" / "ops_state.json").exists())
        # the client approves in the approval app; the decision file lands in the run dir
        appr = json.loads((rd / "approval.json").read_text())
        (rd / "decision.json").write_text(json.dumps({
            "decision": "approve", "approver": "Test Approver", "plan_sha256": appr["plan_sha256"],
            "changeset_sha256": appr.get("changeset_sha256")}))
        transport = fixture_transport(FIX / "food")
        factory = lambda cfg: transport  # noqa: E731 - one mock world across ticks, to count sends
        code, out = run_ops(self.home, "tick", "--now", (now + timedelta(minutes=10)).isoformat(),
                            "--tasks", "decisions,exec", transport_factory=factory)
        self.assertEqual(code, 0, out)
        self.assertEqual(json.loads((rd / "approval.json").read_text())["status"], "approved")
        xs = json.loads((rd / "execution" / "ops_state.json").read_text())
        self.assertTrue(xs["applied"])
        cs = json.loads((rd / "changeset.json").read_text())
        emails = [o for o in cs["ops"] if o["connector"] == "email"]
        self.assertTrue(emails, "fixture changeset should contain outreach")
        recipients = list(dict.fromkeys(o["payload"]["to"].lower() for o in emails))
        kept = {o["op_id"] for o in emails if o["payload"]["to"].lower() in recipients[:3]}
        filtered = {k for k, v in xs["ops"].items() if v == "filtered_by_ops"}
        self.assertEqual(filtered, {o["op_id"] for o in emails} - kept, "max_recipients not enforced")
        today = datetime.now(timezone.utc).date().isoformat()
        sent_now = {o["op_id"] for o in emails if o["op_id"] in kept and o["payload"].get("send_after", "") <= today}
        self.assertEqual(geo_ops.sent_op_ids(rd), sent_now)
        self.assertEqual(len(self.outbox("executed")), 1)
        # later: the first touches are due. Freeze the connector's clock to that day.
        first = max(o["payload"]["send_after"] for o in emails if o["op_id"] in kept and o["payload"]["touch"] == 1)
        later = datetime.fromisoformat(first + "T12:00:00+00:00")
        due = {o["op_id"] for o in emails if o["op_id"] in kept and o["payload"]["send_after"] <= first}
        with frozen_utc(later):
            code, out = run_ops(self.home, "tick", "--now", later.isoformat(), "--tasks", "exec",
                                transport_factory=factory)
            self.assertEqual(code, 0, out)
            self.assertEqual(geo_ops.sent_op_ids(rd), due)
            n_box = len(executors_mock.events(transport)["outbox"])
            self.assertEqual(n_box, len(due))
            # same moment again: nothing new is sent
            code, out = run_ops(self.home, "tick", "--now", (later + timedelta(hours=1)).isoformat(), "--tasks",
                                "exec", transport_factory=factory)
            self.assertEqual(code, 0, out)
            self.assertEqual(len(executors_mock.events(transport)["outbox"]), n_box)
            # even with the ops ledger lost, the sent log keeps it idempotent
            (rd / "execution" / "ops_state.json").write_text(json.dumps({"applied": True, "ops": {}}))
            run_ops(self.home, "tick", "--now", (later + timedelta(hours=2)).isoformat(), "--tasks", "exec",
                    transport_factory=factory)
            sent_lines = (rd / "execution" / "email_sent.jsonl").read_text().splitlines()
            ids = [json.loads(x)["op_id"] for x in sent_lines]
            self.assertEqual(len(ids), len(set(ids)), "an email was sent twice")
            self.assertLessEqual(set(ids), kept, "an op filtered by max_recipients was sent")
        # status table reflects it
        code, out = run_ops(self.home, "status", "--format", "json")
        row = json.loads(out)[0]
        self.assertEqual((row["approval"], row["applied"]), ("approved", True))

    def test_outreach_disabled_sends_nothing(self):
        fixture_client(self.home, outreach={"enabled": False, "max_recipients": 0})
        run_ops(self.home, "tick", "--tasks", "monthly")
        rd = self.run_dirs()[0]
        appr = json.loads((rd / "approval.json").read_text())
        appr["status"] = "approved"  # as if approved; the plan hash is unchanged
        (rd / "approval.json").write_text(json.dumps(appr))
        transport = fixture_transport(FIX / "food")
        far = datetime.now(timezone.utc) + timedelta(days=60)
        with frozen_utc(far):
            code, out = run_ops(self.home, "tick", "--now", far.isoformat(), "--tasks", "exec",
                                transport_factory=lambda c: transport)
        self.assertEqual(code, 0, out)
        self.assertEqual(executors_mock.events(transport)["outbox"], [])
        xs = json.loads((rd / "execution" / "ops_state.json").read_text())
        self.assertTrue(all(v == "filtered_by_ops" for k, v in xs["ops"].items()
                            if k in {o["op_id"] for o in json.loads((rd / "changeset.json").read_text())["ops"]
                                     if o["connector"] == "email"}))

    def test_lock_prevents_overlap(self):
        fixture_client(self.home)
        with geo_ops.client_lock(self.home, "demo"):
            code, out = run_ops(self.home, "tick", "--format", "json")
            res = json.loads(out)["clients"][0]
            self.assertTrue(res.get("locked"))
            self.assertEqual(code, 0)
            self.assertEqual(self.run_dirs(), [])
            with self.assertRaises(geo_ops.Locked):
                with geo_ops.client_lock(self.home, "demo"):
                    pass
        with geo_ops.client_lock(self.home, "demo"):  # released afterwards
            pass

    def test_spend_cap_blocks_run(self):
        fixture_client(self.home, cap_usd={"per_run": 5, "per_month": 8},
                       schedule={"monthly_run_day": 1, "weekly_remeasure_weekday": "monday", "hour": 0})
        now = datetime.now(timezone.utc)
        month = geo_ops.month_key(geo_ops.local_now(now, "America/New_York"))
        old = self.home / "runs" / "demo" / "old" / "x"
        old.mkdir(parents=True)
        (old / "approval.json").write_text('{"status": "approved"}')
        geo_ops.save_state(self.home, "demo", {"runs": [{"id": "old", "dir": str(old), "month": month,
                                                         "spend_usd": 8.0, "exit": 0}]})
        # a new month would be due, but force due-ness by making the old run last month's
        st = geo_ops.load_state(self.home, "demo")
        st["runs"][0]["month"] = "1999-01"
        st["runs"].append({"id": "spent", "dir": None, "month": month, "spend_usd": 8.0, "exit": 0})
        geo_ops.save_state(self.home, "demo", st)
        code, out = run_ops(self.home, "tick", "--tasks", "monthly", "--now", now.isoformat())
        self.assertEqual(code, 1, out)
        self.assertEqual(self.run_dirs(), [])
        self.assertEqual(len(self.outbox("spend_cap")), 1)
        # notified once per month only
        run_ops(self.home, "tick", "--tasks", "monthly")
        self.assertEqual(len(self.outbox("spend_cap")), 1)

    def test_run_cap_is_what_the_month_has_left(self):
        fixture_client(self.home, cap_usd={"per_run": 15, "per_month": 20})
        now = datetime.now(timezone.utc)
        month = geo_ops.month_key(geo_ops.local_now(now, "America/New_York"))
        geo_ops.save_state(self.home, "demo", {"runs": [{"id": "weekly-ish", "dir": None, "month": month,
                                                         "spend_usd": 17.5, "exit": 0}]})
        code, out = run_ops(self.home, "tick", "--tasks", "monthly", "--format", "json")
        ev = [e for e in json.loads(out)["clients"][0]["events"] if e["event"] == "click1_start"][0]
        self.assertAlmostEqual(ev["cap_usd"], 2.5)
        rd = self.run_dirs()[0]
        spent = json.loads((rd / "run.json").read_text())["spend"]["spent_usd"]
        self.assertLessEqual(spent, 2.5)

    def test_force_monthly_reruns_with_previous_run(self):
        fixture_client(self.home)
        run_ops(self.home, "tick", "--tasks", "monthly")
        self.assertEqual(len(self.run_dirs()), 1)
        run_ops(self.home, "tick", "--tasks", "monthly")
        self.assertEqual(len(self.run_dirs()), 1, "same month: not due again")
        self.assertEqual(run_ops(self.home, "tick", "--force-monthly")[0], 2, "--force-monthly needs --client")
        time.sleep(1.05)  # run ids are per second
        code, out = run_ops(self.home, "tick", "--client", "demo", "--tasks", "monthly", "--force-monthly",
                            "--format", "json")
        self.assertEqual(code, 0, out)
        ev = [e for e in json.loads(out)["clients"][0]["events"] if e["event"] == "click1_start"][0]
        self.assertEqual(Path(ev["previous_run"]), self.run_dirs()[0])
        self.assertEqual(len(self.run_dirs()), 2)

    def test_invalid_config_reported(self):
        write_client(self.home, "broken", store_url="nope")
        code, out = run_ops(self.home, "tick")
        self.assertEqual(code, 1)
        self.assertIn("config_invalid", out)
        self.assertEqual(len(self.outbox("error")), 1)

    def test_weekly_skips_without_approval(self):
        fixture_client(self.home)
        geo_ops.save_state(self.home, "demo", {"runs": []})
        code, out = run_ops(self.home, "tick", "--tasks", "weekly")
        self.assertEqual(code, 0, out)
        self.assertIn("idle", out)

    def test_bad_input(self):
        empty = Path(tempfile.mkdtemp())
        try:
            self.assertEqual(run_ops(empty, "tick")[0], 2)
            self.assertEqual(run_ops(self.home, "tick", "--now", "yesterday")[0], 2)
            self.assertEqual(run_ops(self.home, "tick", "--tasks", "nap")[0], 2)
        finally:
            shutil.rmtree(empty)


# =========================================================================== notify / backup / oauth
class TestNotifyBackupOAuth(unittest.TestCase):
    def setUp(self):
        self.home = make_home()

    def tearDown(self):
        shutil.rmtree(self.home)

    def test_notify_writes_eml(self):
        fixture_client(self.home)
        with isolated_env():
            code, out = run_ops(self.home, "notify", "--client", "demo", "--kind", "ready", "--text", "Run at /x/y")
        self.assertEqual(code, 0, out)
        emls = list((self.home / "outbox").glob("*.eml"))
        self.assertEqual(len(emls), 1)
        text = emls[0].read_text()
        self.assertIn("Subject: [GEO] Click 1 ready for approval: demo", text)
        self.assertIn("To: ops@agency.example", text)
        self.assertIn("Run at /x/y", text)

    def test_notify_smtp_only_when_enabled(self):
        sent = []

        class FakeSMTP:
            def __init__(self, host, port, timeout):
                self.host = host

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

            def starttls(self, context):
                pass

            def login(self, u, p):
                pass

            def send_message(self, m):
                sent.append(m["Subject"])

        env = {"GEO_NOTIFY_SMTP_HOST": "smtp.example", "GEO_NOTIFY_SMTP_USER": "u", "GEO_NOTIFY_SMTP_PASSWORD": "pw-zzz"}
        r = notify.notify(self.home, "o@x.example", "blocked", "c", "t", env=env, smtp_factory=FakeSMTP)
        self.assertFalse(r["sent"])
        r = notify.notify(self.home, "o@x.example", "blocked", "c", "t", env={**env, "GEO_NOTIFY_SMTP": "1"},
                          smtp_factory=FakeSMTP)
        self.assertTrue(r["sent"])
        self.assertEqual(sent, ["[GEO] Gate blocked: c"])
        for p in (self.home / "outbox").glob("*.eml"):
            self.assertNotIn("pw-zzz", p.read_text())

    def test_backup_retention_and_restore(self):
        fixture_client(self.home)
        (self.home / "runs" / "demo").mkdir(parents=True)
        (self.home / "runs" / "demo" / "state.json").write_text('{"runs": []}')
        (self.home / "runs" / "demo" / ".lock").write_text("1")
        for _ in range(3):
            code, out = run_ops(self.home, "backup", "--keep", "2", "--format", "json")
            self.assertEqual(code, 0, out)
            time.sleep(1.05)
        archives = sorted((self.home / "backups").glob("*.tar.gz"))
        self.assertEqual(len(archives), 2)
        with tarfile.open(archives[-1]) as t:
            names = t.getnames()
        self.assertIn("runs/demo/state.json", names)
        self.assertNotIn("runs/demo/.lock", names)
        target = Path(tempfile.mkdtemp())
        try:
            code, out = run_ops(self.home, "restore", str(archives[-1]), "--to", str(target))
            self.assertEqual(code, 0, out)
            self.assertTrue((target / "clients" / "demo" / "client.json").exists())
        finally:
            shutil.rmtree(target)

    def test_oauth_refresh_never_exposes_token(self):
        calls = []

        def post(url, data):
            calls.append((url, sorted(data)))
            return {"access_token": "ya29.fresh-token-value", "expires_in": 3599}
        env = {"GOOGLE_OAUTH_CLIENT_ID": "cid", "GOOGLE_OAUTH_CLIENT_SECRET": "sec", "GOOGLE_OAUTH_REFRESH_TOKEN": "1//r"}
        toks, notes = google_oauth.refreshed_env(env, post=post)
        self.assertEqual(toks, {"GOOGLE_OAUTH_TOKEN": "ya29.fresh-token-value"})
        self.assertEqual(notes, [])
        self.assertEqual(calls[0][0], google_oauth.TOKEN)
        toks, notes = google_oauth.refreshed_env({"GMAIL_OAUTH_REFRESH_TOKEN": "1//g"}, post=post)
        self.assertEqual(toks, {})
        self.assertTrue(notes and "GOOGLE_OAUTH_CLIENT_ID" in notes[0])

    def test_oauth_exchange_writes_secrets_file_0600(self):
        def post(url, data):
            return {"refresh_token": "1//new-refresh", "scope": "x"}
        with isolated_env(GOOGLE_OAUTH_CLIENT_ID="cid", GOOGLE_OAUTH_CLIENT_SECRET="sec", GEO_SECRETS_DIR=None):
            out = io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
                code = google_oauth.main(["exchange", "--client", "acme", "--home", str(self.home), "--code",
                                          "http://127.0.0.1:8765/?code=abc&scope=x"], post=post)
        self.assertEqual(code, 0, out.getvalue())
        sf = self.home / "secrets" / "acme.env"
        self.assertEqual(oct(sf.stat().st_mode & 0o777), "0o600")
        self.assertIn("GOOGLE_OAUTH_REFRESH_TOKEN=1//new-refresh", sf.read_text())
        self.assertNotIn("1//new-refresh", out.getvalue())


if __name__ == "__main__":
    unittest.main()
