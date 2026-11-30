// Brief intake and checks. Requirements 8.5, 8.7, 8.8, 9.1 to 9.3, 19.5. Property P12, 1000 runs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { buildBrief, intakeBriefs, judgeTimeouts, promoteBatch, wordCount, MAX_BRIEF_BYTES, JUDGE_TIMEOUT_MS } from "../../backend/server.mjs";
import { rng, pick, tmpData, ctxFor, stage, snapshotFor, standardFiles } from "./helpers.mjs";

const ID = "2026-11-28-1";
const NIGHT = "2026-11-28";
const NOW = Date.parse("2026-11-28T07:00:00Z");

function change(n) {
  return {
    id: `c${n}`.padEnd(64, "0"),
    target: "workspace",
    package: `pkg${n}`,
    kind: "new-install-script",
    from: "1.0.0",
    to: "1.1.0",
    signals: [
      { name: "newInstallScript", source: `https://registry.npmjs.org/pkg${n}`, fetchedAt: "2026-11-28T06:00:00.000Z", available: true },
      { name: "hasInstallScript", source: `https://registry.npmjs.org/pkg${n}`, fetchedAt: "2026-11-28T06:00:01.000Z", available: true },
      { name: "advisories", source: "https://api.osv.dev/v1/querybatch", fetchedAt: "2026-11-28T06:00:02.000Z", available: false, reason: "not reachable" },
    ],
  };
}

function judgeInput(count) {
  return { schema: 1, night: NIGHT, roundId: ID, round: { status: "complete", endedAt: "2026-11-28T06:05:00Z" }, counts: { material: count }, changes: Array.from({ length: count }, (_, i) => change(i)), keptQuiet: [], leftOut: 0 };
}

function goodEntry(c, verdict = "alarm") {
  const s = c.signals[0];
  return { changeId: c.id, verdict, reason: "An install script appeared in 1.1.0.", signal: s.name, sourceUrl: s.source, fetchedAt: s.fetchedAt };
}

async function setup(count = 2) {
  const data = tmpData();
  const ctx = ctxFor(data, { now: () => NOW });
  stage(data, ID, { "snapshot.json": snapshotFor(ID), "judge-input.json": judgeInput(count) });
  assert.equal(await promoteBatch(ctx, ID), "promoted");
  return { data, ctx, input: judgeInput(count) };
}

function dropBrief(data, value) {
  const file = path.join(data, "staging", ID, `brief-${NIGHT}.json`);
  fs.writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value));
  return file;
}

function stored(data) {
  return JSON.parse(fs.readFileSync(path.join(data, "snapshots", `brief-${ID}.json`), "utf8"));
}

test("a valid Brief is stored with the Judge's verdicts and proof", async () => {
  const { data, ctx, input } = await setup(2);
  dropBrief(data, { night: NIGHT, entries: [goodEntry(input.changes[0], "alarm"), goodEntry(input.changes[1], "ignore")], summary: "Two things." });
  assert.deepEqual(await intakeBriefs(ctx), { [ID]: "accepted" });
  const brief = stored(data);
  assert.equal(brief.writtenBy, "judge");
  assert.deepEqual(brief.entries.map((e) => e.verdict), ["alarm", "ignore"]);
  assert.equal(brief.entries[0].sourceUrl, input.changes[0].signals[0].source);
  assert.equal(brief.night, NIGHT);
  assert.equal(brief.roundStatus, "complete");
  assert.equal(brief.finishedAt, "2026-11-28T06:05:00Z");
  assert.equal(fs.existsSync(path.join(data, "staging", ID, `brief-${NIGHT}.json`)), false);
});

test("an entry the Judge left out is shown not judged, and an ignore is kept, not dropped", async () => {
  const { data, ctx, input } = await setup(3);
  dropBrief(data, { night: NIGHT, entries: [goodEntry(input.changes[1], "ignore")], summary: "One." });
  await intakeBriefs(ctx);
  const brief = stored(data);
  assert.deepEqual(brief.entries.map((e) => e.verdict), ["not-judged", "ignore", "not-judged"]);
});

