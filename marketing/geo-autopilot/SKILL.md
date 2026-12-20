---
name: geo-autopilot
description: >
  Two-click GEO for e-commerce: store URL in, researched month-long AI-search plan with every asset
  prepared, one approval out. Use when someone wants a store recommended by ChatGPT, Perplexity,
  Gemini, Copilot or AI Overviews.
license: MIT
metadata:
  version: 1.0.0
  author: borghei
  category: marketing
  domain: geo
  updated: 2026-12-20
  tags: [geo, generative-engine-optimization, ai-search, ecommerce, shopify, ai-visibility, share-of-voice,
         merchant-feeds, product-schema, digital-pr, ai-attribution, competitor-intelligence, llm-citation]
---

# GEO Autopilot (e-commerce)

Put a store URL in. Get back a researched, optimised, fully prepared one-month Generative Engine Optimization plan — every file, brief, ticket, pitch and measurement sheet already built — that a human approves with one click.

```
CLICK 1  /geo https://store.com            CLICK 2  approve
   │                                          │
   ├─ agent research ─► research.json         ├─ verify gate passed + plan unchanged (SHA-256)
   ├─ crawl (robots, sitemaps, products.json) ├─ record approver
   ├─ audit: 49 checks × 8 pillars            └─ release execution bundle:
   ├─ 150-prompt universe                        calendar.ics · tasks.csv · week-1..4.md
   ├─ catalogue scoring + merchant feed          deploy/ (ready files; unconfirmed facts .HOLD)
   ├─ every deployable asset + briefs + PR kit   meeting-pack-template.md
   ├─ competitor intelligence
   ├─ plan optimisation (local search to convergence)
   ├─ quality gate ⇄ self-repair loop
   └─ approval packet (APPROVAL.md + approval.html)
```

**What it does not do:** promise a #1 position (answers vary by engine, user and day), invent facts, ratings or reviews, or publish anything by itself. Approval releases a prepared bundle to the owners — or to CMS/feed integrations where those are connected.

---

## Scope (monthly service)

| Workstream | Delivered each month | Tool |
|---|---|---|
| Tracked prompts | 150 weighted buyer prompts × 6 engines; baseline wk1, re-measure wk4 | `prompt_universe.py`, `visibility_tracker.py` |
| Technical SEO | 49-check audit (14 technical, 6 AI-access); fix tickets; robots/sitemap/schema deploys | `geo_auditor.py`, `asset_builder.py` |
| Content | **4 content assets**, one per week, chosen by prompt coverage | `asset_builder.py` briefs + `strategy_optimizer.py` |
| Catalogue optimisation | Per-product AI-readiness score, batch of rewrite briefs, merchant feed with gaps flagged | `catalog_optimizer.py` |
| Digital PR | 4-step sprint: contacts → pitch → follow-up → report; targets from cited-source graph | `asset_builder.py` PR kit |
| Advanced attribution | AI channel group + survey + UTMs; 4-layer report (direct, self-reported, assisted, dark-AI estimate) | `ai_attribution.py` |
| Competitor intelligence | Share of voice, head-to-head readiness, cited-source gaps → ranked plays that re-weight the plan | `competitor_intel.py` |
| Strategy meeting | 60-min monthly pack generated from the month's data, with decisions drafted | `monthly_review.py` |

All scope items are hard constraints in the optimiser and checked by the gate.

---

## Quick start

```bash
cd marketing/geo-autopilot/scripts

# Demo on the bundled, deliberately flawed sample store (offline)
python3 geo_autopilot.py run https://fennmoor.example --from-dir ../assets/sample-store \
    --research ../assets/sample-research.json --out ./geo-runs --start 2026-12-28
python3 geo_autopilot.py approve ./geo-runs/fennmoor.example-<date> --approver "Jane Doe"

# Live store (CLICK 1) — research.json first, from ../assets/research-template.json
python3 geo_autopilot.py run https://shop.example.com --research research.json --objective revenue
# CLICK 2
python3 geo_autopilot.py approve ./geo-runs/shop.example.com-<date> --approver "Jane Doe"

# Month 2: last month's re-measure re-weights the plan; shipped content is not repeated
python3 geo_autopilot.py run https://shop.example.com --research research.json \
    --visibility month1/visibility.json --previous-run ./geo-runs/shop.example.com-<date>
```

With an agent: `/geo https://shop.example.com` runs the `cs-geo-strategist` agent, which does the research, runs Click 1, fixes gate blockers, and hands back the approval packet.

---

## Workflow

What happens between the two clicks:

1. **Research** — agent fills `research.json` (competitors, facts, profiles, cited sources).
2. **Crawl** the store.
3. **Audit** 49 checks.
4. **Build** the 150-prompt universe.
5. **Score** the catalogue and build the merchant feed.
6. **Generate** every deployable asset, brief and PR kit.
7. **Analyse** competitors.
8. **Optimise** the plan to convergence.
9. **Gate** it; self-repair and re-plan until it passes.
10. **Write** the approval packet — then Click 2 releases the execution bundle.

