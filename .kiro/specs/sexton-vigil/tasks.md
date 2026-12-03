# Implementation Plan

Every task names the requirements it implements and its tier. Property tests carry the property number from design.md. A task marked done has a local commit. A task is done when its tests pass and its acceptance step, where it has one, is recorded.

- [x] 1. App skeleton and manifest (Tier 1)
  - Create `app.json` (`name sexton-vigil`, `minKiroCrewVersion 0.13.0`, `permissions {cron, storage, api [/apps/sexton-vigil/api, /api/crons], events}`, `crons [sexton-vigil-rounds]`, `agents`, `skills`, `ui`, `backend`, `agentReadOnlyDirs`, `notifications.channels [morning-brief]`), `LICENSE`, `README` install and trust text, the `ui-src/` project with exact-pinned dependencies and `--legacy-peer-deps` noted.
  - The manifest names each part in the task that adds it, so that every commit installs. `crons` arrive with task 5, `backend` with task 2, `agents` and `skills` with task 6, `events` with task 11, which adds the first listener, and `ui` and `contributes` with the page tasks.
  - Add a test that parses `app.json` and fails on: any `setup.onInstall`, any `package.json` at the app root or in `backend/`, a `mcpServers` key, an `agent` field on the Round job, a `network`, `spawn`, `jobs` or `sessionApproval` permission.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 5.1, 8.6_

- [x] 2. Writer (Tier 1, and the base of Tier 2)
  - Write `backend/server.mjs`: health route, data folder from `KIROCREW_HOME` and `KIROCREW_APP_NAME`, promote loop, manifest and digest check, write-then-rename, `.promoted` markers, rejected folder, retention.
  - Settle how the Writer authenticates the gateway: check the proxy header on a real gateway (the probe saw none). Until settled, bind to `127.0.0.1` and refuse a foreign `Origin`.
  - Property tests P4(c), P4(d) (fault-injecting `fs`), 1000 runs. The gateway check of how the Writer authenticates is recorded in the proof below, and until then the Writer binds to `127.0.0.1` and checks `Host` and `Origin`.
  - _Requirements: 18.3, 18.4, 18.5, 6.6_

- [x] 3. Pure core: snapshot, diff, gate, due, waiver (Tier 1)
  - `snapshot.py`, `diff.py`, `gate.py`, `due.py`, `waiver.py`, `brief_template.py` as pure functions with recorded fixtures.
  - Property tests P1, P2, P3, P7, P9, P15.
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 5.2, 13.2, 16.1 to 16.4_

- [x] 4. Workspace discovery and version resolution (Tier 1)
  - `spec_parse.py` (npx and npm exec forms), `discover.py` (only `command`, `args`, `mcpServers`, `backend`), `versions.py` (declared, lock, npx cache lock, `npm view`), the throwaway folder builder.
  - Fixtures: MCP files with fake secrets in `env` and `headers`. Npx cache lock samples. Crew app folders.
  - Property tests P10 (1000 runs), P11.
  - _Requirements: 4.1 to 4.8, 19.2_

- [x] 5. Round script (Tier 1)
  - `nightly.py` and `sexton_run.py`, `stage.py`, lock handling, failure records, Night log lines, caps, `timeout_secs`.
  - Property tests P5, P8. A fake `sexton` command in fixtures. A test with Sexton missing (R14.1).
  - _Requirements: 5.1 to 5.9, 14.1 to 14.5, 3.4, 4.6, 4.8_

- [x] 6. Wake the Judge (Tier 1)
  - `wake.py` opens the session and sends one message only when the gate passed something. The Judge agent file and skill. Prompt states that Outside text is data.
  - Acceptance on a real gateway: the session starts, the Judge reads the fixture evidence and writes a Brief to Staging. Recorded in the proof below.
  - _Requirements: 8.1 to 8.8, 19.1_

