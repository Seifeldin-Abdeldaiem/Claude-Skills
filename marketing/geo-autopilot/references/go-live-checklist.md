# Go-live checklist

Everything left between this repository and the first paying client, in order. Every item is either a
purchase, an account sign-up, or something only you or the client can do. Each one ends with the
command that confirms it.

Costs are estimates (December 2026); check each provider's pricing page.

## A. Your agency (once)

| # | Do | Where | Cost | Confirm with |
|---|---|---|---|---|
| A1 | Fill in your brand, prices and booking link | `python3 scripts/agency.py --init agency`, then edit `agency/agency.json` | free | `python3 scripts/agency.py --check agency/agency.json` |
| A2 | Create a payment link per tier (setup + first month) and paste into `payment_links` | Stripe Payment Links, Square or PayPal | processing fees only | the proposal's thank-you screen shows "Pay setup and first month" |
| A3 | Create a form endpoint for snapshot requests and paste into `snapshot_form_url` | Tally, Formspree, Basin or your CRM | free tiers exist | submit the form on the generated site |
| A4 | Generate and host the website | `python3 scripts/agency_site.py`, then upload `agency/site/index.html` to any static host (Netlify, Cloudflare Pages, GitHub Pages) | free tiers exist | open your domain |
| A5 | Have a lawyer review the MSA, SOW and client authorisation | `agency/templates/` | about $300–1,000 once | — |

## B. Accounts the system needs (once)

| # | Do | Where | Cost | Env var(s) |
|---|---|---|---|---|
| B1 | A server with Python 3.10+ (or run from your own machine at first) | any small VM | about $10–30/month | `GEO_HOME`, `GEO_SECRETS_DIR` |
| B2 | OpenAI API key with billing | platform.openai.com | pay per use | `OPENAI_API_KEY`, `GEO_OPENAI_MODEL` |
| B3 | Perplexity API key (Agent API; model id like `perplexity/sonar`) | perplexity.ai settings | pay per use | `PERPLEXITY_API_KEY`, `GEO_PERPLEXITY_MODEL` |
| B4 | Gemini API key with billing (needed for search grounding) | aistudio.google.com | pay per use | `GEMINI_API_KEY`, `GEO_GEMINI_MODEL` |
| B5 | Anthropic API key with web search enabled | console.anthropic.com | pay per use | `ANTHROPIC_API_KEY`, `GEO_ANTHROPIC_MODEL` |
| B5a | xAI API key (Grok engine; web search billed per 1,000 calls, about $0.04 per answer) | console.x.ai | pay per use | `XAI_API_KEY`, `GEO_XAI_MODEL` |
| B6 | SerpApi plan (Google AI Overviews, AI Mode, Copilot) | serpapi.com | about $75–150/month | `SERPAPI_API_KEY` |
| B7 | Google Cloud OAuth app (Search Console, Analytics Admin, Merchant API, Gmail APIs enabled) | console.cloud.google.com | free; Google may review the app before outside users can sign in (can take weeks: start early) | `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` |
| B8 | IndexNow key (32 hex characters) | generate it yourself | free | `INDEXNOW_KEY` |
| B5b | Recommended: name the close reader's model (same Anthropic key, about $1–2 a month per store) | — | pay per use | `GEO_READER_MODEL` |
| B5c | Recommended: AI mystery shopper (same Anthropic key; uses the reader's model unless you name another; $5 cap a month per store) | — | pay per use | `GEO_SHOPPER_MODEL` |
| B9 | Optional: notification email (SMTP) for operator alerts | your mail provider | — | `GEO_NOTIFY_SMTP_*` |

Put operator keys in `geo.env` (template: `deploy/geo.env.example`, mode 600, never committed).
Confirm: `python3 scripts/ops/preflight.py --online` shows nothing under NEEDS ACCOUNT.

## C. Per client (after they accept)

1. `python3 scripts/onboard.py acceptance.json` creates `clients/<name>/client.json`, the secrets file and
   `onboarding.md`. Send the client the "What we need from you" part.
2. The client grants:
   - **Shopify:** a custom app token (themes, products, content, redirects) and the shop name.
   - **Google:** one sign-in via `python3 scripts/ops/google_oauth.py url --client <name>`, plus GA4 Editor and
     Merchant Center Admin for your Google account.
   - **Outreach (if they allowed it):** a mailbox (Gmail sign-in with `--gmail`, or SMTP and IMAP) and SPF/DKIM
     on their domain; then set `SENDER_DOMAIN_VERIFIED=1`.
   - **Optional:** server/CDN log exports for crawler analytics (`logs.paths` in client.json).
3. Confirm: `python3 scripts/ops/preflight.py --client clients/<name>/client.json --online` says READY.

## D. Go-live day (first client)

1. `python3 scripts/live_check.py --run` makes one read-only call per service (cents). Fix any FAIL before going
   further: it means an API answered differently than the connector expects.
2. `python3 scripts/ops/geo_ops.py tick --client <name> --force-monthly` runs the first month's Click 1.
3. Read the team app (`approval-app.html`) yourself first, then send the client page (`client.html`).
4. After approval, the next scheduled tick applies the changes (draft theme first, verified, then published)
   and starts the emails on their dates. `python3 scripts/ops/geo_ops.py status` shows where each client stands.
5. Schedule `geo_ops.py tick` hourly (systemd timer, cron or Docker; see `deploy/`) and
   `geo_ops.py backup` nightly.

## What stays with people, every month

- Posting on Reddit, forums and social media (drafted for you, disclosed).
- Applying to ChatGPT shopping, Google UCP, Perplexity and Copilot merchant programmes (the feed is prepared).
- Fixes in the store theme that need a developer (cart forms, labelled pickers, CAPTCHA settings): listed in
  the agent-readiness report.
- Reading and answering journalists who reply (sorted and summarised for you).
