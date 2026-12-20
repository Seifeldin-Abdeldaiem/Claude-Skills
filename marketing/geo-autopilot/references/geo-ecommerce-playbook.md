# GEO Playbook for E-commerce

How AI answer engines decide which stores to name, and the levers a store controls. This is the reasoning behind every audit check and plan action in `geo-autopilot`.

> Landscape note (December 2026): engine behaviour changes monthly. The principles below are stable; crawler names, feed programs and product surfaces should be re-checked against each engine's own documentation each quarter (see `ai-engine-landscape.md`).

---

## 1. How a shopping answer gets assembled

A prompt like *"best linen sheets for hot sleepers under $250"* is answered in four steps:

1. **Retrieval.** The engine runs one or more searches (its own index, a partner index, or a live fetch) and pulls candidate pages: listicles, reviews, community threads, brand pages, marketplace listings.
2. **Product grounding.** For shopping prompts most engines also query a product graph fed by merchant feeds and structured data (price, availability, ratings, identifiers).
3. **Synthesis.** The model writes an answer from the retrieved text, favouring passages that state facts plainly, compare options, and agree with other sources.
4. **Citation.** A subset of sources is linked. Brands named in several independent sources, with consistent facts, are named more often and earlier.

Implication: a store wins by being **reachable** (step 1), **machine-readable** (step 2), **quotable** (step 3) and **corroborated by others** (step 4). The eight audit pillars map onto these steps.

| Step | Pillars | What fails most often in e-commerce |
|---|---|---|
| Retrieval | access, technical | robots.txt blocking OAI-SearchBot / PerplexityBot; JS-only product content; dead sitemap URLs |
| Grounding | structured, offsite (feeds) | incomplete Offer, no GTIN/MPN, no feed in Merchant Center / Microsoft / ChatGPT / Perplexity programs |
| Synthesis | content, trust | 20-word product descriptions; no specs table; no comparison or buying-guide content; policies hidden |
| Citation | entity, offsite | brand absent from the listicles and threads the engines cite; no consistent entity (sameAs, About facts) |

---

## 2. Levers, in the order they usually pay back

### 2.1 Access (days, near-zero cost, gating)
- Allow search/retrieval agents: `OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `Perplexity-User`, `Claude-SearchBot`, `Claude-User`, plus `Googlebot` and `Bingbot`. Blocking these removes the store from live answers regardless of anything else.
- Training crawlers (`GPTBot`, `ClaudeBot`, `Google-Extended`, `Applebot-Extended`, `CCBot`) are a **business decision**, not a GEO defect. Blocking them does not remove you from live AI search; it may reduce how well base models know the brand over time. The approval packet surfaces this decision explicitly.
- Product title, price, description and specs must be in server-rendered HTML.
- `llms.txt` is cheap and harmless; evidence that engines use it is limited, so it is scheduled as low priority, never sold as a ranking factor.

### 2.2 Structured data and feeds (1-2 weeks)
- `Product` + `Offer` with `price`, `priceCurrency`, `availability`, `itemCondition`; `brand`; `gtin*` or `mpn`.
- `aggregateRating` / `review` **only** from live review data that is visible on the page. Marking up ratings you do not display risks manual actions and is deceptive.
- `MerchantReturnPolicy` and `OfferShippingDetails` (organization-level is fine).
- One `Organization`/`OnlineStore` node with a stable `@id`, `logo` and `sameAs`, referenced from `Product.brand` / `Offer.seller`.
- Merchant feeds: Google Merchant Center feeds Google's Shopping Graph (AI Overviews / AI Mode shopping units); Microsoft Merchant Center feeds Bing/Copilot shopping; ChatGPT and Perplexity run merchant programs. Feed quality (identifiers, accurate availability) is the single biggest lever for product-card inclusion.

### 2.3 Content that gets quoted (ongoing, 4 assets/month)
- **Product pages:** 150-300 words, answer-first: verdict sentence → who it is for (and not for) → materials/specs table → sizing → care/lifespan → comparison with the obvious alternative.
- **Buying guides** ("best X for Y", "how to choose X"): verdict box first, criteria with thresholds, comparison table, honest "who should not buy", FAQ, methodology, last-updated date.
- **Comparisons** (brand vs competitor, competitor alternatives): engines reward balance. State where the competitor is the better choice. Source and date every competitor fact.
- **FAQ hub:** each answer's first sentence is the answer. FAQPage markup only for visible Q&A (Google no longer shows FAQ rich results for most sites, but the markup still aids machine reading).
- Original data (return reasons, customer survey, material tests) is the most citable thing a store can publish — and the best PR hook.

### 2.4 Entity and trust (2-4 weeks)
- About page with verifiable facts: founding year, founders, location, what is made where, certifications.
- Policies as plain HTML linked from the footer.
- Reviews rendered server-side; a post-purchase review request flow to keep velocity up.
- Third-party review profiles (Trustpilot, Google, Reviews.io…) claimed and linked in `sameAs`.

### 2.5 Off-site corroboration (ongoing, the slowest and strongest lever)
- Find the pages engines cite for your prompts (the visibility tracker's `top_cited_domains`). These are the PR targets.
- Pitch editors something useful: data, product for independent testing, an expert quote. Never pay for editorial inclusion without disclosure.
- Community: disclosed, genuinely helpful brand answers in threads that already rank and get cited. No astroturfing — it violates platform rules and FTC/ASA guidance, and is easily detected.

---

## 3. Anti-patterns the pipeline refuses

| Anti-pattern | Why it is refused | What the gate does |
|---|---|---|
| Invented ratings / reviews in schema | Deceptive; FTC Reviews Rule (16 CFR 465); search spam policies | `plan_gate.py` blocks any generated JSON-LD containing review/rating keys |
| Publishing unconfirmed facts | Wrong facts propagate into AI answers and are hard to retract | NEEDS-INPUT files are held back (`.HOLD`) at approval |
| AI-crawler-only pages / cloaking | Spam policy violation; engines compare with what users see | Not generated |
| Undisclosed paid placement in "best of" lists | Endorsement guides; erodes the source the engine trusts | PR kit forbids it in the outreach rules |
| Promising a #1 position | Answers vary by engine, user, location, day | Approval packet states measured outcomes, not guarantees |

---

## 4. Choosing the objective

| Objective | Prompt weighting | Pillar emphasis | Use when |
|---|---|---|---|
| `revenue` | best-for, comparisons, price, product verdicts | structured, access, trust, feeds | Established catalogue; want sales from AI answers now |
| `awareness` | discovery, problem, how-to-choose | content, offsite, entity | New brand or new category |
| `category` | comparisons, alternatives, top brands | content, offsite, entity | Challenger taking share from a named leader |
| `trust` | legitimacy, returns, reviews | entity, trust, structured | Brand questioned in answers ("is X legit") |