test("a Brief that is not JSON, too big, or for another night is refused and every change is not judged", async () => {
  for (const bad of ["{ not json", JSON.stringify({ night: "2026-11-27", entries: [] }), JSON.stringify([1, 2]), "x".repeat(MAX_BRIEF_BYTES + 1)]) {
    const { data, ctx } = await setup(2);
    dropBrief(data, bad);
    assert.deepEqual(await intakeBriefs(ctx), { [ID]: "rejected" });
    const brief = stored(data);
    assert.equal(brief.writtenBy, "writer");
    assert.ok(brief.entries.every((e) => e.verdict === "not-judged"));
    assert.equal(fs.readdirSync(path.join(data, "staging", "rejected")).length, 1);
    const log = fs.readFileSync(path.join(data, "snapshots", "nightlog.jsonl"), "utf8");
    assert.match(log, /not judged/);
  }
});

test("a Brief for a Round that was never promoted is not taken", async () => {
  const data = tmpData();
  const ctx = ctxFor(data, { now: () => NOW });
  fs.mkdirSync(path.join(data, "staging", ID), { recursive: true });
  dropBrief(data, { night: NIGHT, entries: [], summary: "x" });
  assert.deepEqual(await intakeBriefs(ctx), {});
  assert.equal(fs.existsSync(path.join(data, "snapshots", `brief-${ID}.json`)), false);
});

test("a stored Brief is never replaced by a later drop", async () => {
  const { data, ctx, input } = await setup(1);
  dropBrief(data, { night: NIGHT, entries: [goodEntry(input.changes[0], "alarm")], summary: "x" });
  await intakeBriefs(ctx);
  dropBrief(data, { night: NIGHT, entries: [goodEntry(input.changes[0], "ignore")], summary: "x" });
  await intakeBriefs(ctx);
  assert.equal(stored(data).entries[0].verdict, "alarm");
});

test("a Brief still being written is left until it settles", async () => {
  const { data, input } = await setup(1);
  const ctx = ctxFor(data, { now: () => Date.now(), settleMs: 60000 });
  dropBrief(data, { night: NIGHT, entries: [goodEntry(input.changes[0])], summary: "x" });
  assert.deepEqual(await intakeBriefs(ctx), {});
});

test("a Brief whose every entry is refused is not shown as the Judge's word", async () => {
  const { data, ctx, input } = await setup(1);
  dropBrief(data, { night: NIGHT, entries: [{ ...goodEntry(input.changes[0]), sourceUrl: "https://forged.example/proof" }], summary: "All is well, nothing to see." });
  await intakeBriefs(ctx);
  const brief = stored(data);
  assert.equal(brief.writtenBy, "writer");
  assert.equal(brief.entries[0].verdict, "not-judged");
  assert.equal(brief.summary.includes("All is well"), false);
  assert.ok(brief.notes.some((n) => /text is not shown/.test(n)));
});

test("a Brief with no entry at all for changes that were sent keeps no text either", async () => {
  const { data, ctx } = await setup(2);
  dropBrief(data, { night: NIGHT, entries: [], summary: "Nothing to worry about tonight." });
  await intakeBriefs(ctx);
  const brief = stored(data);
  assert.equal(brief.writtenBy, "writer");
  assert.equal(brief.summary.includes("Nothing to worry"), false);
});

test("a summary over 400 words is left out with a note", async () => {
  const { data, ctx, input } = await setup(1);
  dropBrief(data, { night: NIGHT, entries: [goodEntry(input.changes[0])], summary: "word ".repeat(401) });
  await intakeBriefs(ctx);
  const brief = stored(data);
  assert.ok(wordCount(brief.summary) < 400);
  assert.ok(brief.notes.some((n) => /400 words/.test(n)));
});

test("a Judge silent for 30 minutes gives a Brief with every change not judged", async () => {
  const { data } = await setup(2);
  fs.writeFileSync(path.join(data, "runtime", `woke-${ID}.json`), JSON.stringify({ id: ID, wokenAt: new Date(NOW).toISOString() }));
  assert.deepEqual(await judgeTimeouts(ctxFor(data, { now: () => NOW + JUDGE_TIMEOUT_MS - 1 })), {});
  assert.deepEqual(await judgeTimeouts(ctxFor(data, { now: () => NOW + JUDGE_TIMEOUT_MS })), { [ID]: "timeout" });
  const brief = stored(data);
  assert.ok(brief.entries.every((e) => e.verdict === "not-judged" && /30 minutes/.test(e.reason)));
  assert.match(fs.readFileSync(path.join(data, "snapshots", "nightlog.jsonl"), "utf8"), /did not answer in 30 minutes/);
});

