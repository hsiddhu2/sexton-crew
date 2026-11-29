# Sexton Vigil

Each morning, tell me which npm dependency changed hands or behaviour overnight, prove why it matters, and show the safe version to move to.

## Replay the keyv attack

On 4 August 2026, keyv 6.0.0 was published with a new preinstall script. It still carried valid provenance, so provenance alone did not flag it.

Press "Replay this night: keyv" on the page. Vigil builds the snapshot before the bad release and the snapshot after it from Sexton's recorded registry history. It runs them through the same diff, gate and Brief checks as a real night. The diff finds three changes. The gate sends two to the Judge: an install script appeared, and keyv went from Alive to Possessed. Both rest on the `newInstallScript` signal, recorded at 09:35 UTC.

The replay makes no network call and no model call. A second action, "Run it with the Judge", wakes the Judge once on the same evidence. It says so before it runs. The Writer checks the Judge's Brief with the same checks as a real one.

## Try it

1. Install and trust. Run `kirocrew app install <path to this folder>`, then press Enable on the app in the dashboard and trust this one app. The page opens in Demo mode.
2. Replay a night. Open Replays and press "Replay this night: keyv".
3. Try to fool it. Press "Send a false Brief to the checks". The Writer refuses it and names every check it failed. Nothing is stored.

## What it watches

- The GitHub repositories you list, up to 20.
- The Workspace target: the npm packages behind your MCP servers and installed Crew apps. Vigil reads the launch command of each server in your user MCP file, in the MCP files of the folders you name, in the installed Crew apps and in the installed Kiro Powers.

Every hour a job checks whether tonight's round is due. It runs the published Sexton command, stores a dated snapshot and compares it with the last one. It makes no model call. The Judge wakes only when a change matters, each round in a session of its own. It gives each change a verdict of alarm, watch or ignore, with Sexton's source and time as proof. When Sexton proposes a safe version, the Brief shows it beside the change.

You can keep a change quiet until a date, with a reason. The page lists what you keep quiet and lets you end it.

## What it never does

- It never changes code in a repository and never opens a pull request.
- It never shows a model a change that does not matter.
- It never lets an agent write the evidence, snapshot or config folders.
- It never stores a Brief whose proof does not match the evidence.
- It never reads an `env` value or a header value.
- It never calls a registry or GitHub from the page.

## Limits

- The Workspace scan covers servers started through `npx` or `npm exec`. Servers started any other way (`uvx`, `pipx`, `node` with a local file, `docker`, a URL) are listed as "not an npm package" and are not scanned.
- Rounds need the Kiro Crew gateway to be running. Kiro Crew does not replay a run it missed. `kirocrew service install` keeps the gateway up. The app never runs it.
- A repository scan that takes longer than 300 seconds is shown as unavailable for that night. The other targets are still scanned.
- The axios replay holds no recorded signal for 1.14.1, so its change is shown as not judged.
- Replays need `python3` on the PATH of the Kiro Crew gateway.

## Install

```
kirocrew app install <git address of this repository>
kirocrew app install <path to this folder>
```

The app starts disabled. Kiro Crew refuses to enable it until you trust this one app from the dashboard. Until you do, none of its agents, jobs or servers is registered. Check the trust list in the dashboard if you want it to hold Vigil alone.

## Sexton

Vigil runs the published Sexton command, `npx --yes sexton@0.1.0` by default. The command is a setting, so you can point it at another install or at an absolute path. Vigil carries no copy of Sexton's engine.

## Next release

- Prepare Sexton's fix as a pull request from inside the app, after you approve it. This is not in this release.

## Kiro features this repository uses

This list holds only what was run.

- Steering files in `.kiro/steering`, always included.
- A spec in `.kiro/specs/sexton-vigil` (requirements, design and tasks). The tasks file marks what is done and records the proof on a real gateway.
- A custom review agent, `.kiro/agents/vigil-reviewer.md`, with the read tool only. It has no shell and no write tool. It reviewed the diff of tasks 1 to 11 before their commits.
- A `PreToolUse` hook, `.kiro/hooks/vigil-before-task-done.json`, meant to run `.kiro/hooks/scripts/pre-done.py` when a spec task is marked completed. The script was run by hand and passed. The IDE has not yet been seen to fire the hook.

## Licence

Apache-2.0. See `LICENSE`.
