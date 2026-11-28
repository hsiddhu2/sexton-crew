import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// One ES module, with the host's libraries left external. The gateway serves it from ui/dist/index.mjs.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "../ui/dist",
    emptyOutDir: true,
    lib: { entry: "src/index.tsx", formats: ["es"], fileName: () => "index.mjs" },
    rollupOptions: {
      external: ["react", "react/jsx-runtime", "@kirocrew/app-sdk", "@kirocrew/app-sdk/ui", "lucide-react"],
    },
  },
});
