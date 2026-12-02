import { randomUUID } from "node:crypto";
import { expect, test as setup } from "@playwright/test";

/**
 * Creates two fresh customers once per run and saves their sessions, so tests don't trip the
 * (intentionally strict) sign-up rate limit. Requires AUTH_REQUIRE_EMAIL_VERIFICATION=false.
 */
for (const name of ["user-a", "user-b"] as const) {
  setup(`create ${name}`, async ({ page }) => {
    await page.goto("/sign-up");
    await page.getByLabel("Full name").fill(`E2E ${name}`);
    await page.getByLabel("Email").fill(`e2e-${name}-${randomUUID().slice(0, 8)}@pryntkit.test`);
    await page.getByLabel("Password", { exact: true }).fill("e2e-long-password-123");
    await page.getByLabel("Confirm password").fill("e2e-long-password-123");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page, "sign-up must sign in directly (disable email verification for E2E)").toHaveURL(/\/dashboard\/settings/, {
      timeout: 60_000, // cold dev server compiles the page on first load
    });
    await page.context().storageState({ path: `tests/e2e/.auth/${name}.json` });
  });
}

/** Admin session for admin.spec.ts (only when admin credentials are provided). */
setup("sign in admin", async ({ page }) => {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  setup.skip(!email || !password, "No admin credentials");
  await page.goto("/sign-in?next=%2Fadmin");
  await page.getByLabel("Email").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => u.pathname === "/admin", { timeout: 60_000 });
  await page.context().storageState({ path: "tests/e2e/.auth/admin.json" });
});