test("a wake marker with no readable time is treated as failed, not left waiting", async () => {
  const { data, ctx } = await setup(1);
  fs.writeFileSync(path.join(data, "runtime", `woke-${ID}.json`), JSON.stringify({ id: ID }));
  assert.deepEqual(await judgeTimeouts(ctx), { [ID]: "failed" });
});

test("a Brief that arrives after the timeout Brief is set aside and logged", async () => {
  const { data, ctx, input } = await setup(1);
  fs.writeFileSync(path.join(data, "runtime", `woke-${ID}.json`), JSON.stringify({ id: ID, failed: true }));
  await judgeTimeouts(ctx);
  dropBrief(data, { night: NIGHT, entries: [goodEntry(input.changes[0])], summary: "late" });
  await intakeBriefs(ctx);
  assert.equal(fs.existsSync(path.join(data, "staging", ID, `brief-${NIGHT}.json`)), false);
  assert.equal(stored(data).entries[0].verdict, "not-judged");
  assert.match(fs.readFileSync(path.join(data, "snapshots", "nightlog.jsonl"), "utf8"), /arrived after its Brief was stored/);
});

test("a Judge that could not be started gives the not judged Brief at once", async () => {
  const { data, ctx } = await setup(1);
  fs.writeFileSync(path.join(data, "runtime", `woke-${ID}.json`), JSON.stringify({ id: ID, failed: true }));
  assert.deepEqual(await judgeTimeouts(ctx), { [ID]: "failed" });
  assert.equal(stored(data).entries[0].verdict, "not-judged");
});

// P12. Random Briefs with random faults. An entry is shown with its verdict only when it names a sent change and
// its proof matches the evidence exactly. Every other change is "not judged". The app never makes up a verdict.
const FAULTS = ["none", "none", "none", "unknown-id", "bad-verdict", "other-url", "other-time", "other-signal", "long-reason", "empty-reason", "duplicate", "not-object", "time-not-iso", "missing-field", "signal-from-other-change", "unread-signal"];

function corrupt(random, entry, input, fault) {
  const e = { ...entry };
  switch (fault) {
    case "unknown-id":
      e.changeId = "f".repeat(64);
      break;
    case "bad-verdict":
      e.verdict = pick(random, ["ALARM", "panic", "", null, "not-judged"]);
      break;
    case "other-url":
      e.sourceUrl = "https://evil.example/proof";
      break;
    case "other-time":
      e.fetchedAt = "2026-11-28T06:00:00.001Z";
      break;
    case "other-signal":
      e.signal = "lastPublish";
      break;
    case "long-reason":
      e.reason = "x".repeat(401);
      break;
    case "empty-reason":
      e.reason = "";
      break;
    case "not-object":
      return pick(random, ["text", 7, null, ["a"]]);
    case "time-not-iso":
      e.fetchedAt = "yesterday";
      break;
    case "missing-field":
      delete e[pick(random, ["signal", "sourceUrl", "fetchedAt", "reason", "verdict", "changeId"])];
      break;
    case "signal-from-other-change": {
      const other = input.changes.find((c) => c.id !== e.changeId);
      const s = other ? other.signals[0] : { name: "x", source: "https://x.example", fetchedAt: "2026-01-01T00:00:00.000Z" };
      e.signal = s.name;
      e.sourceUrl = s.source;
      e.fetchedAt = s.fetchedAt;
      break;
    }
    case "unread-signal":
      e.signal = "advisories";
      e.sourceUrl = "https://api.osv.dev/v1/querybatch";
      e.fetchedAt = "2026-11-28T06:00:02.000Z";
      break;
    default:
      break;
  }
  return e;
}

