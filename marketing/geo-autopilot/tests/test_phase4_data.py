#!/usr/bin/env python3
"""Phase 4 data tests: competitor head-to-head, Schema Engineer, Data-Asset Builder (stdlib unittest, offline).

    python3 tests/test_phase4_data.py
    python3 tests/test_phase4_data.py -k Schema

Each fixture runs Click 1 once per process into a temp dir (mock engines / web / APIs), then the
three Phase 4 builders run on that run directory.
"""
from __future__ import annotations

import copy
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"
FIX = ROOT / "assets" / "fixtures"
sys.path.insert(0, str(SCRIPTS))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import fixture_builder  # noqa: E402
import data_asset_builder  # noqa: E402
import head_to_head  # noqa: E402
import schema_engineer  # noqa: E402
from connectors.mocks import fixture_transport  # noqa: E402
from connectors.web import WebFetcher  # noqa: E402

FIXTURES = ["food", "supplement", "apparel", "beauty", "home"]
WITH_COMPETITOR_SITES = {"food": {"Prairie Peak": "prairiepeak.example", "Ridgeline Bars": "ridgelinebars.example"},
                         "supplement": {"Moonvale Labs": "moonvalelabs.example"},
                         "beauty": {"Solenne": "solenne.example"}}
TMP = Path(tempfile.mkdtemp(prefix="geo-phase4-"))
RUNS: dict[str, Path] = {}
H2H: dict[str, tuple[dict, list]] = {}


def run_click1(name: str) -> Path:
    if name in RUNS:
        return RUNS[name]
    fdir = FIX / name
    spec = json.loads((fdir / "spec.json").read_text())
    if not (fdir / "store").exists() or not (fdir / "web").exists():
        fixture_builder.build(fdir)
    out = TMP / name
    p = subprocess.run([sys.executable, str(SCRIPTS / "geo_autopilot.py"), "run", f"https://{spec['host']}",
                        "--fixture", str(fdir), "--out", str(out), "--start", "2026-12-28"],
                       capture_output=True, text=True)
    rd = next(out.glob("*/"), None)
    if rd is None:
        raise AssertionError(f"Click 1 produced no run dir for {name}:\n{p.stdout}\n{p.stderr}")
    RUNS[name] = rd
    return rd


def run_h2h(name: str) -> tuple[dict, list]:
    """head_to_head on the fixture run; returns (competitor_facts, transport request log)."""
    if name not in H2H:
        rd = run_click1(name)
        t = fixture_transport(FIX / name)
        res = head_to_head.run(rd, t)
        H2H[name] = (res, list(t.log))
    return H2H[name]


def load(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


def in_quote(value, quote: str) -> bool:
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).lower() in quote.lower()


# =========================================================================== head-to-head
class SiteDiscovery(unittest.TestCase):
    COMPS = [{"name": "Prairie Peak", "variants": ["Prairie Peak"]}, {"name": "Summit Oat Co.", "variants": []}]

    def test_only_hosts_cited_in_answers_naming_the_competitor(self):
        rows = [
            {"response_text": "Prairie Peak is popular.", "cited_urls": "https://prairiepeak.example/ https://news.example/a"},
            {"response_text": "Many bars exist.", "cited_urls": "https://prairie-peak-shop.example/"},  # not named
            {"text": "Prairie Peak vs others.", "citations": [{"url": "https://snackreviewer.example/reviews/prairie-peak"}]},
            {"text": "Prairie Peak is reviewed here.", "citations": [{"url": "https://prairiepeak-review.example/x"}]},
            {"text": "Prairie Peak on Amazon.", "citations": [{"url": "https://www.amazon.com/prairiepeak"}]},
            {"text": "Summit Oat Co. makes kids bars.", "citations": [{"url": "https://summitoat.example/"}]},
            {"text": "Summit Oat Co. again.", "citations": [{"url": "https://tallgrass-bar.example/summitoat"}]},
        ]
        sites = head_to_head.discover_sites(rows, self.COMPS, own_domain="tallgrass-bar.example")
        self.assertEqual(sites, {"Prairie Peak": ["prairiepeak.example"], "Summit Oat Co.": ["summitoat.example"]})

    def test_nothing_cited_means_nothing_discovered(self):
        rows = [{"response_text": "Prairie Peak and Summit Oat Co. are popular.", "cited_urls": ""}]
        self.assertEqual(head_to_head.discover_sites(rows, self.COMPS), {})

    def test_fixture_sites_come_from_citing_answers(self):
        for name, want in WITH_COMPETITOR_SITES.items():
            with self.subTest(fixture=name):
                res, _ = run_h2h(name)
                self.assertEqual({k: v[0] for k, v in res["sites"].items()}, want)
                rows = head_to_head.load_rows(run_click1(name))
                for comp, hosts in res["sites"].items():
                    for h in hosts:
                        backed = [r for r in rows if head_to_head._name_in(head_to_head.row_text_and_urls(r)[0], comp)
                                  and h in {head_to_head.host_of(u) for u in head_to_head.row_text_and_urls(r)[1]}]
                        self.assertTrue(backed, f"{comp}: {h} not cited by an answer naming it")

    def test_no_sites_without_competitor_citations(self):
        res, log = run_h2h("apparel")
        self.assertEqual(res["status"], "no-sites")
        self.assertEqual(res["competitors"], [])


