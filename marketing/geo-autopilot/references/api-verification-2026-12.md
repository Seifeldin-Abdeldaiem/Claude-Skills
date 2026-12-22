# API verification — December 2026

Checked on 2026-12-20 against the providers' current public documentation. Every request shape in `scripts/connectors/` and `scripts/ai_feeds.py` marked LIVE-VERIFY was compared with the docs.

**How this was checked.** This session could not fetch provider pages directly: `developers.openai.com` and `docs.perplexity.ai` failed DNS in the sandbox. All evidence below comes from web-search result extracts of the official pages, which are cited for each item. Where only third-party sources were found, the verdict says so. Where nothing reliable was found, the verdict is **CANNOT VERIFY**, with the check to make on the first live run. Anthropic items were checked against the bundled Claude API reference, which was cached on 2026-11-03.

Verdicts: **MATCHES** · **DIFFERS** (change needed) · **CANNOT VERIFY**.

---

## Changes to make, ordered by risk

| # | Risk | Where | Change | Status (2026-12-20) |
|---|------|-------|--------|--------|
| 1 | **High: Perplexity is broken or degrading** | `connectors/engines.py:108-114`, `parse_perplexity` :189 | Sonar Chat Completions support **ended 2026-09-27**. Requests are being converted to the Agent API in stages, and bare Sonar ids (`"model": "sonar"`) return **400** on the Agent API. Switch to `POST https://api.perplexity.ai/v1/agent` (`/v1/responses` is also listed) with `{"model": "perplexity/sonar", "input": prompt, "tools": [{"type": "web_search"}]}`. Web search is **opt-in**: without the tool, the answer has no search and no citations. Rewrite the parser for the typed `output[]` array. Read text from `message` items, citations from `url_citation` annotations, and sources from the `search_results` item. The exact item layout is not confirmed, so parse defensively. Update the mock (`mock_engines.pplx`) and `GEO_PERPLEXITY_MODEL` docs. `sonar-pro` / `sonar-reasoning-pro` are no longer routable. | **DONE** (`/v1/agent`, `perplexity/sonar`, typed `output[]` parser with legacy fallback, mock answers in Agent format). LEFT FOR LIVE CHECK: exact `search_results` item layout. |
| 2 | **High: Gemini citations are never attributed to the store** | `parse_gemini` `engines.py:199-208`, then `source_mapper.host()` | `groundingChunks[].web.uri` is a **redirect URL on `vertexaisearch.cloud.google.com`**, and `web.title` holds the publisher domain. Every Gemini citation currently maps to the host `vertexaisearch.cloud.google.com`, so the store is never counted as cited. Fix: resolve each `uri` with a GET that does not follow redirects and read `Location` (redirects expire, so resolve at run time). If that fails, fall back to `https://{web.title}/` and record `"resolved": false`. Change the mock to emit redirect-style URIs so the test covers this. | **DONE** (no-redirect GET via `HttpTransport(follow_redirects=False)`, per-run cache, `https://{title}/` fallback with `resolved:false`, redirect host never counted; mock emits redirect URIs + redirect endpoint; `webSearchQueries` kept). |
| 3 | **High: the OpenAI product feed uses old field names** | `ai_feeds.py:54-85` | The current spec uses `item_id` (not `id`), `url` (not `link`), and `is_eligible_search` / `is_eligible_checkout` (not `enable_search` / `enable_checkout`). Nine fields are required: `item_id, title, description, url, brand, seller_name, image_url, price, availability`. `target_countries` and `store_country` are also required. Availability values are `in_stock, out_of_stock, pre_order, backorder, unknown`, so emit `pre_order`, not `preorder`. Add `brand` and `seller_name` to `REQUIRED`. Delivery is SFTP, a hosted HTTPS URL, or manual upload; the API onboarding route has been sunset. Send a full snapshot at least daily. `is_eligible_checkout` must stay false or empty unless OpenAI has approved the merchant. | **DONE** (`item_id`, `url`, `is_eligible_*`, `pre_order`, required brand / seller_name / target_countries / store_country; unknown seller or country is a client question and the row goes to exclusions with the reason). LEFT FOR LIVE CHECK: optional fields in §5a. |
| 4 | **High: Shopify default API version has expired** | `connectors/shopify.py:21,60` | `DEFAULT_API_VERSION = "2025-10"`. **2026-10** is the latest stable version (released 2026-10-01, accessible until 2027-10). 2025-10 is past its 12-month window, so Shopify silently falls forward to the oldest supported version. Set the default to `2026-10` and read the 2026-10 breaking-change notes (taxes, draft-order discounts, metafield filters). | **DONE** (`2026-10`; exemption note in the module docstring). LEFT FOR LIVE CHECK: 2026-10 breaking-change notes against our mutations. |
| 5 | Medium: review-request placeholder endpoints | `connectors/reviews.py:41-48` | Judge.me, Okendo and Yotpo have **no documented endpoint** that toggles store-wide review-request emails. The `.../review_request_settings` URLs do not exist. Remove these providers from `SETTINGS`, or make `flow.enable` return `Refused("enable in the app admin by hand")` and emit a human checklist item. Judge.me's `POST /api/v1/orders/send_manual_review_request` sends a request for one order. It is not a switch, and using it would change the connector's semantics. Klaviyo is fine. | **DONE** (Judge.me / Okendo / Yotpo: no HTTP call, status `manual` with the click path; changeset lists a human step). LEFT FOR LIVE CHECK: the apps' menu labels. |
| 6 | Medium: Gmail threading is incomplete | `connectors/email_out.py:139-154, 233-240` | Gmail joins a sent message to a thread only if **(a)** `threadId` is set, **(b)** `In-Reply-To` and `References` follow RFC 2822, and **(c)** the `Subject` matches. The code sets only `threadId`. Store each touch's `Message-ID` per sequence and set `In-Reply-To` / `References` on touch > 1. Keep the subject identical, or use `Re: <subject>`. | **DONE** (Message-ID per touch, `In-Reply-To` / `References`, subject `Re: ` once; ids stored in `execution/email_threads.json`). LEFT FOR LIVE CHECK: Gmail keeps the client-set Message-ID. |
| 7 | Medium: AI bot table gaps | `crawler_logs.py:65-101`, `geo_auditor.py:42-45` | Add `Google-Agent` (user-triggered agent; Web Bot Auth `Signature-Agent: "https://agent.bot.goog"`), `Meta-WebIndexer` (Meta AI search, so search category), `Amzn-SearchBot` (search), `Amzn-User` (user), `OAI-AdsBot` (ads landing-page check), `Google-CloudVertexBot` (owner-requested Vertex agents) and ChatGPT agent (detect via `Signature-Agent: "https://chatgpt.com"`). Move **Amazonbot** from search to **training**: Amazon says it may train models, and Amzn-SearchBot is its search bot. Add `Meta-WebIndexer`, `Amzn-SearchBot`, `DuckAssistBot`, `MistralAI-User` and `Applebot` to `SEARCH_BOTS`, and `Amazonbot` to `TRAINING_BOTS`. xAI publishes no crawler UA, so nothing can be added for Grok. | **DONE** (all listed bots added; Amazonbot → training; Signature-Agent detection for ChatGPT agent and Google-Agent from JSON logs; `SEARCH_BOTS` / `TRAINING_BOTS` / agent_ready `USER_AGENTS` updated). |
| 8 | Medium: robots.txt blocks agentic checkout | `asset_builder.py:84-85` | The search-and-retrieval block disallows `/cart` and `/checkout` for user-triggered agents too (`ChatGPT-User`, `Claude-User`, `Perplexity-User`). Agents that honour robots.txt then cannot complete a purchase a person asked for. Keep the disallow for index crawlers (`OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot`). Give user-triggered agents their own group with `Allow: /` and only `/account` disallowed. Ask the merchant to approve this. | **DONE** (own group for ChatGPT-User, Claude-User, Perplexity-User, MistralAI-User, Google-Agent, Amzn-User; `agent_checkout` allow|block in research.json / client.json / `--agent-checkout`; decision line in the plan / approval packet and approval app). |
| 9 | Medium: Microsoft Merchant Center host | `connectors/merchant.py:26,43` | Microsoft's newer Content API pages use the base URI `https://content.api.ads.microsoft.com/v9.1/bmc`. Older pages use `content.api.bingads.microsoft.com/shopping/v9.1/bmc`. Make the base configurable (`MSFT_CONTENT_BASE`), default to the newer host, and confirm on the first live call. | **DONE** (`MSFT_MERCHANT_API_BASE`, default `content.api.ads.microsoft.com/v9.1/bmc`; mock serves both hosts). LEFT FOR LIVE CHECK: first live call. |
| 10 | Low: Google UCP attribute | `ai_feeds.py:352-356` | `native_commerce` is now an **alias of `checkout_eligibility`**, a boolean. When merchants use both direct checkout and cart transfer, the composite form `native_commerce(checkout_eligibility:cart_eligibility)` is required. Google recommends a **supplemental data source**. The attribute group is overwritten on every upload, with no incremental updates. Update the requirement text and drop "LIVE-VERIFY attribute name". | **DONE** (requirement text: alias of `checkout_eligibility`, supplemental data source, composite form; LIVE-VERIFY note dropped). |
| 11 | Low: Anthropic `pause_turn` | `parse_anthropic` `engines.py:225-228` | A paused turn is marked `paused` and the answer is cut short. Re-send with the assistant content appended (up to 2 continuations) before scoring. If `GEO_ANTHROPIC_MODEL` is set to a model without server-side fallbacks (for example Haiku), drop `fallbacks` and the beta header. | **DONE** (`pause_turn` re-sent with the assistant content, at most 2 continuations; `fallbacks` + beta header off for Haiku, `GEO_ANTHROPIC_FALLBACKS` override). |
| 12 | Low: Klaviyo revision | `connectors/reviews.py:39` | `2025-10-15` is still valid. The newest revision is `2026-10-15`, with an unchanged body (`attributes.status` = `draft`/`manual`/`live`). Bump it when convenient. | **DONE** (`2026-10-15`; the mock now requires a revision header). |
| 13 | Low: GA4 field names | `connectors/ga4.py:50,54` | `eachScopeSource` and `eachScopeDefaultChannelGroup` could not be confirmed from the docs. Before the first live create, `GET v1alpha/properties/{p}/channelGroups` and read the system-defined group's `groupingRule[].expression.filter.fieldName` values. Copy that vocabulary rather than guessing. | **LEFT FOR LIVE CHECK** (caveat comment in `ga4.channel_group_body`; `live_check.py --run --only ga4` now prints the system-defined group's `fieldName` values). |
| 14 | New engine | `connectors/engines.py` | Add **`grok`**: `POST https://api.x.ai/v1/responses` with the `web_search` (+ optional `x_search`) tools. It is OpenAI-Responses-shaped, so `parse_openai` mostly works. See §2a. | **DONE** (`grok` in ENGINES, EST_COST 0.04, MODEL_ENV, live_check, envspec, client_config, agency Scale tier, client view; in-text `url_citation` only; `GEO_XAI_X_SEARCH=1` adds `x_search`). LEFT FOR LIVE CHECK: model id and annotation offsets on a real answer. |


