// Writer tests. Requirements 18.3 to 18.5, 6.6. Properties P4(c) and P4(d), 1000 runs each.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { compareIds, stateDocument, promoteBatch, promoteAll, recoverTemps, retention, appendNightlog, sha256, TMP_PREFIX, layout, handle, validateConfig, defaultConfig, checkRequest } from "../../backend/server.mjs";
import { rng, pick, tmpData, ctxFor, stage, standardFiles, snapshotFor, walkFiles } from "./helpers.mjs";

const ID = "2026-11-28-1";

test("a valid batch is promoted into the protected folders", async () => {
  const data = tmpData();
  stage(data, ID, standardFiles(ID));
  const ctx = ctxFor(data);
  assert.equal(await promoteBatch(ctx, ID), "promoted");
  assert.ok(fs.existsSync(path.join(data, "evidence", ID, "scan-workspace.json")));
  assert.ok(fs.existsSync(path.join(data, "snapshots", `snapshot-${ID}.json`)));
  assert.ok(fs.existsSync(path.join(data, "snapshots", `${ID}.promoted`)));
  const log = fs.readFileSync(path.join(data, "snapshots", "nightlog.jsonl"), "utf8");
  assert.match(log, /Round finished/);
  assert.deepEqual(fs.readdirSync(path.join(data, "staging", ID)), [], "the batch folder stays as the Judge's drop box and holds nothing else");
});

test("promoting twice changes nothing and adds no log line", async () => {
  const data = tmpData();
  const ctx = ctxFor(data);
  stage(data, ID, standardFiles(ID));
  await promoteBatch(ctx, ID);
  const before = fs.readFileSync(path.join(data, "snapshots", "nightlog.jsonl"), "utf8");
  stage(data, ID, standardFiles(ID));
  await promoteBatch(ctx, ID);
  assert.equal(fs.readFileSync(path.join(data, "snapshots", "nightlog.jsonl"), "utf8"), before);
});

test("a log-only batch promotes and its folder is removed", async () => {
  const data = tmpData();
  stage(data, "log-1", { "nightlog.json": [{ at: "2026-11-28T06:00:00Z", level: "info", text: "demo mode" }] });
  assert.equal(await promoteBatch(ctxFor(data), "log-1"), "promoted");
  assert.equal(fs.existsSync(path.join(data, "staging", "log-1")), false);
});

test("a batch without READY is left alone", async () => {
  const data = tmpData();
  const dir = stage(data, ID, standardFiles(ID));
  fs.rmSync(path.join(dir, "READY"));
  assert.equal(await promoteBatch(ctxFor(data), ID), "skipped");
  assert.equal(fs.existsSync(path.join(data, "snapshots", `snapshot-${ID}.json`)), false);
});

test("a stored file under 90 days old is never overwritten with other content", async () => {
  const data = tmpData();
  const ctx = ctxFor(data, { now: () => Date.now() });
  stage(data, ID, standardFiles(ID));
  await promoteBatch(ctx, ID);
  const other = standardFiles(ID);
  other["snapshot.json"].round.status = "partial";
  fs.rmSync(path.join(data, "snapshots", `${ID}.promoted`));
  stage(data, ID, other);
  assert.equal(await promoteBatch(ctx, ID), "rejected");
  const kept = JSON.parse(fs.readFileSync(path.join(data, "snapshots", `snapshot-${ID}.json`), "utf8"));
  assert.equal(kept.round.status, "complete");
});

const MUTATIONS = [
  "extra-file",
  "changed-content",
  "wrong-size",
  "bad-name",
  "path-traversal",
  "duplicate-name",
  "missing-file",
  "bad-digest-text",
  "not-json",
  "wrong-batch",
  "night-mismatch",
  "empty-list",
  "nested-name",
];

