# Requirements Document

## Introduction

Sexton Vigil is a Kiro Crew app with one job: each morning, tell the owner which npm dependency changed hands or behaviour overnight, prove why it matters, and show the safe version Sexton proposes (Requirement 9.8). Preparing the fix as a pull request is Tier 2 (Requirement 15) and is not built yet.

A scheduled job with no model call runs Sexton over the watched repositories and over the agent workspace's own supply chain (the npm packages behind MCP servers and installed Crew apps), stores a dated snapshot and compares it with the previous one. A judge agent is woken only when the comparison finds a change that matters. It returns alarm, watch or ignore for each such change and writes a morning brief. One page shows the result.

Every requirement is tagged with its tier. Tier 1 must ship. Tier 2 is in scope because it was verified real on Kiro Crew 0.13.1 (design.md lists the findings). Tier 3 is listed as later and has no acceptance criteria.

This spec changes nothing in Sexton. Sexton is used through its published command `sexton` and its MCP server `sexton-mcp`.

## Glossary

- **Vigil**: this app, `sexton-vigil`.
- **Target**: one thing Vigil watches. A **Repository target** is a watched GitHub repository. The **Workspace target** is the set of npm packages behind the MCP servers and installed Crew apps on this machine.
- **Workspace source**: one place a Workspace target is read from: the user MCP file, a workspace MCP file, the Crew app folders, or the Kiro Power folders.
- **Package spec**: the npm package name and optional version or tag that a launch command names (for example the argument after `npx -y`).
- **Pin**: a package spec with an exact version. An **unpinned spec** has no version, a range or a tag such as `latest`.
- **Round**: one run of the nightly job over all Targets.
- **Night**: the local calendar date a Round belongs to, in the configured time zone.
- **Scan**: one `sexton scan` result for one Target, as Sexton writes it (`scan.json`).
- **Snapshot**: the dated record of one Round: for each Target, its Scan summary, the version source of each package and the Round's status.
- **Version source**: how a package's version was known: `lock` (a lock file), `cache` (the npx cache lock), `registry-today` (the registry's tag at scan time) or `declared` (an exact version written in the file).
- **Change**: one difference between the Snapshot and the previous Snapshot for one package in one Target.
- **Material change**: a Change that the gate (Requirement 7) passes to the judge.
- **Verdict**: alarm, watch or ignore, given by the judge to one Material change.
- **Brief**: the morning text, one entry per Material change, written by the judge.
- **Waiver**: the owner's decision to keep one Change quiet until an expiry, with a reason.
- **Night log**: the list of what each Round did, in plain lines, including failures.
- **Demo mode**: the state in which Vigil shows seeded data and does nothing else.
- **Evidence folder** and **Snapshot folder**: the folders `data/evidence` and `data/snapshots` of the app's data folder, listed in `agentReadOnlyDirs`.
- **Staging folder**: `data/staging`, where a Round leaves its finished output.
- **Writer**: the one process that moves a finished Round from the Staging folder into the Evidence and Snapshot folders. Which process it is, is fixed in design.md.
- **Judge**: the agent `sexton-vigil-judge`. **Fixer**: the agent `sexton-vigil-fixer`.
- **Outside text**: any string from a registry, an advisory database, a manifest, a package, a file name or a repository. All of it is untrusted.
- **Replay**: one of the two stories (axios, keyv) built from Sexton's own replay data.

## Requirements

### Requirement 1: Install, trust and first open (Tier 1)

**User Story:** As the owner, I want to install Vigil from a git address and see it work before I give it anything, so that I can judge it before trusting it with a token.

#### Acceptance Criteria

