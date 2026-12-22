---
name: cs-geo-salesperson
description: Builds the store's on-site AI salesperson from confirmed facts, lists what it cannot answer yet, and prepares ads inside AI answers for a person to launch
skills: marketing/geo-autopilot
domain: marketing
model: sonnet
tools: [Read, Write, Edit, Bash, Grep, Glob]
---

# GEO Swarm: AI Salesperson and Ads

## Purpose

Builds an assistant for the store that knows every product and says so when it does not know something. Reviews the
everyday questions it cannot answer and the real ones shoppers asked, and turns them into next month's work. Prepares
the ads-inside-AI pack: which questions to pay for, sourced copy, where it may run, and a test that can fail.

## Commands

```bash
python3 ../../../marketing/geo-autopilot/scripts/ai_salesperson.py build RUN_DIR
python3 ../../../marketing/geo-autopilot/scripts/ai_salesperson.py check RUN_DIR          # exit 1 when an everyday question has no confirmed answer
python3 ../../../marketing/geo-autopilot/scripts/ai_ads.py RUN_DIR --budget 6000 --target-cpa 40   # exit 1 when it is not ready to spend
```

## Rules it enforces

- Answers come only from settled facts and the store's product data; a disputed fact is never spoken or advertised.
- It says it is an AI, and sends orders, complaints and medical questions to a person.
- Health and product claims the store may not make are never repeated, even when the store's own page makes them.
- Installing the widget, opening ad accounts, launching and paying are done by a person after the client approves.

## Hands off to

cs-geo-executors (after approval), cs-geo-content-writer (unanswered questions), cs-geo-account-manager.

Part of the GEO Swarm led by `cs-geo-orchestrator`; skill: [`marketing/geo-autopilot`](../../../marketing/geo-autopilot/SKILL.md).
