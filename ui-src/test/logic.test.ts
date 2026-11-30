import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { clip, MAX_OUTSIDE_CHARS } from "../src/logic/clip";
import { nightRows, staleNotice } from "../src/logic/nights";
import { runView, RUN_LABEL } from "../src/logic/run-state";
import { groupBrief, briefTitle, briefKind } from "../src/logic/brief-groups";
import { workspaceView, versionSourceText, REGISTRY_TODAY_TEXT } from "../src/logic/workspace-view";
import type { Brief, HistoryRound, Target } from "../src/types";

const round = (id: string, status = "complete", endedAt = `${id.slice(0, 10)}T06:05:00Z`): HistoryRound => ({ id, night: id.slice(0, 10), status, endedAt, brief: null });

describe("clip (Requirement 10.8)", () => {
  it("never returns more than the limit and marks every cut", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 1200 }), (s) => {
        const out = clip(s);
        expect(Array.from(out.text).length).toBeLessThanOrEqual(MAX_OUTSIDE_CHARS);
        expect(out.cut).toBe(Array.from(s).length > MAX_OUTSIDE_CHARS);
        if (!out.cut) expect(out.text).toBe(s);
      }),
      { numRuns: 100 },
    );
  });
});

describe("missed nights and the stale notice (Requirement 13)", () => {
  it("names a night with no round as missed and never invents one", () => {
    const rows = nightRows([round("2026-11-25-1"), round("2026-11-27-1"), round("2026-11-27-2")], new Date("2026-11-28T09:00:00Z"), "UTC", 6);
    expect(rows.map((r) => [r.night, r.missed, r.rounds.length])).toEqual([
      ["2026-11-28", true, 0],
      ["2026-11-27", false, 2],
      ["2026-11-26", true, 0],
      ["2026-11-25", false, 1],
    ]);
  });

  it("shows at most 14 nights and none before the first round, for any history", () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.integer({ min: 0, max: 40 }), { maxLength: 20 }), (days) => {
        const history = days.map((d) => round(new Date(Date.UTC(2026, 9, 1 + d)).toISOString().slice(0, 10) + "-1"));
        const rows = nightRows(history, new Date("2026-11-10T12:00:00Z"), "UTC", 6);
        expect(rows.length).toBeLessThanOrEqual(14);
        const first = history.map((h) => h.night).sort()[0];
        for (const r of rows) {
          if (first) expect(r.night >= first).toBe(true);
          expect(r.missed).toBe(!history.some((h) => h.night === r.night));
        }
      }),
      { numRuns: 100 },
    );
  });

  it("does not call tonight missed before its round is due", () => {
    const early = nightRows([round("2026-11-28-1")], new Date("2026-11-29T03:00:00Z"), "UTC", 6);
    expect(early.map((r) => [r.night, r.missed])).toEqual([["2026-11-28", false]]);
    const late = nightRows([round("2026-11-28-1")], new Date("2026-11-29T07:00:00Z"), "UTC", 6);
    expect(late.map((r) => [r.night, r.missed])).toEqual([["2026-11-29", true], ["2026-11-28", false]]);
    // 09:00 UTC is 04:00 in New York, before the round. 12:00 UTC is 07:00, after it.
    expect(nightRows([round("2026-11-28-1")], new Date("2026-11-29T09:00:00Z"), "America/New_York", 6)[0].night).toBe("2026-11-28");
    const zoned = nightRows([round("2026-11-28-1")], new Date("2026-11-29T12:00:00Z"), "America/New_York", 6);
    expect([zoned[0].night, zoned[0].missed]).toEqual(["2026-11-29", true]);
  });

  it("warns after 26 hours without a complete round, with the age", () => {
    const now = new Date("2026-11-28T12:00:00Z");
    expect(staleNotice([round("2026-11-28-1", "complete", "2026-11-28T06:00:00Z")], now)).toBeNull();
    expect(staleNotice([round("2026-11-26-1", "complete", "2026-11-26T06:00:00Z")], now)).toBe("Last rounds: 2 days ago. The machine may have been asleep.");
    expect(staleNotice([round("2026-11-28-1", "failed")], now)).toBe("No round has completed yet.");
    expect(staleNotice([], now)).toBeNull();
  });
});