class HeadToHead(unittest.TestCase):
    def test_robots_disallowed_pages_skipped(self):
        res, log = run_h2h("food")
        ridge = next(c for c in res["competitors"] if c["host"] == "ridgelinebars.example")
        skipped = {s["url"] for s in ridge["skipped"] if "robots" in s["reason"]}
        self.assertEqual(skipped, {"https://ridgelinebars.example/products/trail-mix-bar",
                                   "https://ridgelinebars.example/products/maple-pecan-bar"})
        self.assertEqual(ridge["products"], [])
        self.assertEqual(ridge["audit"]["product_schema"], "unknown")
        fetched = [e["url"] for e in log if "ridgelinebars.example/products/" in e["url"]]
        self.assertEqual(fetched, [], "a robots-disallowed page was requested")
        self.assertTrue(skipped <= {s["url"] for s in res["skipped"]})

    def test_page_cap(self):
        rd = run_click1("food")
        res = head_to_head.head_to_head({"Prairie Peak": ["prairiepeak.example"]},
                                        WebFetcher(transport=fixture_transport(FIX / "food")),
                                        head_to_head.vertical_classifier.load_pack("food"),
                                        head_to_head.own_products_from_run(rd), max_pages=2)
        c = res["competitors"][0]
        self.assertLessEqual(c["pages_fetched"], 2)
        self.assertTrue(any("page cap" in s["reason"] for s in c["skipped"]))

    def test_competitor_facts_sourced_from_own_pages(self):
        for name in WITH_COMPETITOR_SITES:
            with self.subTest(fixture=name):
                res, _ = run_h2h(name)
                self.assertTrue((run_click1(name) / "measurement" / "competitor_facts.json").exists())
                for c in res["competitors"]:
                    for p in c["products"]:
                        self.assertEqual(head_to_head.host_of(p["url"]), c["host"])
                        self.assertEqual(head_to_head.host_of(p["price"]["source"]), c["host"])
                        for k, v in p["specs"].items():
                            self.assertEqual(head_to_head.host_of(v["source"]), c["host"], k)
                            if isinstance(v["value"], str):
                                self.assertIn(v["value"].lower()[:20], v["quote"].lower(), k)
                    if c["host"] != "ridgelinebars.example":
                        self.assertEqual(len(c["products"]), 2)
                        self.assertIs(c["audit"]["product_schema"], True)
                    self.assertIn(c["audit"]["llms_txt"], (True, False))
                    self.assertIn(c["audit"]["ai_bots_allowed"], (True, False))

    def test_table_cells_all_sourced(self):
        for name in WITH_COMPETITOR_SITES:
            with self.subTest(fixture=name):
                res, _ = run_h2h(name)
                t = res["table"]
                self.assertTrue(t["rows"] and t["shared_keys"])
                own = [c for c in t["columns"] if c["own"]]
                comp = [c for c in t["columns"] if not c["own"]]
                self.assertTrue(own and comp)
                for row in t["rows"]:
                    self.assertEqual(len(row["cells"]), len(t["columns"]))
                    for col, cell in zip(t["columns"], row["cells"]):
                        if cell == "unknown":
                            continue
                        self.assertTrue(cell["source"].startswith("http") and cell["quote"], (row["key"], cell))
                        self.assertEqual(head_to_head.host_of(cell["source"]), head_to_head.host_of(col["url"]))
                        if row["key"] != "price" and not col["own"]:  # own cells come from facts.json
                            self.assertTrue(in_quote(cell["value"], cell["quote"]) or
                                            str(cell["value"]).lower()[:15] in cell["quote"].lower(), cell)

    def test_no_disparaging_text(self):
        res, _ = run_h2h("food")
        blob = json.dumps(res).lower()
        for w in ("worse", "inferior", "terrible", "avoid ", "scam", "cheap junk", "beats"):
            self.assertNotIn(w, blob)


