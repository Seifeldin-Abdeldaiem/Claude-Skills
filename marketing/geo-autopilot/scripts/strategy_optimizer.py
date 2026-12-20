#!/usr/bin/env python3
"""
strategy_optimizer.py — Build the month-long GEO plan and improve it until it stops getting better.

Turns audit gaps, the prompt universe, content candidates, the catalogue batch,
competitor plays and the company objective into a 4-week plan, under per-role
capacity, with dependencies respected. Then it improves the plan by steepest-
ascent local search — add / drop / swap / pull-earlier / swap-content moves —
re-scoring after every move and stopping only when no move improves it. Every
iteration is logged, so the approver can see how the plan got there.

Plan value =  Σ task value × time factor  (earlier fixes earn more of the month)
            + 25 × prompt-weight coverage   (share of tracked prompt demand the plan serves)
Task value =  impact × gap severity × objective alignment × competitor boost × learned prior
              (learner.py priors for the vertical, when present: a multiplier per action type,
               else per pillar (square-rooted, so pillar-level evidence moves values less);
               carried-over held content gets ×1.25 so it is finished before new work starts)

Monthly service scope is enforced as hard constraints (configurable):
  * 150 tracked prompts: baseline (wk1) and re-measure (wk4)
  * extensive technical SEO: technical/access fixes ticketed and scheduled
  * 4 content assets per month (from content candidates, best coverage wins)
  * product catalogue optimisation batch + merchant feed
  * digital PR execution sprint (research → pitch → follow-up → report)
  * advanced attribution setup (wk1) and report (wk4)
  * competitor intelligence (wk1, after baseline)
  * monthly strategy meeting (wk4)

Stdlib only. Deterministic.

Usage:
    python3 strategy_optimizer.py --audit audit.json --prompts prompts.json --manifest assets/manifest.json \
        --catalog catalog/catalog_scores.json --objective revenue --out plan.json
    python3 strategy_optimizer.py ... --capacity dev=12,content=24,ops=8,pr=8,analyst=10 --content-assets 4
    python3 strategy_optimizer.py ... --priors geo-runs/learning/priors/food.json

Exit codes: 0 plan produced, 2 bad input.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import date, timedelta
from pathlib import Path
from typing import Any

WEEKS = 4
DEFAULT_CAPACITY = {"dev": 12, "content": 24, "ops": 8, "pr": 8, "analyst": 10}
SEVERITY = {"critical": 5, "high": 3, "medium": 2, "low": 1}

OBJECTIVE_PILLAR = {
    "revenue":   {"access": 1.0, "technical": 0.8, "structured": 1.0, "content": 0.9, "entity": 0.6, "trust": 0.9,
                  "offsite": 0.9, "measurement": 0.8},
    "awareness": {"access": 1.0, "technical": 0.7, "structured": 0.6, "content": 1.0, "entity": 0.9, "trust": 0.6,
                  "offsite": 1.0, "measurement": 0.8},
    "category":  {"access": 1.0, "technical": 0.7, "structured": 0.8, "content": 1.0, "entity": 0.9, "trust": 0.7,
                  "offsite": 1.0, "measurement": 0.8},
    "trust":     {"access": 1.0, "technical": 0.7, "structured": 0.9, "content": 0.7, "entity": 1.0, "trust": 1.0,
                  "offsite": 0.8, "measurement": 0.8},
}

# id: (title, pillar, role, hours, impact 1-10, prereqs, serves_intents, deliverable, acceptance, asset)
LIBRARY: dict[str, tuple] = {
    "robots-ai-policy": ("Deploy AI-crawler robots.txt policy", "access", "dev", 1, 10, [], ["*"],
                         "robots.txt live", "AC-01 passes on re-crawl; training policy matches approval", "technical/robots.txt"),
    "server-render-product-content": ("Server-render product title, price, description, specs", "access", "dev", 16, 9,
                                      [], ["product_verdict", "price"], "Template change",
                                      "Product text visible with JS disabled", None),
    "fix-indexability": ("Remove noindex from key templates", "access", "dev", 2, 8, [], ["*"], "Template change",
                         "AC-03 passes", None),
    "sitemap-hygiene": ("Rebuild sitemaps: full catalogue, no dead/param URLs, lastmod", "technical", "dev", 3, 5, [],
                        ["product_verdict"], "sitemap.xml", "AC-04, TS-04, TS-05, TS-06, TS-13 pass", None),
    "technical-seo-fixes": ("Ship technical SEO ticket batch", "technical", "dev", 8, 6, [], ["*"],
                            "Tickets closed", "Every ticket in technical-seo-fixes.md re-crawls as pass",
                            "technical/technical-seo-fixes.md"),
    "publish-llms-txt": ("Publish /llms.txt", "access", "dev", 1, 2, [], [], "/llms.txt live",
                         "Returns 200 with current content", "technical/llms.txt"),
    "schema-organization": ("Deploy Organization/OnlineStore schema with sameAs + @id", "structured", "dev", 2, 6, [],
                            ["trust"], "JSON-LD on homepage", "SD-01, EN-01, TS-14 pass; validator clean",
                            "schema/organization.jsonld"),
    "schema-product": ("Deploy complete Product + Offer schema on product template", "structured", "dev", 6, 9,
                       ["schema-organization"], ["product_verdict", "price", "attribute"], "Template JSON-LD",
                       "SD-02, SD-03, SD-08 pass; Rich Results Test clean", "schema/products"),
    "product-identifiers": ("Backfill GTIN / MPN + brand across catalogue", "structured", "ops", 4, 5, [],
                            ["product_verdict", "price"], "Catalogue data", "SD-04 passes; feed gaps cleared", None),
    "reviews-markup": ("Expose real reviews in HTML + aggregateRating", "structured", "dev", 4, 7, ["schema-product"],
                       ["product_verdict", "trust"], "Template change", "SD-05, TR-02 pass", None),
    "schema-policies": ("Deploy MerchantReturnPolicy + shipping details", "structured", "dev", 2, 4,
                        ["schema-organization"], ["trust"], "JSON-LD", "SD-06 passes", "schema/policies.jsonld"),
    "schema-breadcrumbs": ("Add BreadcrumbList to product template", "structured", "dev", 2, 2, [], [],
                           "Template JSON-LD", "SD-07 passes", None),
    "catalog-optimization": ("Catalogue optimisation batch: rewrite + spec tables", "content", "content", 0, 9, [],
                             ["product_verdict", "attribute", "price"], "Updated product pages",
                             "Each batch product scores >= 80 in catalog_optimizer.py", "catalog/product_briefs"),
    "merchant-feeds": ("Submit/verify merchant feeds (Google, Microsoft, ChatGPT, Perplexity)", "offsite", "ops", 6, 9,
                       [], ["price", "product_verdict", "best_for"], "Approved feeds",
                       "OS-01 passes; feed diagnostics < 2% disapproved", "catalog/merchant_feed.csv"),
    "collection-copy": ("Answer-first copy on top collections", "content", "content", 6, 5, [],
                        ["attribute", "price", "discovery"], "Collection intros", "CT-05 passes", None),
    "meta-cleanup": ("Titles, metas, H1s, OG tags clean-up", "technical", "content", 3, 3, [], [],
                     "Meta fields", "CT-06, CT-08, TS-03, TS-10 pass", None),
    "alt-text": ("Descriptive alt text on product imagery", "content", "content", 3, 2, [], [],
                 "Alt text", "CT-07 passes", None),
    "product-faqs": ("Visible Q&A blocks on top products", "content", "content", 6, 5, ["catalog-optimization"],
                     ["product_verdict", "trust"], "Product Q&A", "CT-03 passes", None),
    "entity-profiles": ("Claim/align brand profiles (social, review, marketplace, Wikidata if notable)", "entity", "ops",
                        4, 5, [], ["trust"], "Profiles list", "EN-01, EN-04, TR-04 pass", None),
    "about-page-facts": ("Rewrite About page with verifiable facts", "entity", "content", 2, 4, [], ["trust"],
                         "About page", "EN-02 passes", None),
    "policy-pages": ("Publish complete return / shipping / privacy pages", "trust", "content", 2, 4, [], ["trust"],
                     "Policy pages", "TR-01 passes", None),
    "review-velocity": ("Launch post-purchase review request flow", "trust", "ops", 4, 7, [],
                        ["product_verdict", "trust"], "Live flow", "Flow live; reviews/week tracked", None),
    "content-refresh-cadence": ("Add 'last updated' + dateModified to guides/FAQs", "trust", "dev", 2, 3, [], [],
                                "Template change", "TR-03 passes", None),
    "link-policy-pages": ("Link existing policy pages from footer + sitemap", "trust", "dev", 1, 4, [], ["trust"],
                          "Footer links", "TR-05 passes on re-crawl", None),
    "remove-agent-instructions": ("Remove instructions aimed at AI agents from robots.txt / agents.md", "trust", "dev",
                                  1, 5, [], ["*"], "Cleaned files", "TR-06 passes on re-crawl", None),
    "fix-site-claims": ("Remove prohibited claims and add sources / required disclaimers on store pages", "trust",
                        "content", 2, 5, [], ["product_verdict", "trust"], "Edited copy (drafted, owner-approved)",
                        "claim_checker.py finds no prohibited claim or missing disclaimer on re-crawl", None),
    "community-presence": ("Disclosed brand answers in top category threads", "offsite", "pr", 4, 5, [],
                           ["best_for", "discovery", "alternatives"], "5 helpful, disclosed answers",
                           "Answers live; logged in tracker", None),
}

# Service-scope tasks: always scheduled, at a fixed week.
SCOPE_TASKS: list[dict] = [
    {"id": "measurement-setup", "title": "Advanced attribution setup: AI channel group, post-purchase survey, UTMs",
     "pillar": "measurement", "role": "analyst", "hours": 3, "week": 1, "impact": 8, "serves": [],
     "deliverable": "GA4 channel + survey live", "acceptance": "MS-01 passes; first weekly export runs",
     "asset": "measurement/ga4-ai-channel.md"},
    {"id": "visibility-baseline", "title": "Baseline: run 150 tracked prompts across 6 AI engines",
     "pillar": "measurement", "role": "analyst", "hours": 4, "week": 1, "impact": 8, "serves": [],
     "deliverable": "visibility-baseline.json", "acceptance": "All tracked prompts x engines recorded; MS-02 passes",
     "asset": "measurement/prompt-runs-template.csv"},
    {"id": "competitor-intel", "title": "Competitor intelligence brief (share of voice, head-to-head, source graph)",
     "pillar": "measurement", "role": "analyst", "hours": 3, "week": 1, "impact": 6, "serves": [],
     "deliverable": "intel.json + brief", "acceptance": "Plays ranked; PR target list refreshed",
     "prereqs": ["visibility-baseline"], "asset": None},
    {"id": "pr-research", "title": "Digital PR: verify contacts for A/B targets, finalise pitches", "pillar": "offsite",
     "role": "pr", "hours": 4, "week": 1, "impact": 6, "serves": ["best_for", "discovery"],
     "deliverable": "targets.csv contacts filled", "acceptance": "Named contact for every A target",
     "asset": "pr/targets.csv"},
    {"id": "pr-pitch", "title": "Digital PR: send touch 1 to A targets + publish linkable data asset",
     "pillar": "offsite", "role": "pr", "hours": 5, "week": 2, "impact": 7, "serves": ["best_for", "discovery", "alternatives"],
     "deliverable": "Pitches sent", "acceptance": "Touch 1 logged for all A targets", "prereqs": ["pr-research"],
     "asset": "pr/pitches.md"},
    {"id": "pr-followup", "title": "Digital PR: touch 2 + B targets", "pillar": "offsite", "role": "pr", "hours": 4,
     "week": 3, "impact": 5, "serves": [], "deliverable": "Follow-ups sent", "acceptance": "Touch 2 logged",
     "prereqs": ["pr-pitch"], "asset": "pr/outreach-sequence.md"},
    {"id": "pr-report", "title": "Digital PR: touch 3, placements report", "pillar": "offsite", "role": "pr", "hours": 3,
     "week": 4, "impact": 4, "serves": [], "deliverable": "PR report", "acceptance": "Outcome logged per target",
     "prereqs": ["pr-followup"], "asset": "pr/targets.csv"},
    {"id": "visibility-remeasure", "title": "Re-measure 150 prompts; compute deltas vs baseline", "pillar": "measurement",
     "role": "analyst", "hours": 4, "week": 4, "impact": 7, "serves": [], "deliverable": "visibility.json with deltas",
     "acceptance": "Deltas computed for every tracked prompt", "prereqs": ["visibility-baseline"],
     "asset": "measurement/prompt-runs-template.csv"},
    {"id": "attribution-report", "title": "Attribution report: AI sessions, orders, revenue, assisted, dark-AI estimate",
     "pillar": "measurement", "role": "analyst", "hours": 2, "week": 4, "impact": 6, "serves": [],
     "deliverable": "attribution.json + summary", "acceptance": "Four attribution layers reported",
     "prereqs": ["measurement-setup"], "asset": None},
    {"id": "monthly-strategy-meeting", "title": "Monthly strategy meeting: results, decisions, next-month plan",
     "pillar": "measurement", "role": "analyst", "hours": 2, "week": 4, "impact": 6, "serves": [],
     "deliverable": "Meeting pack + decisions log", "acceptance": "Next month's objective + scope approved",
     "prereqs": ["visibility-remeasure", "attribution-report"], "asset": None},
]
# audit check actions that are executed by a differently named plan task
ALIASES = {"rewrite-product-descriptions": "catalog-optimization", "buying-guides": "content:buying-guide",
           "comparison-pages": "content:comparison", "faq-hub": "content:faq-hub"}
CONTENT_GAP_KEY = {"buying-guide": "content:buying-guide", "best-for-guide": "content:buying-guide",
                   "comparison": "content:comparison", "faq-hub": "content:faq-hub"}
ALWAYS_LIBRARY = {"robots-ai-policy", "technical-seo-fixes", "catalog-optimization"}  # scope: technical + catalogue
CARRY_BOOST = 1.25  # held content carried over from last month


def prior_key(a: dict) -> str:
    return "content:" + a["content_type"] if a.get("kind") == "content" else a["id"]


def prior_multiplier(priors: dict | None, a: dict) -> float:
    """Learned value multiplier for an action (1.0 without priors or evidence). Scope tasks never change."""
    if not priors or a.get("kind") == "scope":
        return 1.0
    act = (priors.get("actions") or {}).get(prior_key(a))
    if act and "multiplier" in act:
        return float(act["multiplier"])
    pil = (priors.get("pillars") or {}).get(a.get("pillar"))
    return round(float(pil["multiplier"]) ** 0.5, 3) if pil and "multiplier" in pil else 1.0


class Planner:
    def __init__(self, audit: dict, prompts: list[dict], manifest: dict, catalog: dict | None, objective: str,
                 capacity: dict[str, float], n_content: int, boosts: dict[str, float], catalog_batch: int,
                 hours_per_product: float, priors: dict | None = None, carry: set[str] | None = None):
        self.priors = priors or None
        self.carry = set(carry or ())  # action ids carried over from last month (held content)
        self.prompts = prompts
        self.total_weight = sum(p["weight"] for p in prompts) or 1.0
        self.capacity = capacity
        self.n_content = n_content
        self.align = OBJECTIVE_PILLAR[objective]
        self.boosts = boosts
        self.checks = audit.get("checks", [])
        fails = [c for c in self.checks if c["status"] == "fail"]
        self.gap: dict[str, float] = {}
        self.evidence: dict[str, list[str]] = {}
        for c in fails:
            for a in c["actions"]:
                a = ALIASES.get(a, a)
                self.gap[a] = self.gap.get(a, 0) + SEVERITY[c["severity"]]
                self.evidence.setdefault(a, []).append(c["id"])
        self.critical = {ALIASES.get(a, a) for c in fails if c["severity"] == "critical" for a in c["actions"]}
        batch = (catalog or {}).get("batch", [])[:catalog_batch]
        self.catalog_batch = batch
        self.actions: dict[str, dict] = {}
        for aid, (title, pillar, role, hours, impact, prereqs, serves, deliv, acc, asset) in LIBRARY.items():
            if aid == "catalog-optimization":
                hours = max(4.0, round(len(batch) * hours_per_product, 1)) if batch else 0
                if not batch:
                    continue
                title = f"{title} ({len(batch)} products)"
            self.actions[aid] = {"id": aid, "title": title, "pillar": pillar, "role": role, "hours": hours,
                                 "impact": impact, "prereqs": prereqs, "serves": serves, "deliverable": deliv,
                                 "acceptance": acc, "asset": asset, "kind": "library"}
        for c in manifest.get("content_candidates", []):
            self.actions["content:" + c["id"]] = {
                "id": "content:" + c["id"], "title": f"Content asset: {c['title']}", "pillar": "content",
                "role": "content", "hours": 12 if c["type"] in ("buying-guide", "comparison") else 9,
                "impact": 8, "prereqs": [], "serves": [], "prompt_ids": c.get("prompt_ids", []),
                "deliverable": f"Published {c['type']}", "acceptance": "Published, internally linked, in sitemap + "
                "llms.txt; covers every prompt in the brief", "asset": c.get("brief"), "kind": "content",
                "content_type": c["type"]}
        self.scope = {t["id"]: {**t, "prereqs": t.get("prereqs", []), "kind": "scope"} for t in SCOPE_TASKS}

    # ----------------------------------------------------------- scoring
    def task_value(self, a: dict) -> float:
        if a["kind"] == "scope":
            return a["impact"] * 1.0
        return self._base_value(a) * prior_multiplier(self.priors, a) * (CARRY_BOOST if a["id"] in self.carry else 1.0)

    def _base_value(self, a: dict) -> float:
        if a["kind"] == "content":
            covered = sum(p["weight"] for p in self.prompts if p["id"] in a["prompt_ids"]) / self.total_weight
            gap = self.gap.get(CONTENT_GAP_KEY.get(a["content_type"], ""), 0)
            return a["impact"] * (0.5 + 10 * covered) * (1 + gap / 10) * self.align["content"] * self.boosts.get(
                "comparison-pages" if a["content_type"] == "comparison" else
                "faq-hub" if a["content_type"] == "faq-hub" else "buying-guides", 1.0)
        gap = self.gap.get(a["id"], 0)
        if gap == 0:
            return 0.0  # nothing failing for this action to fix: not worth anyone's hours this month
        base = min(1.0 + gap / 5, 3.0)
        return a["impact"] * base * self.align.get(a["pillar"], 0.7) * self.boosts.get(a["id"], 1.0)

    def coverage(self, sched: dict[str, int]) -> float:
        intents = set()
        ids = set()
        for aid in sched:
            a = self.get(aid)
            intents.update(a.get("serves", []))
            ids.update(a.get("prompt_ids", []))
        intents.discard("*")  # access fixes unlock every prompt but answer none on their own
        w = sum(p["weight"] for p in self.prompts if p["id"] in ids or p["intent"] in intents)
        return w / self.total_weight

    def get(self, aid: str) -> dict:
        return self.actions.get(aid) or self.scope[aid]

    def score(self, sched: dict[str, int]) -> float:
        v = sum(self.task_value(self.get(a)) * (1 + 0.12 * (WEEKS - w)) for a, w in sched.items())
        return round(v + 25 * self.coverage(sched), 3)

    # ----------------------------------------------------------- feasibility
    def load(self, sched: dict[str, int]) -> dict[int, dict[str, float]]:
        ld = {w: {r: 0.0 for r in self.capacity} for w in range(1, WEEKS + 1)}
        for aid, w in sched.items():
            a = self.get(aid)
            ld[w][a["role"]] = ld[w].get(a["role"], 0) + a["hours"]
        return ld

    def splits(self, a: dict) -> bool:
        return a["hours"] > max(self.capacity.get(a["role"], 0), 1)

    def feasible(self, sched: dict[str, int]) -> bool:
        ld = self.load(sched)
        for w in ld:
            for r, h in ld[w].items():
                cap = self.capacity.get(r, 0)
                big = [aid for aid, wk in sched.items() if wk == w and self.get(aid)["role"] == r
                       and self.splits(self.get(aid))]
                if h > cap + 1e-9 and not (len(big) == 1 and h - self.get(big[0])["hours"] <= 0):
                    return False
        for aid, w in sched.items():
            for p in self.get(aid)["prereqs"]:
                if p in self.actions or p in self.scope:
                    if p not in sched or sched[p] > w:
                        return False
        content = [a for a in sched if a.startswith("content:")]
        if len(content) > self.n_content:
            return False
        if len({sched[a] for a in content}) < min(len(content), WEEKS) and len(content) <= WEEKS:
            return False  # one content asset per week while n <= 4: steady publishing cadence
        return True

    def earliest(self, sched: dict[str, int], aid: str) -> int | None:
        for w in range(1, WEEKS + 1):
            trial = dict(sched)
            trial[aid] = w
            if self.feasible(trial):
                return w
        return None

    # ----------------------------------------------------------- search
    def initial(self) -> dict[str, int]:
        sched = {tid: t["week"] for tid, t in self.scope.items()}
        if not self.feasible(sched):
            ld = self.load(sched)
            over = {f"wk{w}:{r}": h for w in ld for r, h in ld[w].items() if h > self.capacity.get(r, 0)}
            raise ValueError(f"service-scope tasks alone exceed capacity {over}; raise --capacity for those roles")
        must = sorted(ALWAYS_LIBRARY | (self.critical & set(self.actions)),
                      key=lambda a: -self.task_value(self.get(a)))
        for aid in must:
            if aid not in self.actions:
                continue
            for p in self.get(aid)["prereqs"]:
                if p in self.actions and p not in sched:
                    w = self.earliest(sched, p)
                    if w:
                        sched[p] = w
            w = self.earliest(sched, aid)
            if w:
                sched[aid] = w
        # scope: the monthly content quota is reserved before optional work competes for hours
        content = sorted((a for a in self.actions if a.startswith("content:")),
                         key=lambda a: -self.task_value(self.get(a)))
        for aid in content:
            if sum(1 for x in sched if x.startswith("content:")) >= self.n_content:
                break
            w = self.earliest(sched, aid)
            if w:
                sched[aid] = w
        # seed = plain value order (no density, no coverage synergy, no timing): a deliberately simple
        # starting point; the local search below is what makes the plan good, and its log shows how.
        cands = sorted((a for a in self.actions if a not in sched), key=lambda a: -self.task_value(self.get(a)))
        for aid in cands:
            if self.task_value(self.get(aid)) <= 0:
                continue
            w = self.earliest(sched, aid)
            if w:
                sched[aid] = w
        return sched

    def locked(self) -> set[str]:
        return set(self.scope) | (ALWAYS_LIBRARY & set(self.actions)) | (self.critical & set(self.actions))

    def neighbours(self, sched: dict[str, int]):
        locked = self.locked()
        outside = [a for a in self.actions if a not in sched and self.task_value(self.get(a)) > 0]
        for aid in outside:  # add
            w = self.earliest(sched, aid)
            if w:
                n = dict(sched)
                n[aid] = w
                yield f"add {aid} @wk{w}", n
        for aid in list(sched):
            if aid in self.scope:
                continue
            if aid not in locked:  # drop (only if nothing depends on it)
                if not any(aid in self.get(o)["prereqs"] for o in sched if o != aid):
                    n = dict(sched)
                    del n[aid]
                    yield f"drop {aid}", n
                for bid in outside:  # swap
                    n = dict(sched)
                    del n[aid]
                    w = self.earliest(n, bid)
                    if w and self.feasible(n):
                        n[bid] = w
                        yield f"swap {aid} -> {bid} @wk{w}", n
            for w in range(1, sched[aid]):  # pull earlier
                n = dict(sched)
                n[aid] = w
                if self.feasible(n):
                    yield f"move {aid} wk{sched[aid]}->wk{w}", n
                    break
        for aid in [a for a in sched if a not in self.scope]:  # pull earlier by bumping lower-value work later
            a = self.get(aid)
            for w in range(1, sched[aid]):
                n = dict(sched)
                n[aid] = w
                bumped = []
                for bid in sorted((b for b in n if n[b] == w and b != aid and b not in self.scope
                                   and self.get(b)["role"] == a["role"]
                                   and self.task_value(self.get(b)) < self.task_value(a)),
                                  key=lambda b: self.task_value(self.get(b))):
                    if self.feasible(n):
                        break
                    for later in range(w + 1, WEEKS + 1):
                        trial = dict(n)
                        trial[bid] = later
                        ld = self.load(trial)[w][a["role"]]
                        if ld < self.load(n)[w][a["role"]] and all(
                                trial.get(p, 99) <= later for p in self.get(bid)["prereqs"] if p in trial):
                            n = trial
                            bumped.append(bid)
                            break
                if bumped and self.feasible(n):
                    yield f"pull {aid} wk{sched[aid]}->wk{w}, defer {', '.join(bumped)}", n
                    break
        for aid in [a for a in sched if a not in self.scope]:  # defer one task, then re-pack everything forward
            for w in range(sched[aid] + 1, WEEKS + 1):
                n = dict(sched)
                n[aid] = w  # may overload week w until the re-pack below empties it
                rest = dict(n)
                del rest[aid]
                moved = []
                for bid in sorted((b for b in rest if b not in self.scope),
                                  key=lambda b: -self.task_value(self.get(b))):
                    for e in range(1, rest[bid]):
                        trial = dict(rest)
                        trial[bid] = e
                        if self.feasible(trial):
                            rest = trial
                            moved.append(bid)
                            break
                rest[aid] = w
                n = rest
                if moved and self.feasible(n):
                    yield f"defer {aid} wk{sched[aid]}->wk{w}, pull forward {', '.join(moved)}", n
        movable = [a for a in sched if a not in self.scope]
        for i, a in enumerate(movable):  # exchange weeks: pull high-value work forward, defer low-value work
            for b in movable[i + 1:]:
                if sched[a] == sched[b] or self.get(a)["role"] != self.get(b)["role"]:
                    continue
                n = dict(sched)
                n[a], n[b] = sched[b], sched[a]
                if self.feasible(n):
                    yield f"reorder {a} wk{sched[a]} <-> {b} wk{sched[b]}", n

    def optimise(self, max_iter: int = 200) -> tuple[dict[str, int], list[dict]]:
        sched = self.initial()
        cur = self.score(sched)
        history = [{"iteration": 0, "score": cur, "change": "greedy initial plan", "tasks": len(sched)}]
        for it in range(1, max_iter + 1):
            best, best_s, best_desc = None, cur, ""
            for desc, n in self.neighbours(sched):
                s = self.score(n)
                if s > best_s + 1e-6:
                    best, best_s, best_desc = n, s, desc
            if best is None:
                history.append({"iteration": it, "score": cur, "change": "converged: no improving move", "tasks": len(sched)})
                break
            sched, cur = best, best_s
            history.append({"iteration": it, "score": cur, "change": best_desc, "tasks": len(sched)})
        return sched, history


def plan_document(p: Planner, sched: dict[str, int], history: list[dict], start: date, objective: str) -> dict:
    tasks = []
    for aid, w in sorted(sched.items(), key=lambda kv: (kv[1], -p.task_value(p.get(kv[0])))):
        a = p.get(aid)
        wk_start = start + timedelta(weeks=w - 1)
        tasks.append({
            "id": aid, "title": a["title"], "week": w, "start": wk_start.isoformat(),
            "due": (wk_start + timedelta(days=4)).isoformat(), "role": a["role"], "hours": a["hours"],
            "pillar": a["pillar"], "kind": a["kind"], "prereqs": [x for x in a["prereqs"] if x in sched],
            "deliverable": a["deliverable"], "acceptance": a["acceptance"], "asset": a.get("asset"),
            "evidence": p.evidence.get(aid, []), "value": round(p.task_value(a), 2),
            "prompt_ids": a.get("prompt_ids", []),
            **({"prior_multiplier": prior_multiplier(p.priors, a)} if p.priors and a["kind"] != "scope" else {}),
            **({"carried_over": True} if aid in p.carry else {}),
            **({"products": p.catalog_batch} if aid == "catalog-optimization" else {}),
        })
    excluded = [{"id": a, "title": p.actions[a]["title"], "value": round(p.task_value(p.actions[a]), 2),
                 "reason": "no capacity left after higher-value work" if p.gap.get(a) else "no audit gap to close"}
                for a in p.actions if a not in sched]
    excluded.sort(key=lambda x: -x["value"])
    return {
        "objective": objective, "start": start.isoformat(),
        "end": (start + timedelta(weeks=WEEKS) - timedelta(days=1)).isoformat(),
        "capacity_per_week": p.capacity, "weekly_load": p.load(sched),
        "score": p.score(sched), "prompt_coverage": round(p.coverage(sched), 3),
        "content_assets": [t["id"] for t in tasks if t["kind"] == "content"],
        "scope": {"tracked_prompts": len(p.prompts), "content_assets_target": p.n_content,
                  "catalog_batch": len(p.catalog_batch)},
        "iterations": history, "tasks": tasks, "deferred": excluded,
        "total_hours": round(sum(t["hours"] for t in tasks), 1),
        **({"priors": {"vertical": p.priors.get("vertical"), "version": p.priors.get("version"),
                       "n_months": p.priors.get("n_months")}} if p.priors else {}),
    }


def next_monday(d: date) -> date:
    return d + timedelta(days=(7 - d.weekday()) % 7 or 7)


def main() -> int:
    ap = argparse.ArgumentParser(description="Optimise a month-long GEO plan.")
    ap.add_argument("--audit", required=True)
    ap.add_argument("--prompts", required=True)
    ap.add_argument("--manifest", required=True, help="assets/manifest.json from asset_builder.py")
    ap.add_argument("--catalog", help="catalog_scores.json from catalog_optimizer.py")
    ap.add_argument("--intel", help="intel.json from competitor_intel.py (action boosts)")
    ap.add_argument("--objective", choices=sorted(OBJECTIVE_PILLAR), default="revenue")
    ap.add_argument("--capacity", default="", help="role=hours/week, e.g. dev=12,content=24,ops=8,pr=8,analyst=10")
    ap.add_argument("--content-assets", type=int, default=4)
    ap.add_argument("--catalog-batch", type=int, default=25)
    ap.add_argument("--hours-per-product", type=float, default=0.75)
    ap.add_argument("--start", help="Plan start date YYYY-MM-DD (default next Monday)")
    ap.add_argument("--max-iter", type=int, default=200)
    ap.add_argument("--priors", help="learner.py priors JSON for the vertical (re-weights task values)")
    ap.add_argument("--out", default="plan.json")
    args = ap.parse_args()
    try:
        audit = json.loads(Path(args.audit).read_text(encoding="utf-8"))
        prompts = json.loads(Path(args.prompts).read_text(encoding="utf-8"))["prompts"]
        manifest = json.loads(Path(args.manifest).read_text(encoding="utf-8"))
        catalog = json.loads(Path(args.catalog).read_text(encoding="utf-8")) if args.catalog else None
        intel = json.loads(Path(args.intel).read_text(encoding="utf-8")) if args.intel else {}
        priors = json.loads(Path(args.priors).read_text(encoding="utf-8")) if args.priors else None
    except (OSError, json.JSONDecodeError, KeyError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    cap = dict(DEFAULT_CAPACITY)
    for kv in filter(None, args.capacity.split(",")):
        k, v = kv.split("=")
        cap[k.strip()] = float(v)
    p = Planner(audit, prompts, manifest, catalog, args.objective, cap, args.content_assets,
                intel.get("action_boosts", {}), args.catalog_batch, args.hours_per_product, priors)
    try:
        sched, hist = p.optimise(args.max_iter)
    except ValueError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    start = date.fromisoformat(args.start) if args.start else next_monday(date.today())
    doc = plan_document(p, sched, hist, start, args.objective)
    Path(args.out).write_text(json.dumps(doc, indent=2), encoding="utf-8")
    print(f"Plan: {len(doc['tasks'])} tasks, {doc['total_hours']}h, score {hist[0]['score']} -> {doc['score']} "
          f"in {len(hist) - 1} iterations; prompt coverage {doc['prompt_coverage']:.0%}; "
          f"content assets {len(doc['content_assets'])}/{args.content_assets} -> {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
