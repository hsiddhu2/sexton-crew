# Sexton Vigil

Each morning, tell me which npm dependency changed hands or behaviour overnight, prove why it matters, and show the safe version to move to.

## Replay the keyv attack

On 4 August 2026 at 09:35 UTC, keyv 6.0.0 was published with a new preinstall script. Source: the npm registry entry for keyv and the Snyk report. It still carried valid provenance from GitHub Actions, so provenance alone did not flag it. Source: the Snyk report.

Press "Replay this night: keyv" on the page. Vigil builds the snapshot before the bad release and the snapshot after it from Sexton's recorded registry history. It runs them through the same diff, gate and Brief checks as a real night. The diff finds three changes. The gate sends two to the Judge: an install script appeared, and keyv went from Alive to Possessed. Both rest on the `newInstallScript` signal, recorded at 09:35 UTC. Its source is the Snyk report.

The replay file lists these sources:

- Snyk: inside the keyv npm compromise, https://snyk.io/blog/inside-keyv-npm-compromise-preinstall-malware-trusted-provenance-ide-hooks/
- OSV: MAL-2026-11524, https://osv.dev/vulnerability/MAL-2026-11524
- cacheable issue 1692, https://github.com/jaredwray/cacheable/issues/1692
- npm registry: keyv, https://registry.npmjs.org/keyv

## Replay the axios attack

On 31 March 2026, axios 1.14.1 was published with no provenance. The release before it, 1.14.0, had provenance. Source: npm docs on trusted publishers, the source of the replay's provenance signals.

Press "Replay this night: axios". The before snapshot is axios 1.14.0, Alive, at 23:21 UTC on 30 March. The after snapshot is 1.14.1, Possessed, at 00:21 UTC on 31 March, for "provenance regression: 1.14.1 has no provenance, 1.14.0 had it". Both come from Sexton's recorded timeline of the package. The diff finds the change from Alive to Possessed and the version change. The gate sends the change of state to the Judge. The stored Brief gives one alarm and cites that recorded reason and time.

The screen then shows what the history recorded next. The recorded timeline shows 1.14.0, Alive, again from 03:29 UTC on 31 March. Source: the npm registry entry for axios, read at that time.

The replay file lists these sources:

- Trend Micro: axios npm package compromised, https://www.trendmicro.com/en_us/research/26/c/axios-npm-package-compromised.html
- CSA Singapore advisory AD-2026-002, https://www.csa.gov.sg/alerts-and-advisories/advisories/ad-2026-002/
- npm docs: trusted publishers, https://docs.npmjs.com/trusted-publishers
- npm registry: axios, https://registry.npmjs.org/axios

## How a replay runs

A replay makes no network call and no model call. Every time on a replay screen is in UTC. A second action, "Run it with the Judge", wakes the Judge once on the same evidence. It says so before it runs. The Writer checks the Judge's Brief with the same checks as a real one. Only a replay may cite the recorded timeline as proof. A real round refuses it.

## Try it

1. Install and trust. Run `kirocrew app install https://github.com/hsiddhu2/sexton-crew`, then press Enable on the app in the dashboard and trust this one app. The page opens in Demo mode.
2. Replay a night. Open Replays and press "Replay this night: keyv".
3. Try to fool it. Press "Send a false Brief to the checks". The page shows what each false entry claimed and why the Writer refused it. Nothing is stored.

## What it watches

- The GitHub repositories you list, up to 20.
- The Workspace target: the npm packages behind your MCP servers and installed Crew apps. Vigil reads the launch command of each server in your user MCP file, in the MCP files of the folders you name, in the installed Crew apps and in the installed Kiro Powers.

Every hour a job checks whether tonight's round is due. It runs the published Sexton command, stores a dated snapshot and compares it with the last one. It makes no model call. The Judge wakes only when a change matters, or when you press "Run it with the Judge" on a replay. Each round gets a session of its own. It gives each change a verdict of alarm, watch or ignore, with Sexton's source and time as proof. When Sexton proposes a safe version, the Brief shows it beside the change. A change is never sent to the Judge twice in one night.

A package is compared only when every one of its signals was read, tonight and in its last full read. Otherwise the Brief lists it under "Could not be compared tonight", with the signals that could not be read, and no model is asked about it. One exception: a sign that a package is Possessed is still judged when the one signal behind it was read.

When a target cannot be read, the Brief and the Night log say so, with the reason, the time and what you can do. No model is asked about it. A night that could not be read is tried again on a later hour, at most three times in all. Then it is closed, and the next night starts fresh. The run button works at any time.

The page shows each time of a real round in the zone you set, and names the zone.

You can keep a change on a package quiet until a date, with a reason. The page lists what you keep quiet and lets you end it.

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
- A scan that takes longer than 300 seconds is shown as unavailable for that round. The other targets are still scanned.
- Sexton 0.1.1 gives each registry, advisory and GitHub request a time limit: 15 seconds to answer, and 10 seconds at most without data. It tries a failed read again, up to three times. A scan still has 300 seconds in all. Sexton reads no GitHub token.
- A scan can lose single signals on a poor connection. Vigil then waits for a full read of that package before it judges it.
- Replays need `python3` on the PATH of the Kiro Crew gateway.

## Install

```
kirocrew app install https://github.com/hsiddhu2/sexton-crew
kirocrew app install <path to this folder>
```

The app starts disabled. Kiro Crew refuses to enable it until you trust this one app from the dashboard. Until you do, none of its agents, jobs or servers is registered. Check the trust list in the dashboard if you want it to hold Vigil alone.

## Run the tests

The tests make no network call. Run them from the root of this repository.

The Python tests, for the nightly job and the replays. They need Python 3.12 and nothing else.

```
python3 -m unittest discover -s test -t . -p 'test_*.py'
```

The backend tests, for the one Node file in `backend/`.

```
node --test test/backend/*.test.mjs
```

The page tests and the page build. Install the page's dependencies once.

```
cd ui-src
npm install
npm test
npm run build
```

On 3 Dec 2026 they gave these counts. The tasks file records this run under its proof.

- Python tests: 172 run, all passed.
- Backend tests: 78 run, all passed.
- Page tests: 51 in 5 files, all passed.
- Page build: one file, `ui/dist/index.mjs`, 100.00 kB. The build gives the same file that is committed.

## Sexton

Sexton is the main project: https://github.com/hsiddhu2/sexton. Vigil is the scheduled re-scan agent of Sexton release 0.1.

Vigil runs the published Sexton command, `npx --yes sexton@0.1.1` by default. The command is a setting, so you can point it at another install or at an absolute path. An update of Vigil keeps a command you already saved. Change it in Settings to move to 0.1.1. Vigil carries no copy of Sexton's engine.

## Next release

- Prepare Sexton's fix as a pull request from inside the app, after you approve it. This is not in this release.

## Kiro features this repository uses

This list holds only what was run.

- Steering files in `.kiro/steering`, always included.
- A spec in `.kiro/specs/sexton-vigil` (requirements, design and tasks). The tasks file marks what is done and records the proof on a real gateway.
- A custom review agent, `.kiro/agents/vigil-reviewer.md`, with the read tool only. It has no shell and no write tool. It reviewed the diff of every ticked task up to task 31, and its review of the tasks after task 11 is in `.kiro/specs/sexton-vigil/review-record.md`.
- A `PreToolUse` hook, `.kiro/hooks/vigil-before-task-done.json`, meant to run `.kiro/hooks/scripts/pre-done.py` when a spec task is marked completed. The script was run by hand and passed. The IDE has not yet been seen to fire the hook.

## Licence

Apache-2.0. See `LICENSE`.
