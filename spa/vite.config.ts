import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In dev the SPA runs on :5173 and talks to the Laravel API on :8000 with cookie auth.
// In production the SPA is built to static files served by Laravel on the same origin.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      // Design format + renderer, ported from the old packages/ (same code the old builder used).
      "@pryntkit/design-schema": fileURLToPath(new URL("./src/packages/design-schema/index.ts", import.meta.url)),
      "@pryntkit/renderer": fileURLToPath(new URL("./src/packages/renderer/index.ts", import.meta.url)),
      "@pryntkit/ui": fileURLToPath(new URL("./src/ui", import.meta.url)),
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: { port: 5173 },
  build: { outDir: "dist" },
});
