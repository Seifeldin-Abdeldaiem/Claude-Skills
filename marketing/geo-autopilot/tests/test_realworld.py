#!/usr/bin/env python3
"""Regression tests for problems found on a real store's read-only run (December 2026).

Each test reproduces a pattern real Shopify themes have and the fake fixture stores did not:
site chrome and review widgets in the page text, nutrition stated only on a guide page, merch in
a food store, product types with pack codes, statement headings, long ingredient lists.
All HTML here is made up; no real store's content is stored in the repo.

    python3 -m unittest tests/test_realworld.py
"""
from __future__ import annotations

import re
import sys
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
sys.path.insert(0, str(SCRIPTS))

import brand_intel  # noqa: E402
import catalog_writer  # noqa: E402
import fact_extractor  # noqa: E402
import geo_crawler  # noqa: E402
import prompt_researcher  # noqa: E402
import prompt_universe  # noqa: E402
import vertical_classifier  # noqa: E402
import writer_core as wc  # noqa: E402

HOME = """<html><body>
<a class="skip-to-content-link" href="#main">Skip to content</a>
<div class="announcement-bar"><div class="marquee">FREE SHIPPING ON FIRST ORDER NO SEED OILS USDA ORGANIC</div></div>
<header class="site-header"><nav>Shop About Contact</nav></header>
<main id="main"><h1>Bite into better</h1>
<p>We make every Brightfield bar from organic whey protein and real dark chocolate.</p>
<div class="jdgm-widget jdgm-review-widget"><p>Love these bars! Dana K. Verified Buyer</p></div>
<p>Each bar carries 20g of protein and nothing artificial.</p></main>
<div id="CartDrawer" class="drawer"><p>Subtotal $0.00</p><button>Checkout</button></div>
<footer><a href="/policies/refund-policy">Refunds</a></footer></body></html>"""


def page(url: str, ptype: str, html: str) -> dict:
    return geo_crawler.analyse_page(url, html, ptype)


class PageText(unittest.TestCase):
    def test_main_text_leaves_out_chrome_and_review_widgets(self):
        p = page("https://brightfield.example/", "home", HOME)
        main = p["main_text"]
        self.assertIn("organic whey protein", main)
        for junk in ("Subtotal", "Checkout", "FREE SHIPPING", "Verified Buyer", "Shop About", "Refunds"):
            self.assertNotIn(junk, main)
        self.assertIn("Verified Buyer", p["text_excerpt"])  # the full text is kept for the audit

    def test_customer_quotes_and_cart_text_are_not_brand_copy(self):
        crawl = {"pages": [{"url": "u", "type": "home", "title": "", "headings": [],
                            "text_excerpt": 'Love these bars! Dana K. Verified Buyer. Subtotal $0.00 checkout now. '
                                            'FREE SHIPPING ON FIRST ORDER NO SEED OILS USDA ORGANIC CERTIFIED. '
                                            'We make every bar from organic whey protein.'}]}
        got = brand_intel.clean_sentences(crawl["pages"][0], crawl, [])
        self.assertEqual(got, ["We make every bar from organic whey protein."])