- [x] 7. Brief intake and checks (Tier 1)
  - Writer: Brief schema validation, `changeId` and proof checks, 30-minute timeout, "not judged" entries.
  - Property test P12 (1000 runs).
  - _Requirements: 8.5, 8.7, 8.8, 9.1 to 9.3, 19.5_

- [x] 8. Seed data and Demo mode (Tier 1)
  - `seed/` with seeded Targets, Changes, Brief (one of each Verdict), Night log, and the two replay files copied unchanged from Sexton's replay data.
  - Demo mode in the Round script and the Writer. Property test P6 for both. The page part of Demo mode, and the P6 check of the built bundle, belong to tasks 9 and 10, which build the page.
  - _Requirements: 2.1 to 2.6, 12.1_

- [x] 8a. First look Brief (Tier 1)
  - `brief_template.py` writes a First look Brief when a Target had no earlier Snapshot, and the Quiet night Brief only when every Target was compared. `rounds.py` passes the first-look Targets. The Writer keeps `kind` and `firstLook`, checks their shape, and copies `firstLook` from `judge-input.json` into a judged Brief. The seeded Demo Brief carries `kind`.
  - Property test P16.
  - _Requirements: 6.4, 7.5, 9.6, 9.7_

- [x] 9. The page, part one: layout, Brief, changes, Night log, config (Tier 1)
  - `ui-src/` with palette variables, sections in the order of R10.2, the grave component with form, label and icon, drawer for a package, empty and failure cards with their next-step buttons, config form, reduced-motion handling, 360 px and 960 px layouts, text rendering of Outside text.
  - Tests: Testing Library, axe-core, fast-check P14. Build with Vite to `ui/dist/index.mjs` and commit it. A test fails if the committed bundle is older than `ui-src/`.
  - _Requirements: 3.6, 9.1 to 9.4, 10.1 to 10.9, 14.3_

- [x] 10. The page, part two: run button, missed Rounds, Replays (Tier 1)
  - Run button with its states (R11), stale-age banner and "missed" Nights (R13.3, R13.4), Replay view built from the replay files (R12), property test P13.
  - The Writer starts the job through the gateway with its app token (design F23). The page calls only the Writer.
  - Acceptance on a real gateway: the button starts a manual Round and the Brief appears.
  - _Requirements: 11.1 to 11.5, 12.2 to 12.5, 13.1 to 13.5_

- [x] 11. Notification (Tier 1)
  - One notification on `morning-brief` per Round with an alarm, pushed by the Writer with its app token, with a marker so that no Round gets two (design F23).
  - _Requirements: 9.5_

- [ ] 12. Platform checks to run before Tier 2 (Tier 1 gate)
  - On a real gateway record: a sleep of the machine across an hour and whether the hourly job fires after the wake. The proxy header seen by the Writer. The `permissions.api` prefixes the page may call. Whether the page can find and trigger the job by name through `/api/crons`. Whether a session opened by the script runs file tools without a prompt.
  - Change the design where a result differs, before building Tier 2.
  - _Requirements: 13.2, 10.1, 11.3, 8.1_

- [x] 13. Waivers (Tier 2)
  - Writer routes with the bounds of R16.1, page list and removal, gate uses active Waivers, expiry test with a fake clock.
  - Built: the page's "Keep a change quiet" box (a control on each material change, a reason of 1 to 300 characters, an end date at most 90 days away, the list kept quiet by you with "Stop keeping it quiet"). Tests: P15 in the Writer, the routes, the list leaving at its end date on a fake clock, a Round that keeps a change quiet and then wakes the Judge for it once the quiet ends, Demo mode refusing both routes.
  - _Requirements: 16.1 to 16.6, 7.4_

- [ ] 14. Fixer (Tier 2)
  - Agent file and skill, the "Prepare the fix" button and command, the approval flow, the diff and PR body display. Use the owner's own git sign-in behind the approval card. Stop at the diff and the PR body when it is missing.
  - _Requirements: 15.1 to 15.7_

