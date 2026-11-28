import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { layout, makeContext, sha256 } from "../../backend/server.mjs";

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick(random, list) {
  return list[Math.floor(random() * list.length)];
}

export function tmpData() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vigil-test-"));
  for (const name of ["evidence", "snapshots", "config", "staging", "runtime"]) fs.mkdirSync(path.join(dir, name), { recursive: true });
  return dir;
}

export function ctxFor(dataDir, extra = {}) {
  return makeContext({ dataDir, seedDir: path.join(path.dirname(new URL(import.meta.url).pathname), "seed"), now: () => Date.parse("2026-11-28T07:00:00Z"), gatewayOrigin: "", timezone: "Europe/London", settleMs: 0, ...extra });
}

export function snapshotFor(id, status = "complete", targets) {
  return {
    schema: 1,
    night: id.slice(0, 10),
    round: { id, trigger: "scheduled", startedAt: "2026-11-28T06:00:00Z", endedAt: "2026-11-28T06:01:00Z", status },
    targets: targets || [{ id: "workspace", kind: "workspace", label: "Workspace", status: "ok", packages: [] }],
  };
}

// Stage a batch the way the Round script does: files, then manifest.json, then READY.
export function stage(dataDir, id, files) {
  const dir = path.join(dataDir, "staging", id);
  fs.mkdirSync(dir, { recursive: true });
  const list = [];
  for (const [name, value] of Object.entries(files)) {
    const bytes = Buffer.from(typeof value === "string" ? value : JSON.stringify(value));
    fs.writeFileSync(path.join(dir, name), bytes);
    list.push({ name, size: bytes.length, sha256: sha256(bytes) });
  }
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ batch: id, createdAt: "2026-11-28T06:01:00Z", files: list }));
  fs.writeFileSync(path.join(dir, "READY"), "");
  return dir;
}

export function standardFiles(id) {
  return {
    "scan-workspace.json": { report: { packages: [] } },
    "snapshot.json": snapshotFor(id),
    "changes.json": { night: id.slice(0, 10), roundId: id, changes: [] },
    "nightlog.json": [{ at: "2026-11-28T06:01:00Z", level: "info", text: "Round finished." }],
  };
}

export function walkFiles(dir) {
  const out = [];
  const go = (d) => {
    for (const name of fs.existsSync(d) ? fs.readdirSync(d) : []) {
      const full = path.join(d, name);
      if (fs.statSync(full).isDirectory()) go(full);
      else out.push(full);
    }
  };
  go(dir);
  return out;
}

export { layout };
