# Vertical pack: pet food and supplies

> Rules summarised for planning; not legal advice. Re-check against the regulator before publishing.

Pack file: `assets/verticals/pet.json`. Covers dog and cat food, treats, chews, pet supplements, and supplies (beds, toys, collars, harnesses, litter, grooming). Pet electronics (cameras, GPS trackers) with apps and batteries may classify as `electronics` — confirm in the approval packet.

## What wins in AI answers

- **The AAFCO (US) or FEDIAF (EU) nutritional adequacy statement in text**, exactly as on the label, with life stage. "Is X complete and balanced" is a top trust prompt.
- **Guaranteed analysis and calories** (kcal/kg and kcal/cup or per can). Engines compare protein/fat and calorie density, and answer "how much should I feed".
- **Ingredients in label order**, with animal protein sources named — owners doing elimination diets search by protein.
- **Life stage and breed size** stated plainly (puppy, adult, senior; large-breed growth).
- **Cost per day of feeding**, not only per bag.
- **Sourcing and recall transparency.** "{brand} recalls" is asked constantly; a calm, dated page wins over silence.
- **Supplies: fit by pet weight and measurements**, washable covers, materials.

## Spec table (product page)

| Field | Required | Source |
|---|---|---|
| Species + life stage (+ breed size) | yes | label / AAFCO statement |
| Nutritional adequacy statement | yes | label (AAFCO PF7) |
| Guaranteed analysis | yes | label |
| Ingredients (label order) | yes | label |
| Calorie content (kcal/kg, kcal/cup or per unit) | yes | label (AAFCO PF9) |
| Feeding guidelines | yes | label |
| Package size | yes | label |
| Format (dry, wet, raw, freeze-dried, topper, treat) | yes | product page |
| Protein sources / allergens | no | ingredients |
| Price per lb/kg and per day | no | computed |
| Where made and sourced | no | brand |
| Supplies: materials, dimensions + pet size, care, safety | no | spec sheet |

## Prompts to track

- Discovery: "best {category}", "most trusted {category} brands", "best {category} vets recommend".
- Problem: "how to read a {category_singular} label", "how much {category} should I feed", "how to switch {category}".
- Price: "cheapest {category} per pound".
- Product verdict: "is {brand} {product} complete and balanced".
- Trust: "{brand} recalls", "is {brand} AAFCO compliant", "where is {brand} made".

## Prompts to avoid (blacklisted)

- Cure/treat/heal + disease ("best food to cure kidney disease in cats"): invites animal-drug claims. Note: "treats" as a noun is fine — the rule fires only alongside a disease word.
- Human diet concepts (keto, paleo, macros); apparel sizing language; bedding thread count; human skin type/SPF; electronics battery/firmware.

## Content types that win

- **Buying guide** by life stage, AAFCO statement, ingredients and calories.
- **Comparison** label to label, on a dry-matter basis, with cost per day.
- **Feeding calculator**: table by weight and life stage; treats under 10% of calories.
- **Label study**: protein, calories and adequacy statements across a category.
- **Sizing guide** for beds, harnesses and collars.
- **FAQ hub** and **best-for guides** (puppies, seniors, large breeds, picky eaters).

## Compliance (US, EU, UK)

| Claim | Rule | Action |
|---|---|---|
| Treats/cures/prevents disease (kidney, arthritis, allergies, anxiety) | FD&C Act 201(g): an animal drug needing FDA approval; FDA CVM CPG 690.150; EU Reg. 767/2009 Art. 13(3) | prohibited |
| Flea, tick, worm control | EPA (FIFRA) or FDA-approved drug | prohibited unless registered |
| Complete and balanced | AAFCO Model Regulations PF7: adequacy statement (formulation or feeding trial) + life stage; EU Reg. 767/2009 "complete feed" + FEDIAF guidelines | quote the statement |
| Human-grade | AAFCO: whole product and every ingredient handled to human-food standards (21 CFR 117) | only if met; cite |
| Vet recommended / formulated | FTC Endorsement Guides (16 CFR 255) | cite survey or named vet |
| Natural, organic, grain-free, no fillers | AAFCO "natural" definition (+ "with added vitamins and minerals"); USDA NOP for organic; FDA DCM investigation context for grain-free | cite / qualify |
| Supports joints, coat, digestion, dental health | structure/function for animals: FDA CVM may treat as drug claim; AAFCO/NASC guidance; EU authorised functional claims only | cite; dental: VOHC seal |
| FDA approved / AAFCO approved | FDA does not approve pet food; AAFCO does not approve or certify | prohibited |
| Made in USA | FTC 16 CFR 323 incl. vitamin/mineral premixes | qualify or cite |
| Non-toxic, pet-safe, indestructible (supplies) | FTC substantiation | cite test; drop absolutes |

EU: pet food labelling under Reg. 767/2009, feed additives Reg. 1831/2003, particular nutritional purposes (veterinary diets) Reg. 2020/354; FEDIAF Code of Good Labelling Practice. UK: retained 767/2009, UK Pet Food (formerly PFMA) labelling guidance, ASA/CAP Code. US: state feed laws adopt AAFCO model bills; the AAFCO Pet Food Label Modernization (PFLM) adds a "Pet Nutrition Facts" box and moves calories — being adopted state by state.

## PR outlet types

Pet care publications and pet-parent blogs; veterinary and vet-tech creators (disclosed); pet food label-analysis sites; trainer and breed-club newsletters; pet-industry trade press; YouTube/TikTok pet reviewers (FTC-disclosed); rescue and shelter partner newsletters; pet communities on Reddit (human-posted only).

## Schema extras

- `size` / `weight` (package weight with unit), `material` and dimensions for supplies, `color`, `countryOfOrigin`, `hasVariant` / `isVariantOf` for bag sizes and flavours.
- `additionalProperty` for life stage, kcal/cup, crude protein %, AAFCO statement.
- Forbidden: `nutrition` (`NutritionInformation` is for human food), `suitableForDiet`, `healthCondition`, `indication`, `drug`.

## Common mistakes

- Adequacy statement missing, or paraphrased ("vet-approved complete nutrition").
- Calories only on the bag.
- "Human-grade" because one ingredient is human-grade.
- Health benefits in the title ("Kidney Support Cat Food") on a non-veterinary diet.
- Comparing protein % as-fed between wet and dry food (convert to dry matter).
- Not stating the policy on opened bags — record satisfaction-guarantee terms exactly.