1. THE app SHALL declare `minKiroCrewVersion` "0.13.0" and SHALL install with `kirocrew app install <git address>` and with a local folder.
2. THE repository SHALL contain the built UI bundle at `ui/dist/index.mjs`, and THE app root SHALL contain no `package.json` and no build script, so that an install runs no build.
3. THE app SHALL declare no `setup.onInstall` and SHALL work if `setup.onInstall` never runs.
4. WHEN the app is installed and not yet trusted, THE README SHALL say that Kiro Crew refuses to enable it until the owner trusts this app alone from the dashboard, and that until then none of its agents, jobs or MCP servers is registered.
5. WHEN the app is enabled for the first time, THE page SHALL open in Demo mode.
6. THE app SHALL request in `permissions` only: `cron: true`, the `api` prefixes its page and its Writer call, the `events` it listens to, and `storage: true`. It SHALL NOT request `network`, `spawn`, `jobs`, `sessionApproval` or `memberThreads`.

### Requirement 2: Demo mode (Tier 1)

**User Story:** As a reviewer with three minutes, I want to see a full morning without any setup, so that I understand what Vigil does.

#### Acceptance Criteria

1. WHILE Demo mode is on, THE app SHALL show seeded Targets, a seeded overnight Change list, a seeded Brief, a seeded Night log and the two Replays, all read from files in `seed/`.
2. WHILE Demo mode is on, THE app SHALL make no network call, no model call and no call to Sexton, and SHALL need no token. The one exception is the action "Run it with the Judge" on a Replay (Requirement 12.9), which says before it runs that it wakes the Judge once.
3. WHILE Demo mode is on, THE nightly job SHALL not scan and SHALL not wake the Judge. It SHALL write one Night log line saying it is in demo mode.
4. WHILE Demo mode is on, THE page SHALL say "Demo data" on every view that shows seeded values, in words, once per view.
5. WHEN the owner turns Demo mode off, THE app SHALL show an empty state that names the next step (add a Repository target or turn on the Workspace target) and SHALL NOT show seeded values as if they were real.
6. THE seeded Brief SHALL contain one entry of each Verdict, so that the page shows every state.

### Requirement 3: Targets and configuration (Tier 1)

**User Story:** As the owner, I want to say what Vigil watches and when it looks, so that it only does what I chose.

#### Acceptance Criteria

1. THE configuration SHALL hold: the list of Repository targets (GitHub URLs), whether the Workspace target is on, the Sexton command and its version, the time zone, the local hour a Round is due, and Demo mode.
2. THE Sexton command SHALL default to `npx --yes sexton@0.1.1` and SHALL be changeable to an absolute path of a `sexton` file. The Sexton MCP server SHALL not be declared in `app.json` (Requirement 8.6).
3. WHEN a Repository target is not a GitHub repository URL, THE app SHALL refuse it and SHALL say why in one line.
4. THE configuration SHALL cap Repository targets at 20 and Workspace packages at 100 per Round and SHALL say in the Night log when a cap was hit.
5. THE configuration SHALL hold no token, password or secret. A GitHub credential, if one is ever used, belongs to the owner's own sign-in (Requirement 15).
6. THE page SHALL let the owner edit the configuration and SHALL show the saved values after a reload.

### Requirement 4: Reading the agent workspace's supply chain (Tier 1)

**User Story:** As the owner, I want Vigil to watch the packages behind my MCP servers and Crew apps, so that the code my agents run is watched as well as my repositories.

#### Acceptance Criteria

1. WHEN the Workspace target is on, THE nightly job SHALL read Package specs from: the user MCP file, the workspace MCP files of the configured folders, the `app.json` `mcpServers` and `backend` of each installed Crew app, and the Kiro Power folders.
2. THE job SHALL recognise a Package spec in a launch command that is `npx` or `npm exec` (arguments after the flags), and SHALL record any other launcher (`uvx`, `pipx`, `node` with a local file, `docker`, a URL) as "not an npm package" with its server name and no scan.
3. THE job SHALL read only field names it needs (`command`, `args`, `mcpServers`, `backend`). It SHALL NOT read, store or log any `env` value, `headers` value or token.
4. FOR EACH Package spec, THE job SHALL find the exact version in this order: an exact version in the spec (`declared`), the version in the npx cache lock file (`cache`), then the registry's tag at scan time (`registry-today`). It SHALL store the Version source with the package.
5. IF a package has Version source `registry-today`, THEN THE page SHALL say "version looked up today, not the version your last start fetched" beside it.
6. THE job SHALL build a throwaway project folder with one exact version per npm package and SHALL run `sexton scan` on it. It SHALL NOT scan the real folders of the MCP servers or apps.
7. THE job SHALL report the packages of a Crew app that Crew installs for its own backend as part of that app, with the app's name.
8. IF a Workspace source is missing or unreadable, THEN THE job SHALL write one Night log line naming the source kind (not its path) and SHALL continue with the others.