# =========================================================================== schema engineer
SCHEMA: dict[str, dict] = {}


def schema(name: str) -> dict:
    if name not in SCHEMA:
        rd = run_click1(name)
        SCHEMA[name] = schema_engineer.build(rd)
    return SCHEMA[name]


class SchemaEngineer(unittest.TestCase):
    def base_node(self) -> tuple[dict, float]:
        schema("food")
        rd = run_click1("food")
        node = load(rd / "assets/schema_v2/static/products/peanut-butter-cacao-protein-bar.jsonld")
        cat = load(rd / "assets/catalog/catalog_scores.json")
        price = next(p for p in cat["products"] if p["handle"] == "peanut-butter-cacao-protein-bar")["default_variant"]["price"]
        return node, float(price)

    def codes(self, node, price, **kw):
        return {i["code"] for i in schema_engineer.errors(schema_engineer.validate(node, expected_price=price, **kw))}

    def test_clean_render_has_no_errors(self):
        node, price = self.base_node()
        self.assertEqual(self.codes(node, price), set())

    def test_validator_catches_each_planted_flaw(self):
        node, price = self.base_node()
        flaws = {
            "price-mismatch": lambda n: n["offers"].__setitem__("price", "14.99"),
            "unsourced-rating": lambda n: n.__setitem__("aggregateRating", {"@type": "AggregateRating",
                                                                            "ratingValue": "4.9", "reviewCount": "120"}),
            "relative-url": lambda n: n.__setitem__("image", "/cdn/pbc-front.jpg"),
            "unrendered-liquid": lambda n: n.__setitem__("name", "{{ product.title }}"),
            "unknown-value": lambda n: n.__setitem__("description", "unknown"),
            "invalid-type": lambda n: n.__setitem__("@type", "Prodcut"),
            "bad-availability": lambda n: n["offers"].__setitem__("availability", "in stock"),
            "bad-price": lambda n: n["offers"].__setitem__("price", "free"),
        }
        for code, fn in flaws.items():
            with self.subTest(flaw=code):
                n = copy.deepcopy(node)
                fn(n)
                self.assertIn(code, self.codes(n, price))

    def test_rating_allowed_only_with_source(self):
        node, price = self.base_node()
        node["aggregateRating"] = {"@type": "AggregateRating", "ratingValue": "4.7", "reviewCount": "212"}
        self.assertNotIn("unsourced-rating", self.codes(node, price, rating_source="https://x.example/products/a"))

    def test_product_price_equals_catalogue_default_variant(self):
        for name in FIXTURES:
            with self.subTest(fixture=name):
                m = schema(name)
                rd = run_click1(name)
                self.assertEqual(m["error_count"], 0, json.dumps([f for f in m["files"] if f["status"] == "error"])[:800])
                cat = {p["handle"]: p for p in load(rd / "assets/catalog/catalog_scores.json")["products"]}
                files = list((rd / "assets/schema_v2/static/products").glob("*.jsonld"))
                self.assertTrue(files)
                for f in files:
                    node = load(f)
                    dv = cat[f.stem]["default_variant"]
                    self.assertAlmostEqual(float(node["offers"]["price"]), float(dv["price"]), places=2, msg=f.stem)
                    self.assertNotIn("aggregateRating", node)
                    self.assertNotIn("{{", json.dumps(node))
                self.assertFalse([f for f in cat.values() if f.get("sellable") and f.get("default_variant")
                                  and not (rd / f"assets/schema_v2/static/products/{f['handle']}.jsonld").exists()])

    def test_unknown_author_holds_article_and_liquid_snippets_exist(self):
        m = schema("food")
        rd = run_click1("food")
        arts = [f for f in m["files"] if f["file"].startswith("static/articles/")]
        self.assertTrue(arts)
        for a in arts:
            self.assertEqual(a["status"], "held")
            self.assertTrue(any(h["property"] == "author" for h in a["held"]))
            node = load(rd / "assets/schema_v2" / a["file"])
            self.assertNotIn("author", node)
        for s in ("geo-organization", "geo-product", "geo-article", "geo-breadcrumbs"):
            txt = (rd / f"assets/schema_v2/snippets/{s}.liquid").read_text()
            self.assertIn("application/ld+json", txt)
        prod = (rd / "assets/schema_v2/snippets/geo-product.liquid").read_text()
        self.assertIn("selected_or_first_available_variant", prod)
        self.assertIn("money_without_currency", prod)
        self.assertNotIn("aggregateRating", prod)

    def test_organization_only_sourced(self):
        m = schema("food")
        org = load(run_click1("food") / "assets/schema_v2/static/organization.jsonld")
        self.assertNotIn("sameAs", org)  # socials unknown -> held
        self.assertTrue(any(h["property"] == "sameAs" for h in m["held"]))
        self.assertEqual(org["contactPoint"]["email"], "hello@tallgrass-bar.example")
        hm = schema("home")  # no logo published -> held, snippet not emitted
        org_f = next(f for f in hm["files"] if f["file"] == "static/organization.jsonld")
        self.assertEqual(org_f["status"], "held")
        self.assertFalse((run_click1("home") / "assets/schema_v2/snippets/geo-organization.liquid").exists())

    def test_cli_validate_exit_codes(self):
        node, price = self.base_node()
        good = TMP / "good.jsonld"
        bad = TMP / "bad.jsonld"
        good.write_text(json.dumps(node))
        node["image"] = "/relative.jpg"
        bad.write_text(json.dumps(node))
        cmd = [sys.executable, str(SCRIPTS / "schema_engineer.py"), str(run_click1("food")), "--validate"]
        self.assertEqual(subprocess.run(cmd + [str(good), "--expected-price", str(price)], capture_output=True).returncode, 0)
        self.assertEqual(subprocess.run(cmd + [str(bad)], capture_output=True).returncode, 1)


