# Finding the aha

An aha is a true, checkable fact about their own store that the owner did not know and understands at once.
Aim for 30 seconds from opening the report to "wait, really?".

## The four tests

1. **They already know the right answer.** "18g of protein" is printed on their box. No explaining needed.
2. **It comes from their own store.** Not a score you invented. They can repeat it themselves in a minute.
3. **It touches what they are proud of.** A gap in the main selling point hurts; a gap in the returns page does not.
4. **It fits in two lines.** A question and an answer.

If a finding needs a paragraph of background first, it belongs on page 2.

## Choosing the hero fact

Read the home page headline, the pack photo and the founder's story. What would they say in a lift? Then turn it
into something with one right answer.

| They say | Ask |
|---|---|
| "High-protein breakfast" | How much protein is in a pouch? |
| "Sleep cooler" | What is the sheet made of? |
| "Made to last" | How long is the warranty? |
| "Fits any window" | What is the widest window it fits? |
| "Clinically proven serum" | What percentage of the active is in it? |

Avoid questions with a matter-of-opinion answer ("Is it good for beginners?"). The tool can't be wrong about those.

## Testing it properly

- Ask the hero question in three or more wordings, including one that names a product and states the number
  ("Does the Cocoa Crunch have 18g of protein?"). If any wording gets the right answer, it is not the hook.
- Ask product questions **with the product's ID** (`probe.py ask` does this). Asked without it, the tool answered "doesn't
  specify" about ingredients, sizes and scents that were in the product description, and got them right with it.
- A **wrong** answer beats a missing one. Look at anything the site changes for a while: holiday shipping dates, a paused
  product, a new returns rule. The banner changes and the policy text often doesn't. These hooks expire, so send quickly.
- Look for sets and singles that disagree: a set page that leaves out an ingredient each single bar lists.
- Ask one or two control questions you expect it to get right, such as shipping. If it fails everything, the tool may
  simply be down.
- A reply like "can't be answered right now" is an outage. Try later.
- Save answers word for word with the date. Quote them exactly, including clumsy phrasing.
- Look for a listing that does contain the fact. If one of ten products states it, write "your store's tool doesn't
  know", not "your data doesn't contain it".

## What the AI question tool is

Many Shopify stores expose a tool for AI shopping agents, listed at `/.well-known/ucp`. Agents can ask questions,
search the catalogue and, separately, build carts. This skill uses only the question and catalogue tools.

**What you may say:** "the tool your store offers to AI shopping agents".
**What you may not say:** "ChatGPT can't see this" or "AI doesn't know you". Some assistants use this tool, some read web
pages, some search the web. You tested one.

## When there is no AI tool

`find_aha.py` moves down the list by itself. In order of how well each one lands:

1. **Searches.** Four real buyer searches, the brand absent from all of them, one rival in most. Keep the source links.
   One appearance and it is not the hook.
2. **Product data.** Show the description as a tool receives it, word for word. Best when it is short or empty.
3. **Prices.** A smaller pack costing more than a larger one. Easy to check, a little embarrassing, quick to fix, so
   keep the tone light.

If none reaches 60 points, stop. Writing to a store with nothing wrong costs you the next email as well.

## Findings that look good and are not

| Tempting | Why not |
|---|---|
| "Your shipping page contradicts the banner" as the hook | If the tool answers shipping correctly, the contradiction did no harm |
| A satisfaction guarantee "with no warranty length" | Food and beauty don't have warranties |
| Wholesale terms that differ from retail | They are meant to |
| Two contact emails | Nobody cares |
| Pages marked noindex | Often ad pages, kept out of search on purpose |
| "Losing 40% of AI sales" | Nobody measured it |