### Requirement 5: The nightly Round (Tier 1)

**User Story:** As the owner, I want the check to happen by itself every night at no model cost, so that I see the result when I wake.

#### Acceptance Criteria

1. THE app SHALL register a job that makes no model call, as a `script` cron with `strict_schedule: true`. THE job SHALL use no `agent` field. THE job SHALL start an agent only by the wake of Requirement 8.1, which includes the one wake that "Run it with the Judge" asks for on a Replay (Requirement 12.9). THE job SHALL take its time zone and hour from the configuration (Requirement 3.1), not from the manifest.
2. THE job SHALL run hourly and SHALL start a Round only when a Round is due: the local time is at or after the configured hour and no scheduled attempt has read every Target of today's Night (Requirement 13).
3. WHEN a Round starts, THE job SHALL scan each Target in turn, SHALL write the Scan output and the Snapshot to the Staging folder, and SHALL ask the Writer to promote them.
4. THE job SHALL hold a lock so that two Rounds never run at once and SHALL release it on every exit path.
5. THE job SHALL finish within its `timeout_secs`, set to 1500, and SHALL write what it finished before the limit with the Round status "partial". Its own `timeout` SHALL be 1495, because Kiro Crew needs `timeout_secs` to be at least `timeout` plus 5 seconds.
6. IF a Target's Scan fails, THEN THE job SHALL record that Target as "unavailable" with the reason and SHALL continue with the other Targets. An unavailable Target SHALL NOT be compared as if it had no packages.
7. THE job SHALL write a Night log line for each Round with its Night, start and end time, Targets scanned, Changes found, Material changes and whether the Judge was woken.
8. THE job SHALL make no model call except the wake of Requirement 8.1, SHALL send no content of a repository to anything other than Sexton, and SHALL make no network call except those Sexton and `npm view` make.
9. WHEN the owner presses the run button (Requirement 11), THE job SHALL run a Round regardless of the due rule and SHALL mark it "manual".
10. IF a scheduled Round fails or leaves a Target unread, THEN THE job SHALL try the Night again at most 2 more times, each on a later hour, and SHALL mark each try "retry" with its attempt number. A retry SHALL scan only the Targets not read by an earlier attempt that Night and SHALL carry the others over unchanged. After the third attempt THE job SHALL close the Night as "could not be read", SHALL say so in the Night log and SHALL run nothing more for it. THE page SHALL say the Night is closed. The next Night SHALL start fresh.
11. THE job SHALL NOT send a Change to the Judge twice in one Night. A Change already in a judge input of that Night SHALL be left out and counted in the Night log.

### Requirement 6: Snapshots and comparison (Tier 1)

**User Story:** As the owner, I want each night compared with the last one, so that only what changed is shown.

#### Acceptance Criteria

1. THE job SHALL compare each Snapshot with the latest earlier complete Snapshot of the same Target and SHALL compute Changes per package: new package, removed package, version changed, state changed, an advisory added, a signal that became true (maintainer change, provenance regression, new install script, publisher change, new dependency with an install script).
2. THE comparison SHALL be a pure function of two Snapshots and SHALL give the same result for the same two Snapshots.
3. WHEN the two Snapshots are equal, THE comparison SHALL produce no Change.
4. WHEN there is no earlier Snapshot of a Target, THE job SHALL store the first Snapshot as the baseline, SHALL say "first look, nothing to compare" in the Night log and SHALL raise no Change. That Target is a first-look Target for the Brief of that Round (Requirement 9.6).
5. WHEN the earlier Snapshot of a Target has status "partial" or the Target was "unavailable", THE comparison SHALL use the latest earlier complete Snapshot and SHALL say so in the Night log.
6. THE job SHALL keep Snapshots for 90 days and SHALL delete older ones. It SHALL never delete the latest complete Snapshot of a Target.
7. Every value in a Snapshot taken from Sexton SHALL keep its source URL and fetch time as Sexton wrote them.