# =========================================================================== data asset
DATA: dict[str, dict] = {}


def data_asset(name: str) -> dict:
    if name not in DATA:
        rd = run_click1(name)
        if name in WITH_COMPETITOR_SITES:
            run_h2h(name)
        DATA[name] = data_asset_builder.build(rd, today="2026-12-20")
    return DATA[name]


def recompute(vertical: str, price: float, cells: dict) -> dict:
    v = {k: (c["value"] if isinstance(c, dict) else None) for k, c in cells.items()}
    out = {}
    if vertical == "food" and v.get("units_per_pack"):
        out["price_per_unit"] = price / v["units_per_pack"]
        if v.get("protein_g"):
            out["price_per_10g_protein"] = out["price_per_unit"] / v["protein_g"] * 10
    if vertical == "beauty" and v.get("size_ml"):
        out["price_per_ml"] = price / v["size_ml"]
    return out


class DataAsset(unittest.TestCase):
    def test_rows_all_sourced_and_derived_correct(self):
        for name in ("food", "supplement", "apparel", "beauty"):
            with self.subTest(fixture=name):
                rec = data_asset(name)
                self.assertEqual(rec["status"], "ready", rec.get("reason"))
                self.assertGreaterEqual(len(rec["rows"]), 3)
                for r in rec["rows"]:
                    self.assertTrue(r["price"]["source"].startswith("http") and r["price"]["quote"])
                    self.assertEqual(head_to_head.host_of(r["price"]["source"]), head_to_head.host_of(r["url"]))
                    for k, c in r["cells"].items():
                        if c == "unknown":
                            continue
                        self.assertTrue(c["source"].startswith("http"), k)
                        self.assertTrue(in_quote(c["value"], c["quote"]), (k, c))
                    for k, d in r["derived"].items():
                        self.assertTrue(d["formula"] and d["inputs"])
                    for k, want in recompute(rec["vertical"], r["price"]["value"], r["cells"]).items():
                        self.assertAlmostEqual(r["derived"][k]["value"], round(want, 3 if k == "price_per_ml" else 2),
                                               places=3, msg=(r["product"], k))
                rd = run_click1(name)
                for ext in ("csv", "html", "json"):
                    self.assertTrue((rd / f"assets/data/{rec['slug']}.{ext}").exists())
                ld = rec["dataset_jsonld"]
                self.assertEqual(ld["@type"], "Dataset")
                self.assertEqual(schema_engineer.errors(schema_engineer.validate(ld)), [])

    def test_supplement_cost_per_serving(self):
        rec = data_asset("supplement")
        gly = next(r for r in rec["rows"] if r["own"] and "Glycinate" in r["product"])
        # 42.00 for 120 capsules at 2 capsules per serving, 200 mg per serving (all quoted from the page)
        self.assertEqual(gly["derived"]["servings"]["value"], 60.0)
        self.assertAlmostEqual(gly["derived"]["cost_per_serving"]["value"], 0.7, places=3)
        self.assertAlmostEqual(gly["derived"]["cost_per_100mg"]["value"], 0.35, places=3)

    def test_competitor_rows_labelled_by_their_own_names(self):
        rec = data_asset("food")
        comp = [r for r in rec["rows"] if not r["own"]]
        self.assertEqual({r["product"] for r in comp},
                         {"Oat Almond Protein Bar, 12-pack", "Cocoa Peanut Protein Bar, 12-pack"})
        self.assertTrue(all(r["brand"] == "Prairie Peak" for r in comp))
        html = (run_click1("food") / f"assets/data/{rec['slug']}.html").read_text()
        self.assertIn("Method", html)
        self.assertIn("Last updated", html)
        self.assertIn("https://prairiepeak.example/products/oat-almond-protein-bar", html)

    def test_held_when_fewer_than_three_rows(self):
        rec = data_asset("home")
        self.assertEqual(rec["status"], "held")
        self.assertIn("at least 3", rec["reason"])
        rd = run_click1("home")
        self.assertFalse(list((rd / "assets/data").glob("*.html")))
        # and a food run trimmed to two sellable products, without competitors
        src = run_click1("food")
        dst = TMP / "food-trimmed"
        if dst.exists():
            shutil.rmtree(dst)
        shutil.copytree(src, dst)
        shutil.rmtree(dst / "assets/data", ignore_errors=True)
        cat = load(dst / "assets/catalog/catalog_scores.json")
        keep = [p for p in cat["products"] if p["handle"] in ("peanut-butter-cacao-protein-bar", "almond-sea-salt-protein-bar")]
        cat["products"] = keep
        (dst / "assets/catalog/catalog_scores.json").write_text(json.dumps(cat))
        rec = data_asset_builder.build(dst, today="2026-12-20", use_competitors=False)
        self.assertEqual(rec["status"], "held")
        self.assertEqual(len(rec["rows"]), 2)
        self.assertFalse((dst / f"assets/data/{rec['slug']}.csv").exists())