class LabelFacts(unittest.TestCase):
    def rx(self, key, text):
        m = re.search(fact_extractor.LABEL_RX[key], text, re.I)
        return next((g for g in m.groups() if g), m.group(0)) if m else None

    def test_allergen_statement_must_name_an_allergen(self):
        self.assertIsNone(self.rx("allergens", "Every bar contains 20g of protein."))
        self.assertEqual(self.rx("allergens", "Contains: milk, almonds and pecans."), "Contains: milk, almonds and pecans")
        self.assertEqual(self.rx("allergens", "It contains milk and almonds, so it is not a vegan bar."),
                         "contains milk and almonds")

    def test_a_cut_off_ingredient_list_is_never_used(self):
        self.assertFalse(fact_extractor.complete("ingredients", "Oats, Dark Chocolate (Cane Sugar, Cocoa Butter, Orga"))
        self.assertTrue(fact_extractor.complete("ingredients", "Oats, Dark Chocolate (Cane Sugar, Cocoa Butter)"))
        self.assertTrue(fact_extractor.complete("calories", "270"))

    def test_facts_stated_on_the_stores_own_guide_page(self):
        guide = page("https://brightfield.example/pages/best-bars", "content",
                     "<html><body><main><h1>Best bars</h1><p>Our Midnight Caramel is a 70g bar with 20g of protein, "
                     "270 calories and 7g total sugars.</p><p>Midnight Caramel and Cinnamon Crunch both use organic "
                     "whey, with 250 calories.</p></main></body></html>")
        crawl = {"pages": [guide], "catalog": [
            {"handle": "midnight-caramel", "title": "Midnight Caramel", "vendor": "Brightfield", "product_type": "Protein Bars"},
            {"handle": "cinnamon-crunch", "title": "Cinnamon Crunch", "vendor": "Brightfield", "product_type": "Protein Bars"}]}
        products: dict = {"midnight-caramel": {}, "cinnamon-crunch": {}}
        fact_extractor.cross_page_specs(crawl, vertical_classifier.load_pack("food"), products)
        mc = products["midnight-caramel"]
        self.assertEqual(mc["calories"]["value"], "270")
        self.assertEqual(mc["total_sugars_g"]["value"], "7")
        self.assertEqual(mc["net_weight"]["value"], "70g")
        self.assertEqual(mc["calories"]["source"], "https://brightfield.example/pages/best-bars")
        self.assertEqual(products["cinnamon-crunch"], {})  # a sentence naming two products proves nothing for either

    def test_certification_keeps_its_full_name(self):
        crawl = {"pages": [{"url": "https://b.example/pages/about", "type": "about", "text_excerpt":
                            "Every bar is USDA Organic certified and made in small batches."}]}
        certs = fact_extractor.store_facts(crawl).get("certifications", {}).get("value", [])
        self.assertIn("USDA Organic", certs)


class Catalogue(unittest.TestCase):
    def test_merch_in_a_food_store_is_skipped_not_judged_as_food(self):
        tee = {"title": "Brightfield Tees", "product_type": "", "tags": ["Brightfield Wear"],
               "variants": [{"title": s} for s in ("S", "M", "L", "XL")],
               "body_text": "Soft cotton t-shirt with our logo. Relaxed fit."}
        bar = {"title": "Midnight Caramel", "product_type": "Protein Bars", "tags": ["dark chocolate protein bar"]}
        self.assertEqual(vertical_classifier.off_vertical(tee, "food"), "apparel")
        self.assertIsNone(vertical_classifier.off_vertical(bar, "food"))

    def test_pack_codes_are_not_categories(self):
        self.assertEqual(catalog_writer.clean_type("12PK - 70GR Protein Bars"), "protein bars")
        self.assertEqual(prompt_universe._clean("12PK - 70GR Protein Bars"), "Protein Bars")


class Prompts(unittest.TestCase):
    def test_statement_headings_are_not_shopper_questions(self):
        crawl = {"pages": [{"url": "https://b.example/pages/about", "type": "about", "question_headings": [
            "What we stand for shapes everything we create.", "Why we exist", "What makes Brightfield different?"]}]}
        got = [p["text"] for p in prompt_researcher.faq_prompts(crawl, "Brightfield")]
        self.assertEqual(got, ["what makes brightfield different"])


class Editor(unittest.TestCase):
    def test_quoted_label_lists_are_copied_whole_and_not_scored_as_voice(self):
        ing = ("Ingredients: Organic Whey Protein Isolate, Organic Dark Chocolate (Organic Cane Sugar, Organic "
               "Chocolate Liquor, Organic Cocoa Butter), Organic Tapioca Fiber, Organic Coconut Glycerin, Organic Pea "
               "Protein, Organic Inulin, Caramel (Inulin, Water, Coconut Oil, Salt), Organic Peanut Butter.")
        doc = [{"type": "h2", "text": "What is in it"},
               {"type": "p", "sentences": [wc.S(ing, kind="claim"), wc.S("We make it in small batches.", kind="claim")]}]
        issues = wc.edit_review(doc, None)["issues"]
        self.assertFalse([i for i in issues if i["check"] in ("long-sentence", "answer-first")], issues)
        self.assertEqual(wc.voice_text(doc), "We make it in small batches.")


if __name__ == "__main__":
    unittest.main(verbosity=1)
