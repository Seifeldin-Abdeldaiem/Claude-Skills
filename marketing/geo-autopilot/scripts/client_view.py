#!/usr/bin/env python3
"""client_view.py - the client's page for a GEO run: calm, short, only what the client needs.

    python3 client_view.py RUN_DIR [--out FILE]

Writes RUN_DIR/client.html, one self-contained page for the store owner. It shows:

  * where the brand stands in AI answers today (measured share of voice, from the run's baseline);
  * AI revenue, when the run has an ai_revenue.json;
  * the pages that will change (before/after preview), and every email sent in the brand's name;
  * a short, optional set of questions (facts the team will not guess);
  * cost, undo and what is never done without them; then Approve or Ask for changes.

It leaves out the team's material: audit checks, the prompt list, tasks and owners, files and
internal fingerprints. The decision it produces has the same shape as approval_app.py's and is
checked by ``approval_app.py accept RUN_DIR decision.json`` (plan and changeset fingerprints).

Publish it as its own page, separate from the team's approval app: sharing is per page, and the
client should not be able to open the team's view.

Exit codes: 0 written · 2 not a run directory.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import approval_app  # noqa: E402

ENGINES = {"chatgpt": "ChatGPT", "perplexity": "Perplexity", "gemini": "Gemini", "claude": "Claude",
           "copilot": "Copilot", "google-ai-overview": "Google AI Overviews", "google-ai-mode": "Google AI Mode"}


# Brand questions in the client's words. None = the team answers it, not the client.
CLIENT_Q = {
    "reviews": ("Where do your customer reviews live?", "A review app or a page link. We never estimate ratings."),
    "press": ("Any press coverage?", "Links only. We don't mention coverage we can't link to."),
    "socials": ("Your official social and marketplace profiles", "One link per line is fine."),
    "certifications": ("Certifications you hold", "With a link to the certificate or the certifier's listing."),
    "logo_url": ("A link to your logo", "So assistants and search show the right logo."),
    "profiles": None, "price.tier": None, "vertical": None, "engine API keys": None,
}


def client_question(f: dict, brand: str) -> dict | None:
    kind, key = f["field"].split(":", 1)
    q = {"field": f["field"], "label": f["label"], "help": f.get("help", ""), "group": f.get("group", ""),
         "kind": f.get("kind", "text"), "options": f.get("options")}
    if kind == "product":
        src = f.get("help", "")
        src = src.replace("product page held until confirmed (", "").rstrip(")") if src.startswith("product page held") \
            else src
        label, _, detail = f["label"].partition(" (")
        q["label"] = label
        q["help"] = (detail.rstrip(")")[:1].upper() + detail.rstrip(")")[1:] + ". " if detail else "") + \
                    (f"You'll find it on the {src[5:] if src.lower().startswith('from ') else src}." if src else "")
        return q
    if key == "byline":
        import re
        m = re.search(r"'(.+?)'", f["label"])
        who = m.group(1).split(",")[0] if m else "the author"
        return {**q, "label": f"Can articles carry {who}'s name?", "kind": "select",
                "options": [["confirmed", "Yes"], ["no", "No, publish under " + brand]],
                "help": f"Until you say yes, they're published under {brand}."}
    if key in CLIENT_Q:
        if CLIENT_Q[key] is None:
            return None
        label, help_ = CLIENT_Q[key]
        q.update(label=label, help=help_)
        if key == "socials":
            q["also"] = "brand:profiles"
        return q
    if key.startswith("facts.") and q["label"] == key:
        q["label"] = key.split(".", 1)[1].replace("_", " ").capitalize()
    import re
    if "." in q["help"].split(":")[0] or re.search(r"[a-z][A-Z]", q["help"]):   # schema notes are for the team
        q["help"] = ""
    return q


def jload(p: Path, default=None):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def visibility(rd: Path) -> dict | None:
    m = rd / "measurement"
    v = jload(m / "visibility.json") or jload(m / "visibility-seed.json")
    if not v or not v.get("overall"):
        return None
    lost = v.get("lost_prompts") or []
    example = next((x for x in lost if x.get("prompt") and x.get("winners")), None)
    return {"mention_rate": v["overall"].get("mention_rate"), "share": v["overall"].get("share_of_voice"),
            "questions": v.get("prompts_tracked"), "runs": v["overall"].get("runs"),
            "engines": [ENGINES.get(e, e) for e in sorted(v.get("by_engine", {}))],
            "dates": v.get("run_dates") or [],
            "board": [{"brand": b["brand"], "share": b["share_of_voice"]} for b in (v.get("leaderboard") or [])[:6]],
            "example": {"q": example["prompt"], "named": sorted(example["winners"], key=lambda k: -example["winners"][k])[:4]}
            if example else None}


def payload(rd: Path) -> dict:
    """The approval app's data, cut down to what the client needs, in the client's words."""
    d = approval_app.build_payload(rd, None)
    su = dict(d.get("summary") or {})
    for k in ("cost", "risk", "rollback"):      # team wording; the client page says it plainly instead
        su.pop(k, None)
    return {
        "client": True, "brand": d["brand"], "host": d["host"], "start": d["start"], "end": d["end"],
        "created": d.get("created"), "status": d["status"], "plan_sha256": d["plan_sha256"],
        "changeset_sha256": d.get("changeset_sha256"), "training_bots": d.get("training_bots"),
        "gate": {"status": d["gate"].get("status"), "blockers": d["gate"].get("blockers", [])},
        "summary": su, "visibility": visibility(rd), "revenue": d.get("revenue"),
        "changes": d["changes"], "previews": d.get("previews", {}), "emails": d["emails"],
        "facts": [q for q in (client_question(f, d["brand"]) for f in d["facts"]) if q],
        "deferred_outreach": d.get("deferred_outreach", []), "submit_url": None,
    }


def build(rd: Path, out: Path | None = None) -> Path:
    data = payload(rd)
    out = out or rd / "client.html"
    search = (f"The client's view of this month's work for {data['brand']}: how often AI assistants name the brand, "
              "the pages that will change with before-and-after views, the emails sent in its name, a few optional "
              "questions and an approve or ask-for-changes step. Styled like a macOS app with a sidebar and grouped lists.")
    approval_app.write_html(out, data, title=f"{data['brand']} — this month's plan", search=search)
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Write the client's approval page (client.html) for a GEO run.")
    ap.add_argument("run_dir")
    ap.add_argument("--out", help="Output file (default RUN_DIR/client.html)")
    a = ap.parse_args(argv)
    try:
        out = build(Path(a.run_dir), Path(a.out) if a.out else None)
    except SystemExit as e:
        print(e, file=sys.stderr)
        return 2
    except (OSError, ValueError, KeyError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2
    print(f"client page written: {out} ({out.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
