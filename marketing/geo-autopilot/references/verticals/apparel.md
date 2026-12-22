# Vertical pack: apparel

> Rules summarised for planning; not legal advice. Re-check against the regulator before publishing.

Pack file: `assets/verticals/apparel.json`. Covers clothing, activewear, outerwear, underwear, socks, footwear and soft accessories. Bedding and towels use `home`.

## What wins in AI answers

- **Fit answered directly.** "Does it run small?" is the most-asked apparel question. Pages that state fit, model height and size worn, and garment measurements get quoted.
- **Exact fiber content** (e.g. "78% recycled nylon, 22% elastane") and fabric weight in gsm. Engines compare fabrics, not adjectives.
- **Size range and size chart in text**, in cm and inches, linked from every product.
- **Care in plain words** plus how it holds up — measured shrinkage or pilling beats "durable".
- **Certifications with numbers** (OEKO-TEX STANDARD 100, bluesign, RWS, GOTS, GRS). Engines and editors trust checkable claims.
- **Variant structure**: one product group with size and colour variants, not 40 separate products.

## Spec table (product page)

| Field | Required | Source |
|---|---|---|
| Fiber content (% by weight) | yes | content label / spec sheet |
| Fabric weight (gsm), construction | no | spec sheet |
| Fit and what it means | yes | pattern spec |
| Size range + size chart link | yes | variant list / size chart |
| Model height and size worn; garment measurements | no | shoot record / grading spec |
| Colours | yes | variants |
| Care instructions | yes | care label |
| Cut for (women, men, unisex, kids + age) | yes | product page |
| Country of manufacture | yes | label |
| Certifications with number | no | certifier |
| Closures and features | no | product page |

## Prompts to track

- Discovery: "best {category}", "most comfortable {category}", "best {category} that last".
- Problem: "how should {category} fit", "what fabric is best for {category}", "how to find the right {category_singular} size".
- Attribute: "{attribute} {category} that don't shrink".
- Comparison: "{brand} vs {competitor} sizing".
- Product verdict: "does the {brand} {product} run small".
- Trust: "{brand} sizing", "is {brand} ethical", "where is {brand} made".

## Prompts to avoid (blacklisted)

Nutrition, ingredients, servings, shelf life, taste/flavour (food); battery, charging, compatibility (electronics); assembly and thread count (home). These turn up when a generic template engine meets an apparel catalogue and waste tracking slots.

## Content types that win

- **Buying guide** by fabric, fit and use.
- **Comparison** with a size-for-size measurement table.
- **Fit guide** per product line: how to measure, chart, runs true/small/large (based on return reasons).
- **Wear test**: wash 10-20 times, measure shrinkage, pilling and colour; include competitors bought at retail.
- **FAQ hub** and **best-for guides** (tall, petite, hot climates, running).

## Compliance (US, EU, UK)

| Claim | Rule | Action |
|---|---|---|
| Fiber % ("100% cotton", "95% merino") | FTC Textile Fiber Products Identification Act (16 CFR 303), Wool Products Labeling Act (16 CFR 300); EU Textile Regulation 1007/2011 | cite label |
| "Bamboo", "cashmere" | FTC bamboo actions: say "rayon/viscose made from bamboo" | use generic fiber name |
| Eco-friendly, green, planet-friendly | FTC Green Guides 16 CFR 260.4; EU Directive 2024/825 bans generic environmental claims from 27 Sept 2026; UK CMA Green Claims Code, DMCC Act 2024 | prohibited |
| Sustainable, ethical, conscious | same | name the fact + proof |
| Carbon neutral, net zero (product) | EU 2024/825 bans offset-based neutrality claims; Green Guides 260.5 | prohibited |
| Recycled, organic, biodegradable | Green Guides 260.7-260.13; GRS/OCS/GOTS | give % + certificate |
| Antibacterial, antimicrobial, kills germs | EPA FIFRA treated-article exemption (40 CFR 152.25(a)): only claims protecting the article itself; EU Biocidal Products Regulation 528/2012 | prohibited |
| Odor-proof, odor-resistant | relies on treated-article rules or testing | name treatment / test |
| Made in USA | FTC Made in USA Labeling Rule (16 CFR 323): all or virtually all | qualify or cite |
| Waterproof, UPF 50 | FTC substantiation; AATCC/ISO test methods | cite test |
| OEKO-TEX, bluesign, RWS | certifier licence rules | give certificate number |

Also: FTC Care Labeling Rule (16 CFR 423) requires a permanent care label; your web copy should match it.

## PR outlet types

Fashion and style editors; menswear/womenswear newsletters; outdoor and running gear reviewers; certification-based sustainable-fashion directories; gift guides; YouTube try-on and wear-test channels; fit communities on Reddit (human-posted only); fashion retail trade press.

## Schema extras

- Use `ProductGroup` with `variesBy` (`https://schema.org/size`, `https://schema.org/color`), `productGroupID`, and `hasVariant`; each variant `isVariantOf` the group.
- On each variant: `size` (text or `SizeSpecification` with `sizeSystem`, `sizeGroup`), `color`, `material`, `pattern`.
- `audience` → `PeopleAudience` with `suggestedGender` and `suggestedMinAge`/`suggestedMaxAge` (kids).
- `countryOfOrigin`. Do not use `nutrition` or `suitableForDiet`.

## Common mistakes

- "Premium fabric" with no fiber %.
- Size chart as an image, or only on a site-wide page with no product link.
- Every colour/size as its own product: splits reviews and confuses engines.
- "Sustainable" in the title with no certificate — after Sept 2026 this is a banned generic claim in the EU.
- "Antibacterial" socks or activewear without an EPA-registered treatment.
- Model size missing: the single most useful fit fact.
- No exchange policy for size stated in text.
