import { afterEach, describe, expect, it } from "vitest";
import fc from "fast-check";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Grave } from "../src/components/grave";
import { ReplayView } from "../src/components/replay-view";
import { STATE_LOOK, STATE_ORDER } from "../src/logic/state-look";
import { seedJson } from "./fixtures";
import type { Package, ReplayFile, State } from "../src/types";

afterEach(cleanup);

describe("P14 State is never colour alone (Requirements 10.3, 17.5)", () => {
  it("each State has its own form, a text label and an accessible name, with no colour in the DOM", () => {
    fc.assert(
      fc.property(fc.constantFrom(...STATE_ORDER), fc.stringMatching(/^[a-z][a-z0-9-]{0,20}$/), (state: State, name) => {
        const pkg: Package = { name, version: "1.0.0", versionSource: "lock", state, reason: "r", signals: {} };
        const { container, unmount } = render(<Grave pkg={pkg} selected={false} onSelect={() => {}} />);
        const button = screen.getByRole("button", { name: `${name} 1.0.0, ${STATE_LOOK[state].label}` });
        expect(button.getAttribute("data-form")).toBe(STATE_LOOK[state].form);
        // The State is in the words and the outline, which carry no colour.
        expect(button.textContent).toContain(STATE_LOOK[state].label);
        expect(button.textContent).not.toMatch(/var\(--sv-/);
        expect(container.querySelector(`svg[data-form="${STATE_LOOK[state].form}"] path`)).not.toBeNull();
        unmount();
      }),
      { numRuns: 100 },
    );
    expect(new Set(STATE_ORDER.map((s) => STATE_LOOK[s].form)).size).toBe(5);
  });
});

const FACT = /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\b|\b\d{1,2}:\d{2}\b|\b\d+\.\d+\.\d+\b|\b[\d,]{5,}\b/g;

describe("P13 Replay facts come from the replay file (Requirement 12.2)", () => {
  for (const slug of ["axios", "keyv"]) {
    it(`every date, time, version and count shown for ${slug} occurs in its file, at any step`, () => {
      const file = seedJson<ReplayFile>(`replay/${slug}.json`);
      const raw = JSON.stringify(file);
      fc.assert(
        fc.property(fc.integer({ min: 0, max: file.replay.steps.length - 1 }), (target) => {
          const { container, unmount } = render(<ReplayView file={file} onClose={() => {}} />);
          for (let i = 0; i < target; i += 1) fireEvent.click(screen.getByRole("button", { name: "Next step" }));
          const text = container.textContent ?? "";
          const facts = text.match(FACT) ?? [];
          for (const fact of facts) expect(raw.includes(fact), `"${fact}" is not in ${slug}.json`).toBe(true);
          for (const pkg of ["axios", "plain-crypto-js", "keyv"]) if (text.includes(pkg)) expect(raw.includes(pkg)).toBe(true);
          unmount();
        }),
        { numRuns: 100 },
      );
    });
  }
});
