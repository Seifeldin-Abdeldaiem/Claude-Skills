#!/usr/bin/env python3
"""
geo_autopilot.py — The two-click GEO pipeline for e-commerce stores.

CLICK 1  `run <store-url>`
    crawl → audit (49 checks, 8 pillars) → 150-prompt universe → catalogue scoring
    + merchant feed → every deployable asset → [competitor crawl] → optimised
    4-week plan → quality gate → self-repair loop (re-plan until the gate passes or
    only human-only blockers remain) → approval packet (APPROVAL.md + approval.html)

CLICK 2  `approve <run-dir>`
    verifies the gate passed and the plan is byte-identical to what was reviewed
    (SHA-256), records the approval, and emits the execution bundle:
    calendar.ics, tasks.csv (Jira/Linear/Asana/Notion import), deploy/ (files ready
    to upload), week-by-week checklists, and the month-end strategy-meeting pack.

`status <run-dir>` shows where a run stands.

Nothing is published to the store, sent to a journalist or submitted to a feed by
this tool: approval releases a fully prepared bundle to the people (or CMS / feed
integrations) who execute it. Research the scripts cannot do (competitors, cited
sources, PR contacts, facts) is supplied by the cs-geo-strategist agent in
research.json before Click 1 completes.

Stdlib only.

Usage:
    python3 geo_autopilot.py run https://shop.example.com --research research.json --objective revenue
    python3 geo_autopilot.py run https://fennmoor.example --from-dir ../assets/sample-store \
        --research ../assets/sample-research.json --out ./geo-runs --start 2026-12-28
    python3 geo_autopilot.py approve ./geo-runs/fennmoor.example-2026-12-20 --approver "Jane Doe"
    python3 geo_autopilot.py status ./geo-runs/fennmoor.example-2026-12-20
    # month 2 ("one click"): everything last month shipped is skipped, its deferred outreach wave and
    # held items are carried over, its visibility + learned priors re-weight the plan
    python3 geo_autopilot.py run https://shop.example.com --research research.json \
        --previous-run ./geo-runs/shop.example.com-2026-12-20

Month 2+ (--previous-run, see carryover.py): content pages, data pages and product rewrites that
were verified live (executor reports / journal; an approved-but-unexecuted changeset counts as
committed) and PR targets already pitched are not repeated; suppressed addresses are carried into
the new run; last month's deferred outreach wave (and outreach that failed to send) goes first;
held content is carried with a value boost; the newest visibility file (month-end, else weekly)
feeds competitor intel unless --visibility is given; learner.py folds last month into the
vertical's priors (idempotent) and the planner reads them. All of it is recorded in
carryover.json and run.json["carryover"].

Exit codes: run — 0 packet ready, 1 gate blocked (packet lists blockers), 2 bad input;
            approve — 0 approved, 1 refused (gate blocked / plan changed), 2 bad input.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import itertools
import html
import json
import shutil
import sys
import tempfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import asset_builder  # noqa: E402
import catalog_optimizer  # noqa: E402
import competitor_intel  # noqa: E402
import fact_extractor  # noqa: E402
import vertical_classifier  # noqa: E402
import claim_checker  # noqa: E402
import close_read  # noqa: E402
import competitor_scout  # noqa: E402
import red_team  # noqa: E402
import brand_intel  # noqa: E402
import catalog_writer  # noqa: E402
import content_writer  # noqa: E402
import pr_writer  # noqa: E402
import carryover  # noqa: E402
import learner  # noqa: E402
import head_to_head  # noqa: E402
import data_asset_builder  # noqa: E402
import schema_engineer  # noqa: E402
import changeset_builder  # noqa: E402
import approval_packet  # noqa: E402
import executor  # noqa: E402
import experiment  # noqa: E402
import approval_app  # noqa: E402
import ai_revenue  # noqa: E402
import client_view  # noqa: E402
import ai_feeds  # noqa: E402
import crawler_logs  # noqa: E402
import agent_ready  # noqa: E402
import ai_services  # noqa: E402
import pr_researcher  # noqa: E402
import prompt_researcher  # noqa: E402
import prompt_sanity  # noqa: E402
import source_mapper  # noqa: E402
import visibility_runner  # noqa: E402
import visibility_tracker  # noqa: E402
from connectors.base import Budget  # noqa: E402
from connectors.engines import ENGINES, MODEL_ENV  # noqa: E402
from connectors.web import WebFetcher  # noqa: E402
import geo_auditor  # noqa: E402
import geo_crawler  # noqa: E402
import monthly_review  # noqa: E402
import plan_gate  # noqa: E402
import prompt_universe  # noqa: E402
import strategy_optimizer as so  # noqa: E402

SCOPE_LINES = [
    ("Tracked prompts", "150 buyer prompts × 6 AI engines, baseline wk1 + re-measure wk4"),
    ("Technical SEO", "49-check audit incl. 14 technical checks; fix tickets + robots/sitemap/schema deploys"),
    ("Content", "4 content assets per month, one per week, chosen for prompt coverage"),
    ("Catalogue optimisation", "per-product AI-readiness scoring, rewrite briefs, merchant feed"),
    ("Digital PR", "4-step sprint: contacts → pitch → follow-up → placements report"),
    ("Attribution", "AI channel group, survey, UTMs; 4-layer report (direct, self-reported, assisted, dark-AI estimate)"),
    ("Competitor intelligence", "share of voice, head-to-head readiness, cited-source graph, ranked plays"),
    ("Strategy meeting", "monthly 60-min meeting pack generated from the month's data"),
]


def jw(path: Path, obj: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False), encoding="utf-8")


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def log(msg: str) -> None:
    print(f"[geo-autopilot] {msg}", flush=True)


# =========================================================================== CLICK 1

def pick_engines(args: argparse.Namespace):
    """Fixture runs use provider-shaped mocks; live runs use every engine whose key is set."""
    if args.fixture:
        from connectors.mocks import fixture_transport
        want = ENGINES if args.engines == "auto" else args.engines.split(",")
        return [e for e in want if e in ENGINES], fixture_transport(args.fixture)
    import os
    keyenv = {"chatgpt": "OPENAI_API_KEY", "perplexity": "PERPLEXITY_API_KEY", "gemini": "GEMINI_API_KEY",
              "claude": "ANTHROPIC_API_KEY", "google-ai-overview": "SERPAPI_API_KEY",
              "google-ai-mode": "SERPAPI_API_KEY", "copilot": "SERPAPI_API_KEY", "grok": "XAI_API_KEY"}
    want = ENGINES if args.engines == "auto" else args.engines.split(",")
    ok = [e for e in want if os.environ.get(keyenv.get(e, ""), "") and
          (e not in MODEL_ENV or os.environ.get(MODEL_ENV[e], ""))]
    return ok, None


def run(args: argparse.Namespace) -> int:
    if args.fixture:
        fx = Path(args.fixture)
        args.from_dir = args.from_dir or str(fx / "store")
        args.research = args.research or str(fx / "research.json")
        if not args.expected and (fx / "expected.json").exists():
            args.expected = str(fx / "expected.json")
    research = json.loads(Path(args.research).read_text(encoding="utf-8")) if args.research else {}
    if getattr(args, "answers", None):
        # brand-confirmed answers from the packet's NEEDS-INPUT form; they fill unknowns, never override sources
        ans = json.loads(Path(args.answers).read_text(encoding="utf-8"))
        for k in ("product_answers", "brand_answers"):
            merged = dict(research.get(k) or {})
            for key, val in (ans.get(k) or {}).items():
                merged[key] = {**merged.get(key, {}), **val} if isinstance(val, dict) else val
            research[k] = merged
    url = args.url if "://" in args.url else "https://" + args.url
    host = url.split("://", 1)[1].split("/")[0]
    rd = Path(args.out).resolve() / (getattr(args, "run_name", None) or f"{host}-{date.today().isoformat()}")
    rd.mkdir(parents=True, exist_ok=True)
    for old in ("catalog/rewrites", "content/pages"):  # a re-run starts clean: old drafts must not fail its checks
        shutil.rmtree(rd / "assets" / old, ignore_errors=True)
    shutil.rmtree(rd / "reading", ignore_errors=True)
    carry = None
    if args.previous_run:  # month N+1: what shipped, what carries over (carryover.py)
        try:
            carry = carryover.build(Path(args.previous_run))
        except (ValueError, OSError) as e:
            log(f"ERROR --previous-run: {e}")
            return 2
        if carry["suppression"]:  # never email an address suppressed in an earlier month
            old = json.loads((rd / "suppression.json").read_text(encoding="utf-8")) \
                if (rd / "suppression.json").exists() else []
            old = old.get("addresses", []) if isinstance(old, dict) else old
            jw(rd / "suppression.json", sorted({*map(str.lower, old), *carry["suppression"]}))
        sh = carry["shipped"]
        log(f"0/8 carrying over from {carry['previous_run']} ({carry['source']}): already shipped "
            f"{len(sh['content'])} content, {len(sh['catalog'])} product rewrites, {len(sh['pr_targets'])} PR targets; "
            f"{len(carry['carried']['deferred_outreach'])} deferred outreach to send first")
    agent_checkout = getattr(args, "agent_checkout", None) or research.get("agent_checkout") or "allow"
    if agent_checkout not in ("allow", "block"):
        raise SystemExit(f"agent_checkout must be allow or block, not {agent_checkout!r}")
    jw(rd / "research.json", research)
    jw(rd / "intake.json", {"url": url, "objective": args.objective, "started": datetime.now(timezone.utc).isoformat(
        timespec="seconds"), "training_bots": args.training_bots, "agent_checkout": agent_checkout,
        "capacity": args.capacity, "outreach_start": getattr(args, "outreach_start", None)})

    log(f"1/8 crawling {url}")
    fetcher = geo_crawler.DirFetcher(Path(args.from_dir)) if args.from_dir else geo_crawler.HttpFetcher(args.delay)
    crawl = geo_crawler.crawl(url, fetcher, args.max_pages)
    jw(rd / "crawl.json", crawl)
    if "error" in crawl:
        log(f"ERROR {crawl['error']}")
        return 2

    log("2/8 classifying the vertical, extracting sourced facts, auditing")
    vert = vertical_classifier.classify(crawl, override=args.vertical)
    pack = vertical_classifier.load_pack(vert["vertical"])
    jw(rd / "vertical.json", vert)
    facts = fact_extractor.extract(crawl, pack["vertical"])
    jw(rd / "facts.json", facts)
    if crawl.get("untrusted_instructions"):
        jw(rd / "injection_findings.json", crawl["untrusted_instructions"])
        log(f"   {len(crawl['untrusted_instructions'])} passage(s) of site text address AI agents: recorded as data, "
            "not followed")
    log(f"   vertical {vert['vertical']} (confidence {vert['confidence']:.2f}"
        + (", NEEDS CONFIRMATION" if vert["needs_confirmation"] else "") + ")")
    audit = geo_auditor.audit(crawl, research)
    jw(rd / "audit.json", audit)
    (rd / "audit.md").write_text(geo_auditor.render_md(audit), encoding="utf-8")

    log("3/8 building the prompt universe (pass 1: unbranded seed)")
    inputs = prompt_universe.derive_inputs(crawl, research, pack)
    if not inputs["categories"]:
        log("ERROR no product categories found; add `categories` to research.json")
        return 2
    brand = research.get("brand") or inputs["brand"]
    aliases = research.get("aliases", [])
    supplied = list(research.get("competitors", []))
    inputs["competitors"] = []  # competitors come only from AI answers (pass 2)
    seed = prompt_universe.build(inputs, args.objective, args.prompts, pack)
    engines, transport = pick_engines(args)
    runinfo = {"budget_cap_usd": args.cap, "engines": engines, "runs_per_prompt": args.runs,
               "transport": "mock (fixture)" if transport else "live" if engines else "none"}
    seed_vis = None
    if engines:
        budget = Budget(args.cap)
        sel = visibility_runner.select(seed["prompts"], args.seed_prompts, "unbranded")
        log(f"   seed baseline: {len(sel)} unbranded prompts x {len(engines)} engines x {args.runs} runs")
        vr = visibility_runner.run(sel, rd / "measurement" / "baseline-seed", engines, args.runs, budget,
                                   transport, run_date=date.today().isoformat())
        bsel = visibility_runner.select(seed["prompts"], args.brand_checks, "branded") if args.brand_checks else []
        if bsel and not vr["stopped"]:
            # a few brand questions, kept apart from the unbranded baseline, so the accuracy audit has claims to check
            visibility_runner.run(bsel, rd / "measurement" / "brand-checks", engines, args.runs, budget, transport,
                                  run_date=date.today().isoformat())
            log(f"   brand checks: {len(bsel)} branded prompts (for the answer accuracy audit)")
        runinfo["spend"] = budget.to_dict()
        if vr["stopped"]:
            log(f"   SPEND CAP HIT: {vr['stopped']}")
            runinfo["stopped"] = vr["stopped"]
        sc = competitor_scout.scout(vr["rows"], brand, aliases, host, pack["vertical"])
        names = [c["name"] for c in sc["competitors"]][:6]
        sc["supplied_not_found_in_answers"] = [c for c in supplied if c.lower() not in {n.lower() for n in names}]
        jw(rd / "measurement" / "competitors.json", sc)
        log(f"   competitors from AI answers: {', '.join(names) or 'none met the evidence bar'}")
        inputs["competitors"] = names
        research["competitors"] = names
        smap = source_mapper.build(vr["rows"], brand, aliases, host, sc["competitors"])
        jw(rd / "measurement" / "source_map.json", smap)
        pr = pr_researcher.research(smap, WebFetcher(transport=transport, audit_dir=rd / "measurement"),
                                    today=date.today())
        if carry:
            pr = carry_pr_targets(pr, carry)
        old_texts = carryover.rj(Path(carry["previous_run_dir"]) / "measurement" / "articles.json", {}) if carry else {}
        jw(rd / "measurement" / "articles.json", {**(old_texts or {}), **pr.pop("articles", {})})
        jw(rd / "measurement" / "pr_targets.json", pr)
        research["pr_targets"] = pr["targets"]
        research["community_sources"] = pr["human_only"]
        log(f"   cited sources {smap['unique_sources']}; PR targets {len(pr['targets'])} ({pr['ready']} with a "
            f"published contact); {len(pr['human_only'])} community sources for human posting")
        inputs["custom_prompts"] = prompt_researcher.research_prompts(
            crawl, brand, pr, WebFetcher(transport=transport), research.get("custom_prompts"))
        log(f"   {len(inputs['custom_prompts'])} researched buyer phrasings (store FAQ, cited headlines, community)")
        seed_vis = visibility_tracker.track(vr["rows"], seed["prompts"], brand, aliases, host, names)
        jw(rd / "measurement" / "visibility-seed.json", seed_vis)
    else:
        log("   no engine keys found: competitors and PR targets need a baseline (see NEEDS-INPUT)")
    jw(rd / "run.json", runinfo)
    log("   pass 2: full universe with competitors named by the engines")
    if not engines:
        inputs["custom_prompts"] = prompt_researcher.research_prompts(crawl, brand, None, None,
                                                                      research.get("custom_prompts"))
    prompts = prompt_universe.build(inputs, args.objective, args.prompts, pack)
    jw(rd / "prompts.json", prompts)
    sanity = prompt_sanity.check(prompts["prompts"], prompts.get("inputs", inputs), pack)
    jw(rd / "prompt_sanity.json", sanity)
    log(f"   {prompts['count']} prompts; sanity {sanity['score']:.1%}")

    prof = brand_intel.build_profile(crawl, facts, pack, pr if engines else None, research.get("brand_answers"),
                                     research)
    jw(rd / "brand_profile.json", prof)
    (rd / "brand_profile.md").write_text(brand_intel.render_md(prof), encoding="utf-8")
    log(f"   brand profile: {prof['coverage']['filled']}/{prof['coverage']['total']} fields sourced; unknown: "
        f"{', '.join(prof['coverage']['unknown']) or 'none'}")
    if engines:
        audit_answers(rd, log)

    log("4/8 scoring the catalogue")
    cat = catalog_optimizer.optimize(crawl, prompts["prompts"], brand, args.catalog_batch, pack["vertical"])
    carry_excluded = None
    if carry:  # products rewritten and live in an earlier month are not rewritten again
        carry_excluded = sorted(carry["shipped"]["catalog"])
        cat["batch"] = [h for h in cat.get("batch", []) if h not in set(carry_excluded)]
    proof = getattr(args, "proof", None) or research.get("proof") or "backlog"
    if proof not in PROOF_MODES:
        raise SystemExit(f"proof must be one of {', '.join(PROOF_MODES)}, not {proof!r}")
    (rd / "experiment.json").unlink(missing_ok=True)  # Click 1 re-run: the same draw is made again below
    if proof != "off" and cat.get("batch"):
        no = {*cat["batch"], *cat.get("not_sellable", []), *(carry_excluded or [])}
        rest = [r["handle"] for r in cat["products"] if r["handle"] not in no][:2 * len(cat["batch"])]
        with tempfile.TemporaryDirectory() as td:  # only products whose rewrite can really ship enter the draw
            trial = catalog_writer.write(crawl, facts, prof, pack["vertical"], Path(td), cat["batch"] + rest,
                                         answers=research.get("product_answers"))
        ok = {p["handle"] for p in trial["products"] if p["status"] == "ready"}
        cat["batch"] = experiment.draw_catalog(rd, cat["batch"], rest, prompts["prompts"], ok, proof == "waves",
                                               {r["handle"]: r["priority"] for r in cat["products"]}, brand)
    feed_stats = catalog_optimizer.write_outputs(cat, rd / "assets" / "catalog", crawl["url"], brand,
                                                 prompts["prompts"], args.catalog_batch)
    log(f"   feed: {feed_stats['feed_rows']} variant rows, {feed_stats['feed_excluded']} excluded ($0 / unpriced)")
    # AI shopping feeds (ChatGPT product feed, Google UCP, Perplexity, Copilot): file + readiness; applying stays human
    try:
        aif = ai_feeds.build_feed(rd, crawl)
        ai_feeds.write_feed(aif, rd / "assets" / "feeds")
        rf = ai_feeds.readiness(crawl, aif)
        jw(rd / "assets" / "feeds" / "ai_feeds_readiness.json", rf)
        (rd / "assets" / "feeds" / "ai_feeds_readiness.md").write_text(ai_feeds.render_md(rf), encoding="utf-8")
    except (OSError, ValueError, KeyError) as e:
        log(f"   AI feeds skipped: {e}")
    # AI crawler analytics from the client's server/CDN logs, when given
    if getattr(args, "logs", None):
        import glob as _glob
        paths = [Path(x) for pat in args.logs for x in sorted(_glob.glob(pat))]
        if paths:
            rows, _ = crawler_logs.read_logs(paths)
            ranges = crawler_logs.load_ranges(Path(args.ip_ranges)) if getattr(args, "ip_ranges", None) else None
            rep = crawler_logs.analyse(rows, ranges, crawler_logs.run_context(rd))
            jw(rd / "measurement" / "agent_analytics.json", rep)
            (rd / "measurement" / "agent_analytics.md").write_text(crawler_logs.render_md(rep), encoding="utf-8")
            log(f"   AI crawler analytics: {len(rows)} log rows, {len(rep.get('fixes', []))} fixes")
    # can AI agents shop the store for a person? (prices, controls, walls, terms)
    ar = agent_ready.audit(rd)
    agent_ready.write(rd, ar)
    log(f"   ready for AI shopping agents: {ar['score']}/100, {len(ar['fixes'])} fix(es)")
    cat = {k: v for k, v in cat.items() if not k.startswith("_")}
    if carry_excluded is not None:
        cat["_carry_excluded"] = carry_excluded

    log("5/8 building deployable assets")
    manifest = asset_builder.build(crawl, audit, prompts, research, rd / "assets", args.training_bots, pack, facts,
                                   agent_checkout=agent_checkout)
    if not engines:
        manifest["needs_input"].append({"field": "engine API keys", "why": "set at least one of OPENAI_API_KEY, "
                                        "PERPLEXITY_API_KEY, GEMINI_API_KEY, ANTHROPIC_API_KEY, SERPAPI_API_KEY (and the "
                                        "matching GEO_*_MODEL) so competitors and PR targets come from real AI answers"})
        jw(rd / "assets" / "needs_input.json", manifest["needs_input"])
    if vert["needs_confirmation"]:
        manifest["needs_input"].append({"field": "vertical", "why": f"classified as {vert['vertical']} with confidence "
                                        f"{vert['confidence']:.2f}; confirm so the right templates and compliance rules apply"})
        jw(rd / "assets" / "needs_input.json", manifest["needs_input"])

    manifest["needs_input"] += ai_services.run(rd, research, Path(args.previous_run) if args.previous_run else None,
                                               runinfo, live=not args.fixture and not args.from_dir, log=log)
    jw(rd / "assets" / "needs_input.json", manifest["needs_input"])

    carried_content: set[str] = set()
    if carry:  # month N+1: never re-commission content that already shipped; held content carries over
        done = set(carry["shipped"]["content"]) | set(carry.get("superseded", []))
        manifest["content_candidates"] = [c for c in manifest["content_candidates"] if c["id"] not in done]
        held = set(carry["carried"]["held"]["content"]) - done
        carried_content = {"content:" + c["id"] for c in manifest["content_candidates"] if c["id"] in held}
        log(f"   excluded {len(done)} content asset(s) already shipped; carrying {len(carried_content)} held one(s)")

    comp = claim_checker.run(crawl, pack["vertical"], rd / "assets", facts)
    jw(rd / "compliance.json", comp)
    cc = comp["counts"]
    log(f"   compliance: store {cc['site_prohibited']} prohibited / {cc['site_disclaimer']} missing disclaimer / "
        f"{cc['site_needs_source']} need a source; generated assets {cc['asset_prohibited']} prohibited")
    if cc["site_prohibited"] or cc["site_disclaimer"] or cc["site_needs_source"]:
        ex = "; ".join(f"{f['path']}: {f['text'][:70]}" for f in comp["site_findings"]
                       if f["severity"] != "needs_source")[:400]
        audit["checks"].append({
            "id": "CP-01", "pillar": "trust", "title": f"Store copy meets {pack['vertical']} claim rules",
            "severity": "critical" if cc["site_prohibited"] or cc["site_disclaimer"] else "medium", "status": "fail",
            "evidence": f"{cc['site_prohibited']} prohibited, {cc['site_disclaimer']} missing disclaimer, "
                        f"{cc['site_needs_source']} unsourced claim(s). {ex}",
            "actions": ["fix-site-claims"],
            "fix": "Remove prohibited claims, add the required disclaimer, cite a source for each remaining claim "
                   "(see compliance.json)."})
        jw(rd / "audit.json", audit)

    rt = red_team.run_checks(rd, json.loads(Path(args.expected).read_text()) if args.expected else None)
    jw(rd / "red_team.json", rt)
    (rd / "red_team.md").write_text(red_team.render_md(rt), encoding="utf-8")
    log(f"   red team: {rt['warnings']} ⚠" + ("" if not rt["warnings"] else " — " + "; ".join(
        c["id"] for c in rt["checks"] if c["status"] == "warn")))

    intel: dict = {}
    vis_path = args.visibility or (carry or {}).get("visibility")
    vis = json.loads(Path(vis_path).read_text(encoding="utf-8")) if vis_path else seed_vis
    if vis and "overall" not in vis and isinstance(vis.get("visibility"), dict):
        vis = vis["visibility"]  # a weekly_loop.py report: use its visibility block
    priors, learned = None, None
    learning_dir = Path(args.learning_dir) if getattr(args, "learning_dir", None) else \
        Path(args.out).resolve() / "learning"
    if carry:  # fold last month into the vertical's priors (idempotent), then plan with them
        learned = learner.update(Path(args.previous_run), learning_dir,
                                 Path(args.pool_dir) if getattr(args, "pool_dir", None) else None)
        log(f"   learner: {learned['status']} (priors {learned['vertical']} v{learned['version']})")
    priors = learner.load(learning_dir, pack["vertical"]) if (carry or getattr(args, "learning_dir", None)) else None
    if priors:
        log(f"   planning with learned priors {pack['vertical']} v{priors['version']} ({priors['n_months']} month(s))")
    comp_audits: dict[str, dict] = {}
    if args.crawl_competitors and research.get("competitor_urls") and not args.from_dir:
        log("6/8 crawling competitors")
        for name, curl in list(research["competitor_urls"].items())[:5]:
            comp_audits[name] = competitor_intel.crawl_and_audit(curl, 15)
    else:
        log("6/8 competitor intel" + (" (from visibility data)" if vis else " (deferred to wk1 baseline)"))
    if vis or comp_audits:
        intel = competitor_intel.build(vis, audit, comp_audits)
        jw(rd / "measurement" / "intel.json", intel)

    log("7/8 optimising the plan (iterating until no move improves it)")
    cap = dict(so.DEFAULT_CAPACITY)
    for kv in filter(None, args.capacity.split(",")):
        k, v = kv.split("=")
        cap[k.strip()] = float(v)
    start = date.fromisoformat(args.start) if args.start else so.next_monday(date.today())
    repair_log = []
    gate: dict = {}
    for attempt in range(1, 5):  # self-repair loop: fix what the machine can, re-plan, re-gate
        planner = so.Planner(audit, prompts["prompts"], manifest, cat, args.objective, cap, args.content_assets,
                             intel.get("action_boosts", {}), args.catalog_batch, args.hours_per_product,
                             priors=priors, carry=carried_content)
        try:
            sched, hist = planner.optimise()
        except ValueError as e:
            log(f"ERROR {e}")
            return 2
        plan = so.plan_document(planner, sched, hist, start, args.objective)
        jw(rd / "plan.json", plan)
        gate = plan_gate.gate(rd, args.prompts, args.content_assets, MIN_COVERAGE)
        repair_log.append({"attempt": attempt, "plan_score": plan["score"], "iterations": sum(1 for h in hist[1:] if not h["change"].startswith("converged")),
                           "gate": gate["status"], "blockers": len(gate["blockers"])})
        log(f"   attempt {attempt}: plan score {plan['score']} after {repair_log[-1]["iterations"]} improving move(s); "
            f"gate {gate['status']} ({len(gate['blockers'])} blockers)")
        if gate["status"] == "pass":
            break
        fixed = False
        if any("content assets scheduled" in b for b in gate["blockers"]):
            cap["content"] = round(cap["content"] * 1.25, 1)
            repair_log[-1]["repair"] = f"content capacity -> {cap['content']}h/wk"
            fixed = True
        if any("exceeds capacity" in b for b in gate["blockers"]) and args.catalog_batch > 5:
            args.catalog_batch = max(5, args.catalog_batch - 5)
            repair_log[-1]["repair"] = f"catalogue batch -> {args.catalog_batch}"
            fixed = True
        if not fixed:
            repair_log[-1]["repair"] = "remaining blockers need human research input"
            break
    log("   writing: catalogue rewrites, content pages, PR sequences (fact-check + editor loops, max 3 rounds)")
    if carry:
        jw(rd / "carryover.json", carry)  # read by changeset_builder: shipped work never becomes an op again
    outreach_start = date.fromisoformat(args.outreach_start) if getattr(args, "outreach_start", None) else None
    written = write_assets(rd, cat, pack, transport, outreach_start, proof=proof != "off",
                           read=lambda: read_closely(rd, args.fixture, runinfo))
    log(f"   catalogue {written['catalog']['ready']} ready / {written['catalog']['held']} held; content "
        f"{written['content']['ready']} ready / {written['content']['held']} held; PR "
        f"{written['pr']['ready']} sequences ready (max pitch similarity {written['pr']['max_pitch_similarity']:.0%})")
    reg = carryover.rj(rd / "experiment.json", {}) or {}
    n_pairs = sum(len(d["pairs"]) for d in reg.get("draws", [])) - len(reg.get("void", []))
    log(f"   proof ({proof}): {n_pairs} matched pair(s) drawn" if proof != "off" else "   proof: off")
    cs = changeset_builder.build(rd)
    log(f"   changeset: {cs['counts']['ops']} operations ({cs['counts']['emails']} emails), "
        f"{len(cs['human_steps'])} steps left to people")
    if carry:
        runinfo["carryover"] = carry_record(rd, carry, cs, carried_content, vis_path, learned)
    if priors:
        runinfo["priors"] = {"vertical": priors["vertical"], "version": priors["version"],
                             "n_months": priors["n_months"]}
    jw(rd / "run.json", runinfo)
    rt = red_team.run_checks(rd, json.loads(Path(args.expected).read_text()) if args.expected else None)
    jw(rd / "red_team.json", rt)
    (rd / "red_team.md").write_text(red_team.render_md(rt), encoding="utf-8")
    gate = plan_gate.gate(rd, args.prompts, args.content_assets, MIN_COVERAGE)
    log(f"   red team after writing: {rt['warnings']} ⚠; gate {gate['status']}")
    jw(rd / "gate.json", {**gate, "repair_log": repair_log})

    if args.analytics:
        rev = ai_revenue.build(argparse.Namespace(
            analytics=args.analytics, orders=args.orders, visibility=[str(p) for p in
                                                                     [rd / "measurement" / "visibility.json"]
                                                                     if p.exists()],
            start=None, end=None, cost=args.geo_cost, currency=args.currency, sample=args.sample_data))
        jw(rd / "ai_revenue.json", rev)
        h = rev["headline"]
        log(f"   AI revenue: {rev['currency']} {h['ai_revenue']:,.2f} from {h['ai_orders']:.0f} orders "
            f"({h['ai_visits']:.0f} AI visits)")
    log("8/8 writing the approval packet")
    write_packet(rd, crawl, audit, prompts, cat, manifest, plan, gate, repair_log, intel)
    if gate["status"] != "pass":
        log(f"BLOCKED — fix the blockers in {rd / 'APPROVAL.md'} and re-run (Click 1).")
        return 1
    log(f"READY. Review {rd / 'approval.html'}")
    log(f"CLICK 2: python3 {Path(__file__).name} approve {rd}")
    return 0


def carry_pr_targets(pr: dict, carry: dict) -> dict:
    """Mark targets pitched in an earlier month (or suppressed) so pr_writer skips them; make sure last
    month's deferred wave is in. Researched targets stay listed: the research did find them."""
    done = {x.get("outlet") for x in carry["shipped"]["pr_targets"]}
    no = {(x.get("to") or "").lower() for x in carry["shipped"]["pr_targets"]} | set(carry["suppression"])
    keep = []
    for t in pr.get("targets", []):
        t = dict(t)
        if t.get("outlet") in done or (t.get("contact_email") or "").lower() in no:
            t["already_pitched"] = True
        keep.append(t)
    prev = {}
    if carry.get("previous_run_dir"):
        pp = Path(carry["previous_run_dir"]) / "measurement" / "pr_targets.json"
        if pp.exists():
            prev = {t.get("outlet"): t for t in json.loads(pp.read_text(encoding="utf-8")).get("targets", [])}
    added = []
    for d in carry["carried"]["deferred_outreach"]:
        hit = next((t for t in keep if t.get("outlet") == d["outlet"]), None)
        if hit:
            hit["carried_over"] = True
        elif d["outlet"] in prev and (prev[d["outlet"]].get("contact_email") or "").lower() not in no:
            keep.append({**prev[d["outlet"]], "carried_over": True})
            added.append(d["outlet"])
    return {**pr, "targets": keep, "ready": sum(1 for t in keep if t.get("status") == "ready"),
            "carryover": {"already_pitched": sorted(done & {t.get("outlet") for t in keep}),
                          "re_added_from_last_month": added}}