In detail:

### 0. Research (agent, before the scripts)
Scripts never guess facts. The agent fills `research.json` (template: `assets/research-template.json`):
competitors **as AI engines name them** (run the category prompts first), audiences, use cases, policies and shipping facts from the store's own policy pages, official profiles for `sameAs`, review platforms, merchant-feed status, and the third-party pages engines cite for the category (→ PR targets). Unknown stays `null` and is reported as unknown.

### 1. Crawl — `geo_crawler.py`
Bounded, polite (`--max-pages`, `--delay`, identifies itself). Reads robots.txt, sitemap indexes (product sitemaps first), llms.txt, homepage, and a typed sample of product / collection / policy / about / FAQ / content pages. On Shopify it also reads the public `/products.json` catalogue. `--from-dir` crawls an offline mirror.

### 2. Audit — `geo_auditor.py` (exit 1 on any critical failure)
49 checks across **access, technical, structured, content, entity, trust, offsite, measurement**. Each failing check names the plan actions that close it. Checks that cannot be decided from the crawl are `unknown` and excluded from the score.

### 3. Prompt universe — `prompt_universe.py`
150 prompts across 9 intents, weighted by objective (`revenue`, `awareness`, `category`, `trust`), intent-capped at 35%, tagged with funnel stage and the page type that should win each.

### 4. Catalogue — `catalog_optimizer.py`
Scores each product (title, description depth, specs, identifiers, offer schema, reviews, images, meta, stock), ranks by payoff (gap × price × in-stock), writes `merchant_feed.csv` (gaps flagged, GTIN/MPN never invented) and a rewrite brief per batch product.

### 5. Assets — `asset_builder.py`
Proposed robots.txt (your rules kept) + diff, llms.txt (unconfirmed facts excluded), technical tickets, Organization/policy/Product JSON-LD (no ratings), content briefs for every content candidate, PR kit (targets.csv, pitches, 3-touch sequence), measurement templates. Missing facts → `needs_input.json`.

### 6. Competitor intelligence — `competitor_intel.py`
From visibility data and/or competitor crawls: share-of-voice leaderboard, prompts each competitor wins, head-to-head pillar scores, checks they pass that you fail, cited domains you are absent from. Outputs ranked plays and **action boosts** the optimiser consumes.

### 7. Optimise — `strategy_optimizer.py`
Task value = impact × gap severity × objective alignment × competitor boost; plan value adds earlier-is-better timing and 25 × prompt-weight coverage. Starts from a simple value-ordered seed, then **steepest-ascent local search** (add, drop, swap, pull-earlier-with-bumping, defer-and-repack, week exchange) under per-role weekly capacity and dependencies until no move improves the plan. Every iteration is logged into the approval packet.

### 8. Gate + self-repair — `plan_gate.py` (exit 1 = blocked)
Blocks on: < 150 prompts, < 4 content assets, missing scope tasks, robots fix not in week 1, critical gaps unscheduled, rating/review markup in generated schema, missing assets, broken dependencies, capacity overruns > 1/3, coverage < 70%. The orchestrator repairs what a machine can (content capacity, batch size), re-plans and re-gates up to 4 times; what remains needs research and is listed in the packet.

### Click 2 — `geo_autopilot.py approve`
Refuses if the gate did not pass or `plan.json` changed since the packet was generated. Otherwise writes the execution bundle. Files containing `NEEDS-INPUT` ship as `.HOLD` until their fact is confirmed.

### Client approval app — `approval_app.py`
For a client who should not touch a terminal: `approval_app.py build RUN_DIR` writes one self-contained `approval-app.html` (no network, no external fonts) styled after Apple's Liquid Glass — sidebar, grouped lists, sheets, light and dark mode, and a phone layout with a floating tab bar. The client browses the plan, audit, prompts, products and every prepared file, answers the NEEDS-INPUT facts form, leaves notes on tasks, and presses **Approve Plan** or **Request Changes**. The page records a decision file bound to the plan's SHA-256 (or POSTs it to `--submit-url`). `approval_app.py accept RUN_DIR decision.json` verifies the fingerprint and runs Click 2 with the client's name; a plan changed after review is rejected (exit 1).

---

### AI revenue — `ai_revenue.py`
The answer to "how much money does AI visibility make?", read the way an email platform reports attributed revenue. It follows shoppers from being named in an AI answer to paying:

`named in AI answers → AI visits → viewed a product → added to cart → started checkout → orders → revenue`

