// Test helper. Runs the Writer's promotion, brief and timeout steps once for a data folder and prints what happened.
// Usage: node promote_cli.mjs <data folder> [ISO time to use as now]
import path from "node:path";
import { makeContext, tick } from "../../backend/server.mjs";

const dataDir = process.argv[2];
const fixed = process.argv[3] ? Date.parse(process.argv[3]) : null;
const ctx = makeContext({ dataDir, seedDir: path.join(dataDir, "no-seed"), now: () => fixed ?? Date.now(), gatewayOrigin: "", settleMs: 0 });
console.log(JSON.stringify(await tick(ctx)));