def carry_record(rd: Path, carry: dict, cs: dict, carried_content: set[str], vis_path, learned) -> dict:
    """What month N+1 took over from month N, for run.json."""
    seqp = rd / "assets" / "pr" / "sequences.json"
    seqs = json.loads(seqp.read_text(encoding="utf-8"))["sequences"] if seqp.exists() else []
    to_outlet = {(s.get("to") or "").lower(): s.get("outlet") for s in seqs}
    firsts = {d["outlet"] for d in carry["carried"]["deferred_outreach"]}
    wave = {to_outlet.get(o["payload"]["to"].lower()) for o in cs["ops"] if o["connector"] == "email"}
    return {"previous_run": carry["previous_run"], "source": carry["source"], "month": carry["months"] + 1,
            "not_repeated": {"content": carry["shipped"]["content"], "data": carry["shipped"]["data"],
                             "superseded_content": carry.get("superseded", []),
                             "catalog": carry["shipped"]["catalog"],
                             "pr_targets": [x.get("outlet") for x in carry["shipped"]["pr_targets"]]},
            "deferred_outreach_carried": sorted(firsts),
            "deferred_outreach_scheduled": sorted(wave & firsts),
            "held_carried": {"content": sorted(c.removeprefix("content:") for c in carried_content),
                             "catalog": carry["carried"]["held"]["catalog"],
                             "needs_input": carry["carried"]["held"]["needs_input"]},
            "suppressed_addresses": len(carry["suppression"]), "visibility_used": vis_path,
            "skipped_repeats": cs.get("skipped_repeats", []),
            "learner": {k: learned[k] for k in ("status", "version") if k in learned} if learned else None}