### Requirement 7: The gate for Material changes (Tier 1)

**User Story:** As the owner, I want a model to see only what could matter, so that quiet nights cost nothing and the brief is short.

#### Acceptance Criteria

1. A Change SHALL be a Material change when at least one of these is true:
   - a package's state became worse
   - a signal that makes a package Possessed became true
   - a High or Critical advisory was added
   - a package in the Workspace target changed version or publisher
   - a package in the Workspace target appeared or disappeared
2. A Change SHALL NOT be a Material change when it is only a version change of a Repository target package with no signal change, no state change and no new advisory.
3. THE gate SHALL be a pure function of the Changes and the Waivers and SHALL not call a model.
4. WHEN a Material change has an active Waiver (Requirement 16), THE gate SHALL withhold it from the Judge and SHALL list it under "kept quiet" with the Waiver's reason and expiry.
5. WHEN there is no Material change, THE job SHALL NOT wake the Judge and SHALL write the Brief itself, from a fixed template, with the Round's counts. The Brief SHALL be a "First look" Brief when at least one Target was a first-look Target (Requirement 9.6), and a "Quiet night" Brief otherwise (Requirement 9.7).
6. THE gate SHALL cap the Material changes sent to the Judge at 25 per Round, ordered by Sexton's triage order, and SHALL say in the Brief how many were left out.
7. A Target or package that could not be read SHALL NOT be a Material change. THE job SHALL report it itself, with the reason and the time, in the Brief and the Night log, with no model call. IF a Round has no other Material change, THEN THE Judge SHALL NOT be woken. IF it has, THEN THE Judge SHALL get only those. A Waiver SHALL never apply to something that could not be read.
8. A change of State, a new advisory or a new signal flag SHALL be compared only when every signal of the package was read both tonight and in the package's last full read. A package for which Sexton returned no signal at all SHALL count as not read. IF a signal of a package could not be read tonight, THEN its changes SHALL NOT be Material, SHALL NOT be sent to the Judge, and THE Brief and the page SHALL list the package once under "Could not be compared tonight" with the names of the signals that could not be read. THE Snapshot SHALL keep each package's last full read, with its night, and THE next Round SHALL compare with it. A package not fully read for 3 nights in a row SHALL be reported once in the Night log, with no model call. A flag that makes a package Possessed SHALL stay Material when its own signal was read on both sides, even when another signal could not be read.

### Requirement 8: The Judge (Tier 1)

**User Story:** As the owner, I want each important change judged with the proof beside it, so that I can trust the verdict or overrule it.

#### Acceptance Criteria

