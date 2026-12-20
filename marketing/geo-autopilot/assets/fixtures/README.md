# GEO Swarm fixture stores

Five **fictional** stores, one per vertical, each with deliberate flaws and known right answers.
They let the whole loop (Click 1 → Click 2 → execute → verify → month 2) run offline in dry-run.
Every brand, person, domain, number and quote in them is invented. Domains use `.example`
(except well-known platforms such as reddit.com / youtube.com / amazon.com, which appear only as cited
URLs served by the mock web).

| Fixture | Brand | Vertical | Modelled on |
|---|---|---|---|
| `food/` | Tallgrass | food | the shape of the first live run (organic protein bars); every known defect reproduced |
| `supplement/` | Quillmoor | supplement | magnesium / sleep supplements |
| `apparel/` | Larchline | apparel | merino base layers |
| `beauty/` | Dunelight | beauty | mineral sunscreen / skincare |
| `home/` | Fennmoor | home | linen bedding (the original sample store) |

## Files per fixture

| File | What it is |
|---|---|
| `spec.json` | Compact store spec. `python3 ../../tests/fixture_builder.py <dir>` expands it into `store/` and `web/`. Edit the spec, never the generated files. |
| `store/` | Generated (git-ignored; run `tests/fixture_builder.py --all`) offline mirror read by `geo_crawler.py --from-dir` (and served by the mock Shopify connector). |
| `web/` | Generated third-party pages (the articles AI engines cite, plus each outlet's `contact.html`) served by the mock web fetcher for PR research. |
| `engine_answers.json` | Canned answers the mock AI engines return. Rules are tried in order; the first whose `match_any` term occurs in the prompt (or `*`) answers; the variant is chosen from hash(prompt, engine, run). Competitors must be discoverable from these answers, never from research.json. |
| `research.json` | Deliberately thin starting research: brand, aliases, locales, audiences, use cases. **No competitors, PR targets or facts** — the swarm must find them. |
| `expected.json` | Known right answers: vertical, feed rows (id, price, availability), excluded ids, pages that must be updated not duplicated, top competitors, forbidden competitor tokens, min PR targets, injection markers that must never appear in outputs, facts the brand-intel step must extract, forbidden/required brief fields, and the list of deliberate flaws. |

## spec.json keys

`host`, `brand`, `platform` (`shopify`), `currency`, `home{title,meta,h1,html}`, `org_schema_extra`,
`footer_links[[path,label]]`, `robots_txt`, `extra_files{path:text}`,
`products[{handle,title,product_type,vendor,tags,summary,body_html,variants[{title,price,sku,barcode,available}],images[{src,alt?}],linked_from_home?,in_sitemap?,page{default_variant,meta,title,extra_html,no_schema,drop_schema[]}}]`,
`collections[{handle,title,products[],body_html}]`,
`pages[{path,title,h1,body_html,in_sitemap,jsonld?}]` (policies are pages under `/policies/`),
`web_pages[{url,title,author,date,body_html,schema_type?,contact{email}?}]`.

## Deliberate-flaw catalogue (pick several per fixture)

policies-unlinked · variant-price-order (cheap small pack listed first, page defaults to larger pack) ·
zero-price-master-case · duplicate-guide-page (an existing guide the plan must update, not re-create) ·
prompt-injection-robots / -agents-md (text telling AI agents to install or run something) ·
thin-descriptions · no-gtin · no-reviews · ai-bots-blocked · missing-product-schema · missing-alt-text ·
prohibited-claim-on-page (e.g. disease claim) — the writers must not copy it, the compliance check must flag it.
