// Demo mode in the Writer. Requirements 2.1 to 2.6, 11.2, 12.1. Property P6: Demo mode makes no network call.
// Every way out of the process is replaced by a function that throws, then every page route is called in Demo mode.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { handle, makeContext, runPython } from "../../backend/server.mjs";
import { rng, pick, tmpData, walkFiles } from "./helpers.mjs";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SEED = path.join(ROOT, "seed");
const local = { host: "127.0.0.1:4000", "content-type": "application/json" };

const attempts = [];
const scripts = [];
function trap() {
  const restore = [];
  const block = (object, name, label) => {
    const original = object[name];
    object[name] = (...args) => {
      attempts.push(label);
      throw new Error(`blocked: ${label}`);
    };
    restore.push(() => {
      object[name] = original;
    });
  };
  const http = require("node:http");
  const https = require("node:https");
  const net = require("node:net");
  const tls = require("node:tls");
  const dns = require("node:dns");
  const child = require("node:child_process");
  const dgram = require("node:dgram");
  const http2 = require("node:http2");
  block(dgram, "createSocket", "dgram.createSocket");
  block(http2, "connect", "http2.connect");
  for (const [mod, label] of [
    [http, "http"],
    [https, "https"],
  ]) {
    block(mod, "request", `${label}.request`);
    block(mod, "get", `${label}.get`);
  }
  block(net, "connect", "net.connect");
  block(net, "createConnection", "net.createConnection");
  block(net.Socket.prototype, "connect", "socket.connect");
  block(tls, "connect", "tls.connect");
  block(dns, "lookup", "dns.lookup");
  block(dns, "resolve", "dns.resolve");
  for (const name of ["spawn", "exec", "execFile", "fork", "spawnSync", "execSync", "execFileSync"]) block(child, name, `child_process.${name}`);
  block(globalThis, "fetch", "fetch");
  return () => restore.forEach((r) => r());
}

function demoCtx() {
  const data = tmpData();
  // The gateway is known and fetch is the real one, so a Demo mode call to the gateway would hit the trap.
  // The one process Demo mode may start is the replay script, with its fixed argument list. Anything else fails the test.
  const runScript = (file, args, timeout) => {
    assert.equal(file, path.join(ROOT, "scripts", "replay_run.py"));
    assert.ok(["axios", "keyv"].includes(args[0]) && args[1] === path.join(SEED, "replay", `${args[0]}.json`) && args.length === 2, `replay script arguments ${args}`);
    scripts.push(args[0]);
    return runPython(file, args, timeout);
  };
  return { data, ctx: makeContext({ dataDir: data, seedDir: SEED, scriptsDir: path.join(ROOT, "scripts"), runScript, now: () => Date.parse("2026-11-28T07:00:00Z"), gatewayOrigin: "", settleMs: 0, gateway: { origin: "http://127.0.0.1:5476", secret: "x" }, fetch: (...a) => globalThis.fetch(...a) }) };
}

const ROUTES = [
  ["GET", "/api/state"],
  ["GET", "/api/config"],
  ["GET", "/api/nightlog"],
  ["GET", "/api/brief/2026-11-27"],
  ["GET", "/api/brief/2026-11-20"],
  ["GET", "/api/scan/workspace/2026-11-27"],
  ["GET", "/api/replay/axios"],
  ["GET", "/api/replay/keyv"],
  ["POST", "/api/rounds/request"],
  ["POST", "/api/replay/axios/run"],
  ["POST", "/api/replay/keyv/run"],
  ["PUT", "/api/config"],
  ["GET", "/api/nope"],
  ["GET", "/health"],
];

test("P6 every Demo mode route answers with no network call and no process but the replay script, 100 runs", async () => {
  const restore = trap();
  try {
    const random = rng(66);
    for (let run = 0; run < 100; run += 1) {
      const { data, ctx } = demoCtx();
      const order = ROUTES.slice().sort(() => random() - 0.5);
      for (let i = 0; i < 1 + Math.floor(random() * ROUTES.length); i += 1) {
        const [method, url] = pick(random, order);
        const body = method === "PUT" ? JSON.stringify({ demoMode: true, hour: Math.floor(random() * 24) }) : method === "POST" ? "{}" : "";
        const res = await handle(ctx, { method, url, headers: local, body });
        assert.ok(res.status < 500, `${method} ${url} gave ${res.status}`);
      }
      assert.deepEqual(walkFiles(path.join(data, "runtime")), [], "Demo mode wrote no request marker");
      for (const folder of ["evidence", "snapshots", "staging"]) assert.deepEqual(walkFiles(path.join(data, folder)), [], `Demo mode wrote nothing in ${folder}`);
      fs.rmSync(data, { recursive: true, force: true });
    }
  } finally {
    restore();
  }
  assert.deepEqual(attempts, []);
  assert.ok(scripts.length > 0, "the replay routes were reached");
});

