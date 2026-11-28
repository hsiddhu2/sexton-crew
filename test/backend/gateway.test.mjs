// The Writer and the gateway: the proxy signature, the run button's trigger, the alarm note. Requirements 9.5, 11.3.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gatewayFrom, handle, triggerRounds, verifyProxy, sha256 } from "../../backend/server.mjs";
import { rng, tmpData, ctxFor } from "./helpers.mjs";

const SECRET = "s".repeat(43);
const ORIGIN = "http://127.0.0.1:5476";
const PROOF = crypto.createHmac("sha256", SECRET).update(ORIGIN).digest("hex");
const NOW = Date.parse("2026-11-28T07:00:00Z");

function sign(method, target, body, ts = Math.floor(NOW / 1000), secret = SECRET) {
  const mac = crypto.createHmac("sha256", secret).update(`${ts}:${method}:${target}:${sha256(Buffer.from(body))}`).digest("hex");
  return `${ts}:${mac}`;
}

function fakeGateway(routes) {
  const calls = [];
  const fetch = async (url, init) => {
    const u = new URL(url);
    calls.push({ method: init.method, path: u.pathname, token: u.searchParams.get("token"), secret: init.headers["X-App-Secret"], body: init.body ? JSON.parse(init.body) : undefined });
    const answer = routes[`${init.method} ${u.pathname}`] ?? [404, {}];
    const [status, data] = typeof answer === "function" ? answer() : answer;
    return { status, json: async () => data };
  };
  return { fetch, calls };
}

test("the gateway origin is trusted only with a valid proof on loopback", () => {
  assert.deepEqual(gatewayFrom({ KIROCREW_GATEWAY_ORIGIN: ORIGIN, KIROCREW_PROXY_SECRET: SECRET, KIROCREW_GATEWAY_ORIGIN_PROOF: PROOF }), { origin: ORIGIN, secret: SECRET });
  assert.equal(gatewayFrom({ KIROCREW_GATEWAY_ORIGIN: ORIGIN, KIROCREW_PROXY_SECRET: SECRET, KIROCREW_GATEWAY_ORIGIN_PROOF: "0".repeat(64) }), null);
  const evil = "http://evil.example:5476";
  const evilProof = crypto.createHmac("sha256", SECRET).update(evil).digest("hex");
  assert.equal(gatewayFrom({ KIROCREW_GATEWAY_ORIGIN: evil, KIROCREW_PROXY_SECRET: SECRET, KIROCREW_GATEWAY_ORIGIN_PROOF: evilProof }), null);
  assert.equal(gatewayFrom({}), null);
});

test("a signed request is accepted and every changed part of it is refused, 1000 runs", () => {
  const random = rng(2222);
  for (let run = 0; run < 1000; run += 1) {
    const method = random() < 0.5 ? "GET" : "PUT";
    const target = `/api/${random() < 0.5 ? "state" : "config"}?n=${Math.floor(random() * 99)}`;
    const body = method === "PUT" ? JSON.stringify({ hour: Math.floor(random() * 24) }) : "";
    const header = sign(method, target, body);
    const args = { method, target, body: Buffer.from(body), secret: SECRET, now: NOW };
    assert.equal(verifyProxy(header, args), true);
    const fault = Math.floor(random() * 6);
    const bad = [
      () => verifyProxy(header, { ...args, method: method === "GET" ? "PUT" : "GET" }),
      () => verifyProxy(header, { ...args, target: target + "x" }),
      () => verifyProxy(header, { ...args, body: Buffer.from(body + " ") }),
      () => verifyProxy(sign(method, target, body, Math.floor(NOW / 1000) - 61), args),
      () => verifyProxy(sign(method, target, body, undefined, "other-secret"), args),
      () => verifyProxy(header.replace(/.$/, (c) => (c === "0" ? "1" : "0")), args),
    ][fault]();
    assert.equal(bad, false, `fault ${fault}`);
  }
  assert.equal(verifyProxy(undefined, { method: "GET", target: "/", body: Buffer.alloc(0), secret: SECRET, now: NOW }), false);
  assert.equal(verifyProxy("x", { method: "GET", target: "/", body: Buffer.alloc(0), secret: "", now: NOW }), false);
});