function mutate(kind, dir, id) {
  const manifestFile = path.join(dir, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
  const save = () => fs.writeFileSync(manifestFile, JSON.stringify(manifest));
  const first = manifest.files[0];
  switch (kind) {
    case "extra-file":
      fs.writeFileSync(path.join(dir, "extra.json"), "{}");
      break;
    case "changed-content":
      fs.writeFileSync(path.join(dir, first.name), JSON.stringify({ tampered: true }));
      break;
    case "wrong-size":
      first.size += 1;
      save();
      break;
    case "bad-name":
      fs.renameSync(path.join(dir, first.name), path.join(dir, "evil.sh"));
      first.name = "evil.sh";
      save();
      break;
    case "path-traversal":
      first.name = "../snapshot.json";
      save();
      break;
    case "duplicate-name":
      manifest.files.push({ ...first });
      save();
      break;
    case "missing-file":
      fs.rmSync(path.join(dir, first.name));
      break;
    case "bad-digest-text":
      first.sha256 = "xyz";
      save();
      break;
    case "not-json": {
      const bytes = Buffer.from("not json");
      fs.writeFileSync(path.join(dir, first.name), bytes);
      first.size = bytes.length;
      first.sha256 = sha256(bytes);
      save();
      break;
    }
    case "wrong-batch":
      manifest.batch = "2026-11-27-1";
      save();
      break;
    case "night-mismatch": {
      const entry = manifest.files.find((f) => f.name === "snapshot.json");
      const bytes = Buffer.from(JSON.stringify(snapshotFor("2026-01-01-1")));
      fs.writeFileSync(path.join(dir, "snapshot.json"), bytes);
      entry.size = bytes.length;
      entry.sha256 = sha256(bytes);
      save();
      break;
    }
    case "empty-list":
      manifest.files = [];
      save();
      break;
    case "nested-name":
      first.name = "sub/scan-x.json";
      save();
      break;
    default:
      throw new Error(kind);
  }
}

test("P4(c) the Writer refuses every tampered batch and writes nothing, 1000 runs", async () => {
  const random = rng(42);
  let rejected = 0;
  for (let run = 0; run < 1000; run += 1) {
    const data = tmpData();
    const dir = stage(data, ID, standardFiles(ID));
    const kind = pick(random, MUTATIONS);
    mutate(kind, dir, ID);
    const outcome = await promoteBatch(ctxFor(data), ID);
    assert.equal(outcome, "rejected", kind);
    rejected += 1;
    for (const folder of ["evidence", "snapshots", "config"]) {
      const left = walkFiles(path.join(data, folder)).filter((f) => path.basename(f) !== "nightlog.jsonl");
      assert.deepEqual(left, [], `${kind} left a file in ${folder}`);
    }
    assert.equal(fs.existsSync(path.join(data, "staging", ID)), false);
    assert.equal(fs.readdirSync(path.join(data, "staging", "rejected")).length, 1);
    fs.rmSync(data, { recursive: true, force: true });
  }
  assert.equal(rejected, 1000);
});

test("P4(c) control: an untouched batch in the same generator is promoted", async () => {
  const data = tmpData();
  stage(data, ID, standardFiles(ID));
  assert.equal(await promoteBatch(ctxFor(data), ID), "promoted");
});

// A file system that fails at the n-th write operation, sometimes after writing half of the bytes.
function faulty(real, failAt, torn) {
  let count = 0;
  const wrap = (name, fn) => async (...args) => {
    count += 1;
    if (count === failAt) {
      if (torn && name === "writeFile" && typeof args[0] === "string") {
        const data = Buffer.from(args[1]);
        await real.writeFile(args[0], data.subarray(0, Math.floor(data.length / 2)));
      }
      throw new Error("injected fault");
    }
    return fn(...args);
  };
  return {
    stat: real.stat.bind(real),
    readFile: real.readFile.bind(real),
    readdir: real.readdir.bind(real),
    mkdir: wrap("mkdir", real.mkdir.bind(real)),
    writeFile: wrap("writeFile", real.writeFile.bind(real)),
    rename: wrap("rename", real.rename.bind(real)),
    rm: wrap("rm", real.rm.bind(real)),
    count: () => count,
  };
}

function expectedFiles(id) {
  const files = standardFiles(id);
  return {
    [path.join("evidence", id, "scan-workspace.json")]: Buffer.from(JSON.stringify(files["scan-workspace.json"])),
    [path.join("snapshots", `snapshot-${id}.json`)]: Buffer.from(JSON.stringify(files["snapshot.json"])),
    [path.join("snapshots", `changes-${id}.json`)]: Buffer.from(JSON.stringify(files["changes.json"])),
  };
}

test("P4(d) after any interrupted promotion no protected file is partial, and a rerun completes, 1000 runs", async () => {
  const random = rng(7);
  // Count the operations of one clean run to know the range of fault points.
  const probe = tmpData();
  stage(probe, ID, standardFiles(ID));
  const counter = faulty(fs.promises, 0, false);
  await promoteBatch(ctxFor(probe, { fsp: counter }), ID);
  const total = counter.count();
  assert.ok(total > 5);
  for (let run = 0; run < 1000; run += 1) {
    const data = tmpData();
    stage(data, ID, standardFiles(ID));
    const failAt = 1 + Math.floor(random() * total);
    const torn = random() < 0.5;
    let crashed = false;
    try {
      await promoteBatch(ctxFor(data, { fsp: faulty(fs.promises, failAt, torn) }), ID);
    } catch {
      crashed = true;
    }
    const want = expectedFiles(ID);
    for (const folder of ["evidence", "snapshots", "config"]) {
      for (const file of walkFiles(path.join(data, folder))) {
        const name = path.basename(file);
        if (name.startsWith(TMP_PREFIX)) continue;
        const rel = path.relative(data, file);
        if (want[rel]) assert.deepEqual(fs.readFileSync(file), want[rel], `partial file ${rel} (fault ${failAt}, torn ${torn})`);
        else if (name === "nightlog.jsonl") for (const line of fs.readFileSync(file, "utf8").split("\n").filter(Boolean)) JSON.parse(line);
        else if (name.endsWith(".promoted")) JSON.parse(fs.readFileSync(file, "utf8"));
        else assert.fail(`unexpected file ${rel}`);
      }
    }
    await recoverTemps(fs.promises, layout(data));
    for (const folder of ["evidence", "snapshots", "config"]) {
      assert.deepEqual(walkFiles(path.join(data, folder)).filter((f) => path.basename(f).startsWith(TMP_PREFIX)), []);
    }
    const again = await promoteBatch(ctxFor(data), ID);
    assert.ok(again === "promoted" || again === "skipped", `rerun gave ${again} after crash=${crashed}`);
    for (const [rel, bytes] of Object.entries(want)) assert.deepEqual(fs.readFileSync(path.join(data, rel)), bytes);
    assert.ok(fs.existsSync(path.join(data, "snapshots", `${ID}.promoted`)));
    const lines = fs.readFileSync(path.join(data, "snapshots", "nightlog.jsonl"), "utf8").split("\n").filter(Boolean);
    assert.equal(lines.length, 1, "the log line is written once");
    fs.rmSync(data, { recursive: true, force: true });
  }
});

test("the night log skips an id it already holds", async () => {
  const data = tmpData();
  const ctx = ctxFor(data);
  assert.equal(await appendNightlog(ctx.fsp, ctx.lay, [{ id: "a:0", text: "x" }]), 1);
  assert.equal(await appendNightlog(ctx.fsp, ctx.lay, [{ id: "a:0", text: "x" }]), 0);
});

test("retention removes old snapshots and keeps the latest complete one per target", async () => {
  const data = tmpData();
  const ctx = ctxFor(data, { now: () => Date.parse("2026-11-28T07:00:00Z") });
  const make = async (id, status, targetStatus = "ok") => {
    stage(data, id, { "snapshot.json": snapshotFor(id, status, [{ id: "workspace", kind: "workspace", label: "W", status: targetStatus, packages: [] }]) });
    await promoteBatch(ctx, id);
  };
  await make("2026-06-01-1", "complete");
  await make("2026-06-02-1", "complete");
  await make("2026-06-03-1", "partial", "unavailable");
  await make("2026-11-20-1", "complete");
  const removed = await retention(ctx);
  assert.deepEqual(removed.sort(), ["2026-06-01-1", "2026-06-02-1", "2026-06-03-1"]);
  assert.ok(fs.existsSync(path.join(data, "snapshots", "snapshot-2026-11-20-1.json")));
});

test("retention keeps an old snapshot that is the latest complete one for a target", async () => {
  const data = tmpData();
  const ctx = ctxFor(data);
  stage(data, "2026-01-01-1", { "snapshot.json": snapshotFor("2026-01-01-1") });
  await promoteBatch(ctx, "2026-01-01-1");
  assert.deepEqual(await retention(ctx), []);
});

test("promoteAll skips the rejected folder and unknown names", async () => {
  const data = tmpData();
  fs.mkdirSync(path.join(data, "staging", "random-folder"));
  stage(data, ID, standardFiles(ID));
  const results = await promoteAll(ctxFor(data));
  assert.deepEqual(results, { [ID]: "promoted" });
});

test("requests: the host and the origin are checked", () => {
  assert.equal(checkRequest({ method: "GET", headers: { host: "127.0.0.1:5000" } }, ""), null);
  assert.equal(checkRequest({ method: "GET", headers: { host: "evil.example" } }, ""), "host");
  assert.equal(checkRequest({ method: "GET", headers: { host: "localhost:1", origin: "http://evil.example" } }, ""), "origin");
  assert.equal(checkRequest({ method: "GET", headers: { host: "localhost:1", origin: "http://localhost:5476" } }, "http://localhost:5476"), null);
  assert.equal(checkRequest({ method: "GET", headers: { host: "localhost:1", origin: "http://localhost:9" } }, "http://localhost:5476"), "origin");
  assert.equal(checkRequest({ method: "PUT", headers: { host: "localhost:1", "content-type": "text/plain" } }, ""), "content-type");
});

const local = { host: "127.0.0.1:1", "content-type": "application/json" };

test("config: defaults, an update, and refusals", async () => {
  const data = tmpData();
  const ctx = ctxFor(data);
  let res = await handle(ctx, { method: "GET", url: "/api/config", headers: local });
  assert.equal(JSON.parse(res.body).demoMode, true);
  res = await handle(ctx, { method: "PUT", url: "/api/config", headers: local, body: JSON.stringify({ demoMode: false, repositories: ["https://github.com/hsiddhu2/sexton-demo.git"] }) });
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(res.body).repositories, ["https://github.com/hsiddhu2/sexton-demo"]);
  res = await handle(ctx, { method: "GET", url: "/api/config", headers: local });
  assert.equal(JSON.parse(res.body).demoMode, false);
  for (const bad of [{ repositories: ["https://gitlab.com/a/b"] }, { token: "x" }, { sexton: { command: "x", apiToken: "y" } }, { hour: 24 }, { timezone: "Nowhere/Land" }, { surprise: 1 }, { repositories: Array.from({ length: 21 }, (_, i) => `https://github.com/a/r${i}`) }]) {
    res = await handle(ctx, { method: "PUT", url: "/api/config", headers: local, body: JSON.stringify(bad) });
    assert.equal(res.status, 400, JSON.stringify(bad));
  }
  assert.equal(validateConfig({}, defaultConfig("UTC")).ok, true);
});

