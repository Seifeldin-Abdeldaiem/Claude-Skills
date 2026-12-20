---
description: Two-click GEO for an e-commerce store — research, plan and prepare a month of AI-search work for one approval.
---

Run the GEO autopilot for the store URL in `$ARGUMENTS` (Click 1). Follow the `cs-geo-strategist` agent (`agents/marketing/cs-geo-strategist.md`) and the `marketing/geo-autopilot` skill.

1. **Objective.** Default `revenue`. Use `awareness` for a new brand, `category` for a challenger to a named leader, `trust` if answers question the brand's legitimacy. If `$ARGUMENTS` names an objective, use it.
2. **Crawl** the store with `marketing/geo-autopilot/scripts/geo_crawler.py` to learn its catalogue and categories.
3. **Research** into `research.json` (template `marketing/geo-autopilot/assets/research-template.json`): competitors as AI engines actually name them, audiences, use cases, verified policy facts from the store's own pages, official profiles, review platforms, merchant-feed status, and the third-party pages cited for category prompts. Unknown stays `null` — never guess.
4. **Run Click 1:** `python3 marketing/geo-autopilot/scripts/geo_autopilot.py run <url> --research research.json --objective <objective> --crawl-competitors`.
5. **Iterate** until `gate.json` says `pass`: fix research gaps, fit capacity, re-run. Then draft the scheduled content assets and catalogue rewrites into `assets/content/drafts/` and `assets/catalog/drafts/`, and re-run once more so the packet reflects them.
6. **Hand over:** link `approval.html`, give the score, top gaps, scope, hours, the decisions approval makes (training-crawler policy), the facts still needing confirmation, and the Click 2 command:
   `python3 marketing/geo-autopilot/scripts/geo_autopilot.py approve <run-dir> --approver "<name>"`
   For a client, also build the approval web app with `python3 marketing/geo-autopilot/scripts/approval_app.py build <run-dir>` and share `approval-app.html`; when their decision file comes back, run `approval_app.py accept <run-dir> <decision.json>`.

Do not promise rankings, invent facts or reviews, or publish anything.
