import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { createApi } from "../src/api";
import { VigilPage } from "../src/components/vigil-page";
import { PALETTE } from "../src/palette";
import { STYLES } from "../src/styles";
import { demoState, fakeTransport } from "./fixtures";

afterEach(cleanup);

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

describe("accessibility (Requirement 10.6)", () => {
  it("has no axe violations in Demo mode, with a grave open", async () => {
    const { transport } = fakeTransport({ "GET /apps/sexton-vigil/api/state": demoState() });
    render(<VigilPage api={createApi(transport)} now={() => new Date("2026-11-28T09:00:00Z")} />);
    await screen.findByRole("heading", { level: 2, name: /Morning brief/ });
    fireEvent.click(within(document.getElementById("sv-graves")!.closest("section")!).getByRole("button", { name: /@demo\/notes-mcp/ }));
    // Contrast is checked from the palette below (jsdom has no layout). "region" is off because the Crew dashboard,
    // not the page, provides the landmarks around the page.
    const result = await axe.run(document.body, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });

  it("text and state colours meet WCAG AA on the dark panels", () => {
    for (const bg of [PALETTE.bg, PALETTE.bg2, PALETTE.panel, PALETTE.panel2]) {
      for (const fg of [PALETTE.text, PALETTE.muted, PALETTE.marker, PALETTE.accent, PALETTE.alive, PALETTE.restless, PALETTE.haunted, PALETTE.dead, PALETTE.possessed, PALETTE.error]) {
        expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(PALETTE.accentInk, PALETTE.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it("turns off every animation and transition for reduced motion", () => {
    expect(STYLES).toMatch(/@media \(prefers-reduced-motion:reduce\)\{[^}]*animation:none!important;transition:none!important/);
  });

  it("keeps every colour literal in the palette file", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const src = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "src");
    const files: string[] = [];
    const walk = (d: string) => fs.readdirSync(d).forEach((n) => (fs.statSync(path.join(d, n)).isDirectory() ? walk(path.join(d, n)) : files.push(path.join(d, n))));
    walk(src);
    for (const f of files) {
      if (f.endsWith("palette.ts")) continue;
      expect(fs.readFileSync(f, "utf8").match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g), f).toBeNull();
    }
  });

  it("has no humour in an alarm entry or an error", async () => {
    const { transport } = fakeTransport({ "GET /apps/sexton-vigil/api/state": demoState() });
    render(<VigilPage api={createApi(transport)} now={() => new Date("2026-11-28T09:00:00Z")} />);
    await screen.findByRole("heading", { level: 2, name: /Morning brief/ });
    for (const card of screen.getAllByRole("article").filter((a) => (a.getAttribute("aria-label") ?? "").startsWith("Alarm"))) {
      expect(card.textContent).not.toMatch(/coffee|boots|undisturbed|churchyard|graves are/);
    }
  });
});
