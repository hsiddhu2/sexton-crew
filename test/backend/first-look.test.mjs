// The Writer's checks of a template Brief. Requirements 9.6 and 9.7.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { promoteBatch, firstLookProblem } from "../../backend/server.mjs";
import { tmpData, ctxFor, stage, snapshotFor } from "./helpers.mjs";

const ID = "2026-11-28-1";
const part = { target: "t", label: "t", status: "ok", counts: { Possessed: 0, Dead: 1, Haunted: 0 }, scanned: 3, packages: [{ name: "p", version: "1.0.0", state: "Dead", reason: "installed version is deprecated", proof: [{ signal: "deprecated", source: "https://registry.npmjs.org/p", fetchedAt: "2026-11-28T06:00:00.000Z" }] }] };

function brief(extra) {
  return { night: "2026-11-28", writtenBy: "template", entries: [], summary: "s", ...extra };
}

async function promote(value) {
  const data = tmpData();
  stage(data, ID, { "snapshot.json": snapshotFor(ID), "brief.json": value });
  const outcome = await promoteBatch(ctxFor(data), ID);
  const file = path.join(data, "snapshots", `brief-${ID}.json`);
  return { outcome, stored: fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null };
}

test("a first-look Brief is stored with its kind and parts", async () => {
  const { outcome, stored } = await promote(brief({ kind: "first-look", firstLook: [part] }));
  assert.equal(outcome, "promoted");
  assert.equal(stored.kind, "first-look");
  assert.deepEqual(stored.firstLook, [part]);
});

test("a quiet Brief is stored with no parts", async () => {
  const { outcome, stored } = await promote(brief({ kind: "quiet", firstLook: [] }));
  assert.equal(outcome, "promoted");
  assert.equal(stored.kind, "quiet");
});

test("a template Brief with a wrong kind or shape is refused", async () => {
  const bad = [
    brief({}),
    brief({ kind: "judged" }),
    brief({ kind: "first-look", firstLook: [] }),
    brief({ kind: "quiet", firstLook: [part] }),
    brief({ kind: "first-look", firstLook: [{ ...part, packages: [{ ...part.packages[0], state: "Alive" }] }] }),
    brief({ kind: "first-look", firstLook: [{ ...part, packages: [{ ...part.packages[0], proof: [{ signal: "x" }] }] }] }),
    brief({ kind: "first-look", firstLook: [{ ...part, status: "unavailable" }] }),
  ];
  for (const value of bad) {
    const { outcome, stored } = await promote(value);
    assert.equal(outcome, "rejected", JSON.stringify(value).slice(0, 120));
    assert.equal(stored, null);
  }
});

test("the part check accepts an unreadable target with no packages", () => {
  assert.equal(firstLookProblem([{ target: "t", label: "t", status: "unavailable", reason: "x", packages: [] }]), null);
  assert.notEqual(firstLookProblem("x"), null);
  assert.notEqual(firstLookProblem(Array.from({ length: 21 }, () => part)), null);
});
