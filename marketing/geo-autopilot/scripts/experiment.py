#!/usr/bin/env python3
"""experiment.py - did our work cause the lift? A randomised test inside normal delivery.

    experiment.py show    RUN_DIR             the pairs and the draw Click 1 registered
    experiment.py analyse RUN_DIR             after the month-end measurement: what the test shows
    experiment.py pool RUN_DIR [RUN_DIR ...]  the same test over several clients (opt-in only)

Before/after numbers cannot separate our work from everything else that moves AI answers: engine
updates, seasons, a competitor's bad month. This tool can, because chance decides what ships first:

  1. Click 1 takes planned work and pairs each item with a backlog item of the same kind
     and similar value. A coin flip decides which one ships this month. The other waits in the backlog,
     where one of the two would have waited anyway: the client gets the same number of pages.
     The pairs, the questions each item is judged on and the draw are written to ``experiment.json``
     and fingerprinted BEFORE anything ships, so the test cannot be redefined after seeing results.
  2. ``analyse`` (month end) compares the change in visibility score on the shipped item's questions
     with the change on its waiting twin's. The unit is the pair, never the question: questions about
     one page move together, and counting them separately would fake certainty.
  3. Significance is an exact sign-flip permutation test on the pair differences, cumulative over
     months. It is read formally only every third month, and each reading gets half the error budget of
     the one before (2.5%, 1.25%, ...), so looking often can never add up to more than a 5% chance of a
     false "it worked".

Until the test reads out it says so. A weaker second view (``comparison``) is available from month 1:
questions we worked on against tracked questions we did not touch. Nobody randomised those, so it is
always labelled a comparison, never proof.

Items judged after failing to ship still count as "ship now" (intention to treat). Pairs are voided only
for reasons fixed before results exist, and every voided pair is listed.

Stdlib only. Deterministic: the draw is seeded from the run and the pairs.
Exit codes: 0 done (whatever the verdict), 1 nothing to test (no pairs / no month-end data), 2 bad input.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import random
import re
import sys
from itertools import product
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import carryover  # noqa: E402

SIMILAR = 0.5        # a pair's lighter item carries at least this share of the heavier one's question weight
MAX_PRODUCT_PAIRS = 8   # caps what the extra questions cost: 8 pairs x 6 questions, asked twice a month
PROBES = ("best {x}", "what is a good {x} to buy online", "{x} recommendations")  # same wording for both twins
MIN_QUESTIONS = 2    # questions only this item can move; fewer says too little
LOOK_EVERY = 3       # months between formal readings
ERROR_BUDGET = 0.05
EXACT_UP_TO = 14     # pairs; above this the permutation test samples
SAMPLES = 20000


def rj(path: Path, default=None):
    return carryover.rj(path, default)


def jw(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False), encoding="utf-8")


def fingerprint(doc: dict) -> str:
    body = {k: doc.get(k) for k in ("run", "pairs", "seed", "probes")}
    return hashlib.sha256(json.dumps(body, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


# --------------------------------------------------------------------------- design
def pair_up(kind: str, planned: list[str], backlog: list[str], questions: dict[str, list[str]],
            weight: dict[str, float], types: dict[str, str] | None = None, waves: bool = False,
            value: dict[str, float] | None = None, probes: dict[str, list[str]] | None = None) -> list[dict]:
    """Match each planned item with a similar backlog item, best match first; no result is looked at.
    An item is judged only on questions that nothing else that could ship this month also targets.
    ``probes`` are questions written for one item only. ``value`` replaces question weight as the measure of
    a similar item. ``waves`` also pairs leftover planned items with each other: one ships now, its twin next month."""
    qs = {k: set(questions.get(k, [])) for k in {*planned, *backlog}}

    def build(chosen: list[tuple[str, str]]) -> list[dict] | None:
        could_ship = {*planned, *(x for ab in chosen for x in ab)}
        out = []
        for a, b in chosen:
            own = {}
            for me in (a, b):
                own[me] = sorted(qs[me] - set().union(*(qs[o] for o in could_ship if o != me))) + \
                    list((probes or {}).get(me, []))
            w = [value.get(me, 0) if value else sum(weight.get(q, 0.5) for q in own[me]) for me in (a, b)]
            if min(len(own[a]), len(own[b])) < MIN_QUESTIONS or min(w) <= 0 or min(w) / max(w) < SIMILAR:
                return None
            out.append({"kind": kind, "planned": a, "backlog": b, "similarity": round(min(w) / max(w), 2),
                        "questions": {a: own[a], b: own[b]}})
        return out

    chosen: list[tuple[str, str]] = []
    pools = [[(a, b) for a in planned for b in backlog]]
    if waves:
        pools.append([(a, b) for i, a in enumerate(planned) for b in planned[i + 1:]])
    for pool_ in pools:
        ranked = []
        for a, b in pool_:
            one = build([(a, b)])
            if one:
                ranked.append(((types or {}).get(a) != (types or {}).get(b), -one[0]["similarity"], a, b))
        for _, _, a, b in sorted(ranked):
            if not {a, b} & {x for ab in chosen for x in ab} and build(chosen + [(a, b)]):
                chosen.append((a, b))
    return build(chosen) or []


def draw(run: str, pairs: list[dict], probes: dict[str, str] | None = None) -> dict:
    """Flip one fair coin per pair. The seed comes from the run name and the pairs: running Click 1 again
    for the same run gives the same draw."""
    basis = json.dumps([run, [(p["kind"], p["planned"], p["backlog"]) for p in pairs]], ensure_ascii=False)
    seed = hashlib.sha256(basis.encode()).hexdigest()
    rng = random.Random(int(seed, 16))
    for p in pairs:
        swap = rng.random() < 0.5
        p["ships"], p["waits"] = (p["backlog"], p["planned"]) if swap else (p["planned"], p["backlog"])
    asked = {q for p in pairs for qs in p["questions"].values() for q in qs}
    doc = {"run": run, "seed": seed, "pairs": pairs, "probes": {k: v for k, v in (probes or {}).items() if k in asked}}
    doc["sha256"] = fingerprint(doc)
    return doc


def add_pairs(rd: Path, pairs: list[dict], probes: dict[str, str] | None = None) -> dict | None:
    """Draw ``pairs`` and register them in experiment.json next to any kind already drawn."""
    if not pairs:
        return None
    doc = draw(rd.name + "/" + pairs[0]["kind"], pairs, probes)
    reg = rj(rd / "experiment.json", {}) or {"run": rd.name, "draws": [], "void": []}
    reg["draws"] = [d for d in reg["draws"] if d["pairs"][0]["kind"] != pairs[0]["kind"]] + [doc]
    jw(rd / "experiment.json", reg)
    return doc


def void(rd: Path, ships: str, why: str) -> None:
    reg = rj(rd / "experiment.json", {}) or {}
    if reg:
        reg["void"] = [v for v in reg["void"] if v["ships"] != ships] + [{"ships": ships, "why": why}]
        jw(rd / "experiment.json", reg)


def weights(prompts: list[dict]) -> dict[str, float]:
    return {p["id"]: float(p.get("weight") or 0.5) for p in prompts if not p.get("branded")}


def probes_for(handle: str, brand: str = "") -> dict[str, str]:
    """Unbranded questions about one product, built from its URL slug only (page text is never used)."""
    drop = set(re.findall(r"[a-z0-9]+", brand.lower()))
    words = [w for w in re.findall(r"[a-z0-9]+", handle.lower()) if w not in drop][:8]
    return {f"probe:{handle}:{i}": t.format(x=" ".join(words)) for i, t in enumerate(PROBES)} if len(words) > 1 else {}


def probe_prompts(rd: Path) -> list[dict]:
    """The registered test questions as prompts; measured apart, so they never touch the headline numbers."""
    reg = rj(rd / "experiment.json", {}) or {}
    return [{"id": k, "text": v, "weight": 0.5, "intent": "probe", "branded": False}
            for d in reg.get("draws", []) for k, v in sorted((d.get("probes") or {}).items())]


def draw_catalog(rd: Path, batch: list[str], backlog: list[str], prompts: list[dict], ready: set[str],
                 waves: bool = False, value: dict[str, float] | None = None, brand: str = "") -> list[str]:
    """Pair and draw the product rewrites; returns this month's batch after the draw."""
    un = weights(prompts)
    qs = {h: [q for q in carryover.prompts_for("catalog", h, prompts) if q in un] for h in [*batch, *backlog]}
    probes = {h: probes_for(h, brand) for h in ready}
    pairs = pair_up("catalog", [h for h in batch if h in ready], [h for h in backlog if h in ready], qs, un,
                    waves=waves, value=value, probes={h: list(p) for h, p in probes.items()})[:MAX_PRODUCT_PAIRS]
    doc = add_pairs(rd, pairs, {k: v for p in probes.values() for k, v in p.items()})
    if not doc:
        return batch
    wait = {p["waits"] for p in doc["pairs"]}
    return [h for h in batch if h not in wait] + [p["ships"] for p in doc["pairs"] if p["ships"] not in batch]


