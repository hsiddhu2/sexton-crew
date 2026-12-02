---
inclusion: always
---
# Sexton Vigil

Each morning, tell me which npm dependency changed hands or behaviour overnight, prove why it matters, and show the safe version to move to.

Sexton Vigil is a Kiro Crew app. It runs Sexton (the npm packages `sexton` and `sexton-mcp`) on a schedule, keeps dated snapshots, compares each night with the one before, and wakes an agent only when the comparison finds a change that matters.

## What makes it different
Other scheduled dependency scans read the repositories you list. Vigil also watches the agent workspace's own supply chain: the npm packages behind the MCP servers and the installed Crew apps on the machine. Those packages are fetched and run with little oversight.

## Users
- The owner of a machine that runs Kiro and Kiro Crew and wants one calm morning brief instead of a feed of alerts.

## Judgements
- Each change that matters gets one verdict from the judge agent: alarm, watch or ignore, with Sexton's evidence attached.
- A change that does not matter is never shown to a model.
- The one exception is "Run it with the Judge" on a replay. The owner presses it twice, and it says first that it wakes the Judge once.

## Tiers
- Tier 1 (must ship): demo mode, nightly job with no model call, judge agent woken only by a material change or by the owner's "Run it with the Judge" on a replay, one page, a button that runs tonight's rounds now.
- Tier 2 (only because it was verified real on Kiro Crew 0.13.1): fixer agent that prepares Sexton's proposed fix and waits for approval, waivers with an expiry and a reason, Crew surfaces (sidebar badge, command bar entry, side-panel tab, composer status chip), evidence and snapshot folders that agents can read and never write.
- Tier 3 (later): delivery to a chat service, a store listing request.

## Rules that never change
- Vigil never opens a pull request without the owner's explicit approval, never pushes to a default branch, never merges.
- Vigil carries no copy of Sexton's engine. It runs the published `sexton` command and the `sexton-mcp` server.
- Demo mode makes no network call, no model call and needs no token, except "Run it with the Judge" on a replay, which wakes the Judge once.
- The nightly job makes no model call.
- An agent never writes the evidence or snapshot folders.
- Every claim on the page carries its source and time. A signal that could not be read is shown as unavailable, never as fine.
- The interface keeps Sexton's cemetery look and a little dry humour, never at the cost of knowing what to press next. Colour is never the only signal. Reduced motion is respected.
- The two replays (axios, keyv) state only the times and facts that are in Sexton's own replay data.

Requirements for this app: `.kiro/specs/sexton-vigil/requirements.md`.
