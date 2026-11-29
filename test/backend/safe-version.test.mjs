// The safe version. Requirement 9.8. It comes from the evidence, the Judge may name it, and the checks verify it.
import test from "node:test";
import assert from "node:assert/strict";
import { buildBrief, entryProblems } from "../../backend/server.mjs";

const SIGNAL = { name: "deprecated", source: "https://registry.npmjs.org/uuid", fetchedAt: "2026-11-28T15:45:45.899Z", available: true };
const CHANGE = { id: "d".repeat(64), target: "repo-demo", package: "uuid", kind: "state-changed", from: "Alive", to: "Dead", signals: [SIGNAL], remedy: { kind: "bump", status: "proposed", summary: "Bump uuid from 9.0.1 to 11.1.1", safeVersion: "11.1.1" } };
const INPUT = { night: "2026-11-28", roundId: "2026-11-28-1", round: { status: "complete", endedAt: "2026-11-28T15:46:00Z" }, changes: [CHANGE] };
const entry = (extra = {}) => ({ changeId: CHANGE.id, verdict: "watch", reason: "deprecated is true. Move to 11.1.1.", signal: SIGNAL.name, sourceUrl: SIGNAL.source, fetchedAt: SIGNAL.fetchedAt, ...extra });

test("a Brief that names the safe version of the evidence is stored with it", () => {
  const brief = buildBrief({ judgeInput: INPUT, candidate: { night: INPUT.night, entries: [entry({ safeVersion: "11.1.1" })], summary: "One watch." }, now: 0, writtenBy: "judge" });
  assert.deepEqual([brief.entries[0].verdict, brief.entries[0].safeVersion, brief.entries[0].remedySummary], ["watch", "11.1.1", "Bump uuid from 9.0.1 to 11.1.1"]);
});

test("a safe version that is not in the evidence is refused", () => {
  assert.deepEqual(entryProblems(entry({ safeVersion: "12.0.0" }), new Map([[CHANGE.id, CHANGE]]), new Map()), ["An entry named a safe version that is not in the evidence."]);
  const brief = buildBrief({ judgeInput: INPUT, candidate: { night: INPUT.night, entries: [entry({ safeVersion: "12.0.0" })], summary: "x" }, now: 0, writtenBy: "judge" });
  assert.equal(brief.entries[0].verdict, "not-judged");
  assert.equal(brief.entries[0].safeVersion, "11.1.1", "the page still shows the evidence's own safe version");
});

test("a change with no safe version takes none, whatever the Judge wrote", () => {
  const plain = { ...CHANGE, remedy: { kind: "bump", status: "no-safe-version", summary: "No change proposed", safeVersion: null } };
  const input = { ...INPUT, changes: [plain] };
  assert.ok(entryProblems(entry({ safeVersion: "1.0.0" }), new Map([[plain.id, plain]]), new Map()).length);
  const brief = buildBrief({ judgeInput: input, candidate: { night: INPUT.night, entries: [entry()], summary: "x" }, now: 0, writtenBy: "judge" });
  assert.equal(brief.entries[0].verdict, "watch");
  assert.equal("safeVersion" in brief.entries[0], false);
});
