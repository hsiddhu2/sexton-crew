// Replays that run. Requirements 12.6 to 12.10. The replay runs the real diff and gate (the Python script) and the
// real Brief checks, and writes only under data/replay.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildBrief, entryProblems, handle, makeContext, replayIntake, replayRun, replayStatus } from "../../backend/server.mjs";
import { rng, pick, tmpData, walkFiles } from "./helpers.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SEED = path.join(ROOT, "seed");
const local = { host: "127.0.0.1:4000", "content-type": "application/json" };
const PROTECTED = ["evidence", "snapshots", "config"];

function ctxFor(data, extra = {}) {
  return makeContext({ dataDir: data, seedDir: SEED, scriptsDir: path.join(ROOT, "scripts"), now: () => Date.parse("2026-11-29T07:00:00Z"), gatewayOrigin: "", settleMs: 0, gateway: null, ...extra });
}

// Every path the Writer writes, renames into or removes.
function recordingFs(writes) {
  const real = fs.promises;
  const note = (p) => writes.push(path.resolve(String(p)));
  return {
    ...real,
    writeFile: (p, ...a) => (note(p), real.writeFile(p, ...a)),
    rename: (a, b) => (note(b), real.rename(a, b)),
    rm: (p, ...a) => (note(p), real.rm(p, ...a)),
    mkdir: (p, ...a) => (note(p), real.mkdir(p, ...a)),
    readFile: real.readFile,
    readdir: real.readdir,
    stat: real.stat,
  };
}