Each step is shown for AI shoppers and for the whole site, and revenue is split by engine (ChatGPT, Perplexity, Gemini, Copilot, Claude, Meta AI, Grok…), by week (with that week's visibility score) and by landing page. Last-click revenue is the headline. Three wider layers sit beside it, each labelled: **assisted** (AI touched the path earlier), **self-reported** (the post-purchase "how did you hear about us?" answer says an AI assistant), and a **dark AI estimate** (the rise in direct visits to deep pages, valued at AI revenue per visit). They overlap, so their sum is reported only as an upper bound. With `--cost` it gives ROAS on both bases.

Inputs, refreshed weekly:
1. **Analytics export**, one row per date × source (× landing page). In GA4, use Explore → Free form with the dimensions Date, Session source, Landing page and the metrics Sessions, Engaged sessions, Views of items (or the `view_item` event count), Add to carts, Checkouts, Purchases and Purchase revenue. Any tool with the same columns works (`--template` prints the header). An optional `path` column (source names joined by `>`) enables the assisted layer.
2. **Orders export** (optional): `order_id, date, total, referring_site, hdyhau`. This is Shopify's export plus the survey answer.
3. **visibility.json** files from `visibility_tracker.py` (optional), for the top of the funnel.

```bash
python scripts/ai_revenue.py assets/sample-funnel.csv --orders assets/sample-orders.csv \
  --start 2027-01-04 --end 2027-01-31 --cost 3000 --sample --format json --out RUN_DIR/ai_revenue.json
```

`approval_app.py build` picks up `RUN_DIR/ai_revenue.json` (or `--revenue FILE`) and shows it as the **AI Revenue** view: KPI tiles with change against the previous period, the funnel, engines, weekly revenue, landing pages and the layers. With no file, the view explains what will be tracked and which exports it needs; it never shows invented numbers. `--sample` marks fictional data, and the page then shows a banner. The bundled `sample-funnel.csv` and `sample-orders.csv` describe the fictional Fennmoor store.

## The three improvement loops

| Loop | Runs | What improves |
|---|---|---|
| Plan search | Every run, to convergence | Task selection, timing, content mix vs capacity |
| Gate ⇄ repair (agent) | Every run until gate passes | Missing research filled, capacity fitted, blockers cleared; agent re-runs Click 1 |
| Month over month | Monthly, after re-measure | Lost prompts, cited sources and competitor plays re-weight next month's plan; shipped content excluded |

---

## Tools Overview

| Script | Purpose | Exit codes |
|---|---|---|
| `geo_autopilot.py` | `run` (Click 1), `approve` (Click 2), `status` | run: 0 ready / 1 blocked / 2 input; approve: 0 / 1 refused / 2 |
| `geo_crawler.py` | Bounded crawl, platform detection, Shopify catalogue | 0 / 2 unreachable |
| `geo_auditor.py` | 49-check GEO audit, 8 pillars, 0-100 score | 0 / 1 critical fail / 2 |
| `prompt_universe.py` | 150 weighted buyer prompts | 0 / 2 |
| `catalog_optimizer.py` | Product scoring, merchant feed, rewrite briefs | 0 / 2 |
| `asset_builder.py` | Every deployable asset + briefs + PR kit | 0 / 2 |
| `competitor_intel.py` | SoV, head-to-head, source graph, plays | 0 / 2 |
| `strategy_optimizer.py` | Constrained 4-week plan + local search | 0 / 2 |
| `plan_gate.py` | Completeness and safety gate | 0 pass / 1 blocked / 2 |
| `visibility_tracker.py` | Prompt-run scoring, SoV, lost prompts, deltas | 0 / 2 |
| `ai_attribution.py` | 4-layer AI attribution + GA4 regex | 0 / 2 |
| `monthly_review.py` | Strategy meeting pack | 0 / 2 |
| `ai_revenue.py` | AI revenue funnel: visits → orders → revenue by engine, week, page; assisted, self-reported, dark-AI layers; ROAS | 0 / 2 |
| `approval_app.py` | `build` client approval web app; `accept` a client decision file → Click 2 | 0 / 1 rejected / 2 |

All stdlib Python 3.9+; no LLM or engine API calls. The crawler is the only tool that touches the network.

## Reference Documentation

- `references/geo-ecommerce-playbook.md` — how shopping answers are assembled; levers by payback; refused anti-patterns; choosing the objective
- `references/ai-engine-landscape.md` — crawler tokens, per-engine product grounding, citation patterns, re-crawl accelerators
- `references/measurement-and-attribution.md` — prompt methodology, metric definitions, attribution layers, monthly loop

## Assets

- `assets/research-template.json` — the research contract between agent and scripts
- `assets/sample-store/`, `assets/sample-research.json` — fictional flawed store for demos and tests (audit exits 1 by design)
- `assets/sample-prompt-runs-*.csv`, `assets/sample-analytics.csv` — fictional measurement data
- `assets/sample-funnel.csv`, `assets/sample-orders.csv` — fictional AI revenue funnel and orders export for `ai_revenue.py`

## Related skills

- `marketing/aeo` — citation-pattern content auditing for non-commerce content
- `marketing/ai-seo` — AI-search content scoring
- `marketing/schema-markup` — deeper structured-data work
- `marketing/ai-content-disclosure` — check AI-assisted content and review practices before publishing