class Cli(unittest.TestCase):
    def test_help(self):
        for s in ("head_to_head.py", "schema_engineer.py", "data_asset_builder.py", "spec_metrics.py"):
            with self.subTest(script=s):
                p = subprocess.run([sys.executable, str(SCRIPTS / s), "--help"], capture_output=True, text=True)
                self.assertEqual(p.returncode, 0, p.stderr)
                self.assertIn("Exit codes", p.stdout)

    def test_head_to_head_cli_writes_facts(self):
        src = run_click1("beauty")
        dst = TMP / "beauty-cli"
        if dst.exists():
            shutil.rmtree(dst)
        shutil.copytree(src, dst)
        (dst / "measurement/competitor_facts.json").unlink(missing_ok=True)
        p = subprocess.run([sys.executable, str(SCRIPTS / "head_to_head.py"), str(dst), "--fixture", str(FIX / "beauty"),
                            "--format", "json"], capture_output=True, text=True)
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertEqual(load(dst / "measurement/competitor_facts.json")["sites"], {"Solenne": ["solenne.example"]})
        bad = subprocess.run([sys.executable, str(SCRIPTS / "head_to_head.py"), str(TMP / "nope")], capture_output=True)
        self.assertEqual(bad.returncode, 2)


if __name__ == "__main__":
    unittest.main(verbosity=1)