function pythonDiff(before, after) {
  const code = "import json,sys; sys.path.insert(0, sys.argv[1]); from vigil import diff; b, a = json.load(open(sys.argv[2])), json.load(open(sys.argv[3])); print(json.dumps(diff.diff(b, a)))";
  const dir = fs.mkdtempSync(path.join(ROOT, "test", ".tmp-diff-"));
  try {
    fs.writeFileSync(path.join(dir, "b.json"), JSON.stringify(before));
    fs.writeFileSync(path.join(dir, "a.json"), JSON.stringify(after));
    return JSON.parse(execFileSync("python3", ["-c", code, path.join(ROOT, "scripts"), path.join(dir, "b.json"), path.join(dir, "a.json")], { encoding: "utf8" }));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("keyv: the real diff finds the install script and the Brief checks pass both alarms with their proof", async () => {
  const data = tmpData();
  const { ok, doc } = await replayRun(ctxFor(data), "keyv");
  assert.ok(ok);
  assert.equal(doc.label, "Recorded registry history");
  assert.deepEqual(doc.changes.map((c) => c.kind).sort(), ["new-install-script", "state-changed", "version-changed"]);
  assert.equal(doc.material.length, 2);
  assert.deepEqual(doc.brief.entries.map((e) => e.verdict), ["alarm", "alarm"]);
  for (const e of doc.brief.entries) assert.deepEqual([e.signal, e.fetchedAt], ["newInstallScript", "2026-08-04T09:35:00.763Z"]);
  assert.equal(doc.brief.writtenBy, "stored");
  assert.equal(doc.gapMinutes, null, "the replay file holds no advisory time, so there is no number");
  fs.rmSync(data, { recursive: true, force: true });
});

test("axios: the recorded timeline segment is the proof, and the Brief checks pass one alarm with its reason and time", async () => {
  const data = tmpData();
  const { doc } = await replayRun(ctxFor(data), "axios");
  assert.deepEqual(doc.changes.map((c) => [c.kind, c.from, c.to]).sort(), [["state-changed", "Alive", "Possessed"], ["version-changed", "1.14.0", "1.14.1"]]);
  assert.deepEqual(doc.material, [doc.changes.find((c) => c.kind === "state-changed").id], "the gate sends the state change");
  assert.deepEqual(doc.brief.entries.map((e) => [e.kind, e.verdict, e.signal, e.sourceUrl, e.fetchedAt]), [["state-changed", "alarm", "recordedHistory", "https://registry.npmjs.org/axios", "2026-03-31T00:21:58.168Z"]]);
  assert.equal(doc.brief.entries[0].reason, "Sexton's recorded history scores axios 1.14.1 Possessed for a provenance regression: 1.14.1 has no provenance, and 1.14.0 had it.", "the reason ends at what the recorded reason says");
  assert.deepEqual(doc.brief.notes, []);
  assert.equal(doc.gapMinutes, null);
  assert.deepEqual(doc.afterwards.map((a) => [a.at, a.version, a.state]), [["2026-03-31T03:29:00.000Z", "1.14.0", "Alive"]]);
  assert.match(doc.afterwards[0].shows, /should still be treated as compromised/);
  fs.rmSync(data, { recursive: true, force: true });
});

test("a real Round never accepts recorded history as proof, even when the change carries it", () => {
  const change = { id: "c".repeat(64), target: "t", package: "axios", kind: "state-changed", from: "Alive", to: "Possessed", signals: [{ name: "recordedHistory", source: "https://registry.npmjs.org/axios", fetchedAt: "2026-03-31T00:21:58.168Z", available: true }] };
  const entry = { changeId: change.id, verdict: "alarm", reason: "r", signal: "recordedHistory", sourceUrl: "https://registry.npmjs.org/axios", fetchedAt: "2026-03-31T00:21:58.168Z" };
  const byId = new Map([[change.id, change]]);
  assert.deepEqual(entryProblems(entry, byId, new Map()), ["An entry cited recorded history, which only a replay may cite."]);
  assert.deepEqual(entryProblems(entry, byId, new Map(), { recorded: true }), []);
  const judgeInput = { night: "2026-03-31", roundId: "2026-03-31-1", round: { status: "complete" }, changes: [change] };
  const real = buildBrief({ judgeInput, candidate: { night: "2026-03-31", entries: [entry] }, now: 0, writtenBy: "judge" });
  assert.equal(real.entries[0].verdict, "not-judged");
  assert.equal(real.writtenBy, "writer");
});

test("the replay's changes equal what the diff returns for its two snapshots", async () => {
  const data = tmpData();
  for (const slug of ["axios", "keyv"]) {
    const { doc } = await replayRun(ctxFor(data), slug);
    assert.deepEqual(doc.changes, pythonDiff(doc.before, doc.after));
  }
  fs.rmSync(data, { recursive: true, force: true });
});

test("property: no replay action writes into evidence, snapshots or config, 100 runs", async () => {
  const random = rng(1212);
  const actions = ["run", "status", "judge", "candidate", "intake"];
  for (let run = 0; run < 100; run += 1) {
    const data = tmpData();
    const writes = [];
    let clock = Date.parse("2026-11-29T07:00:00Z");
    const ctx = ctxFor(data, { fsp: recordingFs(writes), now: () => clock, runScript: cachedScript });
    const runs = [];
    for (let i = 0; i < 1 + Math.floor(random() * 6); i += 1) {
      const action = pick(random, actions);
      clock += Math.floor(random() * 3600000);
      const slug = pick(random, ["axios", "keyv"]);
      if (action === "run" || !runs.length) {
        const res = await handle(ctx, { method: "POST", url: `/api/replay/${slug}/run`, headers: local, body: "{}" });
        assert.equal(res.status, 200);
        runs.push(JSON.parse(res.body));
        continue;
      }
      const r = pick(random, runs);
      if (action === "status") await handle(ctx, { method: "GET", url: `/api/replay/${r.slug}/run/${r.runId}`, headers: local, body: "" });
      if (action === "judge") await handle(ctx, { method: "POST", url: `/api/replay/${r.slug}/run/${r.runId}/judge`, headers: local, body: "{}" });
      if (action === "candidate") {
        const dir = path.join(data, "replay", r.slug, r.runId);
        if (fs.existsSync(dir)) {
          fs.writeFileSync(path.join(dir, "woke.json"), JSON.stringify({ wokenAt: new Date(clock).toISOString() }));
          fs.writeFileSync(path.join(dir, `brief-${r.after.night}.json`), fs.readFileSync(path.join(SEED, "replay-briefs", `${r.slug}.json`)));
        }
      }
      if (action === "intake") await replayIntake(ctx);
    }
    for (const p of writes) for (const folder of PROTECTED) assert.ok(!p.startsWith(path.join(data, folder) + path.sep) && p !== path.join(data, folder), `wrote ${p}`);
    for (const folder of PROTECTED) assert.deepEqual(walkFiles(path.join(data, folder)), []);
    fs.rmSync(data, { recursive: true, force: true });
  }
});

const cache = {};
async function cachedScript(file, args, timeout) {
  const key = args.join(" ");
  if (!cache[key]) cache[key] = await makeContext({}).runScript(file, args, timeout);
  return cache[key];
}

test("a Brief the Judge writes for a replay goes through the same checks, and a forged proof is refused", async () => {
  const data = tmpData();
  const ctx = ctxFor(data);
  const { doc } = await replayRun(ctx, "keyv");
  const dir = path.join(data, "replay", "keyv", doc.runId);
  fs.writeFileSync(path.join(dir, "woke.json"), JSON.stringify({ wokenAt: "2026-11-29T07:00:00Z" }));
  const forged = JSON.parse(fs.readFileSync(path.join(SEED, "replay-briefs", "keyv.json"), "utf8"));
  forged.entries[0].sourceUrl = "https://example.invalid/made-up";
  fs.writeFileSync(path.join(dir, `brief-${doc.after.night}.json`), JSON.stringify(forged));
  assert.deepEqual(await replayIntake(ctx), { [`keyv/${doc.runId}`]: "checked" });
  const status = await replayStatus(ctx, "keyv", doc.runId);
  assert.equal(status.judge.state, "judged");
  assert.deepEqual(status.judge.brief.entries.map((e) => e.verdict).sort(), ["alarm", "not-judged"]);
  assert.ok(status.judge.brief.notes.some((n) => /proof did not match/.test(n)));
  assert.equal(fs.existsSync(path.join(dir, `brief-${doc.after.night}.json`)), false, "the candidate is consumed");
  fs.rmSync(data, { recursive: true, force: true });
});

test("asking the Judge writes one marker in runtime, and a second ask is refused", async () => {
  const data = tmpData();
  const ctx = ctxFor(data);
  const { doc } = await replayRun(ctx, "keyv");
  const first = await handle(ctx, { method: "POST", url: `/api/replay/keyv/run/${doc.runId}/judge`, headers: local, body: "{}" });
  assert.equal(first.status, 202);
  assert.equal(JSON.parse(first.body).started, false, "no gateway in this test, so nothing was started");
  const marker = JSON.parse(fs.readFileSync(path.join(data, "runtime", "replay-judge.json"), "utf8"));
  assert.deepEqual([marker.slug, marker.runId, marker.night], ["keyv", doc.runId, "2026-08-04"]);
  const again = await handle(ctx, { method: "POST", url: `/api/replay/keyv/run/${doc.runId}/judge`, headers: local, body: "{}" });
  assert.equal(again.status, 409);
  fs.rmSync(data, { recursive: true, force: true });
});

test("the page's replay fixtures are what the real pipeline gives", async () => {
  const data = tmpData();
  for (const slug of ["axios", "keyv"]) {
    const { doc } = await replayRun(ctxFor(data), slug);
    const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, "ui-src", "test", `replay-run-${slug}.json`), "utf8"));
    const strip = (d) => ({ ...d, runId: "", ranAt: "", brief: { ...d.brief, writtenAt: "" }, judge: undefined });
    assert.deepEqual(strip(JSON.parse(JSON.stringify(doc))), strip(fixture), slug);
  }
  fs.rmSync(data, { recursive: true, force: true });
});
