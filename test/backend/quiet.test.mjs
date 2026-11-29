// Keep a change quiet. Requirements 16.1, 16.5, 16.6, 16.7 and property P15.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DAY_MS, handle, makeContext, quietProblems, writeAtomic } from "../../backend/server.mjs";
import { rng, tmpData } from "./helpers.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const local = { host: "127.0.0.1:4000", "content-type": "application/json" };
const NOW = Date.parse("2026-11-28T07:00:00Z");
const MATERIAL = { id: "b".repeat(64), target: "repo-demo", package: "left-pad", kind: "state-changed", from: "Alive", to: "Dead", signals: [] };
const QUIET = { id: "c".repeat(64), target: "repo-demo", package: "uuid", kind: "version-changed", from: "1", to: "2", signals: [] };

async function realData() {
  const data = tmpData();
  await writeAtomic(fs.promises, path.join(data, "config", "config.json"), JSON.stringify({ demoMode: false, repositories: ["https://github.com/hsiddhu2/sexton-demo"] }));
  fs.writeFileSync(path.join(data, "snapshots", "changes-2026-11-28-1.json"), JSON.stringify({ night: "2026-11-28", roundId: "2026-11-28-1", changes: [MATERIAL, QUIET], material: [MATERIAL.id] }));
  return data;
}

const ctxAt = (data, clock) => makeContext({ dataDir: data, seedDir: path.join(ROOT, "seed"), now: () => clock.t, gatewayOrigin: "", settleMs: 0, gateway: null });
const call = (ctx, method, url, body) => handle(ctx, { method, url, headers: local, body: body === undefined ? "" : JSON.stringify(body) });

test("P15 a quiet spell is accepted iff the reason has 1 to 300 characters and the end is in the future and at most 90 days away, 100 runs", () => {
  const random = rng(15);
  for (let i = 0; i < 100; i += 1) {
    const length = Math.floor(random() * 320);
    const days = random() * 100 - 5;
    const reason = length === 0 ? "" : random() < 0.1 ? " ".repeat(length) : "r".repeat(length);
    const expiresAt = new Date(NOW + days * DAY_MS).toISOString();
    const ok = reason.trim().length >= 1 && reason.length <= 300 && days > 0 && days <= 90;
    assert.equal(quietProblems({ reason, expiresAt }, NOW).length === 0, ok, `${length} ${days}`);
  }
  assert.ok(quietProblems({ reason: "r", expiresAt: "soon" }, NOW).length);
});

test("a material change can be kept quiet, listed and removed, and the words never say waiver", async () => {
  const data = await realData();
  const clock = { t: NOW };
  const ctx = ctxAt(data, clock);
  const added = await call(ctx, "POST", "/api/waiver", { changeId: MATERIAL.id, reason: "Known, fixed next sprint.", expiresAt: "2026-12-15T00:00:00Z" });
  assert.equal(added.status, 201);
  const item = JSON.parse(added.body);
  assert.deepEqual([item.package, item.target, item.kind], ["left-pad", "repo-demo", "state-changed"]);
  const stored = JSON.parse(fs.readFileSync(path.join(data, "config", "waivers.json"), "utf8"));
  assert.equal(stored.waivers.length, 1, "the store is in config, in the shape the gate reads");
  let state = JSON.parse((await call(ctx, "GET", "/api/state")).body);
  assert.deepEqual(state.quiet.map((w) => w.id), [item.id]);
  const removed = await call(ctx, "DELETE", `/api/waiver/${item.id}`);
  assert.equal(removed.status, 200);
  state = JSON.parse((await call(ctx, "GET", "/api/state")).body);
  assert.deepEqual(state.quiet, []);
  for (const bad of [{ changeId: QUIET.id, reason: "x", expiresAt: "2026-12-01T00:00:00Z" }, { changeId: MATERIAL.id, reason: "", expiresAt: "2026-12-01T00:00:00Z" }, { changeId: MATERIAL.id, reason: "x", expiresAt: "2027-06-01T00:00:00Z" }, { changeId: MATERIAL.id, reason: "x", expiresAt: "2026-11-01T00:00:00Z" }]) {
    const res = await call(ctx, "POST", "/api/waiver", bad);
    assert.equal(res.status, 400);
    assert.equal(/waiver/i.test(res.body), false, res.body);
  }
  fs.rmSync(data, { recursive: true, force: true });
});

test("with a fake clock, a quiet spell leaves the list at its end date", async () => {
  const data = await realData();
  const clock = { t: NOW };
  const ctx = ctxAt(data, clock);
  await call(ctx, "POST", "/api/waiver", { changeId: MATERIAL.id, reason: "Known.", expiresAt: "2026-12-01T00:00:00Z" });
  clock.t = Date.parse("2026-11-30T23:59:59Z");
  assert.equal(JSON.parse((await call(ctx, "GET", "/api/state")).body).quiet.length, 1);
  clock.t = Date.parse("2026-12-01T00:00:00Z");
  assert.equal(JSON.parse((await call(ctx, "GET", "/api/state")).body).quiet.length, 0);
  fs.rmSync(data, { recursive: true, force: true });
});

test("Demo mode lists the seeded quiet change and refuses to change anything", async () => {
  const data = tmpData();
  const ctx = ctxAt(data, { t: NOW });
  const state = JSON.parse((await call(ctx, "GET", "/api/state")).body);
  assert.deepEqual(state.quiet.map((w) => w.package), ["@demo/search-mcp"]);
  assert.equal((await call(ctx, "POST", "/api/waiver", { changeId: MATERIAL.id, reason: "x", expiresAt: "2026-12-01T00:00:00Z" })).status, 409);
  assert.equal((await call(ctx, "DELETE", "/api/waiver/demo-waiver-1")).status, 409);
  assert.equal(fs.existsSync(path.join(data, "config", "waivers.json")), false);
  fs.rmSync(data, { recursive: true, force: true });
});