describe("the run button says what it is doing (Requirement 11)", () => {
  it("is enabled only when nothing runs and nothing waits", () => {
    expect(runView({ demo: false, running: null, requested: false, busy: false, timeZone: "UTC" })).toEqual({ label: RUN_LABEL, disabled: false, status: null });
    const running = runView({ demo: false, running: { startedAt: "2026-11-28T06:00:00Z" }, requested: false, busy: false, timeZone: "UTC" });
    expect(running.disabled).toBe(true);
    expect(running.status).toContain("started at 28 Nov, 06:00");
    expect(runView({ demo: false, running: null, requested: true, busy: false, timeZone: "UTC" }).disabled).toBe(true);
    expect(runView({ demo: true, running: null, requested: false, busy: false, timeZone: "UTC" }).status).toContain("Demo data");
    const stuck = runView({ demo: false, running: null, requested: { requestedAt: "x", reason: "The gateway could not be reached. The rounds start at the next hour." }, busy: false, timeZone: "UTC" });
    expect(stuck.disabled).toBe(false);
    expect(stuck.status).toContain("could not be reached");
  });
});

describe("Brief order (Requirement 9.1)", () => {
  it("puts alarms first, then watches, ignores and not judged, for any mix", () => {
    const verdicts = ["alarm", "watch", "ignore", "not-judged"] as const;
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...verdicts), { maxLength: 30 }), (list) => {
        const brief = { night: "n", writtenBy: "judge", summary: "", entries: list.map((v, i) => ({ changeId: String(i), target: "t", package: "p", kind: "k", verdict: v, reason: "r", signal: null, sourceUrl: null, fetchedAt: null })) } as Brief;
        const order = groupBrief(brief).groups.map((g) => g.verdict);
        expect(order).toEqual(verdicts.filter((v) => list.includes(v)));
        expect(groupBrief(brief).groups.reduce((n, g) => n + g.entries.length, 0)).toBe(list.length);
      }),
      { numRuns: 100 },
    );
  });

  it("titles a first look and a quiet night honestly", () => {
    expect(briefTitle({ night: "n", writtenBy: "template", summary: "", entries: [], kind: "first-look" })).toBe("First look");
    expect(briefTitle({ night: "n", writtenBy: "template", summary: "", entries: [], kind: "quiet" })).toBe("Quiet night");
    expect(briefKind({ night: "n", writtenBy: "template", summary: "", entries: [] })).toBe("quiet");
  });
});

describe("the Workspace target at a glance", () => {
  it("splits watched npm packages from servers that are not npm packages", () => {
    const target: Target = {
      id: "workspace",
      kind: "workspace",
      label: "Workspace",
      status: "ok",
      packages: [{ name: "b", version: "1.0.0", versionSource: "registry-today", state: "Alive", reason: "", signals: {}, usedBy: [{ server: "notes", source: "user MCP file" }, { server: "backend", source: "Crew app", app: "demo-app" }] }],
      notNpm: [
        { server: "fetch", launcher: "uvx", source: "user MCP file", label: "not an npm package" },
        { server: "sexton", launcher: "node", source: "Kiro Power", app: "sexton", label: "not an npm package" },
      ],
    };
    const view = workspaceView(target);
    expect(view.watched[0].usedBy).toEqual(["notes (user MCP file)", "backend of Crew app demo-app"]);
    expect(view.notNpm.map((n) => `${n.server}:${n.where}`)).toEqual(["sexton:Kiro Power sexton", "fetch:user MCP file"]);
    expect(versionSourceText("registry-today")).toBe(REGISTRY_TODAY_TEXT);
  });
});

describe("Try to fool it in plain words", () => {
  it("names the whole target, never a bare star, when the false entry judges an unreadable target", async () => {
    const { claimText } = await import("../src/logic/fool-words");
    const e = { changeId: "d".repeat(64), package: "*", target: "repo-hsiddhu2-sexton-demo", kind: "target-unavailable", from: "ok", to: "unavailable", verdict: "ignore", sourceUrl: "x", fetchedAt: "y", problems: [] };
    expect(claimText(e)).toBe('It judged the whole target repo-hsiddhu2-sexton-demo: target could not be read from ok to unavailable. It gave the verdict "ignore".');
  });
});

describe("a quoted reason", () => {
  it("ends in one period inside a sentence", async () => {
    const { bareReason } = await import("../src/logic/unreadable");
    expect(`Reason: ${bareReason("The repository may not exist or may be private.")}.`).toBe("Reason: The repository may not exist or may be private.");
    expect(bareReason(" the scan did not finish in 300 seconds ")).toBe("the scan did not finish in 300 seconds");
    expect(bareReason(undefined)).toBe("unknown");
  });
});
