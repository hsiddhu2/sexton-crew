// The alarm note on the morning-brief channel. Requirement 9.5, design F23.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { notifyAlarms, triggerRounds } from "../../backend/server.mjs";
import { tmpData, ctxFor } from "./helpers.mjs";

const SECRET = "s".repeat(43);
const ORIGIN = "http://127.0.0.1:5476";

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

function storeBrief(data, id, verdicts) {
  const entries = verdicts.map((v, i) => ({ changeId: `c${i}`, target: "workspace", package: `p${i}`, kind: "state-changed", verdict: v, reason: "r" }));
  fs.writeFileSync(path.join(data, "snapshots", `brief-${id}.json`), JSON.stringify({ night: id.slice(0, 10), entries }));
}

test("one note per Round with an alarm, never a second, none without an alarm", async () => {
  const gw = fakeGateway({ "POST /api/apps/sexton-vigil/token": [200, { token: "tok" }], "POST /api/notifications/push": [200, { ok: true }] });
  const data = tmpData();
  const ctx = ctxFor(data, { gateway: { origin: ORIGIN, secret: SECRET }, fetch: gw.fetch });
  storeBrief(data, "2026-11-28-1", ["alarm", "watch", "alarm"]);
  storeBrief(data, "2026-11-28-2", ["watch", "ignore"]);
  assert.deepEqual(await notifyAlarms(ctx), { "2026-11-28-1": "sent" });
  assert.deepEqual(await notifyAlarms(ctx), {});
  const pushes = gw.calls.filter((c) => c.path === "/api/notifications/push");
  assert.equal(pushes.length, 1);
  assert.deepEqual(Object.keys(pushes[0].body).sort(), ["body", "channel", "group_key", "title", "url"]);
  assert.equal(pushes[0].body.channel, "morning-brief");
  assert.match(pushes[0].body.title, /2 alarms/);
  assert.equal(pushes[0].body.group_key, "sexton-vigil:2026-11-28-1");
  assert.equal(pushes[0].body.url, "/apps/sexton-vigil");
});

test("a note the gateway cannot take now is tried again, and a refused one is logged once", async () => {
  let status = 503;
  const gw = fakeGateway({ "POST /api/apps/sexton-vigil/token": [200, { token: "tok" }], "POST /api/notifications/push": () => [status, {}] });
  const data = tmpData();
  const ctx = ctxFor(data, { gateway: { origin: ORIGIN, secret: SECRET }, fetch: gw.fetch });
  storeBrief(data, "2026-11-28-1", ["alarm"]);
  assert.deepEqual(await notifyAlarms(ctx), { "2026-11-28-1": "later" });
  status = 400;
  assert.deepEqual(await notifyAlarms(ctx), { "2026-11-28-1": "refused" });
  assert.deepEqual(await notifyAlarms(ctx), {});
  assert.match(fs.readFileSync(path.join(data, "snapshots", "nightlog.jsonl"), "utf8"), /refused by the gateway \(400\)/);
});

test("a token refusal, the rate limit and a failed exchange are tried again later", async () => {
  for (const [route, status] of [["POST /api/notifications/push", 429], ["POST /api/notifications/push", 401], ["POST /api/apps/sexton-vigil/token", 403]]) {
    const routes = { "POST /api/apps/sexton-vigil/token": [200, { token: "tok" }], "POST /api/notifications/push": [200, {}] };
    routes[route] = [status, {}];
    const gw = fakeGateway(routes);
    const data = tmpData();
    storeBrief(data, "2026-11-28-1", ["alarm"]);
    assert.deepEqual(await notifyAlarms(ctxFor(data, { gateway: { origin: ORIGIN, secret: SECRET }, fetch: gw.fetch })), { "2026-11-28-1": "later" }, `${route} ${status}`);
    assert.equal(fs.existsSync(path.join(data, "runtime", "notified-2026-11-28-1.json")), false);
  }
  const thrown = tmpData();
  storeBrief(thrown, "2026-11-28-1", ["alarm"]);
  const fetch = async () => {
    throw new Error("down");
  };
  assert.deepEqual(await notifyAlarms(ctxFor(thrown, { gateway: { origin: ORIGIN, secret: SECRET }, fetch })), { "2026-11-28-1": "later" });
});

test("an old alarm Brief is marked without a note, and a Brief with missing fields still reads plainly", async () => {
  const gw = fakeGateway({ "POST /api/apps/sexton-vigil/token": [200, { token: "tok" }], "POST /api/notifications/push": [200, {}] });
  const data = tmpData();
  storeBrief(data, "2026-11-20-1", ["alarm"]);
  fs.writeFileSync(path.join(data, "snapshots", "brief-2026-11-28-1.json"), JSON.stringify({ night: "2026-11-28", entries: [{ verdict: "alarm" }] }));
  assert.deepEqual(await notifyAlarms(ctxFor(data, { gateway: { origin: ORIGIN, secret: SECRET }, fetch: gw.fetch })), { "2026-11-20-1": "skipped", "2026-11-28-1": "sent" });
  const push = gw.calls.find((c) => c.path === "/api/notifications/push");
  assert.equal(push.body.body, "a package in a target: see the Brief");
});

test("the Writer calls only the gateway origin it was given", async () => {
  const seen = [];
  const fetch = async (url) => {
    seen.push(new URL(url).origin);
    return { status: 200, json: async () => ({ token: "t" }) };
  };
  const data = tmpData();
  storeBrief(data, "2026-11-28-1", ["alarm"]);
  await notifyAlarms(ctxFor(data, { gateway: { origin: ORIGIN, secret: SECRET }, fetch }));
  await triggerRounds(ctxFor(data, { gateway: { origin: ORIGIN, secret: SECRET }, fetch }));
  assert.ok(seen.length > 0);
  assert.deepEqual([...new Set(seen)], [ORIGIN]);
});
