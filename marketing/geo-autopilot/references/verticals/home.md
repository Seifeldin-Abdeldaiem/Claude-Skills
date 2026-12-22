# Vertical pack: home and living

> Rules summarised for planning; not legal advice. Re-check against the regulator before publishing.

Pack file: `assets/verticals/home.json`. Covers bedding, bath, mattresses, furniture, rugs, lighting, decor, cookware and tableware. Small kitchen appliances with plugs and apps sit closer to `electronics`; pick by what most of the catalogue is.

## What wins in AI answers

- **Exact dimensions** in cm and inches, plus what it fits (mattress depth, doorway, room size). "What size … do I need" is a top home prompt.
- **Materials with specifics**: fiber % and weave for textiles; wood species, solid vs veneer, finish for furniture; base metal and coating for cookware.
- **Honest thread count** (single-ply) and gsm. Engines repeat the "thread count myth" — give them the real explanation.
- **Certifications with numbers**: OEKO-TEX, GOTS, FSC licence code, GREENGUARD Gold, CertiPUR-US.
- **Warranty, trial period and delivery terms in text.** Big-ticket buyers ask about them before buying.
- **What's in the set** (pieces, pillowcase count).

## Spec table (product page)

| Field | Required | Source |
|---|---|---|
| Dimensions (W × D × H) | yes | spec sheet |
| Materials | yes | spec sheet / content label |
| Weight (+ capacity for furniture) | yes | spec sheet |
| Weave, thread count / gsm (bedding, towels) | no | spec sheet |
| Sizes offered (twin…cal king) | no | variants |
| Colours / finishes | no | variants |
| Care and cleaning | yes | care label / manual |
| Assembly (tools, time, people) | no | manual |
| What's included | yes | packing list |
| Certifications with number | no | certifier |
| Safety compliance (16 CFR 1632/1633, 16 CFR 1261, Prop 65) | no | test report / label |
| Warranty, trial period | no | policy pages |
| Where made | no | label |

## Prompts to track

- Discovery: "best {category}", "best {category} that last", "most comfortable {category}".
- Problem: "what size {category_singular} do I need", "does thread count matter for {category}", "what material is best for {category}".
- Product verdict: "{brand} {product} dimensions".
- Trust: "{brand} warranty", "{brand} delivery", "is {brand} non-toxic".

## Prompts to avoid (blacklisted)

Nutrition, servings, taste, shelf life (food); size charts and "runs small" (apparel — home uses dimensions); skin type, SPF (beauty); battery, Bluetooth, firmware (electronics).

## Content types that win

- **Buying guide** by material, size and build.
- **Comparison** with spec, warranty and trial side by side.
- **Size guide**: standard bed sizes differ between US, UK and EU — a table that gets cited.
- **Materials explainer**: percale vs sateen, linen vs cotton, solid wood vs veneer, what certifications test.
- **FAQ hub** and **best-for guides** (hot sleepers, small spaces, pets and kids).

## Compliance (US, EU, UK)

| Claim | Rule | Action |
|---|---|---|
| Eco-friendly, green, planet-friendly | FTC Green Guides 16 CFR 260.4; EU Directive 2024/825 (generic claims banned from 27 Sept 2026); UK CMA Green Claims Code, DMCC Act 2024 | prohibited |
| Sustainable, responsibly sourced | same | name fact + proof |
| Carbon neutral, net zero | EU 2024/825 offset-based ban; Green Guides 260.5 | prohibited |
| Non-toxic, chemical-free, PFAS-free, zero-VOC | FTC (Green Guides 260.10 on "non-toxic"); state PFAS laws (e.g. Minnesota, California cookware disclosure) | cite test |
| Hypoallergenic, allergy-friendly, dust-mite proof | no legal definition; relief claims can make it a medical device | cite test/cert |
| Antibacterial, antimicrobial | EPA FIFRA treated-article exemption (40 CFR 152.25(a)); EU BPR 528/2012 | prohibited |
| Flame/fire claims | mattresses: 16 CFR 1632 and 1633; upholstered furniture: 16 CFR 1640 (TB 117-2013); UK Furniture and Furnishings (Fire) (Safety) Regulations 1988 | cite test |
| Thread count | FTC guidance: counting multi-ply yarns to inflate count is deceptive | single-ply count |
| Made in USA | FTC 16 CFR 323 all-or-virtually-all | qualify or cite |
| Lifetime warranty, 100-night trial | FTC warranty advertising guides (16 CFR 239), Magnuson-Moss | link terms |

**California Prop 65**: if a product can expose users to a listed chemical above safe-harbour levels, a clear and reasonable warning is required online before purchase, not only on the box (27 CCR 25602). The pack adds the standard short-form text as a required disclaimer when Prop 65 is mentioned.

Also: STURDY Act tip-over standard for dressers and clothing storage units (16 CFR 1261, from 2023); EU General Product Safety Regulation 2023/988 (from Dec 2024) for online listings — manufacturer details, warnings and safety information must appear on the listing.

## PR outlet types

Home and interiors magazines; sleep and mattress review sites; kitchen and cookware testers; lab-testing roundup sites; wedding registry and housewarming gift guides; interior design creators; home-goods trade press; Reddit (human-posted only).

## Schema extras

- `width`, `depth`, `height`, `weight` as `QuantitativeValue` with `unitCode`; `material`, `size`, `color`, `countryOfOrigin`.
- `hasVariant` / `isVariantOf` for sizes and colours; `additionalProperty` for thread count, weave, assembly time.
- Warranty goes on the `Offer` (`warranty` → `WarrantyPromise`), not on the Product.

## Common mistakes

- Dimensions only in an image or a PDF.
- "1000 thread count" built from multi-ply yarn.
- "Non-toxic" with no test or substance named.
- Missing Prop 65 warning on the product page for California buyers.
- Warranty "lifetime" with no terms linked.
- Not stating delivery type (curbside vs white-glove) and return fees on large items.
