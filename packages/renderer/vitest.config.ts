import { defineConfig } from "vitest/config";

// Rasterising + decoding QR codes loads a native module on first use.
export default defineConfig({ test: { testTimeout: 30_000 } });
