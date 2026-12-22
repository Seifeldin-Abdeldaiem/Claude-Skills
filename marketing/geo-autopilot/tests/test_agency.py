#!/usr/bin/env python3
"""The agency layer: branding, snapshot, proposal, acceptance -> onboarding.

    python3 -m unittest tests/test_agency.py
"""
from __future__ import annotations

import contextlib
import io
import json
import os
import shutil
import stat
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "tests"))

import agency  # noqa: E402
import onboard  # noqa: E402
import sales  # noqa: E402
from test_golden import run_click1  # noqa: E402

TMP = Path(tempfile.mkdtemp(prefix="geo-agency-"))
FAKE_KEY = "s" + "k-" + "x" * 24      # key-shaped, built at runtime: never a real credential


def quiet(fn, *a):
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        return fn(*a)


def copy_run(name: str, tag: str) -> Path:
    rd = TMP / f"{name}-{tag}"
    if not rd.exists():
        shutil.copytree(run_click1(name), rd)
    return rd


class Branding(unittest.TestCase):
    def setUp(self):
        self.d = TMP / f"ag-{self._testMethodName}"
        agency.init(self.d)
        p = self.d / "agency.json"
        a = json.loads(p.read_text())
        a.update(name="Northfield Studio", accent="#0b6e4f", accent_dark="#5fd3a6")
        p.write_text(json.dumps(a))
        os.environ["GEO_AGENCY_FILE"] = str(p)

    def tearDown(self):
        os.environ.pop("GEO_AGENCY_FILE", None)

    def test_templates_copied_and_profile_valid(self):
        self.assertTrue((self.d / "templates" / "msa.md").exists())
        self.assertEqual(agency.load()["name"], "Northfield Studio")

    def test_secrets_are_refused(self):
        self.assertTrue(agency.problems({**agency.DEFAULT, "api_key": FAKE_KEY}))
        self.assertTrue(agency.problems({**agency.DEFAULT, "email": FAKE_KEY}))

    def test_client_page_carries_the_brand(self):
        import client_view
        html = client_view.build(copy_run("home", "brand")).read_text()
        self.assertIn("Northfield Studio", html)
        self.assertIn("#0b6e4f", html)


class SalesAndOnboarding(unittest.TestCase):
    def test_snapshot_and_proposal_from_a_run(self):
        rd = copy_run("home", "sales")
        self.assertEqual(quiet(sales.main, ["snapshot", "x", "--from-run", str(rd)]), 0)
        self.assertEqual(quiet(sales.main, ["proposal", str(rd), "--tier", "growth"]), 0)
        page = (rd / "proposal" / "proposal.html").read_text()
        self.assertIn("geo-proposal-acceptance", page)
        sow = (rd / "proposal" / "sow.md").read_text()
        self.assertIn("$5,000", sow)
        self.assertNotIn("{", sow.split("_Template")[0])     # every placeholder filled
        self.assertEqual(quiet(sales.main, ["proposal", str(rd), "--tier", "nope"]), 2)

    def acceptance(self, **perm):
        return {"kind": "geo-proposal-acceptance", "brand": "Fennmoor", "store_url": "https://fennmoor.example",
                "platform": "shopify", "tier": "scale", "proposal_id": "p1",
                "approver": {"name": "Ines Marlow", "email": "ines@fennmoor.example"},
                "permissions": {"store_changes": True, "outreach": False, "terms": True, **perm}}

    def test_acceptance_becomes_a_ready_client(self):
        home = TMP / "home-onboard"
        res = onboard.build(self.acceptance(), "fennmoor", home)
        cfg = json.loads(Path(res["config"]).read_text())
        t = agency.tier(agency.load(), "scale")
        self.assertEqual((cfg["prompts"], cfg["content_assets"], cfg["catalog_batch"]),
                         (t["prompts"], t["pages"], t["products"]))
        self.assertFalse(cfg["outreach"]["enabled"], "outreach without the outreach permission")
        self.assertTrue(cfg["execute_after_approval"])
        self.assertEqual(stat.S_IMODE(os.stat(res["secrets"]).st_mode), 0o600)
        self.assertNotIn("Mailbox for outreach", Path(res["onboarding"]).read_text())
        with self.assertRaises(PermissionError):
            onboard.build(self.acceptance(), "fennmoor", home)      # never overwrites

    def test_no_terms_no_client(self):
        with self.assertRaises(PermissionError):
            onboard.build(self.acceptance(terms=False), "x", TMP / "home-terms")


class Website(unittest.TestCase):
    def test_site_lists_every_tier_and_claims_nothing_unproven(self):
        import agency_site
        html = agency_site.build(agency.load())
        for t in agency.load()["tiers"]:
            self.assertIn(t["name"], html)
        for word in ("guaranteed results", "#1 ", "number one", "trusted by", "<blockquote", "5 stars", "★"):
            self.assertNotIn(word.lower(), html.lower())    # no invented endorsements or results claims
        self.assertIn("Illustration with made-up brands", html)


if __name__ == "__main__":
    unittest.main(verbosity=1)