# --------------------------------------------------------------------------- statistics
def _flips(d: list[float]) -> tuple[list[tuple[float, int]], bool]:
    """(sum of signed values, sum of signs) for every coin-flip outcome, or a fixed-seed sample of them."""
    n = len(d)
    if n <= EXACT_UP_TO:
        return [(sum(a * b for a, b in zip(s, d)), sum(s)) for s in product((1, -1), repeat=n)], True
    rng = random.Random(n)
    out = []
    for _ in range(SAMPLES):
        bits = rng.getrandbits(n)
        plus = [x for i, x in enumerate(d) if bits >> i & 1]
        out.append((2 * sum(plus) - sum(d), 2 * len(plus) - n))
    return out, False


def _p(flips: list[tuple[float, int]], exact: bool, total: float, n: int, shift: float = 0.0) -> float:
    obs = abs(total - n * shift) - 1e-9
    hits = sum(1 for a, b in flips if abs(a - shift * b) >= obs)
    return hits / len(flips) if exact else (hits + 1) / (len(flips) + 1)


def p_value(diffs: list[float]) -> float:
    """Two-sided sign-flip permutation test of 'the coin flip made no difference'."""
    if not diffs:
        return 1.0
    flips, exact = _flips(diffs)
    return _p(flips, exact, sum(diffs), len(diffs))