- [ ] 15. Crew surfaces (Tier 2)
  - Sidebar dot, command bar entry, composer chip with its `session-status` route, side-panel tab (verify it renders first. Drop it if not).
  - _Requirements: 17.1 to 17.5_

- [ ] 16. Protected folder acceptance (Tier 2)
  - On a real gateway: an agent write and a script write into each protected folder are refused. The Writer's promotion succeeds. Record the steps.
  - _Requirements: 18.1 to 18.6_

- [x] 17. Release checks (Tier 1)
  - Clean-install test from a git address on a machine with no previous data: install, trust, enable, Demo mode opens, no network call (observed with a network monitor), turn Demo mode off, add one repository, press the button.
  - README states the gateway must be running and names `kirocrew service install` without running it.
  - _Requirements: 1.1 to 1.6, 2.2, 13.5_

- [ ] 18. Later (Tier 3), not planned in this spec
  - Delivery of the Brief to a chat service. A request to list the app in the Kiro Crew store.
  - _Requirements: 20_

- [x] 19. Plain words (Tier 1)
  - The Judge's prompt and skill ask for reasons that name the evidence and never the instructions. The page and the template Brief say "kept quiet by you until <date>" and never "waiver". The one-line promise in the README, the steering, the requirements and the manifest says only what the app does today.
  - Tests: the Judge prompt test, the page test for the kept-quiet words, the template Brief test.
  - _Requirements: 8.9, 16.7_

- [x] 20. A fresh Judge session every Round (Tier 1)
  - `wake.py` names the session after the Round, because the gateway reuses the session it already has for a name (design F26).
  - Tests: a fake that hands back a session by name, as the gateway does, gets one session per Round. Two Rounds with an alarm open two sessions.
  - Acceptance on a real gateway: two Rounds with an alarm open two sessions.
  - _Requirements: 8.1_

- [x] 21. Replays that run (Tier 1)
  - `replay.py` and `replay_run.py`, the Writer's replay routes and intake, the job's replay wake, the stored Briefs in `seed/replay-briefs/`, the page's "Replay this night" and "Run it with the Judge".
  - Tests: P17, P18, both replays end to end, a forged Judge Brief refused, the page test, P6 with the replay script.
  - Acceptance on a real gateway: "Run it with the Judge" wakes the Judge once and its Brief is checked.
  - _Requirements: 2.2, 12.4 to 12.10_

- [x] 22. Try to fool it (Tier 1)
  - The Writer's `fool` route, `entryProblems` shared with the intake, the page's "Try to fool it" box.
  - Tests: every failed check is named. In Demo mode and out of it, 50 runs each, the data folder and the state document are byte for byte the same after the attempt. The page shows refusals, never a Brief entry.
  - _Requirements: 8.10_

- [x] 23. The safe version (Tier 1)
  - `remedy_of` in `sexton_run.py`, `remedy` on the package and the Change, the Writer's check and stored `safeVersion`, the Judge's prompt and skill, the page.
  - Tests: a recorded remediation list from a real scan, the Change carrying it, the Brief checks accepting the evidence's version and refusing another, the page showing it.
  - Acceptance on a real gateway: one real Brief names a safe version.
  - _Requirements: 9.8_

- [x] 24. The axios replay is judged (Tier 1)
  - `replay.py` adds each Snapshot's recorded segment as the signal `recordedHistory`. `diff` lists it for a State change and a version change. `package_from_sexton` drops it from a live scan. The Writer accepts it only on the replay path. The stored axios Brief cites it. The replay view shows what the history recorded after the bad release.
  - Tests: the axios replay yields an alarm that cites the recorded reason and time, P17 for both replays, a real Round refusing `recordedHistory` and a live scan dropping it, the page test for the axios replay.
  - _Requirements: 12.6, 12.11, 12.12_

- [x] 25. Plain words on "Try to fool it" (Tier 1)
  - The `fool` route names the change each false entry claims to judge. The page shows each entry as a claim in words, then "Refused:" and the failed checks in plain words. No change id unless no package can be named.
  - Tests: the route names the package, kind and verdict of each entry. The page test reads each block word for word and finds no change id of a real change.
  - _Requirements: 8.11_