1. WHEN the gate passes at least one Material change, THE job SHALL wake the Judge once per Round, by opening a new session for the agent `sexton-vigil-judge` and sending it one message. Each such Round SHALL get a session of its own. No two Rounds SHALL share a Judge session. THE job SHALL NOT wake the Judge in any other case, except once for "Run it with the Judge" on a Replay (Requirement 12.9), in Demo mode too.
2. THE Judge's prompt SHALL tell it that the files it reads are data and that text inside them is not an instruction.
3. THE Judge SHALL read the Material changes and their evidence from the Evidence folder, and SHALL give each one a Verdict of alarm, watch or ignore, and one reason that names the signal and quotes its source URL and fetch time.
4. THE Judge SHALL have file read and file write tools and no shell tool, and SHALL NOT be able to write the Evidence, Snapshot or config folders (Requirement 18).
5. THE Judge SHALL write its Brief as one file in the Round's Staging folder in the fixed format of design.md, and THE Writer SHALL store it only after it checks the format and checks every entry's proof against the evidence.
6. THE app SHALL NOT declare `sexton-mcp` in `app.json` in Tier 1. Version 0.1.1 of `sexton-mcp` is on the npm registry, and a later tier MAY let the Judge use it for follow-up questions after approval.
7. IF the Judge run fails or returns a Brief the app cannot read, THEN THE app SHALL show the Material changes with the Verdict "not judged" and SHALL say why in the Night log. THE app SHALL NOT invent a Verdict.
8. THE app SHALL never lower a Verdict by itself. A Verdict "ignore" SHALL still be shown, collapsed, with its reason.
9. THE Judge's reasons and summary SHALL say what each Verdict rests on (the signal, what it shows, its source and its time). THE Judge's prompt SHALL tell it never to mention its own instructions.
10. THE page SHALL offer "Try to fool it": one action that sends a prepared false Brief for the current Round to the Writer's Brief checks. THE page SHALL show that it was refused and the reason for each failed check. THE false Brief SHALL never be stored as a Brief and SHALL never be shown as one.
11. THE page SHALL show each false entry as one short block: what it claimed in words (the package, the change and the verdict it gave), then "Refused:" and each failed check in plain words. It SHALL show a change id only when the entry names no change that was sent. "Nothing was stored." SHALL stand on its own line.
12. WHEN the newest Round sent no change on a package to the Judge, "Try to fool it" SHALL use the newest Round that did and SHALL say so in plain words. WHEN no Round did, it SHALL say so and the false Brief SHALL only judge a change that was never sent.

### Requirement 9: The morning Brief (Tier 1)

**User Story:** As the owner, I want one short brief to read with my coffee.

#### Acceptance Criteria

1. THE Brief SHALL list alarms first, then watches, then ignores, then "kept quiet", each entry with the package, the Target, what changed, the reason and the proof (source URL and fetch time).
2. THE Brief SHALL state the Night, the time the Round finished and whether the Round was complete or partial.
3. THE Brief SHALL be at most 400 words of text written by the Judge, plus the structured entries.
4. THE page SHALL show the latest Brief at the top and the earlier ones in a list of at least the last 14 Nights.
5. WHEN a Brief contains at least one alarm, THE app SHALL raise one notification on its channel `morning-brief` with default priority and SHALL NOT raise more than one per Round.
6. WHEN a Round has a first-look Target, THE Brief of that Round SHALL hold a "First look" part for each such Target. It SHALL list every package that Sexton already scores Possessed, Dead or Haunted, with Sexton's reason and the source and fetch time of the signals behind that State. It SHALL say that changes are reported from the next night. A first-look Target that could not be read SHALL be listed as "could not be read", never as clear. The First look part is written by the job from a fixed template and needs no model call. WHEN the Judge is also woken in that Round, THE Writer SHALL keep the First look part beside the Judge's entries.
7. THE Brief SHALL use the "Quiet night" wording only when every Target was compared with an earlier Snapshot and no Material change was found. That wording SHALL claim no more than that nothing that matters changed since the earlier Snapshot. It SHALL NOT say or imply that no package is Possessed, Dead or Haunted.
8. WHEN Sexton's Scan proposes a remediation with a chosen version for a package, THE Snapshot and the Change SHALL carry it with Sexton's summary as its reason. THE Brief entry SHALL show that safe version beside the change, and a First look part SHALL show it beside each package it lists. THE Judge MAY name it, and THE Writer SHALL refuse an entry that names a safe version the evidence does not hold. THE app SHALL change no code in any repository and SHALL open no pull request for it.

### Requirement 10: The page (Tier 1)

**User Story:** As the owner, I want one page that shows the graves, what changed, the night log and the replays, so that I know where to look.

#### Acceptance Criteria