def interval(diffs: list[float], alpha: float) -> list[float] | None:
    """The effects the test cannot rule out at ``alpha`` (inverts the permutation test)."""
    n = len(diffs)
    if n < 2 or 2 / 2 ** n > alpha:
        return None  # too few pairs for any effect to be ruled out
    mean, reach = sum(diffs) / n, max(max(diffs) - min(diffs), 1e-6)
    flips, exact = _flips(diffs)

    def edge(sign: int) -> float:
        lo, hi = 0.0, reach
        for _ in range(12):
            mid = (lo + hi) / 2
            if _p(flips, exact, sum(diffs), n, mean + sign * mid) > alpha:
                lo = mid
            else:
                hi = mid
        return mean + sign * hi
    return [round(edge(-1), 1), round(edge(1), 1)]


def alpha_at(look: int) -> float:
    """Error budget of the n-th formal reading: 2.5%, 1.25%, ... (sums to under 5% for ever)."""
    return ERROR_BUDGET / 2 ** look


def pairs_needed(alpha: float) -> int:
    n = 1
    while 2 / 2 ** n > alpha:
        n += 1
    return n


def verdict(diffs: list[float], months: int) -> dict:
    look, n = months // LOOK_EVERY, len(diffs)
    mean = sum(diffs) / n if n else 0.0
    due = months % LOOK_EVERY == 0
    alpha = alpha_at(max(1, look if due else look + 1))
    need = pairs_needed(alpha)
    out = {"pairs": n, "months": months, "effect_points": round(mean, 1), "p": None, "interval": None,
           "alpha": alpha, "pairs_needed": need, "next_reading_month": months if due else (look + 1) * LOOK_EVERY}
    if not due or n < need:
        out["status"] = "collecting"
        out["next_reading_month"] = (look + 1) * LOOK_EVERY
        return out
    out["p"], out["interval"] = round(p_value(diffs), 4), interval(diffs, alpha)
    out["status"] = ("proven" if mean > 0 else "harmful") if out["p"] <= alpha else "not_shown"
    return out


