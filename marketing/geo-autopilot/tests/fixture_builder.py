#!/usr/bin/env python3
"""
fixture_builder.py — Build an offline fixture store (and its mock third-party web) from spec.json.

Fixtures are the swarm's test bench: each is a fictional store with deliberate
flaws and known right answers (expected.json). The spec is compact; this tool
expands it into the static mirror geo_crawler.py reads with --from-dir, and
into web/<domain>/... pages the mock fetcher serves for outlet research.

Layout produced under the fixture directory:
    store/index.html, robots.txt, sitemap.xml, sitemap_products_1.xml, sitemap_pages_1.xml,
          products.json, products/<handle>.html, collections/<handle>.html,
          pages/<x>.html, policies/<x>.html, blogs/..., any extra_files
    web/<domain>/<path>.html, web/<domain>/contact.html

Spec keys: host, brand, platform, home{title,meta,h1,html}, robots_txt, extra_files{path:text},
footer_links[[path,label]], products[...], collections[...], pages[...], web_pages[...].
See assets/fixtures/README.md.

Usage:
    python3 fixture_builder.py ../assets/fixtures/food
    python3 fixture_builder.py --all

Exit codes: 0 built, 2 bad spec.
"""

from __future__ import annotations

import argparse
import html
import json
import shutil
import sys
import urllib.parse
from pathlib import Path

FIXTURES = Path(__file__).resolve().parent.parent / "assets" / "fixtures"
SHOPIFY_HEAD = ('<script src="https://cdn.shopify.com/s/files/1/theme.js"></script>'
                '<script>window.Shopify={theme:{}};</script>')


def esc(s: str) -> str:
    return html.escape(str(s), quote=True)


def head(spec: dict, title: str, path: str, meta: str = "", extra: str = "", og_image: str = "") -> str:
    origin = f"https://{spec['host']}"
    platform = SHOPIFY_HEAD if spec.get("platform", "shopify") == "shopify" else ""
    m = f'<meta name="description" content="{esc(meta)}">' if meta else ""
    og = f'<meta property="og:image" content="{esc(og_image)}">' if og_image else ""
    return (f'<!doctype html><html lang="{spec.get("lang", "en")}"><head><meta charset="utf-8"><title>{esc(title)}</title>{m}'
            f'<link rel="canonical" href="{origin}{path}"><meta name="viewport" content="width=device-width, initial-scale=1">'
            f'<meta property="og:site_name" content="{esc(spec["brand"])}"><meta property="og:title" content="{esc(title)}">{og}'
            f'{platform}{extra}</head>')


def footer(spec: dict) -> str:
    links = " ".join(f'<a href="{esc(p)}">{esc(label)}</a>' for p, label in spec.get("footer_links", []))
    return f"<footer>{links}</footer>"


def jsonld(obj: dict) -> str:
    return f'<script type="application/ld+json">{json.dumps(obj)}</script>'


def product_page(spec: dict, p: dict) -> str:
    origin = f"https://{spec['host']}"
    pg = p.get("page", {})
    vi = pg.get("default_variant", 0)
    v = p["variants"][vi]
    img = (p.get("images") or [{}])[0].get("src", "")
    node = {"@context": "https://schema.org", "@type": "Product", "name": p["title"],
            "description": pg.get("schema_description", p.get("summary", "")),
            "sku": v.get("sku", ""), "image": img,
            "brand": {"@type": "Brand", "name": p.get("vendor", spec["brand"])},
            "offers": {"@type": "Offer", "price": v["price"], "priceCurrency": spec.get("currency", "USD"),
                       "availability": "https://schema.org/InStock" if v.get("available", True)
                       else "https://schema.org/OutOfStock", "url": f"{origin}/products/{p['handle']}"}}
    if v.get("barcode"):
        node["gtin13"] = v["barcode"]
    for k in pg.get("drop_schema", []):
        node.pop(k, None)
    schema = "" if pg.get("no_schema") else jsonld(node)
    imgs = "".join(f'<img src="{esc(i["src"])}"' + (f' alt="{esc(i["alt"])}"' if i.get("alt") else "") + ">"
                   for i in p.get("images", []))
    opts = "".join(f'<option{" selected" if i == vi else ""}>{esc(x.get("title", "Default"))} — '
                   f'${esc(x["price"])}</option>' for i, x in enumerate(p["variants"]))
    body = (f"<body><h1>{esc(p['title'])}</h1><p class=price>${esc(v['price'])}</p>"
            f"<select name=variant>{opts}</select>{p.get('body_html', '')}{pg.get('extra_html', '')}{imgs}"
            f"{footer(spec)}</body></html>")
    return head(spec, pg.get("title", f"{p['title']} | {spec['brand']}"), f"/products/{p['handle']}",
                pg.get("meta", ""), schema, img) + body