### Implementation status

All 14 items are implemented in code and covered offline by `tests/test_api_conformance.py` (the mocks
now answer in the corrected wire formats). What only a live call can settle is marked LEFT FOR LIVE
CHECK above and in "Not verified in this pass" below; `scripts/live_check.py --run` exercises each.

Optional, **not implemented** (citation formats unconfirmed, see §2c / §2d):
- [ ] DeepSeek engine (`DEEPSEEK_API_KEY`, `GEO_DEEPSEEK_MODEL`) for China-adjacent or price-sensitive verticals.
- [ ] Mistral Le Chat engine (Conversations API + `web_search`) for EU clients.

---

## 1. Answer engines (`scripts/connectors/engines.py`)

### 1a. OpenAI Responses API + `web_search`: **MATCHES**
- **Our code** (`engines.py:99-105`, `parse_openai` :173-186): `POST https://api.openai.com/v1/responses` with `{"model", "input", "tools":[{"type":"web_search"}]}`. The parser reads `output[]` items of `type: "message"`, then `content[].type == "output_text"`, then `annotations[].type == "url_citation"` with `url` / `title`.
- **Docs now**: the tool is `{ "type": "web_search" }`, recommended for new integrations. `web_search_preview` still works but lacks the newer controls (filters, `external_web_access`, `return_token_budget`). By default the answer includes inline citations, and "the `url_citation` annotation object will contain the URL, title and location of the cited source". Output items are a `web_search_call` followed by a `message`.
- **Notes**: community threads report empty `annotations` when structured output (`text.format`) is used. We do not use it, so keep it that way. For the full list of sources consulted, not only the cited ones, add `"include": ["web_search_call.action.sources"]` and store it as `searched`, as the Claude parser does. This field name was not re-confirmed. Cited URLs carry `?utm_source=openai`, which `source_mapper.norm_url` already strips.
- **Sources**: https://developers.openai.com/api/docs/guides/tools-web-search · https://community.openai.com/t/web-search-tool-annotations-for-structured-outputs/1145382

