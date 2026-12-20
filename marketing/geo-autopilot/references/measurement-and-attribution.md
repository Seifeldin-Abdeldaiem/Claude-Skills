# Measurement & Attribution

How `geo-autopilot` proves (or disproves) that the work moves AI visibility and revenue.

---

## 1. Tracked prompt set (150 prompts)

`prompt_universe.py` builds 150 prompts per brand from catalogue, research and objective:

| Intent | Example | Wins with |
|---|---|---|
| discovery | best linen sheets | buying guide, PR placements |
| problem | how to choose linen sheets | buying guide |
| best_for | best linen sheets for hot sleepers | best-for guide, PR |
| attribute | best stonewashed linen sheets | collection copy, product pages |
| price | best linen sheets under $250 | collection copy, merchant feed |
| comparison | Fennmoor vs Larkhaven | comparison page |
| alternatives | Larkhaven alternatives | alternatives roundup, community |
| product_verdict | is the Fennmoor sheet set worth it | product page, reviews |
| trust | is Fennmoor legit / return policy | policies, FAQ, review profiles |

Rules: ≥ 65% of prompts unbranded (the market, not people who already know you); no intent above 35% of the set; every prompt carries a weight from the objective. The set is frozen for the month so deltas are comparable; changes happen at the monthly meeting.

## 2. Running the prompts

Run each prompt on six surfaces — ChatGPT, Perplexity, Gemini, Copilot, Claude, Google AI Mode / AI Overviews — logged out or in a clean profile, same locale each time. Record the full answer and cited URLs into `measurement/prompt-runs-template.csv`. Sources: an AI-visibility tool export, engine APIs where terms allow, or manual collection. **Answers are non-deterministic**: for the top 30 prompts by weight, run 3 times and keep all rows; the tracker averages them.

## 3. Metrics (`visibility_tracker.py`)

| Metric | Definition |
|---|---|
| Mention rate | answers naming the brand ÷ answers |
| Citation rate | answers citing a brand-domain URL ÷ answers |
| Share of voice | brand mentions ÷ (brand + tracked competitor mentions) |
| Average position | rank of first brand mention among tracked brands (1 = first) |
| Visibility score | Σ weight × (50·mentioned + 30·cited + 20/position) ÷ Σ weight |
| Lost prompts | a competitor named, brand not — ranked by weight and engine count |

## 4. Attribution (`ai_attribution.py`) — four layers

| Layer | Evidence | Confidence |
|---|---|---|
| Direct AI referrals | source / referrer / utm_source matches an AI engine | Hard — but undercounts (apps strip referrers) |
| Self-reported | post-purchase survey answer names an AI assistant | Medium — recall bias, but captures app traffic |
| Assisted | AI touch earlier in a converting path | Medium — needs path export |
| Dark-AI estimate | uplift in direct sessions to deep URLs vs pre-period | **Estimate / upper bound** — other causes not excluded |

Report all four separately; never sum them into one "AI revenue" number. Visibility ↔ traffic correlation (lags 0-2 weeks) is shown only with ≥ 6 weekly points and is labelled correlation, not causation.

GA4 setup: copy the default channel group, add **AI assistants** above Referral with *source matches regex* = `ai_attribution.py --ga4-regex`.

## 5. Monthly loop

```
wk1 baseline ─► competitor intel ─► plan executes ─► wk4 re-measure ─► attribution ─► strategy meeting
       ▲                                                                                    │
       └────────── next month: --visibility + --previous-run re-weight the plan ◄───────────┘
```

The re-measure becomes next month's `--visibility` input. Competitor intel converts lost prompts and cited sources into action boosts, so the optimiser shifts hours toward what is losing — this is the month-over-month improvement loop.
