# Vertical pack: general (fallback)

> Rules summarised for planning; not legal advice. Re-check against the regulator before publishing.

Pack file: `assets/verticals/general.json`. Used when `vertical_classifier.py` finds no vertical with enough evidence (score < 6) or when an unknown vertical is forced. A store on this pack is **always flagged for confirmation** in the approval packet: the first job is to decide whether a specific pack fits better (food, supplement, apparel, beauty, home, electronics, pet) or whether general is right (gifts, stationery, toys, sporting goods, jewellery, mixed marketplaces).

## Why a fallback exists

Generic advice is how a food brand ends up with "care instructions" in its briefs. The general pack therefore stays deliberately thin: it asks only for facts every product has and blacklists nothing. Where it is used for a long time, write a proper pack instead.

## What wins in AI answers (any vertical)

- **An answer-first description**: what it is, who it is for, the single best reason to buy, in the first sentence.
- **Verifiable facts in text**: dimensions, materials or ingredients, what is included, where made.
- **Identifiers** (GTIN/MPN) and a complete offer (price, currency, availability) in schema and the merchant feed.
- **Honest comparison** with the obvious alternative, including where the alternative is better.
- **Clear policies** (shipping, returns) in text, not only in a footer PDF.

## Spec table (product page)

| Field | Required | Source |
|---|---|---|
| What it is | yes | product page |
| Dimensions / size | no | product page |
| Materials or ingredients | no | product page |
| Certifications | no | certifier |
| Where made | no | brand-confirmed |
| What's included | no | product page |

## Prompts to track

The nine standard intents: discovery ("best {category}"), problem ("how to choose {category}", "common mistakes when buying {category}"), best-for ("best {category} gift for {audience}"), attribute, price, comparison, alternatives, product verdict ("{brand} {product} pros and cons") and trust ("is {brand} legit", "{brand} return policy").

## Prompts to avoid

No blacklist. Review the generated prompt list by hand before approval and delete anything that does not fit the catalogue — this is the main reason the fallback is flagged.

## Content types that win

- **Buying guide** with 4-6 concrete criteria and thresholds.
- **Comparison** with a sourced summary table.
- **FAQ hub** linking to canonical pages.
- **Best-for guide** by audience.

## Compliance (US, EU, UK)

| Claim | Rule | Action |
|---|---|---|
| Guaranteed, risk-free, miracle | deceptive absolute claim (FTC Act s.5; EU UCPD 2005/29/EC; UK DMCC Act 2024 / CPRs) | prohibited |
| #1, best-selling, award-winning, clinically proven | FTC substantiation; ASA/CAP 3.7 | cite or remove |

Rules that apply to almost every store and should be checked by hand on this pack:

- **Green claims**: FTC Green Guides (16 CFR 260); EU Directive 2024/825 bans generic environmental claims and offset-based neutrality claims from 27 Sept 2026; UK CMA Green Claims Code.
- **Made in USA**: FTC 16 CFR 323 (all or virtually all).
- **Reviews and endorsements**: FTC Consumer Reviews and Testimonials Rule (16 CFR 465, in force Oct 2024); FTC Endorsement Guides (16 CFR 255); UK DMCC Act fake-review ban (April 2025).
- **Price claims**: "was/now" reference prices must be genuine (EU Omnibus Directive 2019/2161 — lowest price in prior 30 days; FTC Guides Against Deceptive Pricing 16 CFR 233).
- **Product safety listings**: EU GPSR 2023/988 requires manufacturer and safety information on online listings.

## PR outlet types

Category review sites; gift guides; niche blogs; YouTube reviewers; Reddit communities (human-posted only).

## Schema extras

None beyond the base Product + Offer markup (name, description, image, brand, gtin/mpn, offers with price, priceCurrency, availability; aggregateRating only from real, visible reviews).

## Common mistakes

- Leaving a store on general when a specific pack fits: confirm the vertical first.
- Tracking prompts that do not match the catalogue (approve the prompt list by hand).
- Inventing specs to fill the table — mark gaps, never guess.