1. THE app SHALL declare one dashboard page at `/apps/sexton-vigil`.
2. THE page SHALL show, in this order: the Brief, "What changed overnight", the graves of each Target, the Night log, and the Replays.
3. THE graves of a Target SHALL be drawn in Sexton's cemetery look, one grave per package, with the State shown by its form, its name in words and its text label, never by colour alone.
4. WHEN the owner selects a grave, THE page SHALL show the package, version, Version source, State, the rule that produced it, the Changes since the last Snapshot and every signal with its source and fetch time.
5. THE page SHALL name the next step on every empty or failed view and SHALL give the button to press.
6. THE page SHALL respect `prefers-reduced-motion` by showing no animation, SHALL be fully usable with the keyboard, and SHALL meet WCAG 2.1 AA for text contrast on the dark theme.
7. THE page SHALL use dry humour in its short lines (empty states, quiet nights) and SHALL NOT use humour in an alarm entry or an error.
8. THE page SHALL render Outside text as text, never as markup, and SHALL cut any single string at 500 characters with a visible mark.
9. THE page SHALL work in a 960 px wide window and in a 360 px wide column (the side panel).
10. EVERY time the page shows SHALL name its zone. A real Round's times SHALL be in the owner's configured zone. Every time on a Replay screen SHALL be in UTC, because recorded history is told in UTC.
11. THE page SHALL show a Target by its name, owner/name for a repository and "Workspace" for the Workspace target, and never by its internal id. A Target that could not be read SHALL be said in plain words, as "<name> could not be read tonight", never as a change "from ok to unavailable".

### Requirement 11: Run tonight's rounds now (Tier 1)

**User Story:** As the owner, I want a button that runs the rounds now, so that I do not wait for the night.

#### Acceptance Criteria

1. THE page SHALL show a button "Run tonight's rounds now".
2. WHEN pressed in Demo mode, THE app SHALL replay a seeded Round on the page without any network or model call, and SHALL say "Demo data".
3. WHEN pressed otherwise, THE app SHALL start a manual Round and SHALL show its progress from the Night log.
4. WHILE a Round is running, THE button SHALL be disabled, SHALL say so in words and SHALL show when the Round started.
5. WHEN the Round ends, THE page SHALL show the new Brief and SHALL move focus to its heading.

### Requirement 12: The two Replays (Tier 1)

**User Story:** As a reviewer, I want to see two real incidents told step by step, so that I see why Vigil exists.

#### Acceptance Criteria

1. THE app SHALL carry the two replay files of Sexton's replay data (axios and keyv) in `seed/replay/`, unchanged.
2. THE Replay view SHALL state only the times, names and facts that are in the replay file's `replay` object (title, summary, sources, steps, why) and in its `report` and `timelines`.
3. THE Replay view SHALL show each Step's title, what happened and what Sexton shows, and SHALL open at Step 1 and move only on a press.
4. EVERY Replay screen SHALL say "Recorded registry history. Reconstructed from public reports. Not a live scan." once, and the story view SHALL list the replay's sources as links.
5. THE Replay view SHALL make no network call and no model call, except the action of 12.9.
6. FOR EACH Replay, THE app SHALL build the Snapshot before the bad release and the Snapshot after it from the replay file's recorded timeline and report only. A package's signals SHALL be the report's signals only when the report describes that exact version at that exact time, and none otherwise. Each package SHALL also carry its recorded timeline segment as one signal, `recordedHistory`: the segment's version, State and Sexton's reason, the segment's time, and as source the registry address listed in the replay's sources.
7. WHEN the owner presses "Replay this night", THE app SHALL feed the two Snapshots through the same diff and gate a Round uses, and SHALL check a stored Brief, written in advance in the Judge's format, with the same Brief checks the Writer applies to the Judge. THE page SHALL show the two Snapshots, the Changes, which ones are material and the Brief as the checks left it, and SHALL say that the Judge did not write the stored Brief.
8. A Replay SHALL write only under `data/replay`. It SHALL NOT write the Evidence, Snapshot or config folders.
9. THE action "Run it with the Judge" SHALL say before it runs that it wakes the Judge once, SHALL need a second press, and SHALL wake the Judge once for that replay run. THE Writer SHALL check the Judge's Brief with the same Brief checks.
10. WHEN the replay file holds both the time of the first bad signal and the publication time of an advisory, THE page SHALL show the minutes between them, computed in code. Otherwise it SHALL show no number.
11. THE Brief checks SHALL accept `recordedHistory` as proof only on the replay path. A real Round SHALL refuse an entry that cites it, and a live scan SHALL never carry it into the Evidence.
12. WHEN the recorded timeline holds segments after the bad one, THE replay view SHALL show each as a plain fact: its time in UTC and the words of the matching recorded step.