test("with a proxy secret the Writer answers only signed requests, health excepted", async () => {
  const ctx = ctxFor(tmpData(), { proxySecret: SECRET, wallNow: () => NOW, seedDir: path.join(path.dirname(new URL(import.meta.url).pathname), "..", "..", "seed") });
  const headers = { host: "127.0.0.1:9100" };
  assert.equal((await handle(ctx, { method: "GET", url: "/api/state", headers })).status, 403);
  assert.equal((await handle(ctx, { method: "GET", url: "/health", headers })).status, 200);
  const ok = await handle(ctx, { method: "GET", url: "/api/state", headers: { ...headers, "x-kirocrew-proxy": sign("GET", "/api/state", "") } });
  assert.equal(ok.status, 200);
  const body = JSON.stringify({ hour: 7 });
  const put = await handle(ctx, { method: "PUT", url: "/api/config", headers: { ...headers, "content-type": "application/json", "x-kirocrew-proxy": sign("PUT", "/api/config", body) }, body, rawBody: Buffer.from(body) });
  assert.equal(put.status, 200);
  const forged = await handle(ctx, { method: "PUT", url: "/api/config", headers: { ...headers, "content-type": "application/json", "x-kirocrew-proxy": sign("PUT", "/api/config", body) }, body: JSON.stringify({ hour: 1 }), rawBody: Buffer.from(JSON.stringify({ hour: 1 })) });
  assert.equal(forged.status, 403);
  // Seen on Kiro Crew 0.13.1: the gateway forwards the browser's Origin, which names localhost, while its own origin names 127.0.0.1.
  const browserCtx = ctxFor(tmpData(), { proxySecret: SECRET, wallNow: () => NOW, gatewayOrigin: "http://127.0.0.1:5476" });
  const fromPage = await handle(browserCtx, { method: "PUT", url: "/api/config", headers: { ...headers, origin: "http://localhost:5476", "content-type": "application/json", "x-kirocrew-proxy": sign("PUT", "/api/config", body) }, body, rawBody: Buffer.from(body) });
  assert.equal(fromPage.status, 200);
  const unsignedFromPage = await handle(browserCtx, { method: "PUT", url: "/api/config", headers: { ...headers, origin: "http://localhost:5476", "content-type": "application/json" }, body, rawBody: Buffer.from(body) });
  assert.equal(unsignedFromPage.status, 403);
  const plain = await handle(browserCtx, { method: "PUT", url: "/api/config", headers: { ...headers, "content-type": "text/plain", "x-kirocrew-proxy": sign("PUT", "/api/config", body) }, body, rawBody: Buffer.from(body) });
  assert.equal(plain.status, 403);
});

test("the run button writes the marker and starts the rounds job by name", async () => {
  const gw = fakeGateway({
    "POST /api/apps/sexton-vigil/token": [200, { token: "tok" }],
    "GET /api/crons": [200, [{ id: "aaaa1111", name: "other-app/other" }, { id: "62d8b91c", name: "sexton-vigil/sexton-vigil-rounds" }]],
    "POST /api/crons/62d8b91c/run": [200, { ok: true }],
  });
  const data = tmpData();
  const ctx = ctxFor(data, { gateway: { origin: ORIGIN, secret: SECRET }, fetch: gw.fetch });
  fs.writeFileSync(path.join(data, "config", "config.json"), JSON.stringify({ demoMode: false, workspaceTarget: true }));
  const res = await handle(ctx, { method: "POST", url: "/api/rounds/request", headers: { host: "127.0.0.1:1", "content-type": "application/json" }, body: "{}" });
  assert.equal(res.status, 202);
  assert.deepEqual(JSON.parse(res.body), { requested: true, started: true, reason: null });
  // Seen live: the job took the marker while the Writer was still answering. A started job leaves no second marker behind.
  const marker = JSON.parse(fs.readFileSync(path.join(data, "runtime", "request.json"), "utf8"));
  assert.equal(marker.reason, undefined);
  assert.deepEqual(gw.calls.map((c) => `${c.method} ${c.path}`), ["POST /api/apps/sexton-vigil/token", "GET /api/crons", "POST /api/crons/62d8b91c/run"]);
  assert.equal(gw.calls[0].secret, SECRET);
  assert.equal(gw.calls[1].token, "tok");
});