# --------------------------------------------------------------------------- analyse
def _scores(rd: Path) -> tuple[dict, dict] | None:
    end = rj(rd / "measurement" / "visibility.json") or {}
    base = rj(rd / "measurement" / "visibility-baseline.json") or {}
    a, b = end.get("per_prompt"), base.get("per_prompt")
    if not (a and b):
        return None
    pa, pb = (rj(rd / "measurement" / f, {}) or {} for f in ("probes.json", "probes-baseline.json"))
    return a | pa.get("per_prompt", {}), b | pb.get("per_prompt", {})


def _change(qs: list[str], a: dict, b: dict) -> float | None:
    v = [(a[q].get("visibility_score") or 0) - (b[q].get("visibility_score") or 0) for q in qs if q in a and q in b]
    return sum(v) / len(v) if v else None


def comparison(rd: Path, a: dict, b: dict) -> dict | None:
    """Questions this month's pages and rewrites target vs tracked questions nothing targeted."""
    prompts = (rj(rd / "prompts.json", {}) or {}).get("prompts", [])
    plan, man = rj(rd / "plan.json", {}) or {}, rj(rd / "assets" / "manifest.json", {}) or {}
    now = carryover.shipped_this_month(rd)
    before = (rj(rd / "carryover.json", {}) or {}).get("shipped") or {}
    hit = lambda s: {q for k in ("content", "data", "catalog") for x in s.get(k, [])  # noqa: E731
                     for q in carryover.prompts_for(k, x, prompts, plan, man)}
    worked, old = hit(now), hit(before)
    un = {p["id"] for p in prompts if not p.get("branded")} & set(a) & set(b)
    x, y = sorted(worked & un), sorted(un - worked - old)
    if len(x) < 10 or len(y) < 10:
        return None
    cx, cy = _change(x, a, b), _change(y, a, b)
    return {"worked_on": {"questions": len(x), "change_points": round(cx, 1)},
            "not_touched": {"questions": len(y), "change_points": round(cy, 1)},
            "difference_points": round(cx - cy, 1),
            "note": "A comparison, not proof: these questions were not assigned at random."}


def analyse(rd: Path) -> dict:
    rd = Path(rd)
    sc = _scores(rd)
    if not sc:
        raise LookupError("no baseline and month-end measurement yet")
    a, b = sc
    reg = rj(rd / "experiment.json", {}) or {"draws": [], "void": []}
    tampered = [d["run"] for d in reg["draws"] if fingerprint(d) != d.get("sha256")]
    if tampered:
        raise ValueError(f"experiment.json was edited after the draw ({', '.join(tampered)}); the test is void")
    seal = (rj(rd / "approval.json", {}) or {}).get("experiment_sha256")
    if seal and hashlib.sha256((rd / "experiment.json").read_bytes()).hexdigest() != seal:
        raise ValueError("experiment.json changed after it was sealed for approval; the test is void")
    voided = {v["ships"] for v in reg.get("void", [])}
    shipped = carryover.shipped_this_month(rd)
    rows = []
    for d in reg["draws"]:
        for p in d["pairs"]:
            if p["ships"] in voided:
                continue
            x, y = _change(p["questions"][p["ships"]], a, b), _change(p["questions"][p["waits"]], a, b)
            if x is None or y is None:
                continue
            rows.append({"run": rd.name, "kind": p["kind"], "shipped": p["ships"], "waited": p["waits"],
                         "went_live": p["ships"] in shipped.get(p["kind"], []),
                         "shipped_change": round(x, 2), "waited_change": round(y, 2), "difference": round(x - y, 2)})
    prev = (rj(rd / "carryover.json", {}) or {}).get("previous_run_dir")
    old = rj(Path(prev) / "measurement" / "proof.json", {}) if prev else {}
    earlier = [r for r in (old or {}).get("all_pairs", []) if r["run"] != rd.name]
    allp = earlier + rows
    months = int((old or {}).get("months", 0)) + 1
    v = verdict([r["difference"] for r in allp], months)
    readings = list((old or {}).get("readings", []))
    if v["p"] is not None:
        readings.append({"month": months, **{k: v[k] for k in ("status", "p", "alpha", "pairs", "effect_points",
                                                               "interval")}})
    elif readings:  # between readings the last formal one stands
        v["last_reading"] = readings[-1]
    doc = {"run": rd.name, "months": months, "verdict": v, "readings": readings, "this_month": rows,
           "all_pairs": allp, "voided": reg.get("void", []), "comparison": comparison(rd, a, b),
           "unit": "visibility score points (0-100: named, cited, position) per question"}
    jw(rd / "measurement" / "proof.json", doc)
    (rd / "measurement" / "proof.md").write_text(render_md(doc), encoding="utf-8")
    return doc