### 1b. Perplexity: **DIFFERS** (see checklist #1)
- **Our code** (`engines.py:108-114`, :189-196): `POST https://api.perplexity.ai/chat/completions` with `{"model", "messages"}`. The parser reads `choices[0].message.content`, `search_results[]` and `citations[]`.
- **Docs now**: "Sonar Chat Completions support ended on September 27, 2026". Synchronous and streaming requests are being reformulated as Agent API requests, rolled out by model. The Agent API does not accept Sonar ids (`"model": "sonar"` returns 400). Use `"model": "perplexity/sonar"` with the `web_search` tool. Web search is **opt-in**: "a request with only model and input answers from the model's own knowledge and returns no citations". The endpoint is `https://api.perplexity.ai/v1/agent`, and `/v1/responses` is also listed. Sonar-only options (`search_mode`, `web_search_options`, `return_images`, `disable_search`) are rejected. In the Agent API, sources arrive as a `search_results` item in the typed `output` array, separate from the `message` item. That comes from third-party migration notes; the item layout was not confirmed from the official page. `perplexity/sonar` costs about $0.25 / $2.50 per M tokens, plus search.
- **Change**:
  ```python
  raw = self._post("https://api.perplexity.ai/v1/agent", {"Authorization": f"Bearer {key}"},
                   {"model": self.model(),            # e.g. perplexity/sonar
                    "input": prompt, "tools": [{"type": "web_search"}]}, "agent.create")
  ```
  The parser should reuse the `parse_openai` walk for `message` / `output_text` / `url_citation`. It should also collect `{url, title}` from any output item whose `type` is `search_results` (its `results` or `search_results` list), and keep a fallback to the old `choices` / `search_results` / `citations` while traffic is still converted in stages.
- **Sources**: https://docs.perplexity.ai/docs/agent-api/migrate-from-sonar/overview · https://docs.perplexity.ai/docs/agent-api/migrate-from-sonar/how-to · https://docs.perplexity.ai/docs/agent-api/tools/web-search · https://docs.perplexity.ai/docs/agent-api/models · https://github.com/symfony/ai/pull/2628 · https://llmgateway.io/changelog/perplexity-sonar-changes

