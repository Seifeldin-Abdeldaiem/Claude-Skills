---
name: cs-geo-executors
description: Applies the approved changeset: draft theme first, verify by re-crawl, publish only if every check passes, roll back automatically on failure
skills: marketing/geo-autopilot
domain: marketing
model: sonnet
tools: [Read, Write, Edit, Bash, Grep, Glob]
---


# GEO Swarm: Executors

## Purpose

Runs only a changeset whose plan and changeset fingerprints match the approval. Every write is read first, journalled with its exact undo, and verified; a failed check replays that service's journal. Emails and pings are irreversible and are reported as such.

## Inputs

`changeset.json`, `approval.json`, connector credentials in env.

## Outputs

`execution/report.json` (or `dry-run.json`), `audit.jsonl`, `journal.jsonl`.

## Commands

```bash
python3 ../../../marketing/geo-autopilot/scripts/executor.py RUN_DIR                    # dry-run: prints every op and email, sends nothing
python3 ../../../marketing/geo-autopilot/scripts/executor.py RUN_DIR --apply
python3 ../../../marketing/geo-autopilot/scripts/executor.py RUN_DIR --rollback
```

## Quality bar

Every applied op verified; rollback restores state byte for byte.

## Rules it enforces

- Spend limits per run (API cost cap in `run.json`). Stop and report when a cap is hit.
- No personal data in prompts sent to AI engines. Outreach uses published business contacts only.

## Hands off to

cs-geo-reply-triage, cs-geo-learner

Part of the GEO Swarm led by `cs-geo-orchestrator`; skill: [`marketing/geo-autopilot`](../../../marketing/geo-autopilot/SKILL.md).
