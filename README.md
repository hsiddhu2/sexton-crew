# Sexton Vigil

Each morning, tell me which npm dependency changed hands or behaviour overnight, prove why it matters, and have the safe fix waiting for my approval.

Sexton Vigil is a Kiro Crew app, built on [Sexton](https://github.com/hsiddhu2/sexton). Every night a scheduled job, with no model call, scans the repositories you watch and the npm packages behind your MCP servers and installed Crew apps, stores a dated snapshot and compares it with the last one. An agent wakes only when something that matters changed. It judges each change as alarm, watch or ignore and writes a morning brief. A fixer prepares Sexton's proposed fix and opens a pull request only after you approve.

**Status: in progress.** Only the steering and the spec exist so far. Nothing is built and nothing is published.

## Planned install

```
kirocrew app install <git address of this repository>
```

The app opens in a demo mode with seeded data: no token, no network call, no model call. Kiro Crew asks you to trust the app before it can be enabled.

## Licence

Apache-2.0. See `LICENSE`.