### 1c. Gemini `generateContent` + `google_search`: request **MATCHES**, citation URLs **DIFFER** (see checklist #2)
- **Our code** (`engines.py:117-124`, :199-208): `POST .../v1beta/models/{m}:generateContent` with `tools:[{"google_search":{}}]`. The parser reads `candidates[0].groundingMetadata.groundingChunks[].web.{uri,title}`.
- **Docs now**: enable grounding by adding `google_search` to `tools`. The response carries `groundingMetadata` with `webSearchQueries`, `groundingChunks[{web:{uri,title}}]`, `groundingSupports[].groundingChunkIndices` and `searchEntryPoint`. The docs example: `"groundingChunks": [{"web": {"uri": "https://vertexaisearch.cloud.google.com.....", "title": "aljazeera.com"}}]`, which is a redirect URI with the publisher domain as the title. Not every response is grounded; then `groundingMetadata` is absent. With Gemini 3, billing is per search query the model runs; with 2.5 and older, per prompt. Responses that include `searchEntryPoint` carry display requirements. That matters only if answers are shown to end users; we only measure.
- **Change**: resolve the redirect, falling back to the title domain (checklist #2). Also store `webSearchQueries`; it is useful for the fan-out analysis.
- **Sources**: https://ai.google.dev/gemini-api/docs/generate-content/google-search · https://docs.cloud.google.com/gemini-enterprise-agent-platform/reference/rest/v1/GroundingMetadata

### 1d. Anthropic Messages + server web search: **MATCHES**
- **Our code** (`engines.py:127-137`, :211-232): `tools:[{"type":"web_search_20260318","name":"web_search","max_uses":5}]`, `fallbacks:"default"` with `anthropic-beta: server-side-fallback-2026-07-01`. The parser reads `text` blocks' `citations[].url/title` (`web_search_result_location`) and `web_search_tool_result.content[]` of `web_search_result`.
- **Docs now**: `web_search_20260318` (with dynamic filtering) is current for Claude 4.6 and later. Older models need `web_search_20250305`, which is also the only variant on Vertex AI. The result block is `web_search_tool_result`, whose `.content` is a list of `web_search_result`. A tool error comes back as an object, not a list, which the code already guards with `isinstance(..., list)`. Server-side refusal fallback is `betas: ["server-side-fallback-2026-07-01"]` with `fallbacks: "default"`. It is supported on Fable 5.x, Opus 5 / 5.5 and Sonnet 5.5, but not on Haiku. Dynamic filtering may add `code_execution_tool_result` blocks, which the parser ignores harmlessly.
- **Notes**: checklist #11 (`pause_turn` continuation; drop `fallbacks` on models without it).
- **Source**: Anthropic Claude API reference (bundled skill, cached 2026-11-03), Server Tools and refusal-fallback sections.

### 1e. SerpApi (Google AI Overview, Google AI Mode, Bing Copilot): **MATCHES**
- **Our code** (`engines.py:140-159`, `parse_serp` :235-249): `engine=google`, then the `ai_overview` block; if only `page_token` comes back, a second call with `engine=google_ai_overview&page_token=`. `engine=google_ai_mode` and `engine=bing_copilot` read the top-level `text_blocks[]` (`snippet`, nested `list` / `text_blocks`) and `references[]` (`link`, `title`, `source`).
- **Docs now**: `engine=google_ai_mode` returns `text_blocks`, `references`, `inline_images`, `inline_products`, and so on. Follow-ups use a token from the previous response. `engine=bing_copilot` with `q` is documented, and its output covers "text blocks, references, and tables" plus a `header` field (the main answer heading). The AI Overview `text_blocks` / `references` model is unchanged.
- **Notes**: also read `header` for Copilot and prepend it to `text`. The AI Overview `page_token` expires within minutes (from memory), so request it immediately, as the code already does.
- **Sources**: https://serpapi.com/google-ai-mode-api · https://serpapi.com/bing-copilot-api · https://serpapi.com/blog/introducing-serpapi-bing-copilot-api/ · https://serpapi.com/ai-overview · https://serpapi.com/blog/understanding-ai-overview-data-from-serpapi/

---

## 2. New engines

### 2a. xAI Grok: **ADD** (recommended)
- **Endpoint**: `POST https://api.x.ai/v1/responses`. This is an OpenAI-Responses-compatible API. Auth is `Authorization: Bearer $XAI_API_KEY`.
- **Search**: the old **Live Search** (`search_parameters` on Chat Completions) was deprecated in December 2025 and now returns HTTP 410. "Web Search is only available on Responses API." Server-side agent tools: `{"type": "web_search"}` (search and browse pages) and `{"type": "x_search"}` (keyword and semantic search of X posts, users and threads). Both can run in one request, and the model decides when to call them.
- **Citations**: inline citations are **on by default** in the Responses API. Each output text block carries `annotations[]` of `{"type": "url_citation", "url": ..., "start_index", "end_index", "title": "1"}`, where `title` is a number label rather than the page title. The response also has a top-level `citations` list of every source encountered, plus `server_side_tool_usage`. `"include": ["no_inline_citations"]` turns inline markers off. Caveat from independent testing: annotations can list every source read, not only those cited in the text. Count "cited" as URLs whose `start_index` / `end_index` falls inside the answer text, and keep the rest as `searched`.
- **Pricing**: tokens plus **$5 per 1,000 web_search calls**. X Search is quoted at $5 per 1,000 calls in some sources and per post or profile in others. A Grok answer with 2-4 searches costs about **$0.02-0.05**, so set `EST_COST["grok"] = 0.04`.
- **Config**: `XAI_API_KEY` (secret) and `GEO_XAI_MODEL` (model id; the docs examples mix `grok-4.x` names, so never hard-code one). Add `"grok"` to `ENGINES`, `MODEL_ENV` and the mock (reuse the OpenAI mock shape, with an added top-level `citations`).
- **Sources**: https://docs.x.ai/developers/tools/citations · https://docs.grok.com/developers/tools/x-search · https://docs.x.ai/docs/guides/tools/overview · https://docs.x.ai/docs/guides/live-search · https://docs.x.ai/developers/pricing · https://pub.towardsai.net/1-656-sources-0-inline-citations-what-groks-web-search-api-returns-and-how-to-count-it-233131c1048a

### 2b. Meta AI: **do not add yet**
- No official API returns the web-grounded answers of the consumer Meta AI app. The hosted Llama API (`api.llama.com`) reportedly stopped answering on 2026-07-06 and now redirects to `dev.meta.ai`, which promotes a separate "Model API". A third-party SDK pull request describes search grounding there (`include: ["web_search_call.results"]`, `url_citation` annotations not guaranteed). No official Meta page confirmed this, and it would be a developer model rather than the Meta AI product.
- **Recommendation**: skip it. Measure Meta AI through crawler access instead: allow `Meta-WebIndexer`, which Meta says helps it "cite and link to your content in Meta AI responses".
- **Sources**: https://www.spheron.network/blog/meta-shut-down-the-llama-api-self-hosting-llama-is-now-offic/ · https://github.com/withceleste/celeste-python/pull/546 · https://developers.facebook.com/documentation/sharing/webmasters/web-crawlers

### 2c. DeepSeek: **optional; add only for China-adjacent or price-sensitive verticals**
- Official docs now offer web search through the API. The built-in `deepseek_web_search` tool, with thinking disabled, "runs web or image searches as the question requires and answers with citations". There is also a Responses API (`/guides/responses_api`, `api/create-response`) with a server-run `web_search` tool (listed as not charged) and a separate in-house Search / Fetch API (opened 2026-10-17). On 2026-11-13 DeepSeek announced "The full DeepSeek App experience, now via API".
- **Verdict**: the API now mirrors the consumer app, so it is comparable. The citation field layout was not confirmed. Recommend it as a **Tier-2 optional engine** (`DEEPSEEK_API_KEY`, `GEO_DEEPSEEK_MODEL`, base `https://api.deepseek.com`). Confirm the response shape on the first live call.
- **Sources**: https://api-docs.deepseek.com/guides/web_tools/ · https://api-docs.deepseek.com/guides/responses_api/ · https://api-docs.deepseek.com/news/news261113/ · https://api-docs.deepseek.com/updates/

### 2d. Mistral (Le Chat): **optional, low priority (EU stores only)**
- The built-in `web_search` and `web_search_premium` tools (premium adds verified news providers) work with the Conversations API (`POST https://api.mistral.ai/v1/conversations`, `tools=[{"type":"web_search"}]`, no connector needed) and with Agents. Both are beta.
- **Citation format: CANNOT VERIFY.** From memory, answers come back as `outputs[].content[]` chunks, where citations are `{"type": "tool_reference", "tool": "web_search", "title", "url", "source"}`. Confirm on the first call.
- **Verdict**: this is close to Le Chat's web answers, but Le Chat's share of shopping queries is small. Add it only for EU (FR/DE) clients.
- **Sources**: https://docs.mistral.ai/studio-api/agents/agent-tools/websearch · https://docs.mistral.ai/agents/connectors/websearch · https://docs.mistral.ai/resources/cookbooks/mistral-connectors-02-connectors-in-conversations-and-agents

**Recommendation**: add **Grok** now. Make **DeepSeek** an opt-in engine. **Mistral** is opt-in for EU clients. **Meta AI** cannot be measured through an API, so track it through `Meta-WebIndexer` crawls in `crawler_logs.py`.

---

## 3. AI crawler user agents and IP ranges (`crawler_logs.py:65-105`, `geo_auditor.py:42-45`, `asset_builder.py:70-94`)

| Operator | Name (category) | Official status 2026-12 | Range file | Our table |
|---|---|---|---|---|
| xAI | none | **No official crawler UA or robots token.** Third-party lists disagree (`GrokBot`, `xAI-Grok`, `GrokAgent`), and reports say retrieval traffic uses generic browser UAs. | none | none (correct). Note "Grok not controllable by robots.txt" in the report. |
| OpenAI | GPTBot (training), OAI-SearchBot (search), ChatGPT-User (user) | **MATCHES** | `openai.com/gptbot.json`, `/searchbot.json`, `/chatgpt-user.json` | ✓. **Add OAI-AdsBot** (ads landing-page checks; robots behaviour undocumented; range file unconfirmed). |
| OpenAI | ChatGPT agent (cloud browser) | Signs requests with **Web Bot Auth** (RFC 9421): `Signature`, `Signature-Input`, `Signature-Agent: "https://chatgpt.com"`. Keys at `https://chatgpt.com/.well-known/http-message-signatures-directory`. Cloudflare lists it as a verified bot. | key directory | **missing**. Detect it by the `Signature-Agent` header if logs carry headers. |
| Anthropic | ClaudeBot (training), Claude-User (user), Claude-SearchBot (search) | **MATCHES** | The official article says Anthropic does **not** publish IP ranges (it uses service-provider IPs). Third-party directories cite `claude.com/crawling/bots.json` and a hosted-browser `Claude-Agent` UA; both are unconfirmed and conflict with the official page. | ✓ (`ranges_doc` OK) |
| Perplexity | PerplexityBot (search), Perplexity-User (user) | **MATCHES** | `perplexity.com/perplexitybot.json`, `perplexity.com/perplexity-user.json` | ✓ |
| Perplexity | Comet browser | Sends a plain **Chrome** UA (alleged in Amazon's lawsuit; Perplexity argues user agents need not identify themselves). It cannot be told apart from people. | none | n/a |
| Google | Google-Extended | **robots.txt token only**; "doesn't have a separate HTTP request user agent string". It controls Gemini training **and grounding**. | n/a | ✓ (`ROBOTS_ONLY_TOKENS`) |
| Google | Google-CloudVertexBot | A real crawler that site owners request for Vertex AI agents; it does not affect Search. | Google common-crawler ranges | **add** (category: owner) |
| Google | **Google-Agent** | User-triggered fetcher for agents on Google infrastructure (Project Mariner-style browsing), added 2026-03-20. A subset of requests is signed with Web Bot Auth: `Signature-Agent: "https://agent.bot.goog"`. It generally ignores robots.txt. | user-triggered-fetchers ranges | **add** (user) |
| Apple | Applebot (search), Applebot-Extended (token) | **MATCHES**. Applebot-Extended "does not crawl" and only controls training use. | `search.developer.apple.com/applebot.json` | ✓ |
| Meta | Meta-ExternalAgent (training/index), Meta-ExternalFetcher (user), **Meta-WebIndexer** (Meta AI search) | Meta-WebIndexer is official ("improve Meta AI search result quality… cite and link to your content"). ExternalFetcher was confirmed only by third parties. | none published (check the Meta ASN) | **add Meta-WebIndexer** (search) |
| Amazon | Amazonbot, **Amzn-SearchBot**, **Amzn-User** | Official page: Amazonbot improves products and "may be used to train Amazon AI models". Amzn-SearchBot is for search experiences (Alexa, reportedly Rufus) and is *not* used for training. Amzn-User is user-initiated and "may not follow all robots.txt directives". | reverse DNS | **DIFFERS**: Amazonbot should be training; add the other two. |
| Mistral | MistralAI-User (user) | **MATCHES**. UA `…compatible; MistralAI-User/1.0; +https://docs.mistral.ai/robots`. | `mistral.ai/mistralai-user-ips.json` (third-party citation) | ✓. Update `ranges_doc`. |
| DuckDuckGo | DuckAssistBot | **MATCHES**. UA `DuckAssistBot/1.2; (+http://duckduckgo.com/duckassistbot.html)`; opt-out takes effect after 72 h. | `duckduckgo.com/duckassistbot.json` | ✓ |

**robots policy (`geo_auditor.SEARCH_BOTS` / `TRAINING_BOTS`, `asset_builder.build_robots`)**: see checklist #7 and #8.
- **Add to `SEARCH_BOTS`**: `Meta-WebIndexer`, `Amzn-SearchBot`, `Applebot`, `DuckAssistBot`, `MistralAI-User`.
- **Add to `TRAINING_BOTS`**: `Amazonbot`. The `Bytespider` decision is the merchant's.
- **`/cart` and `/checkout`**: user-triggered agents need them for agentic checkout.

**Sources**: https://developers.openai.com/api/docs/bots · https://help.openai.com/en/articles/11845367-chatgpt-agent-allowlisting · https://radar.cloudflare.com/bots/directory/chatgpt-agent · https://support.claude.com/en/articles/8896518 · https://docs.perplexity.ai/guides/bots · https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers · https://dev.to/alifar/google-documents-google-agent-verification-for-agent-driven-web-access-cdb · https://developers.facebook.com/documentation/sharing/webmasters/web-crawlers · https://developer.amazon.com/amazonbot · https://docs.mistral.ai/robots · https://duckduckgo.com/duckduckgo-help-pages/results/duckassistbot · https://stackfox.co/research/grok-user-agent · https://www.searchenginejournal.com/openais-crawler-docs-now-list-oai-adsbot-for-chatgpt-ads/572861/

---

## 4. Agentic browsers and shopping agents

**How they identify themselves**

| Agent | Identification |
|---|---|
| ChatGPT agent (Operator successor; "ChatGPT Work's cloud browser") | Web Bot Auth signatures with `Signature-Agent: https://chatgpt.com`. Cloudflare verified bot; Akamai and HUMAN verify signatures automatically. |
| Google-Agent (Project Mariner / Google-hosted agents) | UA token `Google-Agent`; a subset of requests is signed (`agent.bot.goog`); falls back to UA plus IP checks. Not confirmed for Gemini in Chrome. That runs in the user's own Chrome, so expect a normal Chrome UA. |
| Claude (Claude-User fetches; hosted browser) | UA tokens plus a published IP list per Anthropic's help pages (third-party summaries). Signing status is **conflicting**: one source says Anthropic shipped Web Bot Auth in April 2026, another says it is not on Cloudflare's signed list. Claude in Chrome runs in the user's browser, so it uses a normal Chrome UA. |
| Perplexity Comet | Plain Chrome UA; does not self-identify. |
| Amazon Buy for Me | **No public documentation** of its UA or signing (CANNOT VERIFY). Amazon Bedrock AgentCore Browser supports Web Bot Auth. |
| Cloudflare | "Signed agents" is an extension of Verified Bots and requires Web Bot Auth. Since 2026-07-01 a BotBase field distinguishes Direct from Intermediary access. The public directory is at radar.cloudflare.com/bots. |

Web Bot Auth status: the IETF draft is `draft-ietf-webbotauth-httpsig-protocol-01` (October 2026). It is still an Internet-Draft, not an RFC. A signed request MUST carry `Signature-Agent`. Replay is possible, so use a nonce for stronger checks.

**What stores need** (OpenAI, Google and Cloudflare guidance, plus practitioner checklists; consolidated):
1. **Do not challenge verified or signed agents.** Allowlist Cloudflare verified bots and signed agents. Firewall challenges on data-centre IPs and CAPTCHAs on browse, cart and policy pages are the top blockers. Keep CAPTCHAs only where a human must confirm.
2. **Server-render** price, availability, variant selection, shipping and return terms. Keep cart state server-side, not only in localStorage.
3. Use **semantic HTML**: real `<button>` / `<a>` elements, labelled form fields, `aria-label` on icon buttons, `aria-live` on price and stock changes. Native elements first, ARIA only when needed.
4. Leave irreversible steps (payment confirmation, subscriptions) for **human confirmation**.
5. Prefer **protocol checkout** where offered, because agents then skip the UI: OpenAI Agentic Commerce Protocol (Instant Checkout, approved partners), Google UCP checkout (`native_commerce`), PayPal / Perplexity Instant Buy.

**Store-to-agent interfaces**

| Interface | Status |
|---|---|
| **Shopify UCP / MCP** | Storefront catalog and cart tools **moved from `/api/mcp` to `/api/ucp/mcp`**: Storefront Catalog (`search_catalog`, `lookup_catalog`, `get_product`), Cart, Checkout and "Ask" (policies). Requests need an **agent profile**. The global `catalog.shopify.com/api/ucp/mcp` searches across merchants. Old `/api/mcp` catalog and cart tools were removed (dates vary by source; cart support ended by 2026-08-31). Shopify enables "agentic storefronts" by default for eligible stores. Only third-party summaries were found, so check `shopify.dev/docs/agents`. |
| **WebMCP** | W3C Web Machine Learning Community Group draft. Chrome preview behind a flag (Chrome 146 Canary). The only option with browser-side momentum. |
| **NLWeb** (Microsoft) | Open source; a per-site MCP server for natural-language access. Not a standard. |
| **llms.txt** | Informal. 28% of sampled domains publish one, but about 97% get no traffic. Google says it does not use it. Keep it cheap and optional. |
| **agents.json** (wild-card-ai) / **agents.txt** (individual IETF draft, June 2026) | Contested. Not worth building against yet. |

**Recommendation for the skill**: add an "agent-readiness" check that covers the bot-protection allowlist for verified and signed agents, server-rendered price and stock, labelled buttons, no CAPTCHA before checkout, and (Shopify) whether UCP / agentic storefronts are enabled. Do not generate agents.json.

**Sources**: https://help.openai.com/en/articles/11845367-chatgpt-agent-allowlisting · https://www.ietf.org/archive/id/draft-ietf-webbotauth-httpsig-protocol-01.html · https://blog.cloudflare.com/signed-agents/ · https://developers.cloudflare.com/bots/concepts/bot/signed-agents · https://developers.cloudflare.com/bots/concepts/bot/verified-bots/ · https://nohacks.co/blog/google-agent-user-agent · https://ppc.land/amazon-sues-perplexity-over-covert-ai-agent-access-to-marketplace/ · https://aiagentindex.mit.edu/2025/comet · https://craftshift.com/shopify-storefront-mcp-2026-what-changed/ · https://universalcommerceprotocol.fr/en/resources/shopify-ucp-catalog-mcp-webmcp/ · https://wellknownmcp.org/en/news/2026-02-15-agentic-web-standards-map-2026-complete-guide · https://developer.mastercard.com/merchant-cloud/documentation/tutorials-and-guides/agentic-commerce-guide/ · https://www.sitecockpit.com/en/blog/agentic-commerce-digital-accessibility

---

## 5. AI shopping feeds and programs (`scripts/ai_feeds.py`)

### 5a. OpenAI product feed: **DIFFERS** (checklist #3)

| Our key → current OpenAI field | Verdict |
|---|---|
| `id → id` | **DIFFERS**: should be `item_id`, max 100 characters, stable, never reused |
| `link → link` | **DIFFERS**: should be `url`; must return HTTP 200, HTTPS preferred, variant pre-selected |
| `enable_search`, `enable_checkout` | **DIFFERS**: now `is_eligible_search` (defaults treated as true; sources conflict) and `is_eligible_checkout` (requires `is_eligible_search=true` and an approved checkout integration). The docs also mention `is_ads_eligible`. |
| `image_link → image_url` | MATCHES (direct JPEG / PNG URL of that variant) |
| `title`, `description` | MATCHES (150 / 5,000 characters, plain text). `TITLE_MAX` and `DESC_MAX` are right. |
| `price` | MATCHES (`"79.99 USD"`, major units plus ISO 4217) |
| `availability` | **DIFFERS** in values: `in_stock, out_of_stock, pre_order, backorder, unknown`. An unrecognised value rejects the row. |
| `brand`, `seller_name` | Present, but **missing from `REQUIRED`** |
| `target_countries`, `store_country` | **Missing**; required geo tags |
| `additional_image_urls`, `product_category`, `mpn`, `gtin`, `condition`, `item_group_id`, `seller_url`, `seller_privacy_policy`, `seller_tos`, `return_policy`, `unit_pricing_measure`, `base_measure` | CANNOT VERIFY individually (they were in the 2025 spec). Re-check against `developers.openai.com/commerce/specs/file-upload/products`. |

Formats: JSONL (OpenAI format) or a Google-compatible CSV / TSV, optionally gzipped. Delivery: **SFTP** (credentials issued on registration), a hosted HTTPS URL, or manual upload. API onboarding is sunset until at least late 2026. Send a full snapshot at least daily, overwriting the same file or shards. Instant Checkout is for approved partners only. Shopify stores are reportedly indexed via the Shopify Catalog, so a direct feed is often unnecessary for Shopify.

**Sources**: https://developers.openai.com/commerce/specs/file-upload/products · https://developers.openai.com/commerce/specs/feed · https://developers.openai.com/commerce/guides/submit-product-feeds · https://developers.openai.com/commerce/product-feeds/onboarding · https://help.productsup.com/docs/help-center/export-data-feeds/agentic-commerce-ai-exports/openai-sftp · https://alhena.ai/blog/chatgpt-shopping-product-feed-guide/

### 5b. Google UCP / `native_commerce`: **DIFFERS (wording)** (checklist #10)
- The attribute is a boolean. Missing or `FALSE` means no Buy button. It is now an alias of `checkout_eligibility`. Merchants using both direct checkout and cart transfer need the composite `native_commerce(checkout_eligibility:cart_eligibility)`. The group is fully overwritten per upload; use a supplemental data source. Some categories are ineligible (for example instalment transactions). Access is for select merchants through an interest form and the Merchant Center UCP integration hub. Rollout is US first, then AU and CA. Surfaces are AI Mode, the Gemini app and (US) YouTube. Universal Cart rolled out in the US from 2026-10-15 (third-party report).
- **Sources**: https://support.google.com/merchants/answer/16837055 · https://developers.google.com/merchant/ucp/guides/merchant-center/overview · https://developers.google.com/merchant/ucp/guides/overview/merchant-center

### 5c. Perplexity merchant program: **MATCHES (as a human step)**
- The program has existed since November 2024. Shopify product data can sync to Perplexity, and PayPal "store sync / agent ready" makes catalogs discoverable, with Instant Buy for merchants who accept PayPal (US, November 2025). There is **no public feed spec**, so the `PX-apply` human step is correct. Mention PayPal Instant Buy as an alternative route.
- **Sources**: https://www.shopify.com/blog/perplexity-shopping · https://newsroom.paypal-corp.com/2025-11-PayPal-and-Perplexity-Launch-Instant-Buy

### 5d. Microsoft Merchant Center / Copilot: **CANNOT VERIFY** for Copilot specifics
- The Content API v9.1 products resource is current. The host differs by page (checklist #9). Auth headers are `AuthenticationToken` and `DeveloperToken`. `bmc-catalog-id` targets a catalog on writes. No official page describing a Copilot-specific merchant program was found. Keep it as "Copilot shopping draws on Microsoft Merchant Center" (unverified).
- **Sources**: https://learn.microsoft.com/en-us/advertising/shopping-content/products-resource · https://learn.microsoft.com/en-us/advertising/shopping-content/manage-products · https://learn.microsoft.com/en-us/advertising/shopping-content/productstatus-resource

---

## 6. Shopify Admin GraphQL (`scripts/connectors/shopify.py`)

| Operation (line) | Verdict | Notes |
|---|---|---|
| API version `2025-10` (:60) | **DIFFERS** | Use `2026-10` (latest stable). See checklist #4. |
| `themeDuplicate(id:, name:) { newTheme {…} userErrors }` (:67) | **MATCHES** | Added in 2025-10. Needs `write_themes` **plus a Shopify theme-modification exemption**. |
| `themeFilesUpsert(themeId:, files: [OnlineStoreThemeFilesUpsertFileInput!]!)` with `{filename, body:{type: TEXT, value}}` (:69) | **MATCHES** | `type` is TEXT, BASE64 or URL; URL bodies are written asynchronously and are not listed in `upsertedThemeFiles`. Max 50 files per request. |
| `themeFilesDelete`, `themePublish`, `themeDelete`, `theme(id){files(filenames:)}` (:63-77) | MATCHES (not re-fetched; consistent with 2025-10+) | Same exemption requirement. |
| `productUpdate(product: ProductUpdateInput)` with `descriptionHtml`, `seo{title,description}` (:81) | MATCHES | The `product:` argument has applied since 2024-10. |
| `metafieldsSet`, `metafieldsDelete(metafields:[{ownerId,namespace,key}])` (:83-87) | MATCHES | |
| `fileUpdate(files:[{id, alt}])` (:88) | MATCHES | Documented as the way to "update file properties such as alt text". |
| `pageCreate(page:)`, `pageUpdate(id:, page:)`, `pageDelete`, `articleCreate(article:{blogId, author:{name}})`, `articleUpdate`, `articleDelete`, `urlRedirect*` (:90-112) | MATCHES (exist in 2026-10 Mutation list; input fields from memory) | |
| Storefront `?preview_theme_id=` (:445) | MATCHES (long-standing) | |

**Sources**: https://shopify.dev/changelog/release-notes/2026-10 · https://shopify.dev/docs/api/usage/versioning · https://shopify.dev/docs/api/admin-graphql/latest/mutations/themeDuplicate · https://shopify.dev/changelog/duplicate-themes-with-the-admin-graphql-api · https://shopify.dev/docs/api/admin-graphql/latest/mutations/themeFilesUpsert · https://shopify.dev/docs/api/admin-graphql/latest/input-objects/OnlineStoreThemeFilesUpsertFileInput · https://shopify.dev/docs/api/admin-graphql/2026-10/objects/Mutation

---

## 7. Google Merchant API (`scripts/connectors/merchant.py`): **MATCHES**
- **Our code**: version `v1` (:52); `POST products/v1/accounts/{a}/productInputs:insert?dataSource=accounts/{a}/dataSources/{ds}` (:114); body `{offerId, contentLanguage, feedLabel, productAttributes}` (:93-95); name `en~US~{offerId}` (:76); `DELETE productInputs/{name}?dataSource=` (:159); read `products/{name}` (:98).
- **Docs now**: v1beta was "discontinued and shut down on February 28, 2026". Insert uses `productInputs.insert` with `dataSource` naming the data source, which must be of type API. The body field is `productAttributes`, matching the Product data spec. The v1 name format is `accounts/{account}/productInputs/{content_language~feed_label~offer_id}`; v1beta was `channel~language~label~offer`. Content API for Shopping shut down on 2026-08-18.
- **Optional**: remove the `MERCHANT_ATTR_FIELD` override and the v1beta note; both are now moot.
- **Sources**: https://developers.google.com/merchant/api/guides/products/add-manage · https://developers.google.com/merchant/api/reference/rest/products_v1/accounts.productInputs · https://developers.google.com/merchant/api/reference/rpc/google.shopping.merchant.products.v1beta · https://developers.google.com/shopping-content/guides/sunset

## 8. GA4 Admin API (`scripts/connectors/ga4.py`): **MATCHES** (structure) / **CANNOT VERIFY** (dimension names)
- `channelGroups` is documented under **v1alpha**; no v1beta reference was found. The resource has `displayName`, `description`, `groupingRule[{displayName, expression}]`, `systemDefined` and `primary`. Expressions use `andGroup` / `orGroup` / `notExpression` / `filter{fieldName, stringFilter|inListFilter}`. `fieldName` is "the dimension name to filter". The rule cap is **50** in the current reference (an older client page said 25). Setting `primary` unsets the previous primary group, so do **not** set it.
- The `eachScopeSource` and `eachScopeDefaultChannelGroup` names could not be confirmed. Copy them from the system-defined group (checklist #13). The `FULL_REGEXP` match type is right for the channel-group `StringFilter`.
- Custom dimensions (`v1beta/properties/{p}/customDimensions`, `:archive`) and Data API `v1beta:runReport` are unchanged (not re-fetched; stable since 2023).
- **Sources**: https://developers.google.com/analytics/devguides/config/admin/v1/rest/v1alpha/properties.channelGroups · https://googleapis.github.io/google-api-python-client/docs/dyn/analyticsadmin_v1alpha.properties.channelGroups.html

## 9. Search submission (`scripts/connectors/search_console.py`): **MATCHES**
- **GSC**: `PUT/GET/DELETE https://www.googleapis.com/webmasters/v3/sites/{siteUrl}/sitemaps/{feedpath}` and `searchconsole.googleapis.com/v1/urlInspection/index:inspect` `{inspectionUrl, siteUrl}`. No change found.
- **IndexNow**: `POST https://api.indexnow.org/indexnow` with JSON `{host, key, keyLocation?, urlList}`. This matches the IndexNow protocol; no 2026 change was found. Send `Content-Type: application/json; charset=utf-8`.
- **Bing**: `POST https://ssl.bing.com/webmaster/api.svc/json/SubmitUrlBatch?apikey=…` with `{siteUrl, urlList}`. Matches Microsoft's reference; quota is 10,000 URLs per day. The docs are dated (2019-2021). For Bing, IndexNow is the preferred path, so keep SubmitUrlBatch as the fallback.
- **Sources**: https://learn.microsoft.com/en-us/dotnet/api/microsoft.bing.webmaster.api.interfaces.iwebmasterapi.submiturlbatch · https://www.bing.com/webmasters/url-submission-api · https://blogs.bing.com/webmaster/june-2019/bingbot-Series-Introducing-Batch-mode-for-Adaptive-URL-submission-API

## 10. Review requests (`scripts/connectors/reviews.py`)
- **Klaviyo: MATCHES.** `PATCH https://a.klaviyo.com/api/flows/{id}` with `{"data":{"type":"flow","id","attributes":{"status":"draft|manual|live"}}}`. It needs the `flows:write` scope and is rate-limited to 3/s burst and 60/min steady. The `revision` header is required; the newest revision is `2026-10-15` and ours is `2025-10-15`, which is still valid. Note: the call "updates the status of a flow … and all actions in that flow".
- **Judge.me: DIFFERS.** No settings toggle exists. There is only `POST https://judge.me/api/v1/orders/send_manual_review_request` (per order, needing name, email, product id, handle and fulfillment date).
- **Okendo: DIFFERS.** The Merchant REST API lists reviews. Requests run through "sequences" in the app. No trigger or toggle endpoint was found.
- **Yotpo: DIFFERS.** No review-request toggle. `POST /v1/widget/reviews` creates reviews and is out of scope (forbidden by our policy). From memory, Yotpo sends review requests from orders synced through its Orders API. That is not a toggle either.
- **Change**: checklist #5.
- **Sources**: https://developers.klaviyo.com/en/reference/update_flow · https://developers.klaviyo.com/en/v2026-07-15/reference/update_flow · https://judge.me/help/en/articles/8409180-using-judge-me-api · https://judge.me/api/docs · https://docs.okendo.io/merchant-rest-api/quick-start · https://apidocs.yotpo.com/reference/create-review

## 11. Gmail (`scripts/connectors/email_out.py`)
- **Send: DIFFERS** (checklist #6). The guide says: "The requested threadId must be specified on the Message…; the References and In-Reply-To headers must be set in compliance with the RFC 2822 standard; the Subject headers must match."
- **Reply check: MATCHES.** `GET users/me/messages?q=from:addr` and `messages/{id}?format=metadata`, which returns `snippet`. Scopes are `gmail.send` and `gmail.readonly`.
- **Sources**: https://developers.google.com/gmail/api/guides/threads · https://developers.google.com/workspace/gmail/api/v1/reference/users/messages

---

## Not verified in this pass (LEFT FOR LIVE CHECK on the first live run)
- The exact output-item layout of the Perplexity Agent API (`search_results` item fields).
- The Mistral Conversations citation chunk shape (`tool_reference`).
- DeepSeek citation fields.
- The OpenAI optional feed fields listed in §5a.
- The GA4 `fieldName` vocabulary.
- How Amazon Buy for Me identifies itself.
- Whether Anthropic agents sign requests with Web Bot Auth.
- The OAI-AdsBot range file.
- Whether Gmail keeps the client-set `Message-ID` on `messages/send` (threading of touch 2 and 3 depends on it).
- The Judge.me / Okendo / Yotpo admin menu labels in the manual click paths (`connectors/reviews.py` `MANUAL_STEPS`).
- The Grok model id and whether real `url_citation` offsets fall inside the answer text as documented.
