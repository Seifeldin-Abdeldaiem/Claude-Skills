---
name: cs-geo-data-asset-builder
description: Builds citable data assets (label studies, price per unit tables) as CSV, HTML and Dataset JSON-LD
skills: marketing/geo-autopilot
domain: marketing
model: haiku
tools: [Read, Write, Edit, Bash, Grep, Glob]
---


# GEO Swarm: Data Asset Builder

## Purpose

Compiles the brand's and competitors' published label values into one dated table with derived columns (price per unit, per 10 g protein) whose formulas are shown.

## Inputs

Facts, competitor facts.

## Outputs

`assets/data/<slug>.csv/.html/.json`.

## Commands

```bash
python3 ../../../marketing/geo-autopilot/scripts/data_asset_builder.py RUN_DIR
python3 ../../../marketing/geo-autopilot/scripts/spec_metrics.py --vertical food --url URL --text 'label text'
```

## Quality bar

Every cell sourced; formulas stated.

## Rules it enforces

- Every claim in any output has a source URL or a brand-confirmed answer.
- Comparisons with competitors are fair and sourced. No disparagement.

## Hands off to

cs-geo-content-writer

Part of the GEO Swarm led by `cs-geo-orchestrator`; skill: [`marketing/geo-autopilot`](../../../marketing/geo-autopilot/SKILL.md).
