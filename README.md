# Sexton Vigil

Each morning, tell me which npm dependency changed hands or behaviour overnight, and prove why it matters.

Sexton Vigil is a Kiro Crew app, built on [Sexton](https://github.com/hsiddhu2/sexton). Every night a scheduled job, with no model call, scans the repositories you watch and the npm packages behind your MCP servers and installed Crew apps, stores a dated snapshot and compares it with the last one. An agent wakes only when something that matters changed. It judges each change as alarm, watch or ignore and writes a morning brief.

**Status: in progress.** The nightly job, the Writer, the Judge, the page and Demo mode work on Kiro Crew 0.13.1. You can keep a change quiet until a date, with a reason. The fixer and the Crew surfaces are not built. Nothing is published.

## Sexton

Vigil runs the published Sexton command. The normal case is `npx --yes sexton@0.1.0`. Both `sexton@0.1.0` and `sexton-mcp@0.1.0` are on the npm registry. The command is a setting, so you can point it at another install or at an absolute path.

## Install

```
kirocrew app install <git address of this repository>
```

A local folder works too:

```
kirocrew app install <path to this folder>
```

The app starts disabled. Kiro Crew refuses to enable it until you trust this one app from the dashboard. Until you do, none of its agents, jobs or servers is registered. There is no command line flag for that consent. On Kiro Crew 0.13.1, starting the gateway also added the built-in apps to the trust list, so check that list in the dashboard if you want it to hold Vigil alone.

The app opens in a demo mode with seeded data. Demo mode makes no network call and no model call and needs no token.

## What it reads

For the Workspace target, Vigil reads the launch command of each MCP server, in your user MCP file, in the MCP files of the folders you name, in the installed Crew apps and in the installed Kiro Powers. Only a server started through `npx` or `npm exec` is an npm package. Every other server is listed as "not an npm package" and is not scanned. Vigil reads no `env` value and no header value.

## Keep the gateway running

Rounds run from the Kiro Crew gateway, so they need the gateway to be running. Kiro Crew does not replay a run it missed. If you want the gateway to stay up, `kirocrew service install` does that. The app never runs this command. You run it if you want it.

## Kiro features this repository uses

This list holds only what was run.

- Steering files in `.kiro/steering`, always included.
- A spec in `.kiro/specs/sexton-vigil` (requirements, design and tasks). Commits follow the tasks in order.
- A custom review agent, `.kiro/agents/vigil-reviewer.md`, with the read tool only. It has no shell and no write tool. It reviewed the diff of tasks 1 to 11 before their commits.
- A `PreToolUse` hook, `.kiro/hooks/vigil-before-task-done.json`, meant to run `.kiro/hooks/scripts/pre-done.py` when a spec task is marked completed. The script was run by hand and passed. The IDE has not yet been seen to fire the hook.

## Next release

- Prepare Sexton's fix as a pull request from inside the app, after you approve it. This is not in this release.

## Licence

Apache-2.0. See `LICENSE`.
