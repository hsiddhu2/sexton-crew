---
inclusion: always
---
# Platform facts and stack

## Platform (verified by running Kiro Crew 0.13.1 on macOS, 27 Nov 2026)
- Minimum: `minKiroCrewVersion` "0.13.0". Git-URL install and `agentReadOnlyDirs` need 0.13.0 or later.
- Install: `kirocrew app install <git-url> [--ref REF] [--subdirectory DIR]` or a local folder. A local install does not run `setup.onInstall` and does not build anything. The app starts disabled.
- Enable is refused until the owner trusts this one app (`agent.apps_trusted`). The owner does it from the dashboard App Store. `kirocrew app enable` has no consent flag. Until trusted, none of the app's agents, skills, MCP servers or cron jobs is registered. Only the static UI files are served.
- The UI bundle is served from the app's `ui/` folder: `ui.entry` "dist/index.mjs" is the file `ui/dist/index.mjs`. Scaffold output and one doc page say "relative to the app root". The running gateway resolves it under `ui/`.
- Scheduled jobs are the `crons` array in `app.json` and need `permissions.cron: true`. Fields that work: `name`, `every`, `cron_expr`, `timezone`, `strict_schedule`, `command`, `script`, `timeout`, `timeout_secs`, `agent`, `message`, `silent`, `persistent_session`, `enabled`.
- `script` is a Python callable `file.py:function` resolved inside the app. `command` is a single shell command. Both make no model call. Both run inside the OS sandbox, with `node` and `npx` on PATH and network reachable.
- Install refuses a `script` or `command` job whose `timeout_secs` is less than its `timeout` plus 5 seconds.
- `enabled: false` registers a paused job. A paused job can still be triggered by hand. A script can trigger it with `ctx.call_tool(server, tool, args)`.
- A job that is missed because the gateway was down or the machine slept is not replayed.
- Agent files are JSON (`name`, `model`, `description`, `prompt`, `tools`). The gateway writes each as `<app>--<name>` under the Kiro agents folder.
- An agent in a scheduled job runs unattended: shell calls are rejected. Use file read and write tools only.
- `agentReadOnlyDirs` (folders under the app's data folder) is enforced by the OS sandbox: agents are refused with EPERM. The same seal also stops the app's own `script` and `command` jobs from writing there. Only a process outside the sandbox can write those folders. See design.md for how Vigil handles this.
- Seen on 28 Nov 2026: the gateway signs every request it forwards to an app backend (`X-KiroCrew-Proxy`, HMAC with `KIROCREW_PROXY_SECRET`) and forwards the browser's `Origin`. A backend trades that secret for an app token at `POST /api/apps/<name>/token`. With it, the backend may push a note on a declared channel (open to every app) and start its own app's jobs, but only through the routes its `permissions.api` lists. A newly listed route stays off after an update until the owner approves it on the app page.
- Seen on 28 Nov 2026: uninstalling an app clears it from `agent.apps_trusted`. A local install copies the whole folder, including git-ignored folders such as `node_modules`.
- Third-party `agentTools` are accepted but list nothing yet. An app's agents cannot call the app's backend through them.
- `contributes.commands`, `contributes.sessionControls` (composer chip, state from the app backend's `statusPath`) and the sidebar notification dot are real. `contributes.panelTabs` is accepted. Rendering was not independently confirmed.
- The gateway runs `npm install --production` for a Node backend folder that has a `package.json` and no `node_modules`. Vigil ships no `package.json` beside its backend.

## Stack
- UI: TypeScript, React, built with Vite as one ES module (`ui/dist/index.mjs`) with `react`, `react/jsx-runtime`, `@kirocrew/app-sdk`, `@kirocrew/app-sdk/ui` and `lucide-react` external. The built bundle is committed. UI source lives in `ui-src/` with its own `package.json`. The app root has no `package.json` and no build script. Install the UI dependencies with `npm install --legacy-peer-deps` because the scaffold's peer dependency on `@kirocrew/app-sdk` is not on npm.
- Nightly job: Python 3.12 standard library only (`script` cron). It runs `sexton` and `npm view` as subprocesses.
- Backend (only if the design needs it): one dependency-free Node file, no `package.json`.
- Tests: Vitest for the UI, `unittest` for Python, property tests with fast-check (UI) and a seeded random generator written by hand (Python). 100 runs by default, 1000 for the invariants named in design.md.
- Pin every dependency to an exact version. No ranges. No new runtime dependency without a one-line reason in the pull request.
- Sexton: the `sexton` and `sexton-mcp` packages on npm. Version 0.1.1 of both is published (confirmed against the registry on 1 Dec 2026), and `npx --yes sexton@0.1.1` is the normal command. 0.1.1 gives each request a time limit and retries reads. The command stays configurable. The app reports an unavailable Sexton as a night-log entry.
- No network calls in tests. Upstream answers are recorded fixtures.
- ESM only for JavaScript. No `require`.
