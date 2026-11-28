import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { sourceHash } from "../source-hash.mjs";

const HERE = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const DIST = path.join(HERE, "..", "ui", "dist");

describe("the committed bundle (Requirement 1.2, property P6)", () => {
  it("was built from the source as it is now", () => {
    const stamp = fs.readFileSync(path.join(DIST, "source-hash.txt"), "utf8").trim();
    expect(stamp, "ui/dist is older than ui-src. Run the build and commit ui/dist.").toBe(sourceHash(HERE));
  });

  it("imports only the host's libraries", () => {
    const bundle = fs.readFileSync(path.join(DIST, "index.mjs"), "utf8");
    const imports = [...bundle.matchAll(/^import\s.*?from\s*["']([^"']+)["']/gm)].map((m) => m[1]);
    for (const name of imports) expect(["react", "react/jsx-runtime", "react-dom", "lucide-react", "@kirocrew/app-sdk", "@kirocrew/app-sdk/ui"]).toContain(name);
    expect(bundle).not.toMatch(/\bimport\(/);
  });

  it("names no outside address and calls nothing but the app's own Writer", () => {
    const bundle = fs.readFileSync(path.join(DIST, "index.mjs"), "utf8");
    const urls = [...bundle.matchAll(/https?:\/\/[^\s"'`)<]+/g)].map((m) => m[0]);
    const allowed = ["http://www.w3.org/2000/svg", "https://github.com/owner/name", "https://registry.npmjs.org/"];
    for (const u of urls) expect(allowed.some((a) => u.startsWith(a)), u).toBe(true);
    expect(bundle).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/);
    expect(bundle).toContain("/apps/sexton-vigil/api");
  });
});