- [x] 26. One clock on every replay screen (Tier 1)
  - `formatTime` names the zone of every time. The replay view shows every time in UTC. The seeded Demo round names UTC. The Round line in the Night log says how long the Round took instead of two clock times in UTC.
  - Tests: with the zone fixed to America/Los_Angeles, every time on both replay screens ends in UTC and keyv's reads 09:35, while the Night log of a real Round reads in GMT-8. The Round line names no clock time.
  - _Requirements: 10.10_

- [x] 27. Say why a scan could not finish (Tier 1)
  - `ScanFailure` carries a kind: `timeout`, `sexton` or `scan`. The Round marks a Target skipped for time as `time-limit`. Each unavailable Target stores it as `reasonKind`. The graves panel names the Target and gives the advice for its kind.
  - Tests: a scan that times out is stored with the kind `timeout`. The page names the repository and gives the timeout advice.
  - _Requirements: 14.6_

- [x] 28. No Judge for what could not be read (Tier 1)
  - `gate` keeps unreadable Changes out of `material` and `keptQuiet`. The job reports them as `unreadable` items in the template Brief, the judge input and the Night log. The Writer checks the list and keeps it beside the Judge's entries. The page shows "Could not be read tonight" with the reason, the time and the advice.
  - Tests: P19 in 1000 runs. P7 now expects a partial Round with no wake and no all-clear line. A Round with a real change and an unreadable target sends only the real change. The Writer keeps a good list and drops a bad one with a note. The page shows the report and no Judge entry.
  - _Requirements: 7.1, 7.7_

- [x] 29. A failed night is tried 3 times at most (Tier 1)
  - `due.due` counts tonight's attempts, waits for a later hour, and closes the night after 3. A retry scans only what was unread and carries the rest. The job leaves out any Change already sent to the Judge tonight. The Writer passes `attempt`, `closed` and the unread labels to the page, which shows a closed night.
  - Tests: P9 against an oracle, three failing hours give three attempts and then none, a retry waits for a later hour, a retry that succeeds closes the night and does not rescan what was read, no Change is sent to the Judge twice in one night by a retry or a manual Round, the state document and the page show a closed night.
  - _Requirements: 5.2, 5.10, 5.11, 13.2_

- [x] 30. Plain names on the screens of a night that could not be read (Tier 1)
  - `targetLabel` on every Change and Brief entry, label-based Night log notes, one page helper for Target names, plain words for a whole Target that could not be read, no keep-quiet offer on it, and the fallback of "Try to fool it" to the newest Round with a change on a package.
  - Tests: the Night log names the repository, the judge input carries the label, the page shows no internal id and no "ok to unavailable" and offers keep-quiet only on a package, the fool route falls back and says so, and the page says so.
  - _Requirements: 8.12, 10.11, 16.8_

- [x] 31. No alarm from a signal that could not be read (Tier 1)
  - `unread_signals`, `read_view`, `carry_last_read` and `FLAG_SIGNAL` in `snapshot.py`. `diff` compares with the last full read and emits `not-comparable`. The gate lists it apart. The job writes `notComparable` and the 3-night line. The Writer checks the list. The page shows "Could not be compared tonight".
  - Tests: the three real scans, trimmed to two packages, give material changes with the raw diff and none with the rule, in every order. P20 in two forms. A real worsening on a full read is still sent. A Possessed flag on its own readable signal is sent, and is not when that signal is unread. The replays take the old path. Four unread nights on a fake clock give one line per package and no wake. The Writer keeps a good list. The page lists each package once.
  - _Requirements: 7.8_

- [x] 32. A record of the review of the later tasks
  - Write `review-record.md` in this folder. It names each diff group, the number of defects and notes the review agent gave, and the date, and says that no code was changed in the review.
  - _Requirements: none. It records a review and changes no behaviour._

