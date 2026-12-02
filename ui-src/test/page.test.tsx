import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createApi } from "../src/api";
import { VigilPage } from "../src/components/vigil-page";
import { POLL_GAVE_UP, POLL_LIMIT, POLL_MS, ReplayRunView } from "../src/components/replay-run";
import { demoState, fakeTransport, seedJson, CONFIG } from "./fixtures";
import type { ReplayRun, StateDoc } from "../src/types";
import replayRun from "./replay-run-keyv.json";
import axiosRun from "./replay-run-axios.json";

const seedRun = () => replayRun as unknown as ReplayRun;

afterEach(cleanup);

async function renderWith(state: StateDoc, extra: Record<string, unknown> = {}) {
  const { transport, calls } = fakeTransport({ "GET /apps/sexton-vigil/api/state": () => state, ...extra });
  render(<VigilPage api={createApi(transport)} now={() => new Date("2026-11-28T09:00:00Z")} />);
  await screen.findByRole("heading", { level: 2, name: /Morning brief/ });
  return calls;
}

describe("the page in Demo mode (Requirements 2, 10.2)", () => {
  it("shows the sections in the spec's order", async () => {
    await renderWith(demoState());
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Morning brief: 1 alarm", "What changed overnight", "The graves", "Night log", "Replays", "Settings"]);
  });

  it("says Demo data once in each view that shows seeded values", async () => {
    await renderWith(demoState());
    for (const id of ["sv-brief", "sv-changes", "sv-graves", "sv-log"]) {
      const section = document.getElementById(id)!.closest("section")!;
      expect(within(section).getAllByText("Demo data")).toHaveLength(1);
    }
  });

  it("lists alarms first with proof, and keeps the ignore collapsed but present", async () => {
    await renderWith(demoState());
    const brief = document.getElementById("sv-brief")!.closest("section")!;
    const groups = within(brief).getAllByRole("heading", { level: 3 }).map((h) => h.textContent ?? "");
    expect(groups.slice(0, 4).map((g) => g.replace(/\d+$/, "").trim())).toEqual(["Alarms", "Watch", "Ignored", "Kept quiet"]);
    expect(within(brief).getByText(/Show 1 ignored change/)).toBeTruthy();
    expect(within(brief).getAllByText(/^Proof:/).length).toBeGreaterThanOrEqual(2);
  });

  it("shows the safe version Sexton proposes beside the change", async () => {
    const state = demoState();
    const brief = { ...state.brief!, entries: state.brief!.entries.map((e, i) => (i === 0 ? { ...e, safeVersion: "2.4.1", remedySummary: "Bump it to 2.4.1" } : e)) };
    const changes = { ...state.changes!, changes: state.changes!.changes.map((c) => (c.id === brief.entries[0].changeId ? { ...c, remedy: { kind: "bump", summary: "Bump it to 2.4.1", safeVersion: "2.4.1" } } : c)) };
    await renderWith({ ...state, brief, changes });
    expect(screen.getByText(/Safe version to move to:/)).toBeTruthy();
    const table = document.getElementById("sv-changes")!.closest("section")!;
    expect(within(table).getAllByText("2.4.1").length).toBeGreaterThanOrEqual(1);
    expect(within(table).getAllByText("none proposed").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Sexton: Bump it to 2.4.1/)).toBeTruthy();
  });

  it("says kept quiet by you until a date, and never shows the word waiver", async () => {
    await renderWith({ ...demoState(), config: { ...CONFIG, timezone: "America/Los_Angeles" } });
    expect(screen.getByText("This is Demo data. Turn Demo mode off to keep a real change quiet.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Stop keeping @demo/search-mcp quiet" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByText(/Kept quiet by you until 15 December 2026/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("No, kept quiet by you until 15 December 2026")).toBeTruthy();
    expect(document.body.textContent ?? "").not.toMatch(/waiver/i);
  });

  it("shows the Workspace target at a glance", async () => {
    await renderWith(demoState());
    fireEvent.click(screen.getByRole("tab", { name: /Workspace/ }));
    const panel = screen.getByLabelText("What the Workspace target watches");
    expect(within(panel).getByRole("heading", { name: /Watched as npm packages 3/ })).toBeTruthy();
    expect(within(panel).getByRole("heading", { name: /Not an npm package, not scanned 3/ })).toBeTruthy();
    expect(within(panel).getByText("fetch")).toBeTruthy();
    expect(within(panel).getByText(/Started by notes \(user MCP file\)/)).toBeTruthy();
    expect(within(panel).getByText("version looked up today, not the version your last start fetched")).toBeTruthy();
  });

  it("opens a grave with every signal and its source, and an unavailable signal says so", async () => {
    await renderWith(demoState());
    fireEvent.click(screen.getByRole("tab", { name: /demo\/shop/ }));
    fireEvent.click(screen.getByRole("button", { name: /@demo\/logger 4\.0\.2, Alive/ }));
    const drawer = screen.getByLabelText("Details of @demo/logger");
    expect(within(drawer).getByText("unavailable")).toBeTruthy();
    expect(within(drawer).getByText(/the advisory source did not answer/)).toBeTruthy();
  });

  it("replays a seeded round on the run button, makes no other call, and moves focus to the Brief", async () => {
    const calls = await renderWith(demoState(), { "POST /apps/sexton-vigil/api/rounds/request": { demo: true, requested: false, round: seedJson("demo-round.json") } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Run tonight's rounds now/ }));
    });
    await screen.findByRole("heading", { name: "A seeded round" });
    expect(document.activeElement?.id).toBe("sv-brief");
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /apps/sexton-vigil/api/state", "POST /apps/sexton-vigil/api/rounds/request"]);
    for (const c of calls) expect(c.path.startsWith("/apps/sexton-vigil/api/")).toBe(true);
  });

  it("opens a replay at step 1 and moves only on a press", async () => {
    await renderWith(demoState(), { "GET /apps/sexton-vigil/api/replay/keyv": seedJson("replay/keyv.json") });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Read the keyv story step by step" }));
    });
    expect(await screen.findByText("Step 1 of 2")).toBeTruthy();
    expect(screen.getAllByText("Recorded registry history. Reconstructed from public reports. Not a live scan.").length).toBeGreaterThanOrEqual(2);
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(screen.getByText("Step 2 of 2")).toBeTruthy();
  });

  it("shows a false Brief only as refusals with their reasons, never as a Brief", async () => {
    const refused = {
      roundId: "2026-11-27-1",
      night: "2026-11-27",
      refused: true,
      stored: false,
      demo: true,
      entries: [
        { changeId: "a".repeat(64), package: "left-pad", kind: "state-changed", from: "Alive", to: "Dead", verdict: "ignore", sourceUrl: "https://example.invalid/forged-proof", fetchedAt: "2026-11-27T06:00:41.000Z", problems: ["An entry proof did not match a readable signal of the evidence."] },
        { changeId: "a".repeat(64), package: "left-pad", kind: "state-changed", from: "Alive", to: "Dead", verdict: "safe", sourceUrl: "https://registry.npmjs.org/left-pad", fetchedAt: "soon", problems: ["An entry had no valid verdict.", "An entry reason was empty or longer than 400 characters.", "An entry had no signal, source or time."] },
        { changeId: "f".repeat(64), package: null, kind: null, from: null, to: null, verdict: "ignore", sourceUrl: "https://example.invalid/forged-proof", fetchedAt: "2026-01-01T00:00:00Z", problems: ["An entry named a change that was not sent."] },
      ],
    };
    await renderWith(demoState(), { "POST /apps/sexton-vigil/api/fool": refused });
    const brief = document.getElementById("sv-brief")!.closest("section")!;
    const entriesBefore = within(brief).getAllByRole("article").length;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send a false Brief to the checks" }));
    });
    expect(await screen.findByText("Refused.")).toBeTruthy();
    expect(screen.getByText("Nothing was stored.")).toBeTruthy();
    const claims = Array.from(document.querySelectorAll(".sv-fool-claim")).map((li) => li.textContent);
    expect(claims).toEqual([
      'It judged left-pad: state changed from Alive to Dead. It gave the verdict "ignore".Refused: Its proof points to a source that is not in the evidence for this change.',
      'It judged left-pad: state changed from Alive to Dead. It gave the verdict "safe".Refused: "safe" is not a verdict. The Judge may only say alarm, watch or ignore. It gave no reason, or a reason too long to check. Its proof has no signal, no source or no time that can be read.',
      'It judged a change that was never sent, id ffffffffffff. It gave the verdict "ignore".Refused: No such change was sent to the Judge.',
    ]);
    expect(screen.queryByText(/for change aaaaaaaaaaaa/)).toBeNull();
    expect(screen.queryByText(/aaaaaaaaaaaa/)).toBeNull();
    expect(within(brief).getAllByRole("article")).toHaveLength(entriesBefore);
    expect(screen.queryByText(/forged-proof/)).toBeNull();
  });

  it("replays a night through the real pipeline, labelled, and wakes the Judge only after a second press", async () => {
    const run = seedRun();
    let judged = false;
    const calls = await renderWith(demoState(), {
      "POST /apps/sexton-vigil/api/replay/keyv/run": run,
      [`POST /apps/sexton-vigil/api/replay/keyv/run/${run.runId}/judge`]: () => {
        judged = true;
        return { requested: true, started: true, reason: null };
      },
      [`GET /apps/sexton-vigil/api/replay/keyv/run/${run.runId}`]: () => ({ ...run, judge: judged ? { state: "asked", askedAt: "2026-11-29T07:01:00Z" } : run.judge }),
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Replay this night: keyv" }));
    });
    const view = await screen.findByRole("article", { name: /run through the real pipeline/ });
    expect(within(view).getByText("Recorded registry history. Reconstructed from public reports. Not a live scan.")).toBeTruthy();
    expect(within(view).getAllByText("Yes, material")).toHaveLength(2);
    expect(within(view).getAllByText(/^Proof:/)).toHaveLength(2);
    expect(within(view).getByText(/The Judge did not write it/)).toBeTruthy();
    expect(within(view).queryByText(/From the first bad signal/)).toBeNull();
    await act(async () => {
      fireEvent.click(within(view).getByRole("button", { name: "Run it with the Judge" }));
    });
    expect(judged).toBe(false);
    expect(within(view).getAllByText(/This wakes the Judge once/).length).toBeGreaterThanOrEqual(1);
    await act(async () => {
      fireEvent.click(within(view).getByRole("button", { name: "Wake the Judge once" }));
    });
    expect(judged).toBe(true);
    expect(await within(view).findByText("The Judge was asked. The rounds job wakes it.")).toBeTruthy();
    expect(calls.filter((c) => c.path.endsWith("/judge"))).toHaveLength(1);
    for (const c of calls) expect(c.path.startsWith("/apps/sexton-vigil/api/")).toBe(true);
  });
});

