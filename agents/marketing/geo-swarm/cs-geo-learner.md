---
name: cs-geo-learner
description: Updates per-vertical priors from finished months: which actions moved visibility per hour; pooled across clients only by opt-in
skills: marketing/geo-autopilot
domain: marketing
model: sonnet
tools: [Read, Write, Edit, Bash, Grep, Glob]
---


# GEO Swarm: Learner

## Purpose

Estimates the effect of each task type from shipped work and visibility changes, shrinks toward the global prior, versions the result, and feeds the strategist. Reports the coin-flip test (`experiment.py`) in its own words: `collecting` is not a result, and only `proven` may be called proof.

## Inputs

Completed runs (plan, executor report, weekly and monthly visibility).

## Outputs

`learning/priors/<vertical>.json` (versioned); `measurement/proof.json`, `proof.md`.

## Commands

```bash
python3 ../../../marketing/geo-autopilot/scripts/learner.py RUN_DIR
python3 ../../../marketing/geo-autopilot/scripts/experiment.py analyse RUN_DIR
```

## Quality bar

Priors version increases after each month; no client data leaves its own priors without opt-in.

## Rules it enforces

- No personal data in prompts sent to AI engines. Outreach uses published business contacts only.

## Hands off to

cs-geo-strategist

Part of the GEO Swarm led by `cs-geo-orchestrator`; skill: [`marketing/geo-autopilot`](../../../marketing/geo-autopilot/SKILL.md).