MIN_COVERAGE = 0.70
PROOF_MODES = ("backlog", "waves", "off")
UNWRITABLE = ("no sourced material", "needs at least", "at least two options", "overlaps", "voice score")


def audit_answers(rd: Path, log=print) -> None:
    """What AI engines say about the brand, checked against sourced facts, plus off-site opportunities."""
    import answer_audit
    import community_brief
    try:
        aa = answer_audit.audit(rd)
        answer_audit.write(rd, aa)
        cb = community_brief.brief(rd)
        community_brief.write(rd, cb)
        log(f"   answer audit: {aa['summary']['claims']['WRONG']} wrong claim(s) in AI answers; "
            f"{len(cb['opportunities'])} off-site opportunities ({cb['by_channel'].get('forum', 0)} forum replies "
            "drafted, human-only)")
    except ValueError as e:
        log(f"   answer audit skipped: {e}")


def _pages(rd: Path) -> list[dict]:
    return json.loads((rd / "assets" / "content" / "pages" / "index.json").read_text(encoding="utf-8"))["assets"]


def spare_pages(rd: Path) -> list[dict]:
    """Content candidates that are neither planned, shipped earlier, nor merged into a shipped page."""
    manifest = json.loads((rd / "assets" / "manifest.json").read_text(encoding="utf-8"))
    plan = json.loads((rd / "plan.json").read_text(encoding="utf-8"))
    carry = carryover.rj(rd / "carryover.json", {}) or {}
    no = set((carry.get("shipped") or {}).get("content", []))
    no |= {x if isinstance(x, str) else x.get("id", "") for x in carry.get("superseded", []) or []}
    no |= {x.removeprefix("content:") for x in plan.get("content_assets", [])}
    no |= {x["planned"] for x in plan.get("substitutions", [])}
    return [c for c in manifest.get("content_candidates", []) if c["id"] not in no]