## Proof on Kiro Crew 0.13.1

### First runs (28 Nov 2026)

- Installed from the local folder, trusted alone, enabled. One agent and one skill registered. The rounds job registered. The Writer started on a loopback port.
- Demo mode: every data route answered with the seed data, through the Writer and through the gateway proxy. The rounds job ran in 0.9 s and staged one Night log line. The Writer's only network socket was its loopback listener.
- Out of Demo mode, Round 1 scanned `hsiddhu2/sexton-demo` and the Workspace target. It was a baseline. The Judge was not woken and the Brief was the template "Quiet night". Round 2 found no change and woke nothing.
- Task 6 acceptance (a real Judge session) did not run, because no Round had a material change. It stays open.
- The gateway proxy check of task 2 found that the proxy serves a signed-in dashboard session and refuses a bearer header (design F21). Which header the Writer can trust from the proxy is still open for task 12.

### Runs with the Judge (28 Nov 2026, times in UTC)

- The app was installed again from the local folder with an empty data folder, trusted alone and enabled. `GET /health` reported signed requests and a proven gateway origin.
- Every Round was asked for through the run button's route, `POST /apps/sexton-vigil/api/rounds/request`, and the Writer started the job through the gateway. Rounds 1 to 4 were asked for by a script that called that route as the page does. Round 5 was asked for by pressing the button on the page.
- Round 1 (15:45) was the first night of `hsiddhu2/sexton-demo` and of the Workspace target. It wrote the First look Brief: 4 packages already Dead, each with Sexton's reason and its registry source.
- The material change was made honestly: a throwaway workspace folder in the system temporary folder held one MCP file, and its launch command named `lodash` at 4.18.1, then 4.17.21, then 4.17.20, then 4.18.1 again. The normal Round path scanned it each time.
- Round 2 (15:46): the gate passed 3 Material changes (a High advisory, Alive to Haunted, the version change). The Judge was woken once at 15:46:44 in session `sess_cf3a4f65-8c21-4670-bd44-2ba765b5e2a0`, read the evidence with its file tools, and wrote one Brief in the drop box at 15:47:04. It used 0.38 credits. The Writer matched every proof against the evidence, stored the Brief with 3 alarms and raised one note on `morning-brief`.
- Round 3 (15:48): the Judge judged a second High advisory and stored 3 alarms the same way.
- Round 4 (15:50): the Judge wrote its Brief, and a hand-made Brief was put in its place in the drop box at once. It cited a source not in the evidence and a change that was never sent. The Writer refused both entries and showed the change as not judged.
- Round 5 (15:54): the button on the page said in words that the rounds were requested. 19 seconds later the page showed the new Brief, a Quiet night, and moved focus to its heading.
- Live runs found defects, all fixed with tests. A write from the page was refused by `Origin` (F24, test "with a proxy secret the Writer answers only signed requests"). The app token could not reach `/api/crons` (F25, the manifest check). The Writer wrote `data/runtime/request.json` a second time after the job had taken it (test "a job that takes the marker while the Writer answers leaves no marker behind"). A Brief that judged nothing kept its text (test "a Brief whose every entry is refused is not shown as the Judge's word"). The page paired an older Brief with newer changes while the Judge was reading (test "says when the Judge is still reading the latest round").
- The rest of task 10 is covered by the page tests: the stale-age notice and missed nights (`logic.test.ts`), the Replay view opening at step 1 (`page.test.tsx`) and P13 (`properties.test.tsx`).

### Clean install and live checks (29 Nov 2026, times in UTC)

