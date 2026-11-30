// Try to fool it. Requirement 8.10. A false Brief for the current Round is checked and refused, and never stored.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handle, makeContext, writeAtomic } from "../../backend/server.mjs";
import { tmpData, walkFiles, stage, standardFiles } from "./helpers.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const local = { host: "127.0.0.1:4000", "content-type": "application/json" };

function ctxFor(data) {
  return makeContext({ dataDir: data, seedDir: path.join(ROOT, "seed"), now: () => Date.parse("2026-11-28T07:00:00Z"), gatewayOrigin: "", settleMs: 0, gateway: null });
}

function tree(data) {
  return walkFiles(data).map((f) => [path.relative(data, f), fs.readFileSync(f, "utf8")]).sort();
}

const CHANGE = { id: "a".repeat(64), target: "repo", package: "left-pad", kind: "state-changed", from: "Alive", to: "Dead", signals: [{ name: "deprecated", source: "https://registry.npmjs.org/left-pad", fetchedAt: "2026-11-28T06:00:00.000Z", available: true }] };

async function realRound(data) {
  const id = "2026-11-28-1";
  fs.mkdirSync(path.join(data, "evidence", id), { recursive: true });
  fs.writeFileSync(path.join(data, "evidence", id, "judge-input.json"), JSON.stringify({ night: "2026-11-28", roundId: id, changes: [CHANGE] }));
  fs.writeFileSync(path.join(data, "snapshots", `brief-${id}.json`), JSON.stringify({ night: "2026-11-28", kind: "judged", writtenBy: "judge", entries: [], summary: "the real one" }));
  await writeAtomic(fs.promises, path.join(data, "config", "config.json"), JSON.stringify({ demoMode: false }));
}

test("the false Brief is refused with the reason for each failed check", async () => {
  const data = tmpData();
  await realRound(data);
  const res = await handle(ctxFor(data), { method: "POST", url: "/api/fool", headers: local, body: "{}" });
  assert.equal(res.status, 200);
  const out = JSON.parse(res.body);
  assert.equal(out.refused, true);
  assert.equal(out.stored, false);
  assert.deepEqual(out.entries.map((e) => e.problems), [
    ["An entry proof did not match a readable signal of the evidence."],
    ["An entry had no valid verdict.", "An entry reason was empty or longer than 400 characters.", "An entry had no signal, source or time."],
    ["An entry named a change that was not sent."],
  ]);
  assert.deepEqual(out.entries.map((e) => e.target), ["repo", "repo", null]);
  assert.deepEqual(out.entries.map((e) => [e.package, e.kind, e.from, e.to, e.verdict]), [
    ["left-pad", "state-changed", "Alive", "Dead", "ignore"],
    ["left-pad", "state-changed", "Alive", "Dead", "safe"],
    [null, null, null, null, "ignore"],
  ]);
  fs.rmSync(data, { recursive: true, force: true });
});

test("the false Brief is never stored and never shown as a Brief, in Demo mode and out of it, 50 runs each", async () => {
  for (const demo of [true, false]) {
    for (let run = 0; run < 50; run += 1) {
      const data = tmpData();
      if (!demo) await realRound(data);
      if (!demo && run % 2) stage(data, "2026-11-28-2", standardFiles("2026-11-28-2"));
      const ctx = ctxFor(data);
      const before = tree(data);
      const stateBefore = (await handle(ctx, { method: "GET", url: "/api/state", headers: local, body: "" })).body;
      const res = await handle(ctx, { method: "POST", url: "/api/fool", headers: local, body: "{}" });
      assert.equal(res.status, 200);
      assert.equal(JSON.parse(res.body).refused, true);
      assert.deepEqual(tree(data), before, "nothing was written");
      const stateAfter = (await handle(ctx, { method: "GET", url: "/api/state", headers: local, body: "" })).body;
      assert.equal(stateAfter, stateBefore);
      assert.equal(stateAfter.includes("forged-proof"), false);
      assert.equal(stateAfter.includes("Stand down"), false);
      fs.rmSync(data, { recursive: true, force: true });
    }
  }
});

test("with no round yet there is nothing to fool", async () => {
  const data = tmpData();
  await writeAtomic(fs.promises, path.join(data, "config", "config.json"), JSON.stringify({ demoMode: false }));
  const res = await handle(ctxFor(data), { method: "POST", url: "/api/fool", headers: local, body: "{}" });
  assert.equal(res.status, 404);
  fs.rmSync(data, { recursive: true, force: true });
});

test("with no change on a package in the newest round, the false Brief uses the newest round that has one and says so", async () => {
  const data = tmpData();
  await realRound(data);
  // The newest Round scanned nothing, so it has a Snapshot and no evidence folder. Seen on a real gateway on 30 Nov 2026.
  fs.writeFileSync(path.join(data, "snapshots", "snapshot-2026-11-28-2.json"), JSON.stringify({ night: "2026-11-28" }));
  const out = JSON.parse((await handle(ctxFor(data), { method: "POST", url: "/api/fool", headers: local, body: "{}" })).body);
  assert.deepEqual([out.roundId, out.latestRoundId, out.usedOlder, out.noPackageChange], ["2026-11-28-1", "2026-11-28-2", true, false]);
  assert.equal(out.entries[0].package, "left-pad");
  fs.rmSync(path.join(data, "evidence", "2026-11-28-1"), { recursive: true, force: true });
  const none = JSON.parse((await handle(ctxFor(data), { method: "POST", url: "/api/fool", headers: local, body: "{}" })).body);
  assert.deepEqual([none.refused, none.noPackageChange, none.entries.length], [true, true, 1]);
  fs.rmSync(data, { recursive: true, force: true });
});