def fits(rd: Path, others: list[str], cid: str) -> bool:
    """Can ``cid`` be written from our sources, next to ``others``, without any of them being held?"""
    content_writer.write(rd, ids=[*others, cid])
    return all(a["status"] == "ready" for a in _pages(rd))


def coverage_after(rd: Path, swaps: dict[str, str]) -> float:
    """The plan's prompt coverage if these page swaps {old: new} were made."""
    plan = json.loads((rd / "plan.json").read_text(encoding="utf-8"))
    prompts = json.loads((rd / "prompts.json").read_text(encoding="utf-8"))["prompts"]
    cands = {c["id"]: c for c in json.loads((rd / "assets" / "manifest.json").read_text(encoding="utf-8"))
             ["content_candidates"]}
    intents = {i for t in plan["tasks"] for i in (so.LIBRARY.get(t["id"], (None,) * 7)[6] or [])} - {"*"}

    def cov(sw: dict[str, str]) -> float:
        ids: set[str] = set()
        for t in plan["tasks"]:
            new = sw.get(t["id"].removeprefix("content:"))
            ids.update(cands[new].get("prompt_ids", []) if new else t.get("prompt_ids", []))
        return sum(p["weight"] for p in prompts if p["id"] in ids or p["intent"] in intents) / \
            max(sum(p["weight"] for p in prompts), 1e-9)
    return round(plan["prompt_coverage"] + cov(swaps) - cov({}), 3)