test("a job that takes the marker while the Writer answers leaves no marker behind", async () => {
  const data = tmpData();
  const gw = fakeGateway({
    "POST /api/apps/sexton-vigil/token": [200, { token: "tok" }],
    "GET /api/crons": [200, { jobs: [{ id: "j1", name: "sexton-vigil/sexton-vigil-rounds" }] }],
    "POST /api/crons/j1/run": () => {
      fs.rmSync(path.join(data, "runtime", "request.json"));
      return [200, { ok: true }];
    },
  });
  const ctx = ctxFor(data, { gateway: { origin: ORIGIN, secret: SECRET }, fetch: gw.fetch });
  fs.writeFileSync(path.join(data, "config", "config.json"), JSON.stringify({ demoMode: false, workspaceTarget: true }));
  const res = await handle(ctx, { method: "POST", url: "/api/rounds/request", headers: { host: "127.0.0.1:1", "content-type": "application/json" }, body: "{}" });
  assert.equal(JSON.parse(res.body).started, true);
  assert.equal(fs.existsSync(path.join(data, "runtime", "request.json")), false);
});

test("the state says when the latest round still waits for the Judge", async () => {
  const data = tmpData();
  const ctx = ctxFor(data);
  fs.writeFileSync(path.join(data, "config", "config.json"), JSON.stringify({ demoMode: false, workspaceTarget: true }));
  const { stateDocument } = await import("../../backend/server.mjs");
  fs.writeFileSync(path.join(data, "runtime", "woke-2026-11-28-2.json"), JSON.stringify({ id: "2026-11-28-2", wokenAt: "2026-11-28T06:01:00Z" }));
  assert.deepEqual((await stateDocument(ctx)).judging, { roundId: "2026-11-28-2", wokenAt: "2026-11-28T06:01:00Z" });
  fs.writeFileSync(path.join(data, "runtime", "woke-2026-11-28-3.json"), JSON.stringify({ id: "2026-11-28-3", failed: true }));
  assert.equal((await stateDocument(ctx)).judging, null, "a failed wake is not a Judge at work");
  fs.rmSync(path.join(data, "runtime", "woke-2026-11-28-3.json"));
  fs.writeFileSync(path.join(data, "snapshots", "brief-2026-11-28-2.json"), "{}");
  assert.equal((await stateDocument(ctx)).judging, null);
});

test("a run button with no gateway says the rounds start at the next hour", async () => {
  assert.match((await triggerRounds(ctxFor(tmpData(), { gateway: null }))).reason, /next hour/);
  const data = tmpData();
  const ctx = ctxFor(data, { gateway: null });
  fs.writeFileSync(path.join(data, "config", "config.json"), JSON.stringify({ demoMode: false, workspaceTarget: true }));
  await handle(ctx, { method: "POST", url: "/api/rounds/request", headers: { host: "127.0.0.1:1", "content-type": "application/json" }, body: "{}" });
  const marker = JSON.parse(fs.readFileSync(path.join(data, "runtime", "request.json"), "utf8"));
  assert.match(marker.reason, /next hour/);
  const health = JSON.parse((await handle(ctx, { method: "GET", url: "/health", headers: {} })).body);
  assert.deepEqual(health, { status: "ok", signedRequests: false, gateway: false });
  const gw = fakeGateway({ "POST /api/apps/sexton-vigil/token": [403, {}] });
  assert.equal((await triggerRounds(ctxFor(tmpData(), { gateway: { origin: ORIGIN, secret: SECRET }, fetch: gw.fetch }))).ok, false);
  const busy = fakeGateway({ "POST /api/apps/sexton-vigil/token": [200, { token: "t" }], "GET /api/crons": [200, { jobs: [{ id: "x", name: "sexton-vigil-rounds" }] }], "POST /api/crons/x/run": [409, {}] });
  assert.equal((await triggerRounds(ctxFor(tmpData(), { gateway: { origin: ORIGIN, secret: SECRET }, fetch: busy.fetch }))).ok, true);
});
