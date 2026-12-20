#!/usr/bin/env python3
"""data_asset_builder.py — One original, citable data asset per run, from sourced numbers only.

Editors and AI engines cite tables of comparable numbers with a clear method. This tool builds one
per run from the brand's own catalogue (and competitor_facts.json from head_to_head.py when present):

  food        Nutrition per bar: calories, protein, sugars, fiber; price per bar, price per 10 g protein
  supplement  Dose and cost per serving: dose (mg), servings, cost per serving, cost per 100 mg
  apparel     Fabric weight and micron: gsm, micron, merino %, price (per item for multipacks)
  beauty      SPF and actives: SPF, active ingredient %, size, price per ml
  home        Materials and weave: material, thread count, gsm, price

Every cell is a {value, source, quote} copied from a product page (spec_metrics.py) and every
price is the catalogue default variant (the variant the page sells) or a competitor's Product
JSON-LD offer. Derived columns are computed only from sourced numbers and carry their formula.
Competitor rows appear only with sources and are labelled by their own product names. No claims
beyond the numbers. Fewer than 3 sourced rows -> status "held" with the reason, nothing published.

Outputs (RUN_DIR/assets/data/): <slug>.csv, <slug>.html (publish-ready: table, method, sources,
last-updated), <slug>.json (rows + Dataset JSON-LD). When held, only <slug>.json is written.

Usage:
    python3 data_asset_builder.py RUN_DIR [--today 2026-12-20] [--no-competitors] [--format json|text]

Exit codes: 0 built or held (see status), 2 bad input.
"""
from __future__ import annotations

import argparse
import csv
import html
import json
import sys
from datetime import date
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import spec_metrics  # noqa: E402

COUNTABLE_WORDS = ("count", "ct", "capsules", "softgels", "tablets", "gummies", "pcs", "pieces")

# metric columns, primary metrics (a row needs >= 1), derived columns
SPECS: dict[str, dict] = {
    "food": {"slug": "nutrition-per-bar", "title": "Nutrition per bar across {n} bars",
             "columns": [("calories", "Calories"), ("protein_g", "Protein (g)"), ("total_sugars_g", "Total sugars (g)"),
                         ("fiber_g", "Fiber (g)"), ("units_per_pack", "Bars per pack")],
             "primary": ["protein_g"],
             "derived": [("price_per_unit", "Price per bar"), ("price_per_10g_protein", "Price per 10 g protein")]},
    "supplement": {"slug": "dose-and-cost-per-serving", "title": "Dose and cost per serving across {n} supplements",
                   "columns": [("dose_label", "Active (form)"), ("dose_mg", "Dose per serving (mg)"),
                               ("serving_units", "Units per serving"), ("servings_per_container", "Servings per container"),
                               ("units_per_pack", "Units per pack")],
                   "primary": ["dose_mg"],
                   "derived": [("servings", "Servings"), ("cost_per_serving", "Cost per serving"),
                               ("cost_per_100mg", "Cost per 100 mg")]},
    "apparel": {"slug": "fabric-weight-and-micron", "title": "Fabric weight and micron across {n} garments",
                "columns": [("fabric_weight_gsm", "Fabric weight (gsm)"), ("micron", "Fiber diameter (micron)"),
                            ("merino_pct", "Merino (%)"), ("units_per_pack", "Items per pack")],
                "primary": ["fabric_weight_gsm", "micron"],
                "derived": [("price_per_item", "Price per item")]},
    "beauty": {"slug": "spf-and-actives", "title": "SPF and active ingredients across {n} products",
               "columns": [("spf", "SPF"), ("active_ingredient", "Active ingredient"), ("active_pct", "Active (%)"),
                           ("size_ml", "Size (ml)")],
               "primary": ["spf", "active_pct"],
               "derived": [("price_per_ml", "Price per ml")]},
    "home": {"slug": "materials-and-weave", "title": "Materials and weave across {n} products",
             "columns": [("material", "Material"), ("thread_count", "Thread count"),
                         ("fabric_weight_gsm", "Fabric weight (gsm)")],
             "primary": ["thread_count", "fabric_weight_gsm"],
             "derived": []},
}
METHOD = ("Values are copied from each product's own page on {date}; each row links to its source. Prices are the "
          "default offer the page sells ({currency}). Derived columns are computed only from those published "
          "numbers: {formulas}. Products without a published value show 'unknown'. No value was estimated.")
