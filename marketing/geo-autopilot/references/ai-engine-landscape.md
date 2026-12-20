# AI Engine Landscape for Shopping Prompts

What each engine needs from a store. Use this to read audit results and to brief whoever executes the plan.

> Status: compiled December 2026 from engines' public documentation and observed behaviour. Crawler tokens and merchant programs change; the cs-geo-strategist agent re-checks each engine's current docs during research and records anything that changed in `research.json`. Where this file and an engine's live documentation disagree, the documentation wins.

---

## Crawler tokens the audit checks

| Token | Operator | Purpose | Blocking it means |
|---|---|---|---|
| `OAI-SearchBot` | OpenAI | Index for ChatGPT search | Not shown/cited in ChatGPT search answers |
| `ChatGPT-User` | OpenAI | Live fetch when a user's chat visits a page | Pages cannot be read on demand |
| `GPTBot` | OpenAI | Model training | Training exclusion only |
| `PerplexityBot` | Perplexity | Index for Perplexity answers | Not surfaced in Perplexity |
| `Perplexity-User` | Perplexity | Live fetch on user request | Pages cannot be read on demand |
| `Claude-SearchBot` | Anthropic | Index for Claude web search | Not surfaced in Claude search |
| `Claude-User` | Anthropic | Live fetch on user request | Pages cannot be read on demand |
| `ClaudeBot` | Anthropic | Model training | Training exclusion only |
| `Googlebot` | Google | Search index, also used for AI Overviews / AI Mode | Out of Google Search and its AI features |
| `Google-Extended` | Google | Gemini model training/grounding controls; does **not** control AI Overviews | Training/grounding exclusion only |
| `Bingbot` | Microsoft | Bing index, used by Copilot | Out of Bing and Copilot answers |
| `Applebot-Extended` | Apple | Apple model training | Training exclusion only |
| `CCBot` | Common Crawl | Open web corpus used by many model builders | Training exclusion only |
| `meta-externalagent` | Meta | Meta AI training/retrieval | Meta AI exclusion |

`geo_auditor.py` treats the search/retrieval set as critical (AC-01) and the training set as an explicit-decision check (AC-02, low severity).

---

## Where product facts come from, by engine

| Engine | Text retrieval | Product grounding | Store-controlled levers |
|---|---|---|---|
| ChatGPT (search & shopping) | OAI-SearchBot index + partner search | Structured data on pages; merchant product feeds via OpenAI's merchant program | Allow OAI-SearchBot; complete Product/Offer schema; submit feed; reviews visible |
| Google AI Overviews / AI Mode | Google Search index | Shopping Graph (Merchant Center feeds + on-page structured data) | Merchant Center feed quality; Product schema; return/shipping policies in Merchant Center |
| Microsoft Copilot | Bing index | Microsoft Merchant Center | Bingbot access; Microsoft Merchant Center feed; IndexNow for fast re-crawl |
| Perplexity | Own index + live fetch | Merchant program and on-page data | Allow PerplexityBot; merchant program; strong third-party coverage (heavy citation of reviews and Reddit) |
| Gemini app | Google index | Shopping Graph | As Google; `Google-Extended` is a separate training decision |
| Claude | Claude-SearchBot index + live fetch | On-page structured data | Allow Claude-SearchBot / Claude-User; extractable specs and policies |

---

## Observed citation patterns (shopping prompts)

These are tendencies, not rules — the visibility tracker's `top_cited_domains` for **your** category is the authority.

- **Listicles and tested roundups** from publishers dominate "best X" prompts across engines.
- **Reddit and forums** are heavily cited by Perplexity and Google AI features for "is X worth it", "X vs Y", "alternatives to X".
- **YouTube** reviews appear for products where demonstration matters (gear, beauty, electronics).
- **Brand product pages** are cited most for specific product, policy and spec questions — which is why answer-first product copy and policies matter.
- **Marketplaces** (Amazon, Etsy, specialist retailers) often stand in for brands with thin own-site content.

---

## Re-crawl accelerators after deploys

| Engine | Action |
|---|---|
| Google | Submit sitemap + URL Inspection "Request indexing" for changed templates |
| Bing / Copilot | IndexNow ping or Bing Webmaster Tools URL submission |
| Others | Keep sitemap `lastmod` accurate; ensure robots.txt allows the bots above |
