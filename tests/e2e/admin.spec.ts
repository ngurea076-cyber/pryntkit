import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

/**
 * Admin flows. Needs an existing Super Admin: set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD
 * (locally: the bootstrapped owner account). Skipped otherwise.
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
test.skip(!email || !password, "Set E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD to run admin E2E tests");

test.use({ storageState: "tests/e2e/.auth/admin.json" });

test("admin publishes a banner that appears on the website", async ({ page }) => {
  const title = `Test announcement ${randomUUID().slice(0, 6)}`;
  await page.goto("/admin/banners");
  await page.getByRole("button", { name: "New banner" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Button label").fill("See offers");
  await page.getByLabel("Button link").fill("/offers");
  await page.getByRole("button", { name: "Save banner" }).click();
  await expect(page.getByText(title)).toBeVisible();

  // Public site shows it (banner cache is ~30 s).
  await expect(async () => {
    await page.goto("/templates");
    await expect(page.getByRole("region", { name: "Announcement" })).toContainText(title, { timeout: 2_000 });
  }).toPass({ timeout: 90_000, intervals: [5_000] });

  // Clean up.
  await page.goto("/admin/banners");
  await page.getByRole("listitem").filter({ hasText: title }).getByRole("button", { name: "Edit" }).click();
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: title })).toHaveCount(0);
});

test("admin creates a coupon and an offer is listed", async ({ page }) => {
  const code = `E2E${randomUUID().slice(0, 6).toUpperCase()}`;
  await page.goto("/admin/promotions");
  await page.getByRole("button", { name: "New promotion" }).click();
  await page.getByLabel("Name").fill(`E2E coupon ${code}`);
  await page.getByLabel("Coupon code").fill(code);
  await page.getByLabel("Percent off (1–90)").fill("15");
  await page.getByRole("button", { name: "Save promotion" }).click();
  await expect(page.getByRole("row").filter({ hasText: code })).toBeVisible();
  // Pause it again so it doesn't affect anything else.
  await page.getByRole("row").filter({ hasText: code }).getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("row").filter({ hasText: code })).toContainText("paused");
});

test("reports page shows figures, charts and CSV export", async ({ page }) => {
  await page.goto("/admin/reports");
  await expect(page.getByRole("heading", { name: "Reports" })).toBeVisible();
  await expect(page.getByText("Revenue", { exact: true }).first()).toBeVisible();
  // Chart, or "No data in this period" when there were no sales.
  await expect(page.getByRole("figure", { name: "Revenue (KES)" })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Daily CSV" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^pryntkit-daily-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv$/);
});

test("admin builds and publishes a template with the builder", async ({ page }) => {
  const slug = `e2e-poster-${randomUUID().slice(0, 6)}`;
  await page.goto("/admin/templates");
  await page.getByRole("button", { name: "New template" }).click();
  await page.getByLabel("Title").fill("E2E Builder Poster");
  await page.getByLabel("URL").fill(slug);
  await page.getByRole("button", { name: "Create and open builder" }).click();
  await page.waitForURL(/\/builder\/[0-9a-f-]{36}$/, { timeout: 60_000 });

  // Add a headline and edit it in the properties panel.
  await page.getByRole("button", { name: "Text" }).first().click();
  await page.getByLabel("Text", { exact: true }).fill("Builder Gala");
  // Make it customer-editable.
  await page.getByRole("button", { name: "Customer can edit" }).click();
  await page.getByRole("checkbox", { name: /^Text/ }).first().click();
  await expect(page.getByText("Customer form (1 fields")).toBeVisible();

  // Add artwork uploaded from this computer via the Image tool.
  await page.getByRole("button", { name: "Design", exact: true }).click();
  await page.getByRole("button", { name: "Image", exact: true }).click();
  await page.getByLabel("Upload images").setInputFiles("tests/e2e/fixtures/photo.jpg");
  await expect(page.locator('[role="application"]').locator("..").locator('image[href^="/api/v1/template-assets/"]')).toHaveCount(1, { timeout: 20_000 });
  await expect(page.getByText("Draft saved")).toBeVisible({ timeout: 20_000 });

  // Customer preview shows the form.
  await page.getByRole("button", { name: "Preview as customer" }).click();
  await expect(page.getByRole("dialog").getByLabel("Text")).toHaveValue("Builder Gala");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText(/Live: v1/)).toBeVisible({ timeout: 20_000 });

  // Live on the site with a rendered preview.
  const res = await page.request.get(`/api/v1/templates/${slug}/preview.svg`);
  expect(res.ok()).toBe(true);
  expect(await res.text()).toContain("Builder Gala");
  // The uploaded artwork is embedded in the published preview image.
  expect(await (await page.request.get(`/api/v1/templates/${slug}/preview.svg`)).text()).toContain("data:image/jpeg;base64,");
  await page.goto(`/templates/${slug}`);
  await expect(page.getByRole("heading", { level: 1, name: "E2E Builder Poster" })).toBeVisible();
});
