import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";
import { sourceHash } from "./source-hash.mjs";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(HERE, "..", "ui", "dist");

// One ES module, with the host's libraries left external. The gateway serves it from ui/dist/index.mjs.
export default defineConfig({
  plugins: [
    react(),
    {
      name: "sexton-vigil-source-hash",
      closeBundle() {
        fs.writeFileSync(path.join(OUT, "source-hash.txt"), sourceHash(HERE) + "\n");
      },
    },
  ],
  build: {
    outDir: OUT,
    emptyOutDir: true,
    minify: false,
    sourcemap: false,
    lib: { entry: path.join(HERE, "src", "index.tsx"), formats: ["es"], fileName: () => "index.mjs" },
    rollupOptions: {
      external: ["react", "react/jsx-runtime", "react-dom", "@kirocrew/app-sdk", "@kirocrew/app-sdk/ui", "lucide-react"],
    },
  },
});
