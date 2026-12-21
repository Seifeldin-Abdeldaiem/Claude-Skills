# The Six AI Services

How each one works, what it needs, what to say about it and what not to say.

## 1. Get recommended

The monthly run. See `geo-ecommerce-playbook.md`.

## 2. AI mystery shopper

An AI gets a shopper's brief and up to four stores (the client and one to three rivals), not told which one hired
us. It searches, reads pages and either puts one item in the basket or leaves.

```bash
python3 scripts/mystery_shopper.py missions RUN_DIR      # five briefs from the real catalogue; edit them
python3 scripts/mystery_shopper.py walk RUN_DIR          # rules only, free: is every question answered once?
python3 scripts/mystery_shopper.py shop RUN_DIR --rival https://rival.example --runs 3 --cap 5
```

| Guard | How it is enforced |
|---|---|
| It cannot pay | There is no tool for it, and basket, checkout and account pages are refused for every store |
| It cannot be led by a page | Page text is passed as reading material; a purchase is checked by code against the brief |
| Reasons are real | A reason is kept only when its quote is on a page it opened; dropped ones are counted |
| Spend | Each call is checked against `--cap` first, then corrected to what was really used |
| Fair to rivals | Public pages only, `robots.txt` respected, one request a second, no claims about rivals on the client page |

Cost: unknown until the first live trip; it depends on the model and on page length. Start with `--cap 5` and read
`spend` in `measurement/mystery_shopper.json`.

Say: "We sent an AI to buy from you N times. Here is where it gave up." Do not say it represents every assistant:
it is one model and a small sample. Never describe `walk` as an AI.

**Free sample for a prospect:** crawl, `walk`, send `mystery-shopper.html`. It costs nothing.

```bash
mkdir -p prospects/acme && python3 scripts/geo_crawler.py https://acme.example --out prospects/acme/crawl.json
python3 scripts/mystery_shopper.py walk prospects/acme
```

## 3. AI truth watch

`truth_watch.py RUN_DIR --previous LAST_MONTH` lists what AI gets wrong: new, still wrong, corrected. "Corrected"
needs the same question asked again on the same assistant. If the store's own pages disagree, the AI is not
blamed: the client is asked which answer is right.

## 4. Agent-ready store

`fact_sheet.py` reads every promise (returns, restocking fee, warranty, delivery, shipping, phone, customer count)
and lists contradictions with both sentences. The client's answers settle them, through the client page or
`fact_answers.json`. Settled facts are written to `assets/agent/store-facts.html` and `.json`, ready to publish.
It reads English pages and only those promises; anything else needs a person or the AI shopper to notice.

## 5. AI salesperson

```bash
python3 scripts/ai_salesperson.py build RUN_DIR      # try-it.html, widget.js, knowledge.json, INSTALL.md
python3 scripts/ai_salesperson.py check RUN_DIR      # which everyday questions it cannot answer yet
python3 scripts/ai_salesperson.py serve RUN_DIR      # optional: replies worded by a model, checked by code
```

The built widget has no server, key or running cost. It matches words, so it answers simply; `serve` gives more
natural wording. It quotes confirmed facts and product pages, says it is an AI, hands orders, complaints and
medical questions to a person, and never repeats a health claim the store is not allowed to make. On the store's
own domain it reads today's price first. A question with no confirmed answer gets "I won't guess".

`serve` has no HTTPS of its own: put it behind a proxy that also limits traffic, since behind one every visitor
shares the same address and the same per-minute allowance (`per_minute` in `Service`). Unanswered questions go to
`measurement/unanswered.jsonl` with contact details removed: use them as next month's content list.

## 6. Ads inside AI

`ai_ads.py` picks the questions where AI names rivals and not the store, writes ads from sourced facts, says where
the category may advertise and sets up a holdout test. It refuses to call a test readable when the budget is too
small. A person opens the ad account, launches and pays. Platform rules change monthly: check the linked help pages.

## What needs what

| | Free today | Needs an AI key | Needs a person |
|---|---|---|---|
| Mystery shopper | rules walk | AI trips | reading the trips before the client sees them |
| Truth watch | | stored AI answers | sending correction requests |
| Agent-ready store | all of it | | the client's answers |
| AI salesperson | the widget | worded replies | installing it |
| Ads inside AI | the pack | question data | launching, billing |