def swap_pages(rd: Path, swaps: dict[str, str], extra: dict | None = None) -> None:
    """Put page swaps {old: new} into the plan: task, asset, the questions it serves, and coverage."""
    plan = json.loads((rd / "plan.json").read_text(encoding="utf-8"))
    cands = {c["id"]: c for c in json.loads((rd / "assets" / "manifest.json").read_text(encoding="utf-8"))
             ["content_candidates"]}
    plan["prompt_coverage"] = coverage_after(rd, swaps)
    for t in plan["tasks"]:
        old = t["id"].removeprefix("content:")
        if t["id"].startswith("content:") and old in swaps:
            new = cands[swaps[old]]
            t.update({"id": f"content:{new['id']}", "title": f"Content asset: {new['title']}",
                      "prompt_ids": list(new.get("prompt_ids", [])), "swapped_for": old})
            if t.get("asset"):
                t["asset"] = str(Path(t["asset"]).with_name(f"{new['id']}.md"))
    plan["content_assets"] = ["content:" + swaps.get(x.removeprefix("content:"), x.removeprefix("content:"))
                              for x in plan["content_assets"]]
    plan.update(extra or {})
    jw(rd / "plan.json", plan)


def substitute_unwritable(rd: Path, w: dict) -> dict:
    """A planned page that cannot ship (sources too thin, near-duplicate, off the brand's voice) is swapped
    for the next candidate that can, so a month never ships fewer pages than planned when there is one."""
    pages = _pages(rd)
    bad = {a["id"]: " ".join(a.get("reasons", [])) for a in pages if a["status"] == "held"
           and any(u in " ".join(a.get("reasons", [])) for u in UNWRITABLE)}
    if not bad:
        return w
    good = [a["id"] for a in pages if a["status"] == "ready"]
    swaps: dict[str, str] = {}
    spare = sorted(spare_pages(rd), key=lambda c: -coverage_after(rd, {next(iter(bad)): c["id"]}))
    for cand in spare:  # the substitute that answers most of the lost questions first
        if len(swaps) == len(bad):
            break
        if fits(rd, good + list(swaps.values()), cand["id"]):
            swaps[list(bad)[len(swaps)]] = cand["id"]
    if swaps:
        swap_pages(rd, swaps, {"substitutions": [{"planned": k, "written": v, "why": bad[k]}
                                                 for k, v in swaps.items()]})
        log("   swapped pages that could not ship: " + ", ".join(f"{k} -> {v}" for k, v in swaps.items()))
    return content_writer.write(rd)


