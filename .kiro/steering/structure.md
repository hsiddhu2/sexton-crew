---
inclusion: always
---
# Layout

The repository is the app. Installing it from a git address copies this tree to the Crew apps folder, so everything the app needs at run time is committed here.

- `app.json`: the manifest. Name `sexton-vigil`. Required fields, `minKiroCrewVersion`, `crons`, `agents`, `skills`, `ui`, `permissions`, `notifications`, `contributes`, `agentReadOnlyDirs`.
- `agents/`: one JSON file per agent. Names start with `sexton-vigil-`.
- `skills/`: one folder per skill, each with `SKILL.md`.
- `scripts/`: the nightly job (Python, standard library only) and its modules. Pure functions (diff, judge gate, waiver check, snapshot encode and decode) are separate from the functions that touch files, processes or the network.
- `backend/`: at most one dependency-free Node file. No `package.json` in this folder or above it.
- `ui/dist/`: the built UI bundle, committed. `ui/` holds nothing else the gateway needs.
- `ui-src/`: UI source with its own `package.json` and tests. Never read by the gateway.
- `seed/`: demo data (scans, snapshots, briefs), the two replay files copied from Sexton's replay data and the stored replay Briefs in `seed/replay-briefs/`. Plain data, no code.
- `test/`: mirrors the source paths. Fixtures under `test/fixtures`. No network.
- `.kiro/`: steering and specs. Committed.
- `LICENSE`, `README.md`.

Data at run time lives in the app's data folder, not in the repository:
- `data/evidence/`: Sexton's scan output for each night. Agents may read it and never write it.
- `data/snapshots/`: dated snapshots. Agents may read it and never write it.
- `data/state/`: waivers, config, night log, briefs, last-round marker. Written by the app only.
- `data/replay/`: replay runs. Written by the Writer, and by the Judge for its replay Brief. Never evidence.
- `data/staging/`: where the nightly job leaves a finished night until the writer outside the sandbox promotes it (design.md, "Writing the protected folders").

## Naming
Files kebab-case for JavaScript and TypeScript, snake_case for Python. Types PascalCase. Constants UPPER_SNAKE. One exported concept per file in `ui-src/`. Agent, skill and job names start with `sexton-vigil`.

## Dependencies between parts
- `scripts/` imports only the Python standard library.
- `ui-src/` imports only React, `@kirocrew/app-sdk`, `lucide-react` and its own files.
- Nothing imports Sexton's source. Sexton is reached through its command line and, for agents, its MCP server.
- The UI never calls a registry or GitHub. It reads what the app wrote.

## Non-negotiable
- Specs live in `.kiro/specs`. Every task names the requirements it implements.
- No network in tests. No secrets in files. No pushes to a default branch. No merges.
- Pure functions first, I/O at the edges.
- Public files name no private path, no machine path and no private document.
