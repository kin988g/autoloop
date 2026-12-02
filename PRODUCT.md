# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The owner, working alone at a Windows desktop. They use the local console to configure rules, agents, channels, and secrets, and to monitor and inspect run results. They dispatch Cursor, Codex, and other CLI agents from this console rather than driving those tools by hand.

No other audience is confirmed.

## Product Purpose

AutoLoop Studio is the owner's local automation console. It exists so one person can connect event sources and notification channels, dispatch agents unattended, and see what a run actually produced.

Success means that configuration, unattended dispatch, and inspection all happen in this console, and that a finished run is understandable from its outcome, not only from a status label.

## Positioning

A local Hub + Worker + Web console. The Hub accepts events and holds run state, the Worker dispatches CLI agents, and the web UI is where the owner configures the loop and reads results. Cursor, Codex, and other CLI agents are started from here; the owner does not have to sit in each tool. Neighboring CLIs can run an agent, but they are not this local console for sources, channels, rules, secrets, and visible run outcomes.

## Operating Context

- The owner uses it on a Windows desktop.
- The web UI runs at http://127.0.0.1:3350/.
- Source is this repository. The owner's default local checkout is `E:\AIProj\autoloop-studio`.
- Runtime data on that machine lives in `E:\AIProj\autoloop-studio-data`, separate from the source checkout.
- Confirmed console areas, in the product's own Simplified Chinese labels: 实时监控, 网页拍板卡片, 规则编辑, Agent 与参数, 通道与来源, 密钥管理. The shell subtitle is 配置与审批控制台.

## Capabilities and Constraints

- Product name: AutoLoop Studio. Shape: local Hub + Worker + Web. The web UI is an operate console, not a public marketing site.
- The owner connects event sources and notification channels, edits rules, configures agents and secrets, and dispatches Cursor, Codex, and other CLI agents unattended.
- Run inspection must show the outcome a person can read. Status alone is not the result.
- Interface copy already in the product is Simplified Chinese. Keep those labels unless the owner changes them.
- These paths are the owner's machine layout, not a general install requirement: checkout `E:\AIProj\autoloop-studio`, data `E:\AIProj\autoloop-studio-data`, UI http://127.0.0.1:3350/.
- No second audience, hosted deployment, pricing, or licensing decision is recorded. Do not invent one.

## Brand Commitments

The name is AutoLoop Studio.

Visual direction already chosen: Apple/macOS light style. Future design work must preserve this, not replace it with a new identity or a generic AI-template look. This is an operate/tool surface (console), not a marketing site: calm, precise, clear hierarchy, one primary action per area, in-place help for fields.

This file does not define a palette, type scale, or component system. Do not invent one here.

## Evidence on Hand

- The runnable product and its Simplified Chinese console copy are in this repository.
- Existing console screenshots: `preview/dashboard.png`, `preview/config.png`.
- No testimonials, customer logos, case studies, benchmarks, pricing, or licensing claims are on hand. Future work must not fabricate them.
- `DESIGN.md` is intentionally absent. Colors and components in the code are not restated here.

## Product Principles

1. Dispatch agents from this console. The owner should not have to drive Cursor, Codex, or other CLI agents by hand.
2. Show the run outcome. A status label is not enough to inspect what happened.
3. Keep sources, channels, rules, agents, secrets, and inspection in one local console.
4. Treat every screen as an operate surface for the owner at a desktop, with one primary action in each area and help at the field.

## Accessibility & Inclusion

The console should be comfortable on a desktop monitor, with sufficient contrast for the light theme and readable labels and results. No further accessibility standard was set.