test("a refused request does not reach the routes", async () => {
  const ctx = ctxFor(tmpData());
  const res = await handle(ctx, { method: "GET", url: "/api/state", headers: { host: "evil.example" } });
  assert.equal(res.status, 403);
  const health = await handle(ctx, { method: "GET", url: "/health", headers: { host: "evil.example" } });
  assert.equal(health.status, 200);
});

test("round 10 is later than round 9 in retention, state and routes", async () => {
  const data = tmpData();
  const ctx = ctxFor(data);
  for (const n of [9, 10]) {
    const id = `2026-11-20-${n}`;
    stage(data, id, { "snapshot.json": snapshotFor(id), "changes.json": { night: "2026-11-20", roundId: id, changes: [{ marker: n }] } });
    await promoteBatch(ctx, id);
  }
  assert.ok(compareIds("2026-11-20-9", "2026-11-20-10") < 0);
  fs.writeFileSync(path.join(data, "config", "config.json"), JSON.stringify({ demoMode: false, workspaceTarget: true }));
  const state = await stateDocument(ctx);
  assert.equal(state.round.id, "2026-11-20-10");
  assert.equal(state.changes.changes[0].marker, 10);
  const old = ctxFor(data, { now: () => Date.parse("2027-06-01T00:00:00Z") });
  assert.deepEqual(await retention(old), ["2026-11-20-9"]);
  assert.ok(fs.existsSync(path.join(data, "snapshots", "snapshot-2026-11-20-10.json")));
});

test("a damaged config file gives a message, not a crash, and a non-demo state needs no seed", async () => {
  const data = tmpData();
  const ctx = ctxFor(data, { seedDir: path.join(data, "no-seed") });
  fs.writeFileSync(path.join(data, "config", "config.json"), "{ broken");
  const state = await stateDocument(ctx);
  assert.ok(state.configProblem);
  fs.writeFileSync(path.join(data, "config", "config.json"), JSON.stringify({ demoMode: false }));
  assert.equal((await stateDocument(ctx)).demo, false);
});

test("a token pasted into the Sexton command is refused", () => {
  for (const command of ["npx sexton --token abc", "sexton scan x TOKEN=abc", "curl -H 'Authorization: Bearer abc'"]) {
    assert.equal(validateConfig({ sexton: { command } }, defaultConfig("UTC")).ok, false, command);
  }
  assert.equal(validateConfig({ sexton: { command: "npx --yes sexton@0.1.0" } }, defaultConfig("UTC")).ok, true);
});
