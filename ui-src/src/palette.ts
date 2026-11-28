// Sexton's night palette, copied from Sexton's web package (packages/web/src/scene/palette.ts, the NIGHT table).
// This is the only file in the page with colour literals. Everything else uses the variables below.
export const PALETTE = {
  bg: "#0f0d1a",
  bg2: "#141127",
  panel: "#17142a",
  panel2: "#1d1a33",
  line: "#2a2644",
  line2: "#3a3560",
  text: "#eeebf7",
  muted: "#a19cba",
  faint: "#8a85a6",
  accent: "#f2c46b",
  accentInk: "#1a1206",
  focus: "#e8a30c",
  moon: "#f2a030",
  marker: "#f6e7c1",
  silhouette: "#08060f",
  skyTop: "#0e0b1a",
  skyMid: "#241339",
  alive: "#8fe3d0",
  restless: "#e69f00",
  haunted: "#56b4e9",
  dead: "#bfb8ad",
  possessed: "#cc79a7",
  error: "#ff8a80",
} as const;

export const PALETTE_CSS = `.sv-root{${Object.entries(PALETTE)
  .map(([k, v]) => `--sv-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${v};`)
  .join("")}}`;