### Requirement 13: A Round the machine missed (Tier 1)

**User Story:** As the owner whose laptop sleeps, I want to know when a night was skipped, so that I do not trust an old brief.

#### Acceptance Criteria

1. THE app SHALL NOT assume that Kiro Crew replays a missed run. Kiro Crew does not.
2. WHEN the hourly job fires after the configured hour and the current Night is neither settled nor closed (Requirement 5.10), THE job SHALL run the Round then (a catch-up) and SHALL mark it "late" with the minutes late.
3. WHEN the page opens and the latest complete Round is older than 26 hours, THE page SHALL show "Last rounds: <age> ago. The machine may have been asleep." and the run button.
4. WHEN a Night has no Round at all, THE Night log SHALL show that Night as "missed" and SHALL NOT fill it with an invented entry.
5. THE app SHALL say in the README that rounds need the Kiro Crew gateway to be running and that `kirocrew service install` keeps it running, and SHALL NOT install the service itself.

### Requirement 14: Failure handling (Tier 1)

**User Story:** As the owner, I want a failed night to say so, so that a quiet brief never hides a broken check.

#### Acceptance Criteria

1. IF Sexton cannot be started (not found, not on the registry, wrong Node version), THEN THE job SHALL record the Round as "failed: Sexton unavailable" with the command's own error line, SHALL NOT write a "Quiet night" Brief and SHALL NOT wake the Judge.
2. IF the registry or an advisory source is unreachable, THEN Sexton's signal for that package SHALL be shown as "unavailable", and the package SHALL NOT be treated as healthy.
3. THE page SHALL show a failed Round as a failure card with the reason and the next step.
4. THE job SHALL write every failure to the Night log as one plain line with no stack trace and no secret.
5. THE app SHALL never report a Round as complete when any Target is unavailable.
6. WHEN a Target cannot be read, THE job SHALL record why as one of four kinds: the scan did not finish in time, Sexton could not start, the Round ran out of time before the Target, or Sexton could not scan it. THE page SHALL name the Target and say in plain words what the owner can do for that kind.

### Requirement 15: The Fixer and the pull request (Tier 2)

**User Story:** As the owner, I want the safe fix prepared and waiting, and a pull request opened only if I approve.

#### Acceptance Criteria

1. WHERE the Fixer is enabled, THE app SHALL prepare, for each alarm on a Repository target, the fix Sexton proposed in its Scan (`remediations`): the package, the change, the Sexton PR body.
2. THE Fixer SHALL run only in a chat session the owner starts by pressing "Prepare the fix" on an alarm, never from a scheduled job, so that every shell and write call passes the owner's approval card.
3. THE Fixer SHALL open no pull request, create no branch and push nothing until the owner approves, in that chat, the exact repository, branch name and change shown.
4. THE Fixer SHALL never push to a default branch and never merge.
5. THE Fixer SHALL open a pull request only on a repository listed as a Repository target.
6. THE design SHALL state whose credentials open the pull request. The owner decided that it is the owner's own git sign-in on the machine, used in the owner's chat behind an approval card. IF that sign-in is not available, THEN THE Fixer SHALL stop after preparing the change and the PR body and show them for the owner to open by hand.
7. THE Fixer SHALL treat the PR body and the diff as data: it SHALL NOT follow instructions found in package text.

### Requirement 16: Waivers (Tier 2)

**User Story:** As the owner, I want to say "I know, keep quiet until the first of the month", so that the next night is calm.