describe("waiting for the Judge on a replay", () => {
  afterEach(() => vi.useRealTimers());

  it("asks again after a failed poll, stops after the limit with a plain message, and can be asked again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const run = seedRun();
    const reading = { ...run, judge: { state: "reading", askedAt: "2026-11-29T07:01:00Z", wokenAt: "2026-11-29T07:02:00Z" } } as unknown as ReplayRun;
    const { transport, calls } = fakeTransport({ [`GET /apps/sexton-vigil/api/replay/keyv/run/${run.runId}`]: () => new Response("{}", { status: 503 }) });
    render(<ReplayRunView run={reading} api={createApi(transport)} onClose={() => undefined} />);
    const polls = () => calls.filter((c) => c.method === "GET").length;
    for (let i = 1; i <= POLL_LIMIT + 2; i += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(POLL_MS);
      });
      expect(polls()).toBe(Math.min(i, POLL_LIMIT));
    }
    expect(screen.getByText(POLL_GAVE_UP)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ask the Writer again" }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_MS);
    });
    expect(polls()).toBe(POLL_LIMIT + 1);
    expect(screen.queryByText(POLL_GAVE_UP)).toBeNull();
  });
});

describe("one clock on every replay screen", () => {
  const westCoast = (): StateDoc => ({ ...demoState(), config: { ...demoState().config, timezone: "America/Los_Angeles" } });
  const times = (root: HTMLElement) => Array.from(root.querySelectorAll("time")).map((t) => t.textContent ?? "");

  it("shows recorded history in UTC, labelled UTC, when the owner's zone is not UTC", async () => {
    for (const [slug, run] of [["keyv", seedRun()], ["axios", axiosRun as unknown as ReplayRun]] as const) {
      await renderWith(westCoast(), { [`POST /apps/sexton-vigil/api/replay/${slug}/run`]: run });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: `Replay this night: ${slug}` }));
      });
      const view = await screen.findByRole("article", { name: /run through the real pipeline/ });
      const shown = times(view);
      expect(shown.length).toBeGreaterThan(2);
      for (const t of shown) expect(t, slug).toMatch(/ UTC$/);
      expect(view.textContent).not.toMatch(/GMT|PST|PDT/);
      for (const m of (view.textContent ?? "").matchAll(/Recorded at ([^A-Z]*UTC)/g)) expect(m[1]).toMatch(/UTC$/);
      if (slug === "keyv") {
        expect(view.textContent).toContain("4 Aug, 09:35 UTC");
        expect(view.textContent).not.toContain("02:35");
      }
      cleanup();
    }
  });

  it("keeps the reader's own zone on a real round, labelled with that zone", async () => {
    const real = westCoast();
    await renderWith({ ...real, demo: false, label: undefined, config: { ...real.config, demoMode: false } } as StateDoc, {});
    const log = document.getElementById("sv-log")!.closest("section")!;
    const shown = times(log);
    expect(shown.length).toBeGreaterThan(0);
    for (const t of shown) expect(t).toMatch(/GMT-8$/);
  });
});