def pool(runs: list[Path]) -> dict:
    """All consenting clients' pairs in one test: which kinds of work are proven. Numbers only, no names."""
    kinds: dict[str, list[float]] = {}
    used, refused, months = 0, 0, 0
    for r in runs:
        if not (rj(r / "research.json", {}) or {}).get("learning", {}).get("pool_across_clients"):
            refused += 1
            continue
        doc = rj(r / "measurement" / "proof.json", {}) or {}
        used += 1
        months = max(months, doc.get("months", 0))
        for x in doc.get("all_pairs", []):
            kinds.setdefault(x["kind"], []).append(x["difference"])
            kinds.setdefault("all", []).append(x["difference"])
    return {"clients": used, "without_consent": refused,
            "kinds": {k: verdict(v, months) for k, v in sorted(kinds.items())}}


# --------------------------------------------------------------------------- words
def titles(rd: Path) -> dict[str, str]:
    t = {c["id"]: c.get("title") or c["id"] for c in
         (rj(rd / "assets" / "manifest.json", {}) or {}).get("content_candidates", [])}
    return t | {c["handle"]: c.get("title") or c["handle"] for c in (rj(rd / "crawl.json", {}) or {}).get("catalog", [])}


def live_pairs(rd: Path) -> list[dict]:
    reg = rj(rd / "experiment.json", {}) or {}
    gone = {v["ships"] for v in reg.get("void", [])}
    name = titles(rd)
    return [{"kind": p["kind"], "ships": name.get(p["ships"], p["ships"]), "waits": name.get(p["waits"], p["waits"]),
             "delayed": p["waits"] == p["planned"]}
            for d in reg.get("draws", []) for p in d["pairs"] if p["ships"] not in gone]


def disclosure(rd: Path) -> list[str]:
    """What the approver is told: which items a coin decided, and what waits because of it."""
    ps = live_pairs(rd)
    if not ps:
        return []
    return ["## How we will know it was our work", "",
            "A coin flip chose between equally valuable items below. The one that waits is the control: if the "
            "shipped ones pull ahead, the work caused it. Waiting items stay in the backlog for a later month.", "",
            "| Ships this month | Waits |", "|---|---|"] + [f"| {p['ships']} | {p['waits']} |" for p in ps] + [""]


def for_client(rd: Path) -> dict | None:
    """The proof result for the results page, in plain words and numbers."""
    d = rj(rd / "measurement" / "proof.json")
    if not d:
        return None
    v, name = d["verdict"], titles(rd)
    return {"status": v["status"], "headline": headline(v), "months": d["months"], "pairs": v["pairs"],
            "pairs_needed": v["pairs_needed"], "next_reading_month": v["next_reading_month"],
            "comparison": d.get("comparison"),
            "this_month": [{"shipped": name.get(r["shipped"], r["shipped"]), "shipped_change": r["shipped_change"],
                            "waited": name.get(r["waited"], r["waited"]), "waited_change": r["waited_change"]}
                           for r in d["this_month"]]}


