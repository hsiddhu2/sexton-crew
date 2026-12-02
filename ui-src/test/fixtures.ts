import fs from "node:fs";
import path from "node:path";
import type { StateDoc } from "../src/types";
import type { Transport } from "../src/api";

export const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "..");
export const SEED = path.join(ROOT, "seed");

export function seedJson<T = unknown>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(SEED, name), "utf8")) as T;
}

export const CONFIG = { demoMode: true, repositories: [], workspaceTarget: false, workspaceFolders: [], sexton: { command: "npx --yes sexton@0.1.1" }, timezone: "UTC", hour: 6 };

// The state document the Writer serves in Demo mode, built from the real seed files.
export function demoState(): StateDoc {
  return {
    now: "2026-11-28T07:00:00Z",
    config: CONFIG,
    demo: true,
    label: "Demo data",
    targets: seedJson("targets.json"),
    changes: seedJson("changes.json"),
    brief: seedJson("brief.json"),
    nightlog: seedJson("nightlog.json"),
    quiet: seedJson<{ keptQuiet: { change: { package: string; target: string; kind: string }; waiver: { id: string; reason: string; expiresAt: string } }[] }>("brief.json").keptQuiet.map((k) => ({ id: k.waiver.id, package: k.change.package, target: k.change.target, kind: k.change.kind, reason: k.waiver.reason, expiresAt: k.waiver.expiresAt })),
    replays: [
      { slug: "axios", title: seedJson<{ replay: { title: string } }>("replay/axios.json").replay.title },
      { slug: "keyv", title: seedJson<{ replay: { title: string } }>("replay/keyv.json").replay.title },
    ],
  } as StateDoc;
}

// A transport that answers like the Writer and records every path it was asked for.
export function fakeTransport(routes: Record<string, unknown | ((init?: RequestInit) => unknown)>) {
  const calls: { path: string; method: string; body?: string }[] = [];
  const transport: Transport = {
    async raw(p: string, init?: RequestInit) {
      calls.push({ path: p, method: init?.method ?? "GET", body: init?.body as string | undefined });
      const key = `${init?.method ?? "GET"} ${p}`;
      const answer = key in routes ? routes[key] : undefined;
      if (answer === undefined) return new Response(JSON.stringify({ error: "No such route." }), { status: 404 });
      const value = typeof answer === "function" ? (answer as (i?: RequestInit) => unknown)(init) : answer;
      if (value instanceof Response) return value;
      return new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
    },
  };
  return { transport, calls };
}
