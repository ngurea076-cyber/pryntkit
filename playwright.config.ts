import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against the running apps (web :3000 → api :4000, seeded catalog).
 * Locally the dev servers are reused if already running. Sign-up tests need
 * AUTH_REQUIRE_EMAIL_VERIFICATION=false (or a test email inbox) to complete without email.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    acceptDownloads: true,
  },
  projects: [
    { name: "setup", testMatch: /auth.setup.ts/ },
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, dependencies: ["setup"] },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        { command: "pnpm --filter @pryntkit/api start", url: "http://localhost:4000/api/v1/health/live", reuseExistingServer: true, timeout: 120_000 },
        { command: "pnpm --filter @pryntkit/web dev", url: "http://localhost:3000", reuseExistingServer: true, timeout: 300_000 },
      ],
});
