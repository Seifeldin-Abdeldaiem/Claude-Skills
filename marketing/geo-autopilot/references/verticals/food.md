# Vertical pack: food & beverage

> Rules summarised for planning; not legal advice. Re-check against the regulator before publishing.

Pack file: `assets/verticals/food.json`. Covers packaged snacks, bars, drinks, coffee, tea and pantry goods. Supplements (Supplement Facts panel, capsules, powders sold as dietary supplements) use the `supplement` pack instead.

## What wins in AI answers

- **Numbers from the nutrition panel.** Engines answer "best protein bar with the least sugar" by quoting calories, protein, sugars and fiber per serving. If those numbers are only in a product image, you are invisible.
- **Ingredients in text, in label order**, with allergens stated exactly as on the label ("contains", "may contain").
- **Price per unit.** "Cheapest per bar" prompts need a computed price per bar/can/bag.
- **Third-party proof** for certifications: USDA Organic, Non-GMO Project, certified gluten-free — linked to the certifier listing.
- **Taste described plainly.** Engines quote reviews and editors for taste; give them words to reuse ("chewy, not chalky").

## Spec table (product page)

| Field | Required | Source |
|---|---|---|
| Ingredients | yes | label |
| Allergens (contains / may contain) | yes | label |
| Serving size | yes | nutrition facts panel |
| Calories, protein, total sugars per serving | yes | panel |
| Added sugars, fiber, fat, carbs, sodium | no | panel |
| Net weight, units per pack | yes | label / variant |
| Price per unit | no | computed |
| Certifications, diets | no | certifier |
| Shelf life, storage, where made | no | brand / label |

## Prompts to track

- Discovery: "best {category}", "healthiest {category}", "best tasting {category}".
- Problem: "how to read a {category_singular} nutrition label", "how much sugar is too much in {category}".
- Best-for: "best {category} for {audience}" (kids, runners, diabetics — answer with nutrition, not medical advice).
- Trust: "is {brand} actually organic", "where is {brand} made", "{brand} return policy".

## Prompts to avoid (blacklisted)

- Warranty, care instructions, sizing, fabric, durability, battery/assembly — durable-goods concepts that produce nonsense briefs ("how long do protein bars last" is a shelf-life question; track it as shelf life).

## Content types that win

- **Buying guide** by ingredients, protein and sugar, with a sourced comparison table.
- **Comparison** ("{brand} vs {competitor}"): panel-to-panel, price per bar, dated.
- **Label study**: "we read 40 protein bar labels" — original data that editors cite.
- **FAQ hub** and **best-for guides** (kids' lunchboxes, hiking, low sugar).

## Compliance (US, EU, UK)

| Claim | Rule | Action |
|---|---|---|
| Cures/treats/prevents a disease | FDA (FD&C Act); EU Reg. 1924/2006; UK retained 1924/2006 | prohibited |
| Detox, cleanse, fat-burning, boosts immunity | unauthorised health claim (EU/UK register; FTC) | prohibited |
| "FDA approved" | FDA does not approve foods | prohibited |
| Organic | USDA NOP (7 CFR 205); EU Reg. 2018/848; UK organic regs | cite certifier |
| Gluten-free | FDA < 20 ppm (21 CFR 101.91); EU Reg. 828/2014 | cite label/cert |
| High protein, low sugar, sugar-free | nutrient content claims, 21 CFR 101.13, 101.54-101.62; EU 1924/2006 Annex | cite panel value |
| Healthy | FDA "healthy" rule (final Dec 2024, compliance 2028) | meet criteria |
| Clinically proven, #1, award-winning | FTC substantiation | cite or remove |

EU/UK: health claims must be on the authorised register word-for-word; nutrition claims follow the Annex thresholds.

## PR outlet types

Nutrition and dietitian blogs; fitness and running publications; snack review sites; grocery trade press; outdoor gear-and-food roundups; parenting lunchbox guides; YouTube taste tests; Reddit (human-posted only).

## Schema extras

- `nutrition` → `NutritionInformation` (calories, proteinContent, sugarContent, fiberContent, fatContent, carbohydrateContent, sodiumContent) — copied from the panel.
- `suitableForDiet` from the diet map (VeganDiet, GlutenFreeDiet, KosherDiet, HalalDiet…) only when certified or labelled.
- `countryOfOrigin`; `gtin` where you have barcodes.

## Common mistakes

- Nutrition panel only as an image.
- Rounding protein up ("15 g" when the panel says 14 g).
- "Healthy", "guilt-free" or "clean" with no criteria.
- Missing "may contain" cross-contact statements.
- No price per unit on multipacks.
- Assuming a returns window: many food brands refuse returns for safety — record the real policy.
