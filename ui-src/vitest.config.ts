import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname);

// Tests run in jsdom. The host SDK is not on npm, so a small stand-in takes its place in tests only.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@kirocrew/app-sdk": path.join(HERE, "test", "sdk-stub.ts") } },
  test: { environment: "jsdom", include: ["test/**/*.test.{ts,tsx}"], testTimeout: 30000 },
});