FORMULAS = {"price_per_unit": "price / bars per pack", "price_per_10g_protein": "price per bar / protein (g) x 10",
            "servings": "units per pack / units per serving (or the stated servings)",
            "cost_per_serving": "price / servings", "cost_per_100mg": "cost per serving / dose (mg) x 100",
            "price_per_item": "price / items per pack", "price_per_ml": "price / size (ml)"}


def _v(rec: Any) -> Any:
    return rec.get("value") if isinstance(rec, dict) and rec.get("source") else None


def _f(rec: Any) -> float | None:
    try:
        return float(_v(rec))
    except (TypeError, ValueError):
        return None


def derive(vertical: str, price: float | None, m: dict) -> dict[str, dict]:
    """Derived numbers from sourced inputs only. Returns {key: {value, formula, inputs}}."""
    out: dict[str, dict] = {}

    def put(k, val, inputs, nd=2):
        if val is not None:
            out[k] = {"value": round(val, nd), "formula": FORMULAS[k], "inputs": inputs}
    units = _f(m.get("units_per_pack"))
    if vertical == "food":
        ppu = price / units if price and units else None
        put("price_per_unit", ppu, ["price", "units_per_pack"])
        prot = _f(m.get("protein_g"))
        put("price_per_10g_protein", ppu / prot * 10 if ppu and prot else None, ["price_per_unit", "protein_g"])
    elif vertical == "supplement":
        word = _v(m.get("units_word")) or ""
        su = _f(m.get("serving_units"))
        servings, src = None, []
        if units and word == "servings":
            servings, src = units, ["units_per_pack"]
        elif units and su and word in COUNTABLE_WORDS:
            servings, src = units / su, ["units_per_pack", "serving_units"]
        elif _f(m.get("servings_per_container")) and not units:
            servings, src = _f(m.get("servings_per_container")), ["servings_per_container"]
        put("servings", servings, src, 1)
        cps = price / servings if price and servings else None
        put("cost_per_serving", cps, ["price", "servings"], 3)
        dose = _f(m.get("dose_mg"))
        put("cost_per_100mg", cps / dose * 100 if cps and dose else None, ["cost_per_serving", "dose_mg"], 3)
    elif vertical == "apparel":
        put("price_per_item", price / units if price and units else None, ["price", "units_per_pack"])
    elif vertical == "beauty":
        ml = _f(m.get("size_ml"))
        put("price_per_ml", price / ml if price and ml else None, ["price", "size_ml"], 3)
    return out


def _row(spec: dict, vertical: str, brand: str, product: str, url: str, own: bool, price_rec: Any,
         currency: str, metrics: dict, variant: str = "") -> dict | None:
    price = _f(price_rec)
    if price is None or price <= 0:
        return None
    if not any(_v(metrics.get(k)) not in (None, "") for k in spec["primary"]):
        return None
    cells = {k: metrics[k] if _v(metrics.get(k)) not in (None, "") else "unknown" for k, _ in spec["columns"]}
    srcs = sorted({price_rec["source"], *(c["source"] for c in cells.values() if isinstance(c, dict))})
    return {"brand": brand, "product": product, "variant": variant, "url": url, "own": own,
            "price": price_rec, "currency": currency, "cells": cells, "derived": derive(vertical, price, metrics),
            "units_word": metrics.get("units_word"), "sources": srcs}