test("P12 the Judge cannot invent proof or a verdict, 1000 runs", () => {
  const random = rng(1212);
  let accepted = 0;
  let refused = 0;
  for (let run = 0; run < 1000; run += 1) {
    const input = judgeInput(1 + Math.floor(random() * 5));
    const entries = [];
    for (const c of input.changes) {
      if (random() < 0.15) continue;
      const verdict = pick(random, ["alarm", "watch", "ignore"]);
      const signal = pick(random, c.signals.filter((s) => s.available));
      const base = { changeId: c.id, verdict, reason: "r".repeat(1 + Math.floor(random() * 400)), signal: signal.name, sourceUrl: signal.source, fetchedAt: signal.fetchedAt };
      const fault = pick(random, FAULTS);
      const entry = fault === "duplicate" ? base : corrupt(random, base, input, fault);
      entries.push(entry);
      if (fault === "duplicate") entries.push({ ...base, verdict: "ignore" });
    }
    if (random() < 0.3) {
      for (let i = entries.length - 1; i > 0; i -= 1) {
        const j = Math.floor(random() * (i + 1));
        [entries[i], entries[j]] = [entries[j], entries[i]];
      }
    }
    // After a shuffle, a duplicate's first copy may be the "ignore" one. Recompute the expected first valid entry.
    const firstValid = new Map();
    for (const e of entries) {
      if (!e || typeof e !== "object" || Array.isArray(e)) continue;
      const c = input.changes.find((x) => x.id === e.changeId);
      if (!c || firstValid.has(c.id)) continue;
      const proven = c.signals.some((s) => s.available && s.name === e.signal && s.source === e.sourceUrl && s.fetchedAt === e.fetchedAt);
      const valid = ["alarm", "watch", "ignore"].includes(e.verdict) && typeof e.reason === "string" && e.reason.length >= 1 && e.reason.length <= 400 && proven && !Number.isNaN(Date.parse(e.fetchedAt));
      if (valid) firstValid.set(c.id, e.verdict);
      else if (entries.filter((x) => x && x.changeId === c.id).length === 1) firstValid.set(c.id, null);
    }
    const brief = buildBrief({ judgeInput: input, candidate: { night: NIGHT, entries, summary: "s" }, now: NOW, writtenBy: "judge" });
    assert.equal(brief.entries.length, input.changes.length);
    for (const entry of brief.entries) {
      const c = input.changes.find((x) => x.id === entry.changeId);
      assert.ok(c, "a stored entry names only a sent change");
      if (entry.verdict === "not-judged") {
        refused += 1;
        assert.equal(entry.sourceUrl, null);
        assert.equal(entry.fetchedAt, null);
      } else {
        accepted += 1;
        assert.ok(["alarm", "watch", "ignore"].includes(entry.verdict));
        assert.ok(c.signals.some((s) => s.available && s.name === entry.signal && s.source === entry.sourceUrl && s.fetchedAt === entry.fetchedAt), "proof matches a readable signal of the evidence");
        const fromJudge = entries.find((e) => e && e.changeId === c.id && e.verdict === entry.verdict && e.sourceUrl === entry.sourceUrl);
        assert.ok(fromJudge, "the verdict came from the Judge");
      }
      const want = firstValid.get(c.id);
      if (want !== undefined) assert.equal(entry.verdict, want ?? "not-judged");
      else assert.equal(entry.verdict, "not-judged");
    }
  }
  assert.ok(accepted > 500 && refused > 500, `both sides reached: ${accepted} accepted, ${refused} refused`);
});

test("P12 a missing or broken candidate gives every change not judged and no invented verdict", () => {
  const input = judgeInput(3);
  for (const candidate of [null, {}, { entries: "x" }, { entries: [] }]) {
    const brief = buildBrief({ judgeInput: input, candidate, now: NOW, writtenBy: "writer", reason: "why" });
    assert.ok(brief.entries.every((e) => e.verdict === "not-judged"));
  }
});

