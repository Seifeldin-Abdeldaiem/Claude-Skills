# Vertical pack: consumer electronics

> Rules summarised for planning; not legal advice. Re-check against the regulator before publishing.

Pack file: `assets/verticals/electronics.json`. Covers audio, chargers and cables, power banks, phone and computer accessories, smart home, wearables and peripherals.

## What wins in AI answers

- **Identifiers.** GTIN and MPN/model number on every product and in the merchant feed. AI shopping surfaces match products across retailers by them; without them you are a "similar item".
- **Compatibility stated explicitly**: devices, OS versions, standards (Qi2, USB PD, MagSafe), and what does not work. "Does X work with Y" is the top electronics prompt.
- **Specs with test conditions**: "30 h at 50% volume, ANC off, AAC" beats "all-day battery". Engines repeat numbers with conditions and avoid unqualified ones.
- **What's in the box** — especially whether a charger is included.
- **Warranty, update support and repair options in text.**
- **Independent tests**: lab review sites carry great weight; give them review units and data.

## Spec table (product page)

| Field | Required | Source |
|---|---|---|
| Model number / MPN | yes | spec sheet |
| GTIN (UPC/EAN) | yes | GS1 / packaging |
| Compatibility | yes | tested device list |
| Connectivity (BT version + codecs, Wi-Fi, ports) | yes | spec sheet |
| Battery capacity (mAh, Wh) | no | cell label |
| Battery life + test conditions | no | test report |
| Charging (W in/out, time, charger included?) | no | spec sheet |
| Key performance specs + method | yes | spec sheet / test |
| IP rating (IEC 60529) | no | certificate |
| Dimensions, weight | yes | spec sheet |
| What's in the box | yes | packing list |
| Warranty (+ EU/UK legal guarantee) | yes | terms page |
| Certifications (FCC ID, UL/ETL, CE, UKCA, Qi, MFi) | no | FCC ID search / databases |
| Software/security update period | no | brand (UK PSTI Act) |
| Repairability, spare parts | no | brand / EPREL |

## Prompts to track

- Problem: "do {category} work with iPhone and Android", "how long should a {category_singular} battery last", "what IP rating do I need for a {category_singular}".
- Attribute: "{attribute} {category} with the longest battery life".
- Comparison: "{brand} vs {competitor} battery life".
- Product verdict: "{brand} {product} specs", "{brand} {product} problems".
- Trust: "{brand} warranty", "is {brand} reliable", "{brand} customer support".

## Prompts to avoid (blacklisted)

Nutrition, servings, ingredients, taste, shelf life (food/beauty); size charts, fabric, washing (apparel/home textiles); skin type, cruelty-free, vegan (beauty).

## Content types that win

- **Buying guide** by compatibility, battery and the specs that matter.
- **Comparison** with matched test conditions.
- **Compatibility guide**: a device × feature table with firmware version and date.
- **Test report**: battery, charging, range measured the same way across competitors.
- **Troubleshooting**: pairing, resets, firmware — wins "problems" prompts and cuts returns.
- **FAQ hub** and **best-for guides** (running, commuting, gaming, travel).

## Compliance (US, EU, UK)

| Claim | Rule | Action |
|---|---|---|
| Battery life ("30 hours", "all-day") | FTC substantiation + disclose material conditions; EU UCPD 2005/29/EC; UK CMA | add conditions + cite |
| "% faster", "fastest", "best-in-class" | FTC comparative-claim substantiation | name basis + conditions |
| Military grade / mil-spec | MIL-STD-810 has no certification; FTC deception | prohibited unless exact method + lab |
| Waterproof / water resistant | must match IEC 60529 IP rating | use IP rating |
| FCC / UL / CE / UKCA / Qi / MFi | FCC equipment authorisation (47 CFR Part 2); CE and UKCA are self-declarations under RED 2014/53/EU and UK Radio Equipment Regs 2017 | give ID/number; never "CE certified" |
| Lifetime / N-year warranty | FTC 16 CFR 239, Magnuson-Moss; EU Directive 2019/771 and UK Consumer Rights Act 2015 2-year legal guarantee | link terms, state legal guarantee |
| Universal / works with all | FTC deception | list supported + exceptions |
| Eco-friendly, carbon neutral | Green Guides; EU 2024/825 (Sept 2026); UK CMA | specific fact |
| Charger included / USB-C | EU common charger Directive 2022/2380: USB-C on covered devices since 28 Dec 2024 (laptops from 28 Apr 2026), offer without charger, pictogram + power-range label | state charger + W range |
| Unhackable / 100% secure | FTC Section 5; UK PSTI Act 2022 (in force 29 Apr 2024: no default passwords, published update period, vulnerability contact); EU Cyber Resilience Act 2024/2847 | prohibited |
| Made in USA | FTC 16 CFR 323 | qualify ("assembled in USA") |

Also: WEEE Directive 2012/19/EU and UK WEEE Regulations 2013 (take-back, crossed-bin symbol); EU Batteries Regulation 2023/1542 (removable/replaceable portable batteries from Feb 2027, battery labelling); EU Ecodesign rules for phones and tablets (repairability class and spare parts, from June 2025).

## PR outlet types

Tech review publications; lab-testing review sites; audio, mobile and smart-home specialist blogs; YouTube unboxing and review channels; deal and price-tracking sites; gift guides; tech trade press; Reddit enthusiast communities (human-posted only).

## Schema extras

- `gtin` (or `gtin12/13/14`), `mpn`, `model`, `sku` — strongly expected; missing identifiers is a feed error.
- `additionalProperty` (`PropertyValue`) for battery life, Bluetooth version, IP rating, charging W — with units.
- `weight`, `width`, `depth`, `height`, `color`, `countryOfOrigin`; `isAccessoryOrSparePartFor` for accessories.
- Warranty on the `Offer` (`WarrantyPromise`).

## Common mistakes

- No GTIN/MPN, or the SKU stuffed into GTIN.
- Battery numbers with no test conditions.
- "Waterproof" on an IPX4 product.
- "CE certified".
- Compatibility lists that are years old with no firmware version or date.
- Hiding restocking fees and the EU/UK 2-year legal guarantee.