def own_rows(rd: Path, vertical: str, spec: dict) -> tuple[list[dict], str, str]:
    crawl = json.loads((rd / "crawl.json").read_text(encoding="utf-8"))
    cat = json.loads((rd / "assets" / "catalog" / "catalog_scores.json").read_text(encoding="utf-8"))
    brand = ""
    if (rd / "brand_profile.json").exists():
        n = json.loads((rd / "brand_profile.json").read_text(encoding="utf-8")).get("fields", {}).get("name")
        brand = n.get("value", "") if isinstance(n, dict) else ""
    brand = brand or crawl.get("host", "")
    currency = "unknown"
    for p in crawl.get("pages", []):
        for n in p.get("jsonld", []):
            o = n.get("offers")
            o = o[0] if isinstance(o, list) and o else o
            if isinstance(o, dict) and o.get("priceCurrency"):
                currency = o["priceCurrency"]
                break
        if currency != "unknown":
            break
    by_handle = {c["handle"]: c for c in crawl.get("catalog", [])}
    pages = {p["url"].rstrip("/"): p for p in crawl.get("pages", []) if p.get("type") == "product"}
    rows = []
    for p in cat.get("products", []):
        dv = p.get("default_variant") or {}
        if not p.get("sellable") or not dv.get("price"):
            continue
        c = by_handle.get(p["handle"], {})
        url = p["url"]
        text = " ".join([c.get("body_text", ""), pages.get(url.rstrip("/"), {}).get("text_excerpt", "")])
        m = spec_metrics.extract(vertical, text, url, p.get("title", ""), dv.get("title", ""))
        price_rec = {"value": float(dv["price"]), "source": url,
                     "quote": f"default variant '{dv.get('title')}': {float(dv['price']):.2f} {currency} (store catalogue)"}
        r = _row(spec, vertical, brand, p.get("title", p["handle"]), url, True, price_rec, currency, m, dv.get("title", ""))
        if r:
            rows.append(r)
    return rows, brand, currency


def competitor_rows(cf: dict, vertical: str, spec: dict) -> list[dict]:
    rows = []
    for comp in cf.get("competitors", []):
        for p in comp.get("products", []):
            if not isinstance(p.get("price"), dict):
                continue
            m = p.get("metrics") or spec_metrics.extract(vertical, "", p["url"], p.get("title", ""))
            r = _row(spec, vertical, comp["name"], p["title"], p["url"], False, p["price"], p.get("currency", "unknown"), m)
            if r:
                rows.append(r)
    return rows


def _fmt(v: Any) -> str:
    if isinstance(v, dict):
        v = v.get("value")
    if v in (None, "unknown"):
        return "unknown"
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)


def render_csv(path: Path, spec: dict, rows: list[dict]) -> None:
    cols = ["brand", "product", "variant", "price", "currency"] + [k for k, _ in spec["columns"]] + \
           [k for k, _ in spec["derived"]] + ["source_url"]
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(cols)
        for r in rows:
            w.writerow([r["brand"], r["product"], r["variant"], _fmt(r["price"]), r["currency"]]
                       + [_fmt(r["cells"][k]) for k, _ in spec["columns"]]
                       + [_fmt(r["derived"].get(k)) for k, _ in spec["derived"]] + [r["url"]])


def render_html(title: str, spec: dict, rows: list[dict], method: str, today: str, ld: dict) -> str:
    e = html.escape
    head = "".join(f"<th>{e(h)}</th>" for h in ["Brand", "Product", "Price"] + [l for _, l in spec["columns"]]
                   + [l for _, l in spec["derived"]] + ["Source"])
    body = []
    for r in rows:
        tds = [e(r["brand"]), e(r["product"] + (f" ({r['variant']})" if r["variant"] else "")),
               e(f"{_fmt(r['price'])} {r['currency']}")]
        tds += [e(_fmt(r["cells"][k])) for k, _ in spec["columns"]]
        tds += [e(_fmt(r["derived"].get(k))) for k, _ in spec["derived"]]
        tds.append(f'<a href="{e(r["url"])}" rel="nofollow">{e(r["url"])}</a>')
        body.append("<tr>" + "".join(f"<td>{t}</td>" for t in tds) + "</tr>")
    srcs = sorted({s for r in rows for s in r["sources"]})
    return ("<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>" + e(title) + "</title>"
            '<script type="application/ld+json">' + json.dumps(ld) + "</script></head><body>"
            f"<h1>{e(title)}</h1><p><strong>Last updated:</strong> <time datetime=\"{e(today)}\">{e(today)}</time></p>"
            f"<table><thead><tr>{head}</tr></thead><tbody>{''.join(body)}</tbody></table>"
            f"<h2>Method</h2><p>{e(method)}</p>"
            "<h2>Sources</h2><ul>" + "".join(f'<li><a href="{e(s)}" rel="nofollow">{e(s)}</a></li>' for s in srcs)
            + "</ul></body></html>\n")