def headline(v: dict) -> str:
    e = v["effect_points"]
    if v.get("last_reading"):
        r = v["last_reading"]
        return f"Month {r['month']} reading: {headline(r)} Next reading in month {v['next_reading_month']}."
    if v["status"] == "proven":
        rng = f" (likely range {v['interval'][0]:+g} to {v['interval'][1]:+g})" if v["interval"] else ""
        return f"Our work caused the lift: {e:+g} points on the questions it targeted{rng}."
    if v["status"] == "harmful":
        return f"The work that shipped did worse than the work that waited ({e:+g} points). We are changing approach."
    if v["status"] == "not_shown":
        return f"The test does not show a clear effect yet ({e:+g} points, within what chance can produce)."
    if not v["pairs"]:
        return "No paired work this month, so there is nothing to test yet."
    return (f"Still collecting: {v['pairs']} of at least {v['pairs_needed']} pairs. "
            f"Next reading in month {v['next_reading_month']}.")


def render_md(d: dict) -> str:
    v = d["verdict"]
    L = [f"# Did our work cause it? Month {d['months']}", "", f"**{headline(v)}**", ""]
    if v["p"] is not None:
        L += [f"Chance of a gap this large if the work did nothing: {v['p']:.1%} (bar for this reading: "
              f"{v['alpha']:.2%}).", ""]
    if d["this_month"]:
        L += ["| Shipped | Change | Waited | Change | Difference |", "|---|---|---|---|---|"]
        L += [f"| {r['shipped']}{'' if r['went_live'] else ' (did not go live)'} | {r['shipped_change']:+g} | "
              f"{r['waited']} | {r['waited_change']:+g} | {r['difference']:+g} |" for r in d["this_month"]] + [""]
    c = d["comparison"]
    if c:
        L += [f"Questions we worked on moved {c['worked_on']['change_points']:+g} points "
              f"({c['worked_on']['questions']} questions); tracked questions we did not touch moved "
              f"{c['not_touched']['change_points']:+g} ({c['not_touched']['questions']}). {c['note']}", ""]
    L += [f"- Voided: {x['ships']} ({x['why']})" for x in d["voided"]]
    L += ["", "How it works: work of equal value is paired and a coin flip decides which half ships first. "
          "The draw is fingerprinted before anything ships."]
    return "\n".join(L) + "\n"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("show", "analyse"):
        s = sub.add_parser(name)
        s.add_argument("run_dir")
        s.add_argument("--format", choices=["text", "json"], default="text")
    s = sub.add_parser("pool")
    s.add_argument("run_dirs", nargs="+")
    s.add_argument("--format", choices=["text", "json"], default="text")
    a = ap.parse_args(argv)
    if a.cmd == "pool":
        d = pool([Path(x) for x in a.run_dirs])
        if a.format == "json":
            print(json.dumps(d, indent=2))
        else:
            print(f"{d['clients']} client(s) pooled, {d['without_consent']} left out (no consent)")
            for k, v in d["kinds"].items():
                print(f"  {k}: {headline(v)}")
        return 0 if d["kinds"] else 1
    rd = Path(a.run_dir)
    if not (rd / "plan.json").exists():
        print(f"error: {rd} is not a run directory", file=sys.stderr)
        return 2
    try:
        d = analyse(rd) if a.cmd == "analyse" else rj(rd / "experiment.json")
    except LookupError as e:
        print(e, file=sys.stderr)
        return 1
    except ValueError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    if not d:
        print("no experiment in this run", file=sys.stderr)
        return 1
    print(json.dumps(d, indent=2) if a.format == "json" or a.cmd == "show" else render_md(d))
    return 0


if __name__ == "__main__":
    sys.exit(main())