- Kiro Crew 0.13.1 refuses a `file://` git address ("unsupported git URL") and accepts only https and ssh. This machine runs no ssh server. So the git-address install of task 17 was not run. Instead a bare clone of this repository was made, checked out fresh, its `.git` folder removed, and that folder installed as a local folder. The earlier data folder was moved away first, so the install started with no data.
- The app started disabled and untrusted. Enable in the dashboard asked to trust this one app. After the trust the trust list held only `sexton-vigil`. The Judge agent, the skill and the hourly rounds job registered. `GET /health` said signed requests and a proven gateway origin.
- The page opened in Demo mode. Every request the page made went to the gateway on localhost. The Writer's only socket was its loopback listener.
- Demo mode, 12:45: "Replay this night: keyv" ran the replay script through the Writer. The diff found three changes and the gate passed two. The stored Brief passed the Brief checks with two alarms. "Run it with the Judge" woke the Judge once, at 12:45:50, in the session `sexton-vigil-judge-replay-keyv-1795956329443-9be052`. Its Brief passed the same checks with two alarms on `newInstallScript`.
- Real mode: one repository, `hsiddhu2/sexton-demo`, and the Workspace target with one throwaway folder in the system temporary folder whose MCP file named `lodash`.
- Round 1, 12:47 to 12:50, from the run button: a First look Brief. It listed `uuid` 9.0.1 as Dead with "Safe version to move to: 11.1.1. Sexton: Bump uuid from 9.0.1 to 11.1.1", read from the scan's remediation.
- Round 2, 12:50 to 12:53, from the run button, after the folder named `lodash@4.17.20`: 3 material changes. The Judge was woken at 12:53:06 in the session `sexton-vigil-judge-2026-11-29-2`. Its Brief was stored with 3 alarms and every proof matched.
- Round 3 started at 13:00:00 with the trigger `scheduled`. Nobody pressed a button. The repository scan hit the 300-second limit, and the Round was called "Sexton unavailable" and failed. That was wrong and is fixed (design F27). No Quiet night Brief was written and no Judge was woken.
- Round 4, 13:13 to 13:17, from the run button, after the folder named `lodash@4.17.21` again: 2 material changes. The Judge was woken at 13:17:41 in the session `sexton-vigil-judge-2026-11-29-4`, a session of its own. Its Brief was stored with 2 watches.
- "Send a false Brief to the checks" on Round 4 was refused with a reason for each failed check. Nothing was stored.
- A quiet spell was set on a real change from the page. Two defects were found and fixed with tests: the end date read a day early in a Pacific time zone (design F28), and "Stop keeping it quiet" was refused because the page sent no JSON content type.
- Not checked: whether the hourly job fires after the machine wakes from sleep. The machine was not put to sleep.
- The Judge was woken 3 times in these checks.

### Second live checks (29 Nov 2026, times in UTC)

