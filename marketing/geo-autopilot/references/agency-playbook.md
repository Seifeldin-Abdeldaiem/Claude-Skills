# GEO Agency Playbook

How to sell, price, deliver and keep GEO clients with this skill. Market figures come from public
sources checked in December 2026 (listed at the end); most are vendor- or agency-published, so treat
them as ranges, not benchmarks.

## 1. The market in one page

| Signal | What it means for the offer |
|---|---|
| Median GEO/AEO retainer about $6,850/month; e-commerce retainers cluster at $2,000–6,000; one-off audits $2,200–5,000 | The default tiers in `agency.py` ($2.5k / $5k / $9k + $1.5k setup) sit inside the e-commerce band |
| Only about a quarter of agencies publish prices | Publishing tiers in the snapshot and proposal is a differentiator |
| Self-serve trackers cost $29–$600/month (Otterly, Peec AI, Scrunch, AthenaHQ, Profound) | Never sell tracking alone: sell the work (pages, products, feeds, outreach) plus measurement |
| Trackers report visibility, position, sentiment and share of voice; Profound adds crawler log analytics and shopping visibility | The swarm covers these and adds what trackers leave out: executing approved changes, and checking whether AI answers about the brand are true |
| Off-site sources supply most AI citations (a 2026 study of 20 DTC brands found over 90% of top citations were third-party) | Every tier includes outreach; Growth and Scale add the off-site opportunity brief |
| Agencies retain GEO clients through branded reporting | The client page opens with last month's measured results every month |
| ChatGPT shopping now runs on pushed product feeds (Instant Checkout was retired in March 2026); Google's UCP adds Buy buttons in AI Mode for selected US merchants | Scale includes AI shopping feed readiness; applying to those programmes stays a client step |

## 2. Packaging

Tiers live in `agency/agency.json` (`python3 scripts/agency.py --init agency`), and each tier field maps
to what runs:

| Tier field | Becomes | Default Starter / Growth / Scale |
|---|---|---|
| `prompts` | tracked shopping questions | 100 / 150 / 300 |
| `engines` | AI assistants measured | 4 / 6 / 7 |
| `pages` | content pages per month (`--content-assets`) | 2 / 4 / 8 |
| `products` | product rewrites per month (`--catalog-batch`) | 10 / 25 / 50 |
| `recipients` | editors pitched per month | 4 / 8 / 16 |
| `extras` | listed in the proposal and SOW | report; + strategy call, accuracy audit, off-site brief; + crawler analytics, AI feeds |

Change prices and counts there; the snapshot, proposal, SOW and onboarding pick them up. Keep a setup fee:
it pays for the first month's research and access setup.

## 3. Sales process

1. **Free snapshot.** `python3 scripts/sales.py snapshot https://prospect.example --out prospects`
   (about $1–3 in engine calls). Send the `snapshot.html` link: who AI recommends instead of them, their
   AI readiness, the three biggest gaps, plans and a booking button (`booking_url` in agency.json).
2. **Call.** Walk through the snapshot; pick the tier from catalogue size and how many categories matter.
3. **Proposal.** `python3 scripts/sales.py proposal prospects/<run> --tier growth` writes `proposal.html`
   (findings, scope, first month by week, price, accept step) and `sow.md`. Send both with the MSA
   (`agency/templates/msa.md`).
4. **Acceptance = signup.** The client accepts in the proposal page: approver, billing contact, permission
   for store changes, permission for outreach, terms. They send the acceptance JSON back.
5. **Onboard.** `python3 scripts/onboard.py acceptance.json` creates the client config from the tier, a
   mode-600 secrets file and `onboarding.md` (the grants to request, in plain steps). Outreach stays off
   without the outreach permission; nothing runs on the store without the store-changes permission.
6. **First month.** Preflight and live check green, then `geo_ops.py tick --client <name> --force-monthly`;
   send `client.html` for approval.

## 4. Delivery rhythm

| When | What happens | Who |
|---|---|---|
| Day 1 of the month | Click 1 runs; client page and team app ready | automatic |
| Within 3 days | Team reviews the team app; client approves the client page | operator, client |
| Next hour after approval | Changes applied to a draft theme, verified, published; emails start on their dates | automatic |
| Weekly | Visibility re-check on a sample; replies sorted; follow-ups stop on any reply | automatic |
| Month end | Full measurement; results open next month's client page; learning updates | automatic |
| Monthly call (Growth, Scale) | Walk through results and the next plan | operator |

## 5. What never changes, whatever the tier

- Nothing goes live or out the door before the client approves it.
- Unknown facts stay unknown and become questions; nothing is invented, including reviews and ratings.
- Forum posts, reviews, paid placements and contracts are drafted for people, never done automatically.
- No ranking guarantees. Results are reported as measured.

## 6. Unit economics (per client per month, defaults)

| Item | Growth |
|---|---|
| Price | $5,000 |
| AI engine calls (6 assistants, 150 questions, weekly samples + month-end) | about $90–150 |
| Server share | about $10 |
| Operator time (review, approval call, replies, editing) | 3–6 hours |

The engine figure uses the per-call estimates in `connectors/engines.py`; check them against your first
month's invoices.

## Sources

- First Page Sage, GEO & AEO pricing statistics (2026): https://firstpagesage.com/seo-blog/geo-aeo-pricing-statistics/
- Mentionable, GEO agency for e-commerce pricing: https://mentionable.ai/en/guides/geo-agency-for-ecommerce
- GetSpotted, GEO retainer pricing playbook: https://getspotted.ai/blog/geo-agency-retainer-pricing-playbook
- AI visibility tool pricing compared (Peec AI, Profound, Otterly, Scrunch, AthenaHQ): https://aboutmartech.com/blog/ai-visibility-tool-pricing/ and https://toolradar.com/guides/ai-visibility-tool-pricing-compared
- Profound features (Agent Analytics, shopping, prompt volumes): https://www.tryprofound.com/features and https://docs.tryprofound.com/agent-analytics/overview
- Peec AI visibility, sentiment and sources: https://peec.ai/product/ai-visibility
- Nudge, GEO for e-commerce (2026 study of 20 DTC brands): https://www.nudgenow.com/blogs/generative-engine-optimization-guide
- ChatGPT Instant Checkout status and product feeds: https://www.hypotenuse.ai/blog/chatgpts-instant-checkout-the-next-phase-of-agentic-commerce and https://openai.com/index/buy-it-in-chatgpt/
- Google UCP in Merchant Center: https://www.techcrunch.com/2026/01/11/google-announces-a-new-protocol-to-facilitate-commerce-using-ai-agents/
- White-label GEO delivery and reporting: https://www.similarweb.com/blog/marketing/geo/agencies-ai-visibility/