def draw_pages(rd: Path, w: dict) -> dict:
    """Proof: pair this month's ready pages with equally valuable pages that are also ready, and let a coin
    decide which of the two ships. Only pages that can really be published enter the draw."""
    prompts = json.loads((rd / "prompts.json").read_text(encoding="utf-8"))["prompts"]
    un = experiment.weights(prompts)
    cands = {c["id"]: c for c in json.loads((rd / "assets" / "manifest.json").read_text(encoding="utf-8"))
             ["content_candidates"]}
    ready = [a["id"] for a in _pages(rd) if a["status"] == "ready" and a["id"] in cands]
    qs = {k: [q for q in c.get("prompt_ids", []) if q in un] for k, c in cands.items()}
    types = {k: c.get("type") for k, c in cands.items()}
    spare = [c["id"] for c in spare_pages(rd) if experiment.pair_up("content", ready, [c["id"]], qs, un, types)]
    spare = [x for x in spare if fits(rd, ready, x)]
    pairs = experiment.pair_up("content", ready, spare, qs, un, types)
    keep: list[dict] = []
    for p in pairs:  # whichever way the coins land, the plan must still cover enough buyer questions
        sw = [(x["planned"], x["backlog"]) for x in [*keep, p]]
        if all(coverage_after(rd, dict(c)) >= MIN_COVERAGE for n in range(len(sw) + 1)
               for c in itertools.combinations(sw, n)):
            keep.append(p)
    pairs = keep
    if not pairs:
        return content_writer.write(rd)
    doc = experiment.add_pairs(rd, pairs)
    swaps = {p["planned"]: p["backlog"] for p in doc["pairs"] if p["ships"] == p["backlog"]}
    if swaps:
        swap_pages(rd, swaps)
    w = content_writer.write(rd)
    held = {a["id"] for a in _pages(rd) if a["status"] != "ready"}
    undo = {v: k for k, v in swaps.items() if v in held}
    for p in doc["pairs"]:
        if p["ships"] in held:
            experiment.void(rd, p["ships"], "the drawn page could not ship beside the others; decided before launch")
    if undo:  # never cost the client a page: put the planned one back
        swap_pages(rd, undo)
        w = content_writer.write(rd)
    return w


def read_closely(rd: Path, fixture: str | None, runinfo: dict) -> None:
    """Close reading (close_read.py): a demo store's stored readings, or the reader model when one is set up.
    Without either, the tasks wait for the reading agent and the rules-based wording stands."""
    doc = close_read.prepare(rd)
    stored = Path(fixture) / "readings.json" if fixture else None
    if stored and stored.exists():
        shutil.copy2(stored, rd / "reading" / "results.json")
    elif not fixture and close_read.available():
        budget = Budget(runinfo["budget_cap_usd"], spent_usd=float((runinfo.get("spend") or {}).get("spent_usd", 0)))
        note = close_read.ask(rd, budget=budget)
        runinfo["spend"], runinfo["reading"] = budget.to_dict(), note
        if note["stopped"]:
            log(f"   SPEND CAP HIT while reading: {note['stopped']}")
    if not (rd / "reading" / "results.json").exists():
        log(f"   close reading: {len(doc['tasks'])} task(s) waiting in reading/tasks.json (then: reread {rd.name})")
        return
    c = close_read.check(rd)
    log(f"   close reading: {len(c['readings'])} of {len(doc['tasks'])} used, "
        f"{sum(map(len, c['rejected'].values()))} claim(s) dropped because the source does not say so")


def hold_pages(rd: Path) -> dict:
    """Hold pages in which the reader quoted a serious problem. A held page never ships and leaves the test."""
    checked = carryover.rj(rd / "reading" / "checked.json", {}) or {}
    idxp = rd / "assets" / "content" / "pages" / "index.json"
    idx = json.loads(idxp.read_text(encoding="utf-8"))
    for a in idx["assets"]:
        r = (checked.get("readings") or {}).get(f"page:{a['id']}") or {}
        if r.get("hold") and a["status"] == "ready":
            bad = [f"reader: \"{p['quote'][:80]}\": {p['problem']}" for p in r["problems"] if p["serious"]]
            a["status"], a["reasons"] = "held", a.get("reasons", []) + bad
            rec = idxp.with_name(f"{a['id']}.json")
            jw(rec, {**(carryover.rj(rec, {}) or {}), "status": "held", "reasons": a["reasons"]})
            experiment.void(rd, a["id"], "held after a read-through, before launch")
    idx["ready"] = sum(a["status"] == "ready" for a in idx["assets"])
    idx["held"] = sum(a["status"] == "held" for a in idx["assets"])
    jw(idxp, idx)
    return {"ready": idx["ready"], "held": idx["held"]}