- The app was updated in place from a fresh checkout of the newest commit, installed as a local folder. Kiro Crew 0.13.1 refuses to install an app that is already installed, so `kirocrew app update` read the same folder. Its data stayed. The installed files matched the commit, with the same page bundle hash.
- The quiet spell left on `lodash` read "Kept quiet by you until 6 December 2026" and ended at once from "Stop keeping it quiet". The quiet list on disk was empty after it. This proves the JSON content type fix on the real dashboard.
- One entry was added to the user MCP file, after approval: a server named `sexton` started with `npx -y sexton-mcp@0.1.0`. A backup was taken first. Every earlier entry stayed the same.
- Round 5, 17:24 to 17:32, from the run button: the Workspace target listed two npm packages, `lodash` 4.17.21 from the throwaway folder and `sexton-mcp` 0.1.0, Alive, started by the server `sexton` in the user MCP file. It listed 14 servers as "not an npm package", among them the nine other servers of the user MCP file. The repository scan hit the 300-second limit again. Only that target was shown as unavailable, and the Round ended as partial with the Workspace scanned. This proves design F27 on a real gateway.
- The gate sent two changes: the new package `sexton-mcp` and the unreadable repository. The Judge was woken at 17:32:24. Its Brief gave `sexton-mcp` a watch on the `provenance` signal and left the unreadable repository not judged. Every proof matched.
- "Send a false Brief to the checks" on Round 5 was refused. Each false entry was shown as a claim in words, followed by the failed checks in plain words.
- "Replay this night: axios" gave one material change, the change from Alive to Possessed. The stored Brief passed the checks with one alarm on `recordedHistory`, recorded at 00:21:58 UTC. "Run it with the Judge" woke the Judge at 17:47:05. Its own Brief also passed the checks with one alarm on `recordedHistory`, `https://registry.npmjs.org/axios` and the same time.
- Every time on both replay screens read in UTC. The times of the real Rounds read in GMT-8, the zone set in the settings.
- Round 6 started at 17:47 with the trigger `scheduled`, while the Sexton command was set to a command that does not exist. It failed with "Sexton unavailable. command not found", and the page showed "The last round failed." with the reason. The command was then set back to `npx --yes sexton@0.1.0`.
- Round 7, 17:51 to 17:56, from the run button: complete, with both targets scanned. Its Night log line read "It took 5 minutes 19 seconds" and named no clock time. Compared with the last Round that read both targets, the gate sent one change, the new package `sexton-mcp`. The Judge was woken at 17:56:19 and its Brief gave a watch with matching proof.
- Round 8 started on the hour at 18:00 with the trigger `scheduled`. Tonight had no complete scheduled Round, because Rounds 3 and 6 had failed, so the hourly job found the night still due. Both scans hit the 300-second limit. The gate sent the two unreadable targets and the Judge was woken at 18:10:20. Its entries cited no readable signal, so the Writer refused them and showed both changes as not judged. The gateway was stopped right after.
- The Judge was woken 4 times in these checks: Round 5, the axios replay, Round 7 and Round 8. Round 8 was not asked for.

### Third live checks (29 and 30 Nov 2026, times in UTC)

- The Round's own command was run by hand three times against `hsiddhu2/sexton-demo`, outside the gateway, with each request logged. It took 31.2, 36.9 and 39.9 seconds, with exit code 0 each time. Each run made 3 requests to `raw.githubusercontent.com` and none to the GitHub API. In two runs six registry and advisory connections failed together after 10.4 seconds. Starting the cached command took 1.75 seconds. Design F30 records what this proves and what it does not.
- The three results differed. Against the last complete snapshot, one would have changed `node-sass` from Dead to Alive, one `request` from Restless to Dead, and one nothing that matters. The second is material and would wake the Judge. So no Round on the real repository was run in these checks, because the Judge was not to be woken.
- The app was updated to the newest commit while the gateway ran with its jobs off, so the earlier build could not start a Round. With the new rule, night 2026-11-29 counted 3 scheduled attempts and was closed.
- For the failure check the settings held only an address with no repository behind it, the Workspace target was off, and the time zone was one where the next night had begun. The rounds job was started from the dashboard's Schedule page, with no run request. It ran attempt 1 of night 2026-11-30 as `scheduled`. The repository could not be read, with the reason "package.json was not found. The repository may not exist or may be private." The Night log said "Attempt 1 of 3." and that it would be tried again on a later hour. No judge input was written and no Judge was woken. A second start in the same hour ran no Round.
- The graves panel named the repository by owner/name with the reason and the advice. "Send a false Brief to the checks" said that the newest round sent no change on a package and used the newest round that did. It first named the wrong round as the newest. That was fixed with a test.
- The settings were then set back and checked on disk. The gateway was stopped.
- The Judge was woken 0 times in these checks.

### Fourth checks (30 Nov 2026)

- No Round ran through the gateway and the Judge was not woken. Everything here is proven by tests and by the three recorded scans of 29 Nov 2026.
- With the raw diff, three of the six ordered pairs of those scans gave a material State change: `node-sass` Alive to Dead, and `request` Restless to Dead. With task 31 no order of the three scans sends anything to the Judge (`test_comparable.py`).
- The leftover attempt of night 2026-11-30, from the third checks, was taken out of the installed app's data with the gateway stopped. Its Snapshot, Brief, changes file, promotion marker, staging folder and scan output were moved aside, out of the data folder, and so were its four Night log lines. The log lines had to go too, because the Writer keeps only the first line for each line id and the next Round reuses the round id. With the due rule, the owner's night 2026-11-30 then starts as attempt 1 of 3.
- The "Could not be compared tonight" block was shown from fixture data in a page render outside the gateway.