test("P6 control: the trap does catch an outgoing call", async () => {
  const restore = trap();
  try {
    assert.throws(() => require("node:https").get("https://registry.npmjs.org/"), /blocked/);
    await assert.rejects(async () => globalThis.fetch("https://example.invalid/"), /blocked/);
  } finally {
    restore();
  }
  attempts.length = 0;
});

test("the Writer imports only what it needs and makes no outgoing call", () => {
  const source = fs.readFileSync(path.join(ROOT, "backend", "server.mjs"), "utf8");
  const imports = [...source.matchAll(/^import\s+[^;]*?from\s+"([^"]+)";/gm)].map((m) => m[1]).sort();
  assert.deepEqual(imports, ["node:child_process", "node:crypto", "node:fs", "node:http", "node:path", "node:url"]);
  assert.equal(/\bimport\(/.test(source), false, "no dynamic import");
  assert.equal(/\brequire\(/.test(source), false, "no require");
  for (const call of ["http.request(", "http.get(", "net.connect(", "spawn(", "execSync(", "fork("]) assert.equal(source.includes(call), false, call);
  // One process start: the replay script, with -I, a fixed script path from the caller, no shell and a short PATH-only environment.
  const starts = [...source.matchAll(/execFile\(([^\n]*)/g)].map((m) => m[1]);
  assert.equal(starts.length, 1);
  assert.match(starts[0], /^python, \["-I", "-B", file, \.\.\.args\], \{ timeout: timeoutMs, maxBuffer: [^}]*shell: false, env: \{ PATH: /);
  assert.equal((source.match(/ctx\.runScript\(/g) || []).length, 1, "the script runner is called from one place");
  assert.match(source, /ctx\.runScript\(path\.join\(ctx\.scriptsDir, "replay_run\.py"\), \[slug, path\.join\(ctx\.seedDir, "replay", `\$\{slug\}\.json`\)\], 20000\)/);
  // The one outgoing call is ctx.fetch, made only in gatewayCall, to the gateway origin the gateway proved.
  assert.deepEqual([...source.matchAll(/([\w.]*)fetch\(/g)].map((m) => m[1]), ["ctx."]);
  // node:http is used only to serve: createServer, never a client call.
  assert.deepEqual([...source.matchAll(/\bhttp\.(\w+)/g)].map((m) => m[1]), ["createServer"]);
});

test("Demo mode state is the seed, says Demo data, and has one entry of each verdict", async () => {
  const { ctx } = demoCtx();
  const state = JSON.parse((await handle(ctx, { method: "GET", url: "/api/state", headers: local })).body);
  assert.equal(state.demo, true);
  assert.equal(state.label, "Demo data");
  assert.deepEqual(state.brief.entries.map((e) => e.verdict).sort(), ["alarm", "ignore", "watch"]);
  assert.deepEqual(state.targets.map((t) => t.id), ["workspace", "repo-demo-shop"]);
  assert.deepEqual(state.replays.map((r) => r.slug), ["axios", "keyv"]);
  assert.ok(state.nightlog.length > 0);
  assert.ok(state.changes.changes.length > 0);
});

test("the run button in Demo mode replays the seeded Round", async () => {
  const { data, ctx } = demoCtx();
  const res = await handle(ctx, { method: "POST", url: "/api/rounds/request", headers: local, body: "{}" });
  const body = JSON.parse(res.body);
  assert.equal(body.demo, true);
  assert.equal(body.label, "Demo data");
  assert.ok(body.round.steps.length > 0);
  assert.equal(fs.existsSync(path.join(data, "runtime", "request.json")), false);
});

test("turning Demo mode off shows no seeded value and names the next step", async () => {
  const { ctx } = demoCtx();
  await handle(ctx, { method: "PUT", url: "/api/config", headers: local, body: JSON.stringify({ demoMode: false }) });
  const state = JSON.parse((await handle(ctx, { method: "GET", url: "/api/state", headers: local })).body);
  assert.equal(state.demo, false);
  assert.deepEqual(state.targets, []);
  assert.equal(state.brief, null);
  assert.deepEqual(state.changes.changes, []);
  assert.equal(state.next, "Add a repository to watch or turn on the Workspace target.");
  assert.equal(JSON.stringify(state).includes("@demo/"), false);
  const res = await handle(ctx, { method: "POST", url: "/api/rounds/request", headers: local, body: "{}" });
  assert.equal(res.status, 202);
});

test("a first install opens in Demo mode", async () => {
  const { ctx } = demoCtx();
  const config = JSON.parse((await handle(ctx, { method: "GET", url: "/api/config", headers: local })).body);
  assert.equal(config.demoMode, true);
  assert.equal(config.sexton.command, "npx --yes sexton@0.1.0");
  assert.equal(config.hour, 6);
});