def reread(args: argparse.Namespace) -> int:
    """After the reading agent has written reading/results.json: rebuild emails, holds and the approval page."""
    rd = Path(args.run_dir).resolve()
    try:
        docs = {k: json.loads((rd / v).read_text(encoding="utf-8")) for k, v in {
            "approval": "approval.json", "crawl": "crawl.json", "audit": "audit.json", "prompts": "prompts.json",
            "cat": "assets/catalog/catalog_scores.json", "manifest": "assets/manifest.json", "plan": "plan.json",
            "gate": "gate.json", "intake": "intake.json"}.items()}
        if docs["approval"].get("status") == "approved":
            print("REFUSED: this month is already approved; readings can only change what is waiting for approval.",
                  file=sys.stderr)
            return 1
        checked = close_read.check(rd)
    except (OSError, ValueError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    log(f"{len(checked['readings'])} reading(s) used; {len(checked['rejected'])} had something dropped")
    hold_pages(rd)
    start = docs["intake"].get("outreach_start")
    if (rd / "measurement" / "pr_targets.json").exists():
        pr_writer.write(rd, date.fromisoformat(start) if start else None)
    schema_engineer.build(rd)
    changeset_builder.build(rd)
    rt = red_team.run_checks(rd, None)
    jw(rd / "red_team.json", rt)
    (rd / "red_team.md").write_text(red_team.render_md(rt), encoding="utf-8")
    scope = docs["plan"].get("scope", {})
    gate = plan_gate.gate(rd, scope.get("tracked_prompts", 150), scope.get("content_assets_target", 4), MIN_COVERAGE)
    log_ = docs["gate"].get("repair_log", [])
    jw(rd / "gate.json", {**gate, "repair_log": log_})
    write_packet(rd, docs["crawl"], docs["audit"], docs["prompts"], docs["cat"], docs["manifest"], docs["plan"], gate,
                 log_, carryover.rj(rd / "measurement" / "intel.json", {}) or {})
    log(f"approval page rebuilt: {rd / 'approval.html'} (gate {gate['status']})")
    return 0 if gate["status"] == "pass" else 1


def write_assets(rd: Path, cat: dict, pack: dict, transport=None, outreach_start: date | None = None,
                 proof: bool = True, read=None) -> dict:
    """Phase 4 writers. Held assets are reported (with reasons), never shipped.

    Order: competitor head-to-head (sourced competitor facts) -> data asset -> catalogue
    rewrites -> content pages -> PR sequences -> schema (JSON-LD/Liquid, validated)."""
    h2h = head_to_head.run(rd, transport) if (rd / "measurement" / "competitors.json").exists() else \
        {"status": "no-baseline"}
    data = data_asset_builder.build(rd)
    crawl = json.loads((rd / "crawl.json").read_text(encoding="utf-8"))
    facts = json.loads((rd / "facts.json").read_text(encoding="utf-8"))
    prof = json.loads((rd / "brand_profile.json").read_text(encoding="utf-8"))
    research = json.loads((rd / "research.json").read_text(encoding="utf-8")) if (rd / "research.json").exists() \
        else {}
    if cat.get("_carry_excluded") is not None and not cat.get("batch"):
        # every batch product already shipped: an empty batch would make the writer rewrite the whole catalogue
        (rd / "assets" / "catalog" / "rewrites").mkdir(parents=True, exist_ok=True)
        jw(rd / "assets" / "catalog" / "rewrites" / "index.json",
           {"products": [], "note": "every batch product was rewritten in an earlier month"})
        c = {"ready": 0, "held": 0}
    else:
        c = catalog_writer.write(crawl, facts, prof, pack["vertical"], rd / "assets" / "catalog" / "rewrites",
                                 cat.get("batch"), answers=research.get("product_answers"))
    w = content_writer.write(rd)
    w = substitute_unwritable(rd, w)
    if proof:
        w = draw_pages(rd, w)
    this_month = {a["id"] for a in _pages(rd)} | {"index"}
    for f in (rd / "assets" / "content" / "pages").iterdir():
        if f.stem not in this_month:  # a trial draft that was not chosen is not part of the month
            f.unlink()
    if read:
        read()
        w = {**w, **hold_pages(rd)}
    pr = pr_writer.write(rd, outreach_start) if (rd / "measurement" / "pr_targets.json").exists() else \
        {"ready": 0, "needs_contact": 0, "max_pitch_similarity": 0.0, "problems": []}
    sch = schema_engineer.build(rd)
    out = {"head_to_head": {"status": h2h.get("status"), "competitors": [x.get("name") for x in
                                                                          h2h.get("competitors", [])]},
           "data_asset": {"status": data.get("status"), "slug": data.get("slug"), "reason": data.get("reason")},
           "schema": {"errors": sch.get("error_count", 0), "counts": sch.get("counts"), "held": len(sch.get("held", []))},
           "catalog": {k: c[k] for k in ("ready", "held")}, "content": {k: w[k] for k in ("ready", "held")},
           "pr": {k: pr[k] for k in ("ready", "needs_contact", "max_pitch_similarity", "problems")}}
    jw(rd / "assets" / "written.json", out)
    return out


def write_packet(rd: Path, crawl: dict, audit: dict, prompts: dict, cat: dict, manifest: dict, plan: dict,
                 gate: dict, repair_log: list, intel: dict) -> None:
    fails = [c for c in audit["checks"] if c["status"] == "fail"]
    order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    fails.sort(key=lambda c: order[c["severity"]])
    weeks: dict[int, list] = {}
    for t in plan["tasks"]:
        weeks.setdefault(t["week"], []).append(t)

    md = [f"# The plan — {manifest['brand']} ({crawl['host']})", "",
          f"**Objective:** {plan['objective']} · **Period:** {plan['start']} → {plan['end']} · "
          f"**Effort:** {plan['total_hours']}h across {len(plan['tasks'])} tasks · **Gate:** {gate['status'].upper()}", "",
          "## Where the store stands", "",
          f"GEO readiness **{audit['score']}/100 (grade {audit['grade']})** — "
          + ", ".join(f"{k} {v}" for k, v in sorted(audit["pillar_scores"].items())), "",
          "Most important gaps:", ""]
    md += [f"- **{c['severity']}** {c['id']} {c['title']} — {c['evidence']}" for c in fails[:8]]
    md += ["", "## Monthly scope delivered by this plan", "", "| Workstream | This month |", "|---|---|"]
    md += [f"| {a} | {b} |" for a, b in SCOPE_LINES]
    md += ["", f"Tracked prompts: **{prompts['count']}** ({', '.join(f'{k} {v}' for k, v in prompts['by_intent'].items())}); "
           f"plan serves **{plan['prompt_coverage']:.0%}** of prompt weight. Catalogue readiness {cat['avg_score']}/100; "
           f"this month's batch: {len(cat['batch'])} products. PR targets prepared: {manifest['pr_targets']}.", ""]
    md += ["## The plan", ""]
    for w in sorted(weeks):
        md += [f"### Week {w}", "", "| Task | Owner | Hours | Done when |", "|---|---|---|---|"]
        md += [f"| {t['title']} | {t['role']} | {t['hours']} | {t['acceptance']} |" for t in weeks[w]]
        md.append("")
    md += ["## How the plan was optimised", ""]
    md += [f"- iteration {h['iteration']}: score {h['score']} — {h['change']}" for h in plan["iterations"]]
    md += [f"- gate attempt {r['attempt']}: {r['gate']} ({r['blockers']} blockers){' — ' + r['repair'] if r.get('repair') else ''}"
           for r in repair_log]
    if plan["deferred"]:
        md += ["", "Deferred to next month (lower value per hour): "
               + "; ".join(x["title"] for x in plan["deferred"] if x["value"] > 0)[:600]]
    md += ["", "## What approving decides", "",
           f"1. AI training crawlers: **{manifest['training_bots']}** (search/retrieval bots are always allowed).",
           f"2. AI agents acting for a shopper (ChatGPT-User, Claude-User, Perplexity-User, MistralAI-User, "
           f"Google-Agent, Amzn-User) using cart and checkout: **{manifest.get('agent_checkout', 'allow')}** "
           "(robots.txt; set agent_checkout to block to keep them out of /cart and /checkout).",
           "3. The task list, owners and weekly hours above.",
           "4. Facts marked NEEDS-INPUT are **not** approved by this click: each affected asset stays unpublished "
           "until its owner confirms the fact (listed below).", ""]
    if manifest["needs_input"]:
        md += ["### Facts to confirm", ""] + [f"- `{n['field']}` — {n['why']}" for n in manifest["needs_input"]] + [""]
    if gate["blockers"]:
        md += ["## BLOCKERS — cannot be approved yet", ""] + [f"- {b}" for b in gate["blockers"]] + [""]
    if gate["warnings"]:
        md += ["## Known limitations", ""] + [f"- {w}" for w in gate["warnings"]] + [""]
    md += experiment.disclosure(rd)
    md += ["## What approval does not do", "",
           "- It does not guarantee placement: AI answers vary by engine, user and day. The plan maximises the "
           "share of tracked prompts where the brand is named and cited, and measures it.",
           "- It releases the changeset: site changes go to a draft theme, are verified by re-crawl and go live "
           "only if every check passes; emails go out on their dates and stop on reply. Held items stay held."]
    text = "\n".join(md) + "\n"
    approval_packet.write(rd, text, gate)
    payload = approval_app.build_payload(rd, None)
    approval_app.write_html(rd / "approval-app.html", payload)
    client_view.build(rd)


# =========================================================================== CLICK 2

def ics_escape(s: str) -> str:
    return s.replace("\\", "\\\\").replace(",", "\\,").replace(";", "\\;").replace("\n", "\\n")


def approve(args: argparse.Namespace) -> int:
    rd = Path(args.run_dir).resolve()
    try:
        approval = json.loads((rd / "approval.json").read_text(encoding="utf-8"))
        gate = json.loads((rd / "gate.json").read_text(encoding="utf-8"))
        plan = json.loads((rd / "plan.json").read_text(encoding="utf-8"))
        manifest = json.loads((rd / "assets" / "manifest.json").read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        print(f"ERROR: not a complete run directory: {e}", file=sys.stderr)
        return 2
    if gate.get("status") != "pass":
        print("REFUSED: the quality gate did not pass. Fix the blockers in APPROVAL.md and re-run.", file=sys.stderr)
        return 1
    if sha(rd / "plan.json") != approval["plan_sha256"]:
        print("REFUSED: plan.json changed after the approval packet was generated. Re-run Click 1.", file=sys.stderr)
        return 1
    if (rd / "changeset.json").exists() and sha(rd / "changeset.json") != approval.get("changeset_sha256"):
        print("REFUSED: changeset.json changed after the approval packet was generated. Re-run Click 1.",
              file=sys.stderr)
        return 1
    if approval["status"] == "approved":
        print(f"Already approved by {approval.get('approver')} at {approval.get('approved_at')}.")
        return run_changeset(rd, args) if args.execute else 0

    ex = rd / "execution"
    if ex.exists():
        shutil.rmtree(ex)
    (ex / "deploy").mkdir(parents=True)
    # tasks.csv — importable into Jira / Linear / Asana / Notion
    with open(ex / "tasks.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["id", "title", "week", "start", "due", "owner_role", "hours", "pillar", "depends_on",
                    "deliverable", "acceptance_criteria", "asset", "status"])
        for t in plan["tasks"]:
            w.writerow([t["id"], t["title"], t["week"], t["start"], t["due"], t["role"], t["hours"], t["pillar"],
                        ";".join(t["prereqs"]), t["deliverable"], t["acceptance"], t.get("asset") or "", "todo"])
    # calendar.ics
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    ev = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//geo-autopilot//EN", "CALSCALE:GREGORIAN"]
    for t in plan["tasks"]:
        d0 = date.fromisoformat(t["start"])
        d1 = date.fromisoformat(t["due"]) + timedelta(days=1)
        if t["id"] == "monthly-strategy-meeting":
            d0 = d1 - timedelta(days=1)
        ev += ["BEGIN:VEVENT", f"UID:{t['id']}-{plan['start']}@geo-autopilot", f"DTSTAMP:{stamp}",
               f"DTSTART;VALUE=DATE:{d0:%Y%m%d}", f"DTEND;VALUE=DATE:{d1:%Y%m%d}",
               f"SUMMARY:{ics_escape('[GEO][' + t['role'] + '] ' + t['title'])}",
               f"DESCRIPTION:{ics_escape('Done when: ' + t['acceptance'] + ' | Deliverable: ' + t['deliverable'])}",
               "END:VEVENT"]
    ev.append("END:VCALENDAR")
    (ex / "calendar.ics").write_text("\r\n".join(ev) + "\r\n", encoding="utf-8")
    # deploy/ — files that ship as-is (NEEDS-INPUT files are held back)
    held = []
    for sub in ("technical", "schema"):
        for f in (rd / "assets" / sub).rglob("*"):
            if f.is_file() and f.suffix in (".txt", ".jsonld"):
                target = ex / "deploy" / f.relative_to(rd / "assets")
                target.parent.mkdir(parents=True, exist_ok=True)
                if "NEEDS-INPUT" in f.read_text(encoding="utf-8"):
                    held.append(str(f.relative_to(rd / "assets")))
                    target = target.with_name(target.name + ".HOLD")
                shutil.copy2(f, target)
    # weekly checklists
    for w in sorted({t["week"] for t in plan["tasks"]}):
        lines = [f"# Week {w} checklist", ""]
        for t in [t for t in plan["tasks"] if t["week"] == w]:
            lines += [f"- [ ] **{t['title']}** ({t['role']}, {t['hours']}h) — done when: {t['acceptance']}"
                      + (f" · asset: `{t['asset']}`" if t.get("asset") else "")]
        (ex / f"week-{w}.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    (ex / "meeting-pack-template.md").write_text(monthly_review.build(rd, None, None, None, None, None), encoding="utf-8")

    approval.update({"status": "approved", "approver": args.approver,
                     "approved_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                     "held_until_facts_confirmed": held})
    jw(rd / "approval.json", approval)
    print(f"APPROVED by {args.approver}. {len(plan['tasks'])} tasks scheduled {plan['start']} → {plan['end']}.")
    rc = run_changeset(rd, args)
    if rc:
        return rc
    print(f"Execution bundle: {ex}")
    print("  calendar.ics · tasks.csv · week-1..4.md · deploy/ · meeting-pack-template.md")
    if held:
        print(f"  {len(held)} file(s) held (.HOLD) until NEEDS-INPUT facts are confirmed: {', '.join(held[:5])}"
              + (" ..." if len(held) > 5 else ""))
    return 0


def run_changeset(rd: Path, args: argparse.Namespace) -> int:
    """Hand the approved changeset to the executor: dry-run unless --execute."""
    if not (rd / "changeset.json").exists():
        return 0
    xa = [str(rd)] + (["--apply"] if args.execute else []) + (["--fixture", args.fixture] if args.fixture else [])
    rc = executor.main(xa)
    print(f"Executor ({'apply' if args.execute else 'dry-run, nothing sent'}): exit {rc}")
    if not args.execute:
        print(f"  To execute: python3 {Path(__file__).name} approve {rd} --execute (connector credentials in env)")
    return rc


def status(args: argparse.Namespace) -> int:
    rd = Path(args.run_dir)
    try:
        a = json.loads((rd / "approval.json").read_text(encoding="utf-8"))
        g = json.loads((rd / "gate.json").read_text(encoding="utf-8"))
        p = json.loads((rd / "plan.json").read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    print(f"{rd.name}: approval={a['status']} gate={g['status']} tasks={len(p['tasks'])} "
          f"period={p['start']}→{p['end']} coverage={p['prompt_coverage']:.0%}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(description="Two-click GEO autopilot for e-commerce.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run", help="Click 1: research → plan → approval packet")
    r.add_argument("url")
    r.add_argument("--research", help="research.json gathered by the agent")
    r.add_argument("--answers", help="answers.json from the approval packet's NEEDS-INPUT form")
    r.add_argument("--logs", nargs="*", help="Server/CDN access log globs for AI crawler analytics")
    r.add_argument("--ip-ranges", help="AI bots' published IP ranges (JSON) to verify crawlers")
    r.add_argument("--analytics", help="Analytics export CSV for the AI revenue report (see ai_revenue.py)")
    r.add_argument("--orders", help="Orders export CSV with the 'how did you hear about us' answer")
    r.add_argument("--geo-cost", type=float, help="GEO spend for the period, for ROAS in the revenue report")
    r.add_argument("--currency", default="USD")
    r.add_argument("--sample-data", action="store_true", help="Label the revenue report as sample data (demos)")
    r.add_argument("--objective", choices=sorted(so.OBJECTIVE_PILLAR), default="revenue")
    r.add_argument("--out", default="geo-runs")
    r.add_argument("--from-dir", help="Offline mirror instead of the live site")
    r.add_argument("--max-pages", type=int, default=40)
    r.add_argument("--delay", type=float, default=0.5)
    r.add_argument("--prompts", type=int, default=150)
    r.add_argument("--content-assets", type=int, default=4)
    r.add_argument("--catalog-batch", type=int, default=25)
    r.add_argument("--hours-per-product", type=float, default=0.75)
    r.add_argument("--capacity", default="")
    r.add_argument("--training-bots", choices=["allow", "block"], default="allow")
    r.add_argument("--agent-checkout", choices=["allow", "block"], default=None,
                   help="Let user-triggered AI agents (ChatGPT-User, Claude-User, Google-Agent ...) use /cart and "
                        "/checkout in robots.txt (default: research.json agent_checkout, else allow)")
    r.add_argument("--proof", choices=PROOF_MODES, default=None,
                   help="Randomised proof that the work causes the lift. backlog (default): a coin decides between "
                        "equal items, same amount of work ships. waves: also splits the product batch into this "
                        "month and next month, for small catalogues. off: no test")
    r.add_argument("--visibility", help="Existing visibility.json (e.g. last month's re-measure)")
    r.add_argument("--previous-run", help="Last month's run dir: shipped work is not repeated, deferred outreach "
                   "and held items carry over, its visibility + learned priors feed the plan")
    r.add_argument("--run-name", help="Run directory name (default <host>-<today>)")
    r.add_argument("--learning-dir", help="Priors store (default <out>/learning; see learner.py)")
    r.add_argument("--pool-dir", help="Pooled priors across clients (used only if research.json opts in)")
    r.add_argument("--outreach-start", help="First PR send date YYYY-MM-DD (default next business day)")
    r.add_argument("--crawl-competitors", action="store_true", help="Crawl research.competitor_urls (live only)")
    r.add_argument("--start", help="Plan start YYYY-MM-DD (default next Monday)")
    r.add_argument("--fixture", help="Fixture dir (assets/fixtures/<name>): offline store + mock engines, web and APIs")
    r.add_argument("--expected", help="Fixture expected.json: the red team also checks known right answers")
    r.add_argument("--engines", default="auto", help="Comma list or 'auto' (every engine with a key set)")
    r.add_argument("--runs", type=int, default=3, help="Runs per prompt per engine (n>=3)")
    r.add_argument("--seed-prompts", type=int, default=15, help="Unbranded prompts in the Click-1 seed baseline")
    r.add_argument("--brand-checks", type=int, default=5,
                   help="Branded prompts asked in Click 1 for the answer accuracy audit (0 = none)")
    r.add_argument("--cap", type=float, default=10.0, help="API spend cap in USD for this run (stops and reports)")
    r.add_argument("--vertical", help="Override the vertical classifier (food, supplement, apparel, beauty, home, ...)")
    a = sub.add_parser("approve", help="Click 2: approve and release the execution bundle")
    a.add_argument("run_dir")
    a.add_argument("--approver", default="approver")
    a.add_argument("--execute", action="store_true",
                   help="Run the changeset for real (default: approve + executor dry-run, nothing sent)")
    a.add_argument("--fixture", help="Fixture dir: execute against the mock services (tests and demos)")
    s = sub.add_parser("reread", help="Apply close readings (reading/results.json) and rebuild the approval page")
    s.add_argument("run_dir")
    s = sub.add_parser("status")
    s.add_argument("run_dir")
    return ap


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    return {"run": run, "approve": approve, "reread": reread, "status": status}[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