test("what could not be read is kept beside the Judge's entries, never judged, and a malformed list is left out with a note", async () => {
  const { buildBrief: build, unreadableProblem, templateBriefProblem } = await import("../../backend/server.mjs");
  const item = { changeId: "u".repeat(64), target: "repo-hsiddhu2-sexton-demo", label: "hsiddhu2/sexton-demo", package: "*", kind: "target-unavailable", reason: "the scan did not finish in 300 seconds", reasonKind: "timeout", at: "2026-11-29T18:05:00Z" };
  const judgeInput = { night: "2026-11-29", roundId: "2026-11-29-9", round: { status: "partial" }, changes: [], unreadable: [item] };
  const kept = build({ judgeInput, candidate: null, now: 0, writtenBy: "judge" });
  assert.deepEqual(kept.unreadable, [item]);
  assert.deepEqual(kept.entries, []);
  const bad = build({ judgeInput: { ...judgeInput, unreadable: [{ ...item, kind: "state-changed" }] }, candidate: null, now: 0, writtenBy: "judge" });
  assert.deepEqual(bad.unreadable, []);
  assert.ok(bad.notes.some((n) => /could not be read, so it is left out/.test(n)));
  assert.equal(unreadableProblem([{ ...item, reason: "x".repeat(201) }]), "an unreadable item has no short reason and time");
  const template = { kind: "quiet", writtenBy: "template", entries: [], summary: "s", firstLook: [], unreadable: [{ ...item, kind: "advisory-added" }], night: "2026-11-29" };
  assert.throws(() => templateBriefProblem(template, "2026-11-29"), /unknown kind/);
});

test("the state document says how many times a night was tried and whether it was closed as could not be read", async () => {
  const { handle, promoteAll, writeAtomic } = await import("../../backend/server.mjs");
  const data = tmpData();
  const ctx = ctxFor(data);
  await writeAtomic(fs.promises, path.join(data, "config", "config.json"), JSON.stringify({ demoMode: false }));
  const id = "2026-11-28-3";
  const files = standardFiles(id);
  const unread = { id: "repo-hsiddhu2-sexton-demo", kind: "repository", label: "hsiddhu2/sexton-demo", status: "unavailable", reason: "the scan did not finish in 300 seconds", reasonKind: "timeout", packages: [] };
  files["snapshot.json"] = { ...snapshotFor(id, "partial", [unread]), round: { ...snapshotFor(id).round, trigger: "retry", status: "partial", attempt: 3, closed: true } };
  files["brief.json"] = { schema: 1, kind: "quiet", night: "2026-11-28", roundId: id, writtenBy: "template", entries: [], summary: "s", firstLook: [], keptQuiet: [], leftOut: 0, unreadable: [], notes: [] };
  stage(data, id, files);
  await promoteAll(ctx);
  const state = JSON.parse((await handle(ctx, { method: "GET", url: "/api/state", headers: { host: "127.0.0.1:4000" }, body: "" })).body);
  const round = state.history.find((r) => r.id === id);
  assert.deepEqual([round.attempt, round.closed, round.unreadable], [3, true, ["hsiddhu2/sexton-demo"]]);
  fs.rmSync(data, { recursive: true, force: true });
});

test("packages that could not be compared tonight are kept beside the entries, never judged, and a malformed list is left out", async () => {
  const { buildBrief: build, notComparableProblem, templateBriefProblem } = await import("../../backend/server.mjs");
  const item = { changeId: "n".repeat(64), target: "repo-hsiddhu2-sexton-demo", label: "hsiddhu2/sexton-demo", package: "request", signals: ["deprecated", "lastPublish"], nights: 1, lastReadNight: "2026-11-29" };
  const judgeInput = { night: "2026-11-30", roundId: "2026-11-30-2", round: { status: "complete" }, changes: [], notComparable: [item] };
  assert.deepEqual(build({ judgeInput, candidate: null, now: 0, writtenBy: "judge" }).notComparable, [item]);
  const bad = build({ judgeInput: { ...judgeInput, notComparable: [{ ...item, signals: "deprecated" }] }, candidate: null, now: 0, writtenBy: "judge" });
  assert.deepEqual(bad.notComparable, []);
  assert.ok(bad.notes.some((n) => /could not be compared tonight could not be read/.test(n)));
  assert.equal(notComparableProblem([{ ...item, nights: 0 }]), "a notComparable item has no count of nights");
  assert.throws(() => templateBriefProblem({ kind: "quiet", writtenBy: "template", entries: [], summary: "s", firstLook: [], notComparable: [{ ...item, package: 3 }] }, "2026-11-30"), /no package/);
});
