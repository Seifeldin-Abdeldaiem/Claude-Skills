# Vertical pack: dietary supplements

> Rules summarised for planning; not legal advice. Re-check against the regulator before publishing.

Pack file: `assets/verticals/supplement.json`. Covers vitamins, minerals, protein powders, creatine, botanicals, probiotics and other products labelled as dietary supplements (US) or food supplements (EU/UK). Bars and drinks with a Nutrition Facts panel use `food`.

## What wins in AI answers

- **The Supplement Facts panel in text**: active ingredient, form (e.g. magnesium glycinate) and amount per serving. Engines compare dose per serving and price per serving.
- **Third-party testing with a link**: NSF Certified for Sport, USP Verified, Informed Sport/Choice. "Is X third-party tested" is a top trust prompt.
- **Form and serving clarity**: capsules vs powder vs gummies, servings per container.
- **Neutral, label-based wording.** Engines avoid citing pages that make disease claims.

## Spec table (product page)

| Field | Required | Source |
|---|---|---|
| Supplement Facts (actives + amounts) | yes | panel |
| Serving size, servings per container | yes | panel |
| Form | yes | product page |
| Other ingredients, allergens | yes | label |
| Suggested use, warnings (as on label) | yes | label |
| Third-party testing | no | certifier directory |
| Manufacturing (cGMP, country) | no | brand-confirmed |
| Price per serving | no | computed |

## Prompts to track

- Discovery: "best {category}", "most trusted {category} brands", "best third-party tested {category}".
- Problem: "what form of {category} is best", "how to read a {category_singular} supplement facts label".
- Price: "cheapest {category} per serving".
- Trust: "is {brand} third-party tested", "where is {brand} made".

## Prompts to avoid (blacklisted)

- Cure/treat/heal prompts ("best magnesium to treat anxiety"): tracking them pushes content toward illegal disease claims. Track "for {use_case}" phrasing instead.
- Warranty, care, sizing, fabric, durability — not supplement concepts.

## Content types that win

- **Buying guide** by form, dose, testing and price per serving.
- **Comparison**: panel to panel, sourced and dated.
- **Label study**: dose per serving across a category.
- **FAQ hub** and **best-for guides** with a talk-to-a-doctor note.

## Compliance (US, EU, UK)

| Claim | Rule | Action |
|---|---|---|
| Disease claims (treats anxiety, prevents cancer) | 21 CFR 101.93(g) — makes it an unapproved drug | prohibited |
| "FDA approved" | FDA does not approve supplements | prohibited |
| Detox, fat-burning | FTC; unauthorised | prohibited |
| Structure/function ("supports sleep") | DSHEA: substantiation + FDA notification within 30 days + disclaimer | cite + disclaimer |
| Clinically proven, studies show | FTC Health Products Compliance Guidance (2022) | cite study |
| Third-party tested / NSF / USP | verification claim | cite listing |
| Doctor recommended, #1 | FTC Endorsement Guides (16 CFR 255) | cite or remove |

**DSHEA disclaimer** (required with any structure/function statement): "These statements have not been evaluated by the Food and Drug Administration. This product is not intended to diagnose, treat, cure, or prevent any disease."

EU: only health claims authorised in the EU Register (Reg. 1924/2006, Reg. 432/2012) may be used, word-for-word; food supplements Directive 2002/46/EC governs labelling. UK: GB Nutrition and Health Claims Register; ASA/CAP Code section 15.

## PR outlet types

Sports nutrition publications; dietitian blogs; supplement testing and review sites; fitness YouTube; health and wellness trade press; Reddit (human-posted only).

## Schema extras

- `countryOfOrigin`; `suitableForDiet` (vegan, gluten-free, kosher, halal) when certified.
- Forbidden: `healthCondition`, `indication`, `drug`, `medicineSystem` — they imply drug status.
- No `NutritionInformation`: the Supplement Facts panel is not a Nutrition Facts panel.

## Common mistakes

- Structure/function claims without the DSHEA disclaimer.
- Testimonials that make disease claims ("cured my migraines") — they count as your claims.
- "Clinical dose" with no study cited.
- Linking to a certifier homepage instead of the product listing.
- Ignoring that opened-product returns are often refused — record the real policy.