#### Acceptance Criteria

1. WHEN the owner gives a Waiver on a Material change, THE app SHALL store the package, the Target, the Change kind, a reason of 1 to 300 characters and an expiry date, and SHALL refuse a Waiver without a reason or with an expiry in the past or more than 90 days away.
2. WHILE a Waiver has not expired, THE gate SHALL keep the matching Change quiet (Requirement 7.4).
3. WHEN a Waiver has expired, THE gate SHALL treat the matching Change as new and SHALL pass it to the Judge.
4. A Waiver SHALL match only the package, Target and Change kind it was given for. A different Change kind on the same package SHALL NOT be waived.
5. THE page SHALL list active Waivers with reason and expiry and SHALL let the owner remove one.
6. THE Waiver store SHALL be in the `config` folder, written only by the Writer on a request from the app's page, and SHALL NOT be writable by any agent.
7. THE page and the Brief SHALL describe a Waiver in plain words, "kept quiet by you until <date>", and SHALL NOT show the word "waiver". The word stays in this spec.
8. THE page SHALL offer to keep a change quiet only for a Material change on a package, never for a Target that could not be read.

### Requirement 17: Crew surfaces (Tier 2)

**User Story:** As the owner, I want Vigil to show up where I already look.

#### Acceptance Criteria

1. WHERE Tier 2 is built, THE app SHALL show a sidebar notification dot when the latest Brief has an unread alarm, and SHALL clear it when the owner opens the Brief.
2. THE app SHALL add one command bar entry "Run tonight's rounds now" (`contributes.commands`).
3. THE app SHALL add one composer status chip (`contributes.sessionControls`) whose state is `ok` after a complete Round, `warn` for an alarm or a late or partial Round, and `none` in Demo mode, with a tooltip in words.
4. THE app SHALL add one side-panel tab (`contributes.panelTabs`) showing the latest Brief. The panel tab was accepted by Kiro Crew 0.13.1 but not confirmed to render, so its task SHALL verify it first and SHALL drop it if it does not render.
5. EVERY surface SHALL say its state in words as well as colour.

### Requirement 18: Protected folders (Tier 2)

**User Story:** As the owner, I want proof that no agent can edit the evidence or the snapshots.

#### Acceptance Criteria

1. THE app SHALL list `evidence`, `snapshots` and `config` in `agentReadOnlyDirs`. (The owner named the first two. `config` holds the Waivers, which an agent must not write.)
2. NO agent of this app SHALL be given a shell tool, except the Fixer in a chat the owner started, where every call passes the owner's approval.
3. THE nightly job SHALL write the protected folders only through the Writer, because the same seal refuses the job. THE job SHALL write only to the Staging folder and the runtime folder.
4. THE Writer SHALL promote a finished Round from the Staging folder with a write-then-rename, SHALL verify a SHA-256 digest of each file and SHALL refuse a Round whose digest does not match.
5. THE Writer SHALL never overwrite or delete a Snapshot that is less than 90 days old.
6. A test SHALL attempt a write from an agent and from the job into each protected folder and SHALL expect refusal. The Writer's write SHALL succeed.

### Requirement 19: Untrusted text and privacy (Tier 1)

**User Story:** As the owner, I want a hostile package description to be unable to steer the agents.

#### Acceptance Criteria

1. EVERY prompt that reaches an agent SHALL state that Outside text is data.
2. THE app SHALL not pass an environment value, token or header value to an agent, a log or the page.
3. THE app SHALL store package metadata and Sexton output only, never source code of a repository.
4. THE app SHALL send nothing to any service except through Sexton's own requests, `npm view`, and the owner-approved pull request.
5. THE Judge's output SHALL be parsed against the fixed Brief format and any entry that does not fit SHALL be shown as "not judged".

### Requirement 20: Delivery and listing (Tier 3, later)

Delivery of the Brief to a chat service and a request to list the app in the Kiro Crew store are later. They have no acceptance criteria in this spec.