def build(run_dir: str | Path, today: str | None = None, use_competitors: bool = True) -> dict:
    """Build the run's data asset into RUN_DIR/assets/data/. Returns the asset record (status ready|held)."""
    rd = Path(run_dir)
    vertical = json.loads((rd / "vertical.json").read_text(encoding="utf-8")).get("vertical", "general")
    today = today or date.today().isoformat()
    spec = SPECS.get(vertical)
    out = rd / "assets" / "data"
    out.mkdir(parents=True, exist_ok=True)
    if not spec:
        rec = {"status": "held", "reason": f"no data-asset recipe for vertical '{vertical}'", "vertical": vertical}
        (out / "data-asset.json").write_text(json.dumps(rec, indent=2), encoding="utf-8")
        return rec
    rows, brand, currency = own_rows(rd, vertical, spec)
    cf_path = rd / "measurement" / "competitor_facts.json"
    if use_competitors and cf_path.exists():
        rows += competitor_rows(json.loads(cf_path.read_text(encoding="utf-8")), vertical, spec)
    title = spec["title"].format(n=len(rows))
    formulas = "; ".join(f"{l} = {FORMULAS[k]}" for k, l in spec["derived"]) or "none"
    method = METHOD.format(date=today, currency=currency, formulas=formulas)
    rec: dict[str, Any] = {"status": "ready", "vertical": vertical, "slug": spec["slug"], "title": title,
                           "date": today, "method": method, "brand": brand,
                           "columns": [{"key": k, "label": l} for k, l in spec["columns"]],
                           "derived_columns": [{"key": k, "label": l, "formula": FORMULAS[k]} for k, l in spec["derived"]],
                           "rows": rows, "files": []}
    if len(rows) < 3:
        rec.update(status="held", reason=f"only {len(rows)} product(s) have a published price and "
                   f"{' or '.join(spec['primary'])}; at least 3 sourced rows are needed")
        (out / f"{spec['slug']}.json").write_text(json.dumps(rec, indent=2), encoding="utf-8")
        rec["files"] = [f"assets/data/{spec['slug']}.json"]
        return rec
    ld = {"@context": "https://schema.org", "@type": "Dataset", "name": title, "description": method,
          "creator": {"@type": "Organization", "name": brand}, "dateModified": today,
          "variableMeasured": [l for _, l in spec["columns"]] + [l for _, l in spec["derived"]],
          "isBasedOn": sorted({s for r in rows for s in r["sources"]})}
    rec["dataset_jsonld"] = ld
    render_csv(out / f"{spec['slug']}.csv", spec, rows)
    (out / f"{spec['slug']}.html").write_text(render_html(title, spec, rows, method, today, ld), encoding="utf-8")
    rec["files"] = [f"assets/data/{spec['slug']}.{x}" for x in ("csv", "html", "json")]
    (out / f"{spec['slug']}.json").write_text(json.dumps(rec, indent=2), encoding="utf-8")
    return rec


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir")
    ap.add_argument("--today")
    ap.add_argument("--no-competitors", action="store_true")
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    try:
        rec = build(a.run_dir, a.today, not a.no_competitors)
    except (OSError, ValueError, KeyError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    if a.format == "json":
        print(json.dumps(rec, indent=2))
    else:
        print(f"{rec['status']}: {rec.get('title', '')} ({len(rec.get('rows', []))} rows)"
              + (f" — {rec['reason']}" if rec.get("reason") else ""))
        for f in rec.get("files", []):
            print(f"  {f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
