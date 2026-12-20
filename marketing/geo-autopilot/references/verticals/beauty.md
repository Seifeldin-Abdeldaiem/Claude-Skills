# Vertical pack: beauty and personal care

> Rules summarised for planning; not legal advice. Re-check against the regulator before publishing.

Pack file: `assets/verticals/beauty.json`. Covers skincare, sun care, haircare, makeup, fragrance and body care. Ingestible "beauty" products (collagen powders, hair gummies) are supplements and use `supplement`.

## What wins in AI answers

- **Full INCI list in text**, in label order. "Does X contain fragrance / alcohol / silicones" is answered from it.
- **Skin or hair type fit**, stated plainly ("for oily and combination skin; may be too rich for acne-prone skin").
- **Key actives with concentration** where you disclose it (10% niacinamide). Engines compare percentages.
- **Price per ml** and size in ml/g.
- **Cruelty-free and vegan status with certifier link** (Leaping Bunny, PETA, Vegan Society): one of the most-asked trust prompts.
- **Cosmetic-safe wording.** Engines and editors avoid pages that read like drug claims.

## Spec table (product page)

| Field | Required | Source |
|---|---|---|
| Full ingredient list (INCI) | yes | carton (21 CFR 701.3; EU 1223/2009 Art. 19) |
| Key actives + concentration | no | formulator spec |
| Size (ml/g and fl oz/oz) | yes | label |
| Form | yes | product page |
| Skin / hair type | yes | brand-confirmed |
| How to use; warnings | yes | label |
| SPF, broad spectrum, water resistance (sunscreen only) | if sunscreen | Drug Facts / test reports |
| Fragrance-free / EU fragrance allergens | no | INCI |
| PAO (e.g. 12M) or expiry | no | pack symbol |
| Cruelty-free, vegan (certifier) | no | certifier directory |
| Where made; price per ml | no | label / computed |

## Prompts to track

- Discovery: "best {category}", "best drugstore {category}", "dermatologist favorite {category}".
- Problem: "what ingredients to avoid in {category}", "how to read a {category_singular} ingredient list", "where does a {category_singular} go in a routine".
- Alternatives: "{competitor} dupe" — huge in beauty; answer with an honest ingredient comparison.
- Trust: "is {brand} cruelty free", "is {brand} vegan".

## Prompts to avoid (blacklisted)

- Treat/cure + condition ("best serum to cure acne", "get rid of eczema"): tracking them invites drug claims. Track "best {category} for {audience}" (e.g. acne-prone skin) instead.
- Nutrition, servings, taste (food); sizing charts and fabric care (apparel); warranty, battery (durables).

## Content types that win

- **Buying guide** by skin type, ingredients and texture.
- **Comparison** with INCI highlights and price per ml.
- **Ingredient glossary**: every INCI name and its cosmetic function, sourced to CosIng or CIR.
- **Routine guide**: order, layering, what not to mix.
- **FAQ hub** and **best-for guides** by skin type.

## Compliance (US, EU, UK)

**The cosmetic vs drug line.** In the US a product is a drug if it is intended to treat or prevent disease or affect the structure or function of the body (FD&C Act 201(g)). FDA warning letters repeatedly cite: treats acne, eczema, rosacea, psoriasis; repairs DNA; reverses aging; stimulates collagen; anti-inflammatory; regrows hair.

| Claim | Rule | Action |
|---|---|---|
| Treats/cures acne, eczema, rosacea, hair loss | FD&C Act 201(g); EU Reg. 655/2013; ASA/CAP 12 | prohibited |
| Repairs DNA, reverses aging, boosts collagen, anti-inflammatory | FDA drug-claim warning letters | prohibited (use "look of") |
| FDA approved / FDA registered | FDA does not approve cosmetics; MoCRA listing is not approval | prohibited |
| SPF, broad spectrum, water resistant | US: sunscreens are OTC drugs — OTC monograph M020 / 21 CFR 201.327 (testing, Drug Facts); EU Recommendation 2006/647/EC (UVA ≥ 1/3 SPF) | cite tests |
| Sunblock, waterproof, sweatproof | banned sunscreen terms (FDA 2011 rule) | prohibited |
| Reef safe | undefined; FTC Green Guides; EU 2024/825 | state the fact (no oxybenzone) |
| Hypoallergenic, dermatologist tested, non-comedogenic, clinically proven | FTC substantiation; EU Reg. 655/2013 common criteria + Technical Document on claims | cite study |
| Cruelty-free, vegan | certifier rules; in the EU animal testing is banned (Reg. 1223/2009 Art. 18) so it cannot be a differentiator | cite certifier |
| Chemical-free, non-toxic, clean | misleading "free from" claims (EU Technical Document; FTC) | name what is absent by INCI |

US MoCRA (Modernization of Cosmetics Regulation Act 2022): facility registration, product listing, adverse-event reporting, safety substantiation; fragrance allergen labelling rule pending. EU: Cosmetics Regulation 1223/2009 (responsible person, CPSR, PIF) and claims Regulation 655/2013 (six common criteria: legal compliance, truthfulness, evidential support, honesty, fairness, informed decision-making). UK: retained Cosmetic Products Regulation, ASA/CAP Code.

## PR outlet types

Beauty editors and newsletters; cosmetic chemist and ingredient blogs; dermatologist and aesthetician creators (disclosed); YouTube/TikTok reviewers (FTC-disclosed); cruelty-free directories; beauty retail trade press; gift guides; skincare Reddit (human-posted only).

## Schema extras

- `size` (net contents), `color` (shade) with `hasVariant` / `isVariantOf` for shade ranges, `countryOfOrigin`, `additionalProperty` for skin type, PAO, fragrance-free.
- Forbidden: `nutrition`, `suitableForDiet`, `healthCondition`, `indication`, `drug`, `activeIngredient` — they signal drug status. (OTC sunscreens: discuss drug markup with counsel; the pack keeps it off by default.)

## Common mistakes

- Ingredient list only in an image.
- Testimonials that make drug claims ("cleared my eczema") — they count as your claims.
- "Clinically proven" with a 20-person self-assessment survey and no detail.
- "Reef safe" or "clean" as the headline claim.
- SPF claims on a moisturiser not tested and labelled as an OTC drug.
- Not stating returns on opened products — many brands refuse them; record the real policy.
