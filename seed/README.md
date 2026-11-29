# Seed data

Plain data for Demo mode. No code. Demo mode reads these files and nothing else.

## The demo night

`targets.json`, `changes.json`, `brief.json`, `nightlog.json` and `demo-round.json` describe one made-up night, 27 November 2026. Every package in them is named `@demo/...` and does not exist. Every source in them starts with `seed:`, so no signal points at a real registry or a real advisory. The Workspace target shows three npm packages behind MCP servers, and three servers that are not npm packages and are not scanned. The Brief holds one entry of each verdict and one change that you keep quiet until 15 December.

## The two replays

`replay-briefs/axios.json` and `replay-briefs/keyv.json` are stored Briefs in the Judge's format, written in advance for "Replay this night". The Judge did not write them. The Writer checks them with the same Brief checks it uses for the Judge.

`replay/axios.json` and `replay/keyv.json` are Sexton's own replay files, copied byte for byte. Vigil shows only the times and facts that are in them.

| File here | Source file in the Sexton repository | SHA-256 |
|---|---|---|
| `replay/axios.json` | `packages/web/public/replay/axios.json` | `46664d1b205828ac19383ff6bd3a4a4666e97fb3e5afaa4681627bbf30e1c515` |
| `replay/keyv.json` | `packages/web/public/replay/keyv.json` | `ddfb05925eb90b4de3e791b01e61e44cce62cb323f8c14c6a64824b0a3208206` |

The Sexton repository is https://github.com/hsiddhu2/sexton. The files were copied from its commit `034fb2da5a2822aa3600fce606fb71d332875534`, the last commit that changed them. A test checks both digests.