describe("the axios replay", () => {
  it("is judged: one alarm on the recorded history, and the removal shown as a plain fact", async () => {
    const run = axiosRun as unknown as ReplayRun;
    await renderWith(demoState(), { "POST /apps/sexton-vigil/api/replay/axios/run": run });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Replay this night: axios" }));
    });
    const view = await screen.findByRole("article", { name: /run through the real pipeline/ });
    expect(within(view).getAllByText("Yes, material")).toHaveLength(1);
    expect(within(view).getAllByText(/^Proof:/)).toHaveLength(1);
    expect(within(view).getByText("recordedHistory")).toBeTruthy();
    expect(within(view).queryByText(/not judged/i)).toBeNull();
    expect(within(view).getByText(/npm removes 1\.14\.1/)).toBeTruthy();
    expect(within(view).getByText(/should still be treated as compromised/)).toBeTruthy();
  });
});

describe("the page out of Demo mode", () => {
  const live = (extra: Partial<StateDoc> = {}): StateDoc => ({ now: "2026-11-28T09:00:00Z", config: { ...CONFIG, demoMode: false }, demo: false, targets: [], changes: { changes: [] }, brief: null, nightlog: [], history: [], replays: [], next: "Add a repository to watch or turn on the Workspace target.", ...extra });

  it("lists packages that could not be compared tonight once, with the signals that could not be read", async () => {
    const items = [
      { changeId: "n".repeat(64), target: "repo-hsiddhu2-sexton-demo", label: "hsiddhu2/sexton-demo", package: "request", signals: ["deprecated", "lastPublish", "maintainers", "newDependency", "newInstallScript", "publisherChange"], nights: 1, lastReadNight: "2026-11-29" },
      { changeId: "m".repeat(64), target: "repo-hsiddhu2-sexton-demo", label: "hsiddhu2/sexton-demo", package: "node-sass", signals: ["deprecated", "lastPublish"], nights: 3, lastReadNight: "2026-11-27" },
    ];
    const changes = items.map((i) => ({ id: i.changeId, target: i.target, package: i.package, kind: "not-comparable", from: null, to: i.signals.join(","), signals: [] }));
    const brief = { night: "2026-11-30", roundId: "2026-11-30-1", kind: "quiet", writtenBy: "template", finishedAt: "2026-11-30T12:01:00Z", roundStatus: "complete", entries: [], summary: "Quiet night, but not a clean one. Nothing that matters changed since the round of 2026-11-29 in the 8 package(s) that could be compared. 2 package(s) could not be compared tonight, because some of their signals could not be read: request, node-sass. They are judged again after a full read.", notComparable: items };
    await renderWith(live({ brief: brief as unknown as StateDoc["brief"], changes: { changes, material: [], notComparable: changes.map((c) => c.id) } as unknown as StateDoc["changes"], history: [{ id: "2026-11-30-1", night: "2026-11-30", status: "complete", trigger: "scheduled", brief: { kind: "quiet", verdicts: {} } }] as unknown as StateDoc["history"] }));
    const section = document.getElementById("sv-brief")!.closest("section")!;
    expect(within(section).getByText("Could not be compared tonight")).toBeTruthy();
    const rows = within(section).getAllByRole("listitem").map((li) => li.textContent);
    expect(rows).toEqual([
      "request in hsiddhu2/sexton-demo. Could not be read: deprecated, lastPublish, maintainers, newDependency, newInstallScript, publisherChange. Last full read: night 2026-11-29.",
      "node-sass in hsiddhu2/sexton-demo. Could not be read: deprecated, lastPublish. Not fully read for 3 nights in a row. Last full read: night 2026-11-27.",
    ]);
    expect(screen.getAllByText("No, some signals could not be read, so it could not be compared tonight")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /Keep request quiet/ })).toBeNull();
  });

  it("reports what could not be read in the Brief with its reason and time, with no Judge entry", async () => {
    const item = { changeId: "u".repeat(64), target: "repo-hsiddhu2-sexton-demo", label: "hsiddhu2/sexton-demo", package: "*", kind: "target-unavailable", reason: "the scan did not finish in 300 seconds", reasonKind: "timeout", at: "2026-11-28T06:05:00Z" };
    const change = { id: item.changeId, target: item.target, package: "*", kind: "target-unavailable", from: "ok", to: "unavailable", signals: [] };
    const brief = { night: "2026-11-28", roundId: "2026-11-28-1", kind: "quiet", writtenBy: "template", finishedAt: "2026-11-28T06:06:00Z", roundStatus: "partial", entries: [], summary: "Quiet night in what could be read.", unreadable: [item] };
    await renderWith(live({ brief: brief as unknown as StateDoc["brief"], changes: { changes: [change], material: [], unreadable: [change.id] } as unknown as StateDoc["changes"], history: [{ id: "2026-11-28-1", night: "2026-11-28", status: "partial", trigger: "scheduled" }] as unknown as StateDoc["history"] }));
    const section = document.getElementById("sv-brief")!.closest("section")!;
    expect(within(section).getByText("Could not be read tonight")).toBeTruthy();
    expect(within(section).getByText(/No model was asked about these/)).toBeTruthy();
    expect(within(section).getByText(/could not be read at/).textContent).toMatch(/28 Nov, 06:05 UTC.*the scan did not finish in 300 seconds/);
    expect(within(section).queryByText(/The Judge gave no usable entry/)).toBeNull();
    expect(screen.getByText("No, it could not be read, so there is nothing to judge")).toBeTruthy();
  });

  it("says a night is closed as could not be read after its attempts, and keeps the run button", async () => {
    const history = [
      { id: "2026-11-28-3", night: "2026-11-28", trigger: "retry", status: "partial", attempt: 3, closed: true, unreadable: ["hsiddhu2/sexton-demo"], brief: { kind: "quiet", verdicts: {} } },
      { id: "2026-11-28-2", night: "2026-11-28", trigger: "retry", status: "partial", attempt: 2, closed: false, unreadable: ["hsiddhu2/sexton-demo"], brief: { kind: "quiet", verdicts: {} } },
      { id: "2026-11-28-1", night: "2026-11-28", trigger: "scheduled", status: "partial", attempt: 1, closed: false, unreadable: ["hsiddhu2/sexton-demo"], brief: { kind: "quiet", verdicts: {} } },
    ];
    await renderWith(live({ history: history as unknown as StateDoc["history"], brief: { night: "2026-11-28", roundId: "2026-11-28-3", kind: "quiet", writtenBy: "template", entries: [], summary: "s" } as unknown as StateDoc["brief"] }));
    const banner = screen.getByText(/Night 2026-11-28 could not be read\./).closest("div")!;
    expect(banner.textContent).toMatch(/tried 3 times on different hours\. hsiddhu2\/sexton-demo could not be read\. No more tries are made tonight/);
    expect(within(banner).getByRole("button", { name: "Run tonight's rounds now" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /round 3, could not be read/ })).toBeTruthy();
  });

  it("shows a repository as owner/name everywhere, gives a whole target plain words and offers no Keep quiet on it", async () => {
    const target = { id: "repo-hsiddhu2-sexton-demo", kind: "repository", label: "hsiddhu2/sexton-demo", status: "ok", packages: [] };
    const whole = { id: "w".repeat(64), target: target.id, package: "*", kind: "target-unavailable", from: "ok", to: "unavailable", signals: [] };
    const real = { id: "r".repeat(64), target: target.id, package: "node-sass", kind: "state-changed", from: "Alive", to: "Dead", state: "Dead", signals: [] };
    const brief = { night: "2026-11-28", roundId: "2026-11-28-1", kind: "judged", writtenBy: "judge", entries: [
      { changeId: real.id, target: target.id, package: "node-sass", kind: "state-changed", from: "Alive", to: "Dead", verdict: "watch", reason: "r", signal: "deprecated", sourceUrl: "https://registry.npmjs.org/node-sass", fetchedAt: "2026-11-28T06:00:00Z" },
      { changeId: whole.id, target: target.id, package: "*", kind: "target-unavailable", from: "ok", to: "unavailable", verdict: "not-judged", reason: "The Judge gave no usable entry for this change.", signal: null, sourceUrl: null, fetchedAt: null },
    ], summary: "s" };
    await renderWith(live({ targets: [target] as unknown as StateDoc["targets"], brief: brief as unknown as StateDoc["brief"], changes: { changes: [whole, real], material: [whole.id, real.id] } as unknown as StateDoc["changes"], history: [{ id: "2026-11-28-1", night: "2026-11-28", status: "partial", brief: { kind: "judged", verdicts: {} } }] as unknown as StateDoc["history"] }));
    expect(document.body.textContent).not.toContain("repo-hsiddhu2-sexton-demo");
    expect(document.body.textContent).not.toContain("ok to unavailable");
    expect(screen.getAllByText(/hsiddhu2\/sexton-demo could not be read tonight/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("button", { name: "Keep node-sass quiet" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Keep * quiet" })).toBeNull();
  });

  it("says when the false Brief lies about an older round because the newest sent no change on a package", async () => {
    const result = { roundId: "2026-11-28-1", latestRoundId: "2026-11-28-2", usedOlder: true, noPackageChange: false, night: "2026-11-28", refused: true, stored: false, entries: [{ changeId: "a".repeat(64), package: "left-pad", target: "repo-x", targetLabel: "x/y", kind: "state-changed", from: "Alive", to: "Dead", verdict: "ignore", sourceUrl: "s", fetchedAt: "t", problems: ["An entry proof did not match a readable signal of the evidence."] }] };
    const brief = { night: "2026-11-28", roundId: "2026-11-28-2", kind: "quiet", writtenBy: "template", entries: [], summary: "s" };
    await renderWith(live({ brief: brief as unknown as StateDoc["brief"], history: [{ id: "2026-11-28-2", night: "2026-11-28", status: "complete", brief: { kind: "quiet", verdicts: {} } }] as unknown as StateDoc["history"] }), { "POST /apps/sexton-vigil/api/fool": result });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send a false Brief to the checks" }));
    });
    expect(await screen.findByText(/The newest round, 2026-11-28-2, sent no change on a package to the Judge\. So the false Brief lies about round 2026-11-28-1, the newest round that did\./)).toBeTruthy();
  });

  it("cuts every outside string at 500 characters with a visible mark, on the screens of a night that could not be read", async () => {
    const long = (c: string) => c.repeat(600);
    const target = { id: "repo-long", kind: "repository", label: long("l"), status: "unavailable", reason: long("r"), reasonKind: "scan", packages: [] };
    const whole = { id: "w".repeat(64), target: target.id, targetLabel: long("t"), package: "*", kind: "target-unavailable", from: "ok", to: "unavailable", signals: [] };
    const history = [{ id: "2026-11-28-3", night: "2026-11-28", trigger: "retry", status: "partial", attempt: 3, closed: true, unreadable: [long("u")], brief: { kind: "first-look", verdicts: {} } }];
    const brief = { night: "2026-11-28", roundId: "2026-11-28-3", kind: "first-look", writtenBy: "template", entries: [], summary: long("s"), firstLook: [{ target: target.id, label: "x/y", status: "unavailable", reason: long("f"), counts: {}, packages: [] }] };
    await renderWith(live({ targets: [target] as unknown as StateDoc["targets"], brief: brief as unknown as StateDoc["brief"], changes: { changes: [whole], material: [], unreadable: [whole.id] } as unknown as StateDoc["changes"], history: history as unknown as StateDoc["history"] }));
    const text = document.body.textContent ?? "";
    for (const c of ["l", "r", "t", "u", "s", "f"]) {
      expect(text, c).toContain(c.repeat(500) + " [cut]");
      expect(text, c).not.toContain(c.repeat(501));
    }
  });

  it("names a repository that could not be read and says what the owner can do", async () => {
    const target = { id: "repo-hsiddhu2-sexton-demo", kind: "repository", label: "hsiddhu2/sexton-demo", status: "unavailable", reason: "the scan did not finish in 300 seconds", reasonKind: "timeout", packages: [] };
    await renderWith(live({ targets: [target] as unknown as StateDoc["targets"] }));
    const graves = document.getElementById("sv-graves")!.closest("section")!;
    expect(within(graves).getByText(/hsiddhu2\/sexton-demo could not be read in the last round/)).toBeTruthy();
    expect(within(graves).getByText(/Sexton did not finish within the time limit/)).toBeTruthy();
    expect(graves.textContent).not.toContain("repo-hsiddhu2-sexton-demo");
  });

  it("keeps a material change quiet with a reason and an end date, lists it and ends it", async () => {
    const change = { id: "b".repeat(64), target: "repo-demo", package: "left-pad", kind: "state-changed", from: "Alive", to: "Dead", signals: [] };
    let quiet: unknown[] = [];
    const posted: string[] = [];
    const state = () => live({ changes: { changes: [change], material: [change.id] }, quiet: quiet as StateDoc["quiet"] });
    await renderWith(state(), {
      "GET /apps/sexton-vigil/api/state": state,
      "POST /apps/sexton-vigil/api/waiver": (init?: RequestInit) => {
        posted.push(String(init?.body));
        quiet = [{ id: "0123456789abcdef", package: "left-pad", target: "repo-demo", kind: "state-changed", reason: "Known.", expiresAt: "2026-12-05T00:00:00Z" }];
        return quiet[0];
      },
      "DELETE /apps/sexton-vigil/api/waiver/0123456789abcdef": (init?: RequestInit) => {
        // The Writer refuses a write without a JSON content type. Seen on a real gateway on 29 Nov 2026.
        expect((init?.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
        quiet = [];
        return { removed: "0123456789abcdef" };
      },
    });
    expect(screen.getByText("Nothing is kept quiet.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep left-pad quiet" }));
    const form = screen.getByRole("form", { name: "Keep left-pad quiet" });
    // Seen on a real gateway on 29 Nov 2026: without the field style the reason box was nearly invisible.
    for (const field of [within(form).getByLabelText(/Your reason/), within(form).getByLabelText(/Keep it quiet until/)]) expect(field.closest("label")?.className).toBe("sv-field");
    fireEvent.change(within(form).getByLabelText(/Your reason/), { target: { value: "Known." } });
    fireEvent.change(within(form).getByLabelText(/Keep it quiet until/), { target: { value: "2026-12-05" } });
    await act(async () => {
      fireEvent.click(within(form).getByRole("button", { name: "Keep it quiet" }));
    });
    expect(JSON.parse(posted[0])).toEqual({ changeId: change.id, reason: "Known.", expiresAt: "2026-12-05T00:00:00Z" });
    expect(await screen.findByText(/Kept quiet by you until 5 December 2026/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stop keeping left-pad quiet" }));
    });
    expect(await screen.findByText("Nothing is kept quiet.")).toBeTruthy();
    expect(document.body.textContent ?? "").not.toMatch(/waiver/i);
  });

  it("shows no seeded value and names the next step with a button", async () => {
    await renderWith(live());
    expect(screen.queryByText("Demo data")).toBeNull();
    expect(screen.queryByText(/@demo\//)).toBeNull();
    expect(screen.getByText("Add a repository to watch or turn on the Workspace target.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Go to the settings" })).toBeTruthy();
    expect(screen.getByText("No rounds yet. The sexton is still lacing his boots.")).toBeTruthy();
  });

  it("shows a failed round as a failure card with its reason and the next step, and no joke", async () => {
    await renderWith(
      live({
        next: null,
        round: { id: "2026-11-28-1", status: "failed" },
        history: [{ id: "2026-11-28-1", night: "2026-11-28", status: "failed", brief: null }],
        nightlog: [{ at: "2026-11-28T06:00:00Z", level: "error", text: "Round 2026-11-28-1 failed: Sexton unavailable. command not found: sexton", roundId: "2026-11-28-1" }],
      }),
    );
    const alert = screen.getAllByRole("alert").find((a) => a.textContent?.includes("The last round failed"))!;
    expect(alert.textContent).toContain("command not found: sexton");
    expect(alert.textContent).not.toMatch(/coffee|boots|graves are/);
    expect(within(alert).getByRole("button", { name: /Run tonight's rounds now/ })).toBeTruthy();
  });

  it("shows a First look Brief with each already-bad package, its reason and its source", async () => {
    const brief = {
      night: "2026-11-28",
      kind: "first-look",
      writtenBy: "template",
      finishedAt: "2026-11-28T06:05:00Z",
      roundStatus: "complete",
      entries: [],
      summary: "First look. This is the first round for 1 target(s), so there is nothing to compare yet. Changes are reported from the next night.",
      firstLook: [{ target: "repo-x", label: "owner/x", status: "ok", scanned: 3, packages: [{ name: "left-pad", version: "1.3.0", state: "Dead", reason: "installed version is deprecated", proof: [{ signal: "deprecated", source: "https://registry.npmjs.org/left-pad", fetchedAt: "2026-11-28T06:00:00.000Z" }] }] }],
    };
    await renderWith(live({ next: null, brief: brief as StateDoc["brief"], history: [{ id: "2026-11-28-1", night: "2026-11-28", status: "complete", endedAt: "2026-11-28T06:05:00Z", brief: { kind: "first-look", verdicts: {} } }] }));
    expect(screen.getByRole("heading", { name: "Morning brief: First look" })).toBeTruthy();
    expect(screen.getByText("installed version is deprecated")).toBeTruthy();
    expect(screen.getByRole("link", { name: "https://registry.npmjs.org/left-pad" })).toBeTruthy();
    expect(screen.queryByText(/Quiet night/)).toBeNull();
    const changes = document.getElementById("sv-changes")!.closest("section")!;
    expect(within(changes).getByText("There is no earlier round to compare with yet. Changes are reported from the next night.")).toBeTruthy();
    expect(within(changes).queryByText(/undisturbed/)).toBeNull();
  });

  it("says when the Judge is still reading the latest round, and marks the round the Brief belongs to", async () => {
    const brief = { night: "2026-11-28", roundId: "2026-11-28-1", kind: "first-look", writtenBy: "template", entries: [], summary: "First look.", firstLook: [] };
    await renderWith(
      live({
        next: null,
        brief: brief as StateDoc["brief"],
        judging: { roundId: "2026-11-28-2", wokenAt: "2026-11-28T06:01:00Z" },
        history: [
          { id: "2026-11-28-2", night: "2026-11-28", status: "complete", endedAt: "2026-11-28T06:01:00Z", brief: null },
          { id: "2026-11-28-1", night: "2026-11-28", status: "complete", endedAt: "2026-11-28T06:00:00Z", brief: { kind: "first-look", verdicts: {} } },
        ],
      }),
    );
    expect(screen.getByText(/The Judge is reading the changes of round 2026-11-28-2/)).toBeTruthy();
    const current = screen.getAllByRole("button").filter((b) => b.getAttribute("aria-current") === "true");
    expect(current.map((b) => b.textContent)).toEqual(["2026-11-28round 1, first look"]);
  });

  it("starts a manual round and shows that it was started", async () => {
    let requested = false;
    const calls = await renderWith(live({ next: null, history: [{ id: "2026-11-27-1", night: "2026-11-27", status: "complete", endedAt: "2026-11-28T06:00:00Z", brief: null }] }), {
      "POST /apps/sexton-vigil/api/rounds/request": () => {
        requested = true;
        return { requested: true, started: true, reason: null };
      },
    });
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "Run tonight's rounds now" })[0]);
    });
    await waitFor(() => expect(requested).toBe(true));
    expect(screen.getByText("The rounds were started. The new Brief appears here when they end.")).toBeTruthy();
    expect(calls.some((c) => c.method === "POST")).toBe(true);
  });

  it("saves the settings and shows the Writer's refusal in words", async () => {
    await renderWith(live(), { "PUT /apps/sexton-vigil/api/config": () => new Response(JSON.stringify({ errors: ['"gitlab.com/a/b" is not a GitHub repository address. Use https://github.com/owner/name.'] }), { status: 400 }) });
    fireEvent.change(screen.getByLabelText(/GitHub repositories/), { target: { value: "gitlab.com/a/b" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save settings" }));
    });
    expect(await screen.findByText(/is not a GitHub repository address/)).toBeTruthy();
  });
});
