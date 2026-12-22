#!/usr/bin/env python3
"""schema_engineer.py — JSON-LD from sourced data only, as Shopify Liquid snippets + static renders.

Outputs (under --out, default RUN_DIR/assets/schema_v2):
  snippets/geo-organization.liquid   Organization: name, url, logo; sameAs only from sourced socials,
                                     contactPoint from the sourced email, foundingDate/address only if sourced
  snippets/geo-product.liquid        Product with live Liquid price/availability for the selected variant,
                                     plus static sourced nutrition / additionalProperty per product handle
                                     (vertical pack ``schema`` keys). Never aggregateRating unless the store
                                     already marks one up.
  snippets/geo-article.liquid        Article (headline, author, dates from the Shopify article object)
  snippets/geo-breadcrumbs.liquid    BreadcrumbList for product, collection, page and article templates
  static/organization.jsonld         static renders the validator checks and the approval packet previews
  static/products/<handle>.jsonld
  static/articles/<slug>.jsonld      existing guide/content pages; author/dates stay NEEDS-INPUT -> held
  static/breadcrumbs/<handle>.jsonld
  manifest.json                      every file, its status (ready | held), what was held and why, issues

Rules (§7): no value is invented. A property whose value is unknown is dropped and reported under
``held``; if a required property is held the asset is "held", not shipped. Product price is the
catalogue's default variant (the variant the page sells), never the first/cheapest variant.

Validator: ``validate(node, expected_price=None, rating_source=None, held=()) -> [issue]`` checks
required/recommended properties per type, schema.org type names, absolute URLs, numeric price equal to
the catalogue default-variant price, availability enum URLs, no rating/review without a sourced rating,
no unrendered Liquid, no "unknown"/"NEEDS-INPUT" values. Issue = {severity: error|warning|held, code, path, message}.

Usage:
    python3 schema_engineer.py RUN_DIR [--out RUN_DIR/assets/schema_v2] [--format json|text]
    python3 schema_engineer.py RUN_DIR --validate FILE.jsonld [--expected-price 39.99]

Exit codes: 0 built/valid (held assets are not errors), 1 an error-severity issue was found,
2 bad input.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.parse
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import vertical_classifier  # noqa: E402

UNKNOWN = "NEEDS-INPUT"
VALID_TYPES = {
    "Organization", "OnlineStore", "Store", "Corporation", "LocalBusiness", "Brand", "Product", "ProductGroup",
    "Offer", "AggregateOffer", "Article", "BlogPosting", "NewsArticle", "BreadcrumbList", "ListItem", "FAQPage",
    "Question", "Answer", "Person", "ContactPoint", "PostalAddress", "NutritionInformation", "PropertyValue",
    "QuantitativeValue", "ImageObject", "WebPage", "WebSite", "AggregateRating", "Rating", "Review",
    "MerchantReturnPolicy", "OfferShippingDetails", "Dataset", "DataDownload", "Thing",
}
AVAILABILITY = {f"https://schema.org/{x}" for x in (
    "InStock", "OutOfStock", "PreOrder", "BackOrder", "Discontinued", "InStoreOnly", "LimitedAvailability",
    "OnlineOnly", "PreSale", "SoldOut")}
AVAILABILITY |= {a.replace("https://", "http://") for a in AVAILABILITY}
URL_PROPS = {"url", "image", "logo", "item", "sameAs", "contentUrl", "availability", "@id"}
REQUIRED = {
    "Product": ["name", "image", "offers", "brand"],
    "Offer": ["price", "priceCurrency", "availability", "url"],
    "Organization": ["name", "url", "logo"],
    "Article": ["headline", "author", "datePublished", "dateModified"],
    "BreadcrumbList": ["itemListElement"],
    "FAQPage": ["mainEntity"],
}
NESTED_OK = {"Organization", "Article", "Person", "Brand"}
RECOMMENDED = {"Product": ["description", "sku"], "Organization": ["sameAs", "contactPoint"],
               "Article": ["image"]}
ALIAS_TYPE = {"OnlineStore": "Organization", "Store": "Organization", "Corporation": "Organization",
              "LocalBusiness": "Organization", "BlogPosting": "Article", "NewsArticle": "Article"}
NUTRITION_UNITS = {"calories": "calories", "proteinContent": "g", "sugarContent": "g", "fiberContent": "g",
                   "fatContent": "g", "carbohydrateContent": "g", "sodiumContent": "mg"}
DIRECT_PROPS = {"material", "color", "size", "countryOfOrigin"}
VARIANT_LEVEL = {"units_per_pack", "size_options", "servings_per_container"}
UNIT_SUFFIX = {"_g": "g", "_mg": "mg", "_gsm": "gsm", "_ml": "ml"}


def _with_unit(key: str, v) -> str:
    s = str(v)
    for suf, unit in UNIT_SUFFIX.items():
        if key.endswith(suf) and re.fullmatch(r"\d+(?:\.\d+)?", s):
            return f"{s} {unit}"
    return s


# =========================================================================== validator
def _types(node: dict) -> list[str]:
    t = node.get("@type")
    return [str(x) for x in (t if isinstance(t, list) else [t]) if x]


def _is_unknown(v: Any) -> bool:
    return isinstance(v, str) and (v.strip().lower() == "unknown" or v.strip().upper().startswith(UNKNOWN))


def _num(v: Any) -> float | None:
    try:
        return float(str(v).replace(",", ""))
    except (TypeError, ValueError):
        return None


def validate(node: Any, expected_price: float | None = None, rating_source: str | None = None,
             held: tuple | list | set = (), path: str = "$") -> list[dict]:
    """Validate a JSON-LD node (dict, list or @graph). Returns issues; see module docstring."""
    issues: list[dict] = []

    def add(sev, code, p, msg):
        issues.append({"severity": sev, "code": code, "path": p, "message": msg})

    def walk(v: Any, p: str, key: str = "", top: bool = True):
        if isinstance(v, dict):
            if "@graph" in v:
                walk(v["@graph"], p + ".@graph", top=True)
            if "@type" in v:
                check(v, p, top)
            for k, x in v.items():
                if k != "@graph":
                    walk(x, f"{p}.{k}", k, top=False)
        elif isinstance(v, list):
            for i, x in enumerate(v):
                walk(x, f"{p}[{i}]", key, top)
        elif isinstance(v, str):
            if "{{" in v or "}}" in v or "{%" in v or "%}" in v:
                add("error", "unrendered-liquid", p, f"unrendered Liquid in static render: {v[:60]}")
            if _is_unknown(v):
                add("error", "unknown-value", p, f"placeholder value {v!r} must be dropped and held, not published")
            if key in URL_PROPS and v and not _is_unknown(v) and "{{" not in v:
                if key == "@id" and v.startswith("#"):
                    return
                sp = urllib.parse.urlsplit(v)
                if sp.scheme not in ("http", "https") or not sp.netloc:
                    add("error", "relative-url", p, f"{key} must be an absolute http(s) URL: {v}")

    def check(n: dict, p: str, top: bool = True):
        types = _types(n)
        for t in types:
            if t not in VALID_TYPES:
                add("error", "invalid-type", p, f"@type {t!r} is not a schema.org type this validator knows")
        for t in types:
            base = ALIAS_TYPE.get(t, t)
            if not top and base in NESTED_OK:
                continue  # a nested reference (creator, seller, publisher) need not be a full entity
            for prop in REQUIRED.get(base, []):
                if prop not in n or n[prop] in (None, "", [], {}):
                    if prop in held or f"{base}.{prop}" in held:
                        add("held", "held-required", f"{p}.{prop}", f"{base} {prop} held: not sourced")
                    else:
                        add("error", "missing-required", f"{p}.{prop}", f"{base} requires {prop}")
            for prop in RECOMMENDED.get(base, []):
                if prop not in n:
                    add("warning", "missing-recommended", f"{p}.{prop}", f"{base} should have {prop}")
            if base == "Product":
                if ("aggregateRating" in n or "review" in n) and not rating_source:
                    add("error", "unsourced-rating", p, "aggregateRating/review without a sourced rating on the store")
                offers = n.get("offers")
                offers = offers if isinstance(offers, list) else [offers] if isinstance(offers, dict) else []
                if expected_price is not None and offers:
                    prices = [_num(o.get("price")) for o in offers if isinstance(o, dict)]
                    if not any(x is not None and abs(x - float(expected_price)) < 0.005 for x in prices):
                        add("error", "price-mismatch", f"{p}.offers",
                            f"offer price {prices} != catalogue default-variant price {expected_price}")
            if base == "Offer":
                pr = n.get("price")
                if pr is not None and not _is_unknown(pr) and "{{" not in str(pr):
                    x = _num(pr)
                    if x is None or x <= 0:
                        add("error", "bad-price", f"{p}.price", f"price must be a positive number: {pr!r}")
                cur = n.get("priceCurrency")
                if cur is not None and not re.fullmatch(r"[A-Z]{3}", str(cur)) and not _is_unknown(cur):
                    add("error", "bad-currency", f"{p}.priceCurrency", f"ISO 4217 code expected: {cur!r}")
                av = n.get("availability")
                if av is not None and av not in AVAILABILITY and not _is_unknown(av):
                    add("error", "bad-availability", f"{p}.availability", f"schema.org availability URL expected: {av!r}")
            if base == "BreadcrumbList":
                items = n.get("itemListElement") or []
                for i, it in enumerate(items):
                    if not isinstance(it, dict) or it.get("position") != i + 1 or not it.get("name"):
                        add("error", "bad-breadcrumb", f"{p}.itemListElement[{i}]",
                            "ListItem needs position (1..n in order) and name")
                    elif "item" not in it and i < len(items) - 1:
                        add("error", "bad-breadcrumb", f"{p}.itemListElement[{i}]", "only the last ListItem may omit item")
            if base == "FAQPage":
                for i, q in enumerate(n.get("mainEntity") or []):
                    if not (isinstance(q, dict) and q.get("name") and (q.get("acceptedAnswer") or {}).get("text")):
                        add("error", "bad-faq", f"{p}.mainEntity[{i}]", "Question needs name and acceptedAnswer.text")
            if "aggregateRating" in n and base != "Product" and not rating_source:
                add("error", "unsourced-rating", p, "aggregateRating without a sourced rating")

    walk(node, path)
    return issues


def errors(issues: list[dict]) -> list[dict]:
    return [i for i in issues if i["severity"] == "error"]


# =========================================================================== helpers
def _val(f: Any) -> Any:
    """Value of a {value, source, quote} record, or None when unknown/unsourced."""
    if isinstance(f, dict) and f.get("source") and not _is_unknown(f.get("value")) and f.get("value") not in (None, ""):
        return f["value"]
    return None


def strip_unknown(node: Any, held: list[dict], path: str = "") -> Any:
    """Drop properties whose value is unknown/NEEDS-INPUT (recursively); record them in ``held``."""
    if isinstance(node, dict):
        out = {}
        for k, v in node.items():
            if _is_unknown(v) or (isinstance(v, list) and v and all(_is_unknown(x) for x in v)):
                held.append({"property": f"{path}{k}", "reason": "not sourced (unknown)"})
                continue
            out[k] = strip_unknown(v, held, f"{path}{k}.")
        return out
    if isinstance(node, list):
        return [strip_unknown(x, held, path) for x in node if not _is_unknown(x)]
    return node


def _price_str(p: Any) -> str:
    return f"{float(p):.2f}"


def _country(rec: Any) -> str | None:
    v = _val(rec)
    if not isinstance(v, str):
        return None
    words = v.split()
    if len(words) == 1 and re.fullmatch(r"[A-Z][a-z]+", words[0]):
        return words[0]
    q = (rec or {}).get("quote", "")
    m = re.search(r"\bmade in ([A-Z][a-z]+(?: [A-Z][a-z]+)?)(?=[.,;]|\s+(?:from|by|using|with|of)\b|$)", q, re.I)
    return m.group(1) if m and m.group(1) == v else None  # ambiguous (e.g. "Portugal Care") -> held


# =========================================================================== builders
def inputs_from_run(rd: Path) -> dict:
    def j(rel, default=None):
        p = rd / rel
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default
    vert = (j("vertical.json", {}) or {}).get("vertical", "general")
    return {"crawl": j("crawl.json", {}), "facts": j("facts.json", {"products": {}, "store": {}}),
            "brand_profile": j("brand_profile.json", {"fields": {}}),
            "catalog_scores": j("assets/catalog/catalog_scores.json", {"products": []}),
            "pack": vertical_classifier.load_pack(vert)}


def _origin(crawl: dict) -> str:
    u = urllib.parse.urlsplit(crawl.get("url") or f"https://{crawl.get('host', '')}")
    return f"{u.scheme or 'https'}://{u.netloc or crawl.get('host', '')}"


def _home_org(crawl: dict) -> dict:
    for p in crawl.get("pages", []):
        if p.get("type") == "home":
            for n in p.get("jsonld", []):
                if set(_types(n)) & {"Organization", "OnlineStore", "Store", "Corporation"}:
                    return n
    return {}


def _currency(crawl: dict) -> str:
    for p in crawl.get("pages", []):
        for n in p.get("jsonld", []):
            o = n.get("offers")
            for x in (o if isinstance(o, list) else [o]):
                if isinstance(x, dict) and re.fullmatch(r"[A-Z]{3}", str(x.get("priceCurrency", ""))):
                    return x["priceCurrency"]
    return "unknown"


def organization(inp: dict) -> tuple[dict, list[dict], dict]:
    crawl, f = inp["crawl"], inp["brand_profile"].get("fields", {})
    origin = _origin(crawl)
    home = _home_org(crawl)
    sources: dict[str, str] = {}
    name = _val(f.get("name")) or home.get("name") or "unknown"
    logo = home.get("logo")
    logo = logo.get("url") if isinstance(logo, dict) else logo
    if logo:
        sources["logo"] = f"{origin}/ (existing Organization JSON-LD)"
    node: dict[str, Any] = {"@context": "https://schema.org", "@type": "Organization", "@id": f"{origin}/#org",
                            "name": name, "url": f"{origin}/", "logo": logo or "unknown"}
    socials = _val(f.get("socials"))
    if socials:
        urls = [s.get("url") if isinstance(s, dict) else s for s in (socials if isinstance(socials, list) else [socials])]
        node["sameAs"] = [u for u in urls if isinstance(u, str) and u.startswith("http")] or "unknown"
        sources["sameAs"] = f["socials"]["source"]
    else:
        node["sameAs"] = "unknown"
    email = _val(f.get("contact_email"))
    if email:
        node["contactPoint"] = {"@type": "ContactPoint", "contactType": "customer service", "email": email}
        sources["contactPoint"] = f["contact_email"]["source"]
    if _val(f.get("founded")):
        node["foundingDate"] = str(_val(f["founded"]))
        sources["foundingDate"] = f["founded"]["source"]
    loc = _val(f.get("location"))
    if isinstance(loc, str):
        node["address"] = {"@type": "PostalAddress", "addressLocality": loc}
        sources["address"] = f["location"]["source"]
    held: list[dict] = []
    node = strip_unknown(node, held)
    return node, held, sources


def _product_extras(handle: str, inp: dict) -> tuple[dict, dict]:
    """Static sourced properties for one product from the vertical pack schema keys."""
    pack = inp["pack"]
    specs = inp["facts"].get("products", {}).get(handle, {})
    extras = pack.get("schema_extras", {})
    forbidden = set(extras.get("forbidden_properties", []))
    allowed = set(extras.get("product_properties", []))
    out: dict[str, Any] = {}
    src: dict[str, str] = {}
    nutrition: dict[str, Any] = {}
    props = []
    for fld in pack.get("spec_fields", []):
        rec = specs.get(fld["key"])
        v = _val(rec)
        if v is None or isinstance(v, (list, dict)) and fld["key"] != "diets":
            continue
        skey = fld.get("schema")
        if skey in NUTRITION_UNITS and extras.get("nutrition_type") and "nutrition" not in forbidden:
            nutrition[skey] = f"{v} {NUTRITION_UNITS[skey]}"
            src[f"nutrition.{skey}"] = rec["source"]
        elif skey == "countryOfOrigin":
            c = _country(rec)
            if c and skey not in forbidden:
                out["countryOfOrigin"] = c
                src["countryOfOrigin"] = rec["source"]
        elif skey in DIRECT_PROPS and skey not in forbidden and isinstance(v, (str, int, float)) and len(str(v)) <= 120:
            out[skey] = str(v)
            src[skey] = rec["source"]
        elif fld["key"] == "diets":
            continue
        elif fld["key"] in VARIANT_LEVEL or fld["key"].startswith("price_per"):
            continue  # differs per variant; the live offer carries it
        elif fld["key"] == "serving_size" and extras.get("nutrition_type"):
            continue  # goes into nutrition.servingSize
        elif "additionalProperty" not in forbidden and isinstance(v, (str, int, float)) and len(str(v)) <= 200:
            props.append({"@type": "PropertyValue", "name": fld.get("label", fld["key"]).split(" (")[0],
                          "value": _with_unit(fld["key"], v)})
            src[f"additionalProperty.{fld['key']}"] = rec["source"]
    if nutrition:
        if _val(specs.get("serving_size")):
            nutrition["servingSize"] = str(_val(specs["serving_size"]))
        out["nutrition"] = {"@type": extras["nutrition_type"], **nutrition}
    diets = _val(specs.get("diets"))
    dmap = extras.get("diet_map", {})
    if diets and "suitableForDiet" in allowed and "suitableForDiet" not in forbidden:
        ds = sorted({dmap[d] for d in diets if d in dmap})
        if ds:
            out["suitableForDiet"] = ds
            src["suitableForDiet"] = specs["diets"]["source"]
    if props:
        out["additionalProperty"] = props
    return out, src


def _existing_rating(crawl: dict, url: str) -> tuple[dict | None, str | None]:
    for p in crawl.get("pages", []):
        if p.get("url", "").rstrip("/") == url.rstrip("/"):
            for n in p.get("jsonld", []):
                if "Product" in _types(n) and isinstance(n.get("aggregateRating"), dict):
                    return n["aggregateRating"], p["url"]
    return None, None


def products(inp: dict) -> list[dict]:
    crawl, cat = inp["crawl"], inp["catalog_scores"]
    origin = _origin(crawl)
    currency = _currency(crawl)
    brand = _val(inp["brand_profile"].get("fields", {}).get("name")) or "unknown"
    by_handle = {c["handle"]: c for c in crawl.get("catalog", [])}
    pages = {p["url"].rstrip("/"): p for p in crawl.get("pages", []) if p.get("type") == "product"}
    out = []
    for p in cat.get("products", []):
        dv = p.get("default_variant") or {}
        if not p.get("sellable") or not dv.get("price"):
            continue
        c = by_handle.get(p["handle"], {})
        url = p.get("url") or f"{origin}/products/{p['handle']}"
        page = pages.get(url.rstrip("/"), {})
        image = c.get("image") or (c.get("images") or [{}])[0].get("src") or "unknown"
        if isinstance(image, str) and image.startswith("//"):
            image = "https:" + image
        offer = {"@type": "Offer", "url": url, "price": _price_str(dv["price"]), "priceCurrency": currency,
                 "availability": "https://schema.org/InStock" if dv.get("available", True) else "https://schema.org/OutOfStock",
                 "itemCondition": "https://schema.org/NewCondition"}
        if dv.get("sku"):
            offer["sku"] = dv["sku"]
        node: dict[str, Any] = {"@context": "https://schema.org", "@type": "Product", "@id": f"{url}#product",
                                "name": p.get("title") or c.get("title") or "unknown", "url": url, "image": image,
                                "brand": {"@type": "Brand", "name": c.get("vendor") or brand},
                                "description": page.get("meta_description") or "unknown",
                                "sku": dv.get("sku") or "unknown", "offers": offer}
        bc = next((v.get("barcode") for v in c.get("variants", []) if v.get("sku") == dv.get("sku") and v.get("barcode")), None)
        if bc and re.fullmatch(r"\d{8}|\d{12,14}", str(bc)):
            node[f"gtin{len(str(bc))}" if len(str(bc)) != 14 else "gtin14"] = str(bc)
        extras, src = _product_extras(p["handle"], inp)
        node.update(extras)
        rating, rsrc = _existing_rating(crawl, url)
        if rating:
            node["aggregateRating"] = rating
            src["aggregateRating"] = rsrc
        held: list[dict] = []
        node = strip_unknown(node, held)
        out.append({"handle": p["handle"], "node": node, "held": held, "sources": {"price": url, **src},
                    "expected_price": float(dv["price"]), "rating_source": rsrc, "variant": dv.get("title")})
    return out


def _author_from_page(p: dict) -> str | None:
    for n in p.get("jsonld", []):
        a = n.get("author")
        a = a[0] if isinstance(a, list) and a else a
        if isinstance(a, dict) and a.get("name"):
            return a["name"]
        if isinstance(a, str) and a:
            return a
    return None


def articles(inp: dict) -> list[dict]:
    out = []
    for p in inp["crawl"].get("pages", []):
        if p.get("type") not in ("content", "blog", "article"):
            continue
        h1 = next((h["text"] for h in p.get("headings", []) if h["level"] == "h1"), None) or p.get("title")
        dates = [n.get(k) for n in p.get("jsonld", []) for k in ("datePublished", "dateModified") if n.get(k)]
        node = {"@context": "https://schema.org", "@type": "Article", "headline": h1 or "unknown",
                "url": p["url"], "mainEntityOfPage": p["url"],
                "author": ({"@type": "Person", "name": _author_from_page(p)} if _author_from_page(p) else UNKNOWN),
                "datePublished": dates[0] if dates else UNKNOWN,
                "dateModified": dates[-1] if dates else UNKNOWN}
        held: list[dict] = []
        node = strip_unknown(node, held)
        slug = urllib.parse.urlsplit(p["url"]).path.strip("/").split("/")[-1] or "index"
        out.append({"slug": slug, "node": node, "held": held, "sources": {"headline": p["url"]}})
    return out


def breadcrumbs(inp: dict, prods: list[dict]) -> list[dict]:
    origin = _origin(inp["crawl"])
    out = []
    for pr in prods:
        n = pr["node"]
        node = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Home", "item": f"{origin}/"},
            {"@type": "ListItem", "position": 2, "name": n.get("name", pr["handle"]), "item": n.get("url")}]}
        out.append({"handle": pr["handle"], "node": node, "held": [], "sources": {"item": n.get("url")}})
    return out


# =========================================================================== Liquid
def _liquid_static(obj: Any) -> str:
    """Static JSON fragment safe inside a Liquid file (escape accidental Liquid delimiters)."""
    return json.dumps(obj, ensure_ascii=False).replace("{{", "{ {").replace("}}", "} }").replace("{%", "{ %")


def liquid_organization(node: dict) -> str:
    return ("{%- comment -%} GEO Swarm: Organization JSON-LD, sourced values only. Render once in theme.liquid: "
            "{% render 'geo-organization' %} {%- endcomment -%}\n"
            '<script type="application/ld+json">\n' + json.dumps(node, indent=2, ensure_ascii=False)
            .replace("{{", "{ {") + "\n</script>\n")


def liquid_product(prods: list[dict], currency_hint: str) -> str:
    cases = []
    for pr in prods:
        n = pr["node"]
        static = {k: n[k] for k in ("nutrition", "suitableForDiet", "additionalProperty", "countryOfOrigin",
                                     "material", "color", "size", "aggregateRating") if k in n}
        if static:
            cases.append(f"  {{%- when {json.dumps(pr['handle'])} -%}}\n  {_liquid_static(static)[1:-1]},")
    case_block = ("  {%- case product.handle -%}\n" + "\n".join(cases) + "\n  {%- endcase -%}\n") if cases else ""
    return (
        "{%- comment -%} GEO Swarm: Product JSON-LD. Live name/price/availability from Liquid; static properties are\n"
        "sourced from the product page (see manifest.json). Render in main-product: {% render 'geo-product', product: product %}.\n"
        "No rating markup unless the store already publishes one. {%- endcomment -%}\n"
        "{%- assign v = product.selected_or_first_available_variant -%}\n"
        '<script type="application/ld+json">\n{\n'
        '  "@context": "https://schema.org",\n  "@type": "Product",\n'
        '  "@id": "{{ shop.url }}{{ product.url }}#product",\n'
        '  "name": {{ product.title | json }},\n'
        '  "url": "{{ shop.url }}{{ product.url }}",\n'
        "  {%- if product.featured_image %}\n"
        "  \"image\": {{ product.featured_image | image_url: width: 1200 | prepend: 'https:' | json }},\n"
        "  {%- endif %}\n"
        '  "brand": {"@type": "Brand", "name": {{ product.vendor | json }}},\n'
        "  {%- if v.sku != blank %}\n  \"sku\": {{ v.sku | json }},\n  {%- endif %}\n"
        "  {%- if v.barcode != blank %}\n  \"gtin\": {{ v.barcode | json }},\n  {%- endif %}\n"
        + case_block +
        '  "offers": {\n    "@type": "Offer",\n'
        '    "url": "{{ shop.url }}{{ v.url }}",\n'
        "    \"price\": \"{{ v.price | money_without_currency | remove: ',' }}\",\n"
        '    "priceCurrency": {{ cart.currency.iso_code | default: ' + json.dumps(currency_hint) + ' | json }},\n'
        '    "availability": "https://schema.org/{% if v.available %}InStock{% else %}OutOfStock{% endif %}",\n'
        '    "itemCondition": "https://schema.org/NewCondition"\n  }\n}\n</script>\n')


def liquid_article() -> str:
    return (
        "{%- comment -%} GEO Swarm: Article JSON-LD for blog articles. Author comes from the Shopify article; if the\n"
        "theme has none the author line is omitted and the static render marks the article held (NEEDS-INPUT).\n"
        "Render in main-article: {% render 'geo-article', article: article %} {%- endcomment -%}\n"
        '<script type="application/ld+json">\n{\n'
        '  "@context": "https://schema.org",\n  "@type": "Article",\n'
        '  "headline": {{ article.title | json }},\n'
        '  "url": "{{ shop.url }}{{ article.url }}",\n'
        '  "mainEntityOfPage": "{{ shop.url }}{{ article.url }}",\n'
        "  {%- if article.image %}\n  \"image\": {{ article.image | image_url: width: 1200 | prepend: 'https:' | json }},\n  {%- endif %}\n"
        "  {%- if article.author != blank %}\n"
        '  "author": {"@type": "Person", "name": {{ article.author | json }}},\n'
        "  {%- endif %}\n"
        '  "datePublished": {{ article.published_at | date: \'%Y-%m-%dT%H:%M:%S%z\' | json }},\n'
        '  "dateModified": {{ article.updated_at | default: article.published_at | date: \'%Y-%m-%dT%H:%M:%S%z\' | json }},\n'
        '  "publisher": {"@id": "{{ shop.url }}/#org"}\n}\n</script>\n')


def liquid_breadcrumbs() -> str:
    return (
        "{%- comment -%} GEO Swarm: BreadcrumbList. Render in theme.liquid: {% render 'geo-breadcrumbs' %} {%- endcomment -%}\n"
        "{%- if template.name == 'product' or template.name == 'collection' or template.name == 'page' "
        "or template.name == 'article' -%}\n"
        '<script type="application/ld+json">\n{\n  "@context": "https://schema.org",\n  "@type": "BreadcrumbList",\n'
        '  "itemListElement": [\n'
        '    {"@type": "ListItem", "position": 1, "name": "Home", "item": "{{ shop.url }}/"}\n'
        "    {%- if template.name == 'product' and collection %},\n"
        '    {"@type": "ListItem", "position": 2, "name": {{ collection.title | json }}, "item": "{{ shop.url }}{{ collection.url }}"},\n'
        '    {"@type": "ListItem", "position": 3, "name": {{ product.title | json }}, "item": "{{ shop.url }}{{ product.url }}"}\n'
        "    {%- elsif template.name == 'product' %},\n"
        '    {"@type": "ListItem", "position": 2, "name": {{ product.title | json }}, "item": "{{ shop.url }}{{ product.url }}"}\n'
        "    {%- elsif template.name == 'collection' %},\n"
        '    {"@type": "ListItem", "position": 2, "name": {{ collection.title | json }}, "item": "{{ shop.url }}{{ collection.url }}"}\n'
        "    {%- elsif template.name == 'article' %},\n"
        '    {"@type": "ListItem", "position": 2, "name": {{ blog.title | json }}, "item": "{{ shop.url }}{{ blog.url }}"},\n'
        '    {"@type": "ListItem", "position": 3, "name": {{ article.title | json }}, "item": "{{ shop.url }}{{ article.url }}"}\n'
        "    {%- else %},\n"
        '    {"@type": "ListItem", "position": 2, "name": {{ page.title | json }}, "item": "{{ shop.url }}{{ page.url }}"}\n'
        "    {%- endif %}\n  ]\n}\n</script>\n{%- endif -%}\n")


# =========================================================================== build
def _entry(rel: str, node: dict, held: list[dict], sources: dict, issues: list[dict]) -> dict:
    status = "ready"
    if any(i["severity"] == "held" for i in issues):
        status = "held"
    if any(i["severity"] == "error" for i in issues):
        status = "error"
    return {"file": rel, "type": _types(node)[0] if _types(node) else None, "status": status, "held": held,
            "sources": sources, "issues": issues}


def build_inputs(inp: dict, out: Path) -> dict:
    """Build every asset from already-loaded inputs into ``out``. Returns the manifest."""
    out = Path(out)
    (out / "snippets").mkdir(parents=True, exist_ok=True)
    files: list[dict] = []

    def write_static(rel: str, node: dict, held: list[dict], sources: dict, **vk) -> None:
        hp = {seg for h in held for seg in h["property"].split(".")}
        issues = validate(node, held=hp, **vk)
        p = out / "static" / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(node, indent=2, ensure_ascii=False), encoding="utf-8")
        files.append(_entry("static/" + rel, node, held, sources, issues))

    org, oheld, osrc = organization(inp)
    write_static("organization.jsonld", org, oheld, osrc)
    prods = products(inp)
    for pr in prods:
        write_static(f"products/{pr['handle']}.jsonld", pr["node"], pr["held"], pr["sources"],
                     expected_price=pr["expected_price"], rating_source=pr["rating_source"])
    for bc in breadcrumbs(inp, prods):
        write_static(f"breadcrumbs/{bc['handle']}.jsonld", bc["node"], bc["held"], bc["sources"])
    for ar in articles(inp):
        write_static(f"articles/{ar['slug']}.jsonld", ar["node"], ar["held"], ar["sources"])
    org_ok = next(f for f in files if f["file"] == "static/organization.jsonld")
    snippets = {"snippets/geo-organization.liquid": liquid_organization(org) if org_ok["status"] == "ready" else None,
                "snippets/geo-product.liquid": liquid_product(prods, _currency(inp["crawl"])),
                "snippets/geo-article.liquid": liquid_article(),
                "snippets/geo-breadcrumbs.liquid": liquid_breadcrumbs()}
    for rel, text in snippets.items():
        if text is None:
            files.append({"file": rel, "status": "held", "held": org_ok["held"],
                          "issues": [], "why": "Organization has a held required property; snippet not emitted"})
            continue
        (out / rel).write_text(text, encoding="utf-8")
        files.append({"file": rel, "status": "ready", "held": [], "issues": []})
    status_counts: dict[str, int] = {}
    for f in files:
        status_counts[f["status"]] = status_counts.get(f["status"], 0) + 1
    manifest = {"generator": "schema_engineer.py", "vertical": inp["pack"].get("vertical"),
                "counts": status_counts, "error_count": sum(len(errors(f["issues"])) for f in files),
                "held": [{"file": f["file"], **h} for f in files for h in f.get("held", [])],
                "files": files,
                "rules": ["values only from crawl/facts/brand profile with a source",
                          "unknown values are dropped and listed under held",
                          "Product price = catalogue default variant",
                          "no aggregateRating/review unless the store already publishes one"]}
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def build(run_dir: str | Path, out: str | Path | None = None) -> dict:
    rd = Path(run_dir)
    return build_inputs(inputs_from_run(rd), Path(out) if out else rd / "assets" / "schema_v2")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir")
    ap.add_argument("--out")
    ap.add_argument("--validate", help="validate one JSON-LD file instead of building")
    ap.add_argument("--expected-price", type=float)
    ap.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args()
    if a.validate:
        try:
            node = json.loads(Path(a.validate).read_text(encoding="utf-8"))
        except (OSError, ValueError) as e:
            print(f"error: {e}", file=sys.stderr)
            return 2
        issues = validate(node, expected_price=a.expected_price)
        print(json.dumps(issues, indent=2) if a.format == "json" else
              "\n".join(f"{i['severity']:<7} {i['code']:<20} {i['path']}: {i['message']}" for i in issues) or "valid")
        return 1 if errors(issues) else 0
    try:
        m = build(a.run_dir, a.out)
    except (OSError, ValueError, KeyError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    if a.format == "json":
        print(json.dumps(m, indent=2))
    else:
        print(f"schema_v2: {m['counts']}; {m['error_count']} error(s); {len(m['held'])} held propert(ies)")
        for f in m["files"]:
            if f["status"] != "ready":
                print(f"  {f['status']:<6} {f['file']}: " + "; ".join(
                    i["message"] for i in f["issues"] if i["severity"] != "warning")[:160])
    return 1 if m["error_count"] else 0


if __name__ == "__main__":
    sys.exit(main())