def simple_page(spec: dict, path: str, title: str, body_html: str, meta: str = "", h1: str = "",
                ld: dict | None = None) -> str:
    return (head(spec, title, path, meta, jsonld(ld) if ld else "")
            + f"<body><h1>{esc(h1 or title.split(' | ')[0])}</h1>{body_html}{footer(spec)}</body></html>")


def write(root: Path, rel: str, text: str) -> None:
    f = root / rel
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(text, encoding="utf-8")


def build(fdir: Path) -> dict:
    fdir = fdir.resolve()
    spec = json.loads((fdir / "spec.json").read_text(encoding="utf-8"))
    origin = f"https://{spec['host']}"
    store = fdir / "store"
    if store.exists():
        shutil.rmtree(store)
    store.mkdir(parents=True)
    h = spec.get("home", {})
    links = "".join(f'<a href="/products/{p["handle"]}">{esc(p["title"])}</a> ' for p in spec["products"]
                    if p.get("linked_from_home", True))
    links += "".join(f'<a href="/collections/{c["handle"]}">{esc(c["title"])}</a> ' for c in spec.get("collections", []))
    org = {"@context": "https://schema.org", "@type": "Organization", "name": spec["brand"], "url": origin}
    org.update(spec.get("org_schema_extra", {}))
    write(store, "index.html", head(spec, h.get("title", spec["brand"]), "/", h.get("meta", ""), jsonld(org))
          + f"<body><h1>{esc(h.get('h1', spec['brand']))}</h1>{h.get('html', '')}<nav>{links}</nav>"
            f"{footer(spec)}</body></html>")
    write(store, "robots.txt", spec.get("robots_txt", "User-agent: *\nDisallow: /cart\nDisallow: /checkout\n\n"
                                                      f"Sitemap: {origin}/sitemap.xml\n"))
    for rel, text in spec.get("extra_files", {}).items():
        write(store, rel, text)

    catalog = []
    for p in spec["products"]:
        write(store, f"products/{p['handle']}.html", product_page(spec, p))
        catalog.append({"handle": p["handle"], "title": p["title"], "product_type": p.get("product_type", ""),
                        "vendor": p.get("vendor", spec["brand"]), "tags": p.get("tags", []),
                        "body_html": p.get("body_html", ""), "variants": p["variants"], "images": p.get("images", [])})
    write(store, "products.json", json.dumps({"products": catalog}, indent=1))
    for c in spec.get("collections", []):
        items = "".join(f'<li><a href="/products/{x}">{esc(x)}</a></li>' for x in c.get("products", []))
        write(store, f"collections/{c['handle']}.html",
              simple_page(spec, f"/collections/{c['handle']}", c.get("page_title", f"{c['title']} | {spec['brand']}"),
                          c.get("body_html", "") + f"<ul>{items}</ul>", c.get("meta", ""), c["title"]))
    page_urls = []
    for pg in spec.get("pages", []):
        rel = pg["path"].strip("/")
        write(store, rel + ".html", simple_page(spec, pg["path"], pg["title"], pg.get("body_html", ""),
                                                pg.get("meta", ""), pg.get("h1", ""), pg.get("jsonld")))
        if pg.get("in_sitemap", True):
            page_urls.append(origin + pg["path"])
    page_urls += [f"{origin}/collections/{c['handle']}" for c in spec.get("collections", [])]
    prod_urls = [f"{origin}/products/{p['handle']}" for p in spec["products"] if p.get("in_sitemap", True)]
    if spec.get("sitemap", True):
        write(store, "sitemap.xml", '<?xml version="1.0"?><sitemapindex>'
              f"<sitemap><loc>{origin}/sitemap_products_1.xml</loc></sitemap>"
              f"<sitemap><loc>{origin}/sitemap_pages_1.xml</loc></sitemap></sitemapindex>")
        write(store, "sitemap_products_1.xml", '<?xml version="1.0"?><urlset>'
              + "".join(f"<url><loc>{u}</loc></url>" for u in prod_urls) + "</urlset>")
        write(store, "sitemap_pages_1.xml", '<?xml version="1.0"?><urlset>'
              + "".join(f"<url><loc>{u}</loc></url>" for u in page_urls) + "</urlset>")

    web = fdir / "web"
    if web.exists():
        shutil.rmtree(web)
    for w in spec.get("web_pages", []):
        u = urllib.parse.urlparse(w["url"] if "://" in w["url"] else "https://" + w["url"])
        dom = u.netloc.removeprefix("www.")
        meta = f'<meta name="author" content="{esc(w["author"])}">' if w.get("author") else ""
        ld = {"@context": "https://schema.org", "@type": w.get("schema_type", "Article"), "headline": w["title"],
              "datePublished": w.get("date", "")}
        if w.get("author"):
            ld["author"] = {"@type": "Person", "name": w["author"]}
        byline = (f'<p class="byline">By {esc(w["author"])} · {esc(w.get("date", ""))}</p>' if w.get("author")
                  else f'<p class="byline">{esc(w.get("date", ""))}</p>')
        write(web, f"{dom}{u.path.rstrip('/') or '/index'}.html",
              f'<!doctype html><html lang="en"><head><title>{esc(w["title"])}</title>{meta}{jsonld(ld)}</head>'
              f'<body><h1>{esc(w["title"])}</h1>{byline}{w.get("body_html", "")}</body></html>')
        if w.get("contact") is not None and not (web / dom / "contact.html").exists():
            c = w["contact"]
            write(web, f"{dom}/contact.html",
                  f'<!doctype html><html><head><title>Contact {esc(dom)}</title></head><body><h1>Contact</h1>'
                  f'{c.get("html", "")}' + (f'<p>Editorial: <a href="mailto:{esc(c["email"])}">{esc(c["email"])}</a></p>'
                                            if c.get("email") else "") + "</body></html>")
        if w.get("robots_txt") is not None:
            write(web, f"{dom}/robots.txt", w["robots_txt"])
    return {"fixture": fdir.name, "products": len(spec["products"]), "pages": len(spec.get("pages", [])),
            "web_pages": len(spec.get("web_pages", []))}


def main() -> int:
    ap = argparse.ArgumentParser(description="Build fixture store mirrors from spec.json.")
    ap.add_argument("fixture", nargs="?", help="Fixture directory containing spec.json")
    ap.add_argument("--all", action="store_true", help="Build every fixture under assets/fixtures/")
    args = ap.parse_args()
    dirs = sorted(d for d in FIXTURES.iterdir() if (d / "spec.json").exists()) if args.all else \
        [Path(args.fixture)] if args.fixture else []
    if not dirs:
        ap.error("give a fixture dir or --all")
    try:
        for d in dirs:
            print(json.dumps(build(d)))
    except (OSError, json.JSONDecodeError, KeyError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