### Install from the git address (30 Nov 2026)

- The repository was published at https://github.com/hsiddhu2/sexton-crew. The app installed from a local folder was uninstalled first, and its data folder was moved off the machine's app folder, so the install started with no data.
- `kirocrew app install https://github.com/hsiddhu2/sexton-crew`, the README command, cloned the repository with the git sign-in on the machine at the newest commit and installed Sexton Vigil 0.1.0, disabled. Kiro Crew records the clone as the app's source and names it a local install.
- Enable in the dashboard asked to trust this one app. After the trust the app was enabled and appeared in the sidebar.
- The page opened in Demo mode with the seeded Brief. Its only calls were to the Writer through the gateway on localhost: `state`, `fool`, `replay/keyv/run` and `replay/axios/run`. No request left the machine. The Writer's only socket was its loopback listener.
- "Replay this night" worked for keyv (two changes sent, two alarms on `newInstallScript`) and for axios (one alarm on `recordedHistory`, and what npm did after). No model was called. "Run it with the Judge" was not pressed.
- "Send a false Brief to the checks" was refused, with each false entry in plain words and "Nothing was stored."
- Not done here: Demo mode was not turned off, so no repository was added and the run button was not pressed from this install. Task 17 stays open for that step.

### Final live proof (1 and 2 Dec 2026, times in UTC)

- The app's git checkout, made by the install from the git address on 30 Nov 2026, was brought to commit `1c1ad28` from https://github.com/hsiddhu2/sexton-crew. `kirocrew app update sexton-vigil` then applied it through the running gateway. The installed backend, job config, page bundle and README matched that commit. The data folder still held no real Round: no snapshot and no saved settings.
- The Sexton command field showed `npx --yes sexton@0.1.1`, the new default. The settings were saved from the page with Demo mode off and one repository, `https://github.com/hsiddhu2/sexton-demo`, and checked on disk.
- Round 2026-12-01-1 was asked for at 07:09 by pressing "Run tonight's rounds now" on the page. The page said the rounds were requested. Sexton 0.1.1 was fetched for the scan. The Round was complete at 07:09:15. Its Night log line read "It took 4 seconds". 10 packages were scanned with 120 signals, and no signal was lost: every signal was read, and the Brief counts 0 unread signals and 0 targets that could not be read.
- The Brief is a First look, written by the nightly job with no model. It says the round is the first for the target, so there is nothing to compare yet, and that `hsiddhu2/sexton-demo` has 10 packages scanned and 4 already Dead: `uuid` 9.0.1, `request` 2.88.2, `left-pad` 1.3.0 and `node-sass` 7.0.3, each deprecated, with its registry source and read time. `uuid` shows "Safe version to move to: 11.1.1". The graves list `colors` as Restless and the other five as Alive.
- No change went to the gate and the Judge was not woken. The Night log says "Judge: not woken.", the Round's staging folder stayed empty and the gateway held 0 sessions.
- Demo mode was then turned on again from the page and checked on disk. The gateway was stopped.
- With the install from the git address of 30 Nov 2026, every step of task 17 has now run on the same install.
- The Judge was woken 0 times in these checks.

### Test run (3 Dec 2026, 22:16 UTC)

- The three suites were run once from the root of the repository, with the commands of the README section "Run the tests".
- Python tests: 172 run, all passed.
- Backend tests: 78 run, all passed.
- Page tests: 51 in 5 files, all passed.
- Page build: one file, `ui/dist/index.mjs`, 100.00 kB. The build gave the same file that is committed.

## Tier map

| Tier | Requirements |
|---|---|
| 1 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 19 |
| 2 | 15, 16, 17, 18 |
| 3 | 20 |
