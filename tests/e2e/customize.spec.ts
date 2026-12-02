import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const userA = "tests/e2e/.auth/user-a.json";
const userB = "tests/e2e/.auth/user-b.json";

test("visitor browses and searches templates without an account", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Design. Download. Print." })).toBeVisible();
  await page.getByRole("link", { name: "Browse Templates" }).first().click();
  await expect(page).toHaveURL(/\/templates/);
  await expect(page.locator('p[aria-live="polite"]')).toHaveText(/^\d+ templates?$/);
  await page.getByRole("combobox", { name: "Search templates" }).fill("wedding");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: /Results for “wedding”/ })).toBeVisible();
});

test.describe("signed in", () => {
  test.use({ storageState: userA });

  test("customizes a free template and downloads a print-size vector file", async ({ page }) => {
    await page.goto("/templates/sunday-worship-poster");
    await page.getByRole("button", { name: "Customize this template" }).click();
    await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/, { timeout: 60_000 }); // cold dev server compiles the editor on first load

    await page.getByLabel("Headline").fill("Harambee\nSunday");
    await expect(page.getByText("All changes saved")).toBeVisible();

    // Only the template's own fields are offered.
    await expect(page.getByLabel("Font size")).toHaveCount(0);

    await page.getByRole("radio", { name: "WhatsApp" }).click();
    await page.getByLabel("WhatsApp number").fill("0712345678");
    await expect(page.getByText("All changes saved")).toBeVisible();

    await page.getByRole("button", { name: /Download/ }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByText("PDF — print ready").click()]);
    expect(download.suggestedFilename()).toBe("sunday-worship-poster.pdf");
    const pdf = readFileSync(await download.path());
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    // A3 = 841.89 × 1190.55 pt
    expect(pdf.toString("latin1")).toMatch(/\/MediaBox \[0 0 841\.8\d* 1190\.5\d*\]/);
    expect(pdf.toString("latin1")).toContain("/FontFile2");

    await page.getByRole("button", { name: /Download/ }).click();
    const [svgDownload] = await Promise.all([page.waitForEvent("download"), page.getByText("SVG — vector").click()]);
    const svg = readFileSync(await svgDownload.path(), "utf8");
    expect(svg).toContain('width="297mm" height="420mm"');
    expect(svg).toContain("Harambee");
    expect(svg).not.toContain("<image");
    expect(svg).not.toContain("<script");

    await page.goto("/dashboard/designs");
    await expect(page.getByRole("link", { name: /Sunday Worship Poster/ }).first()).toBeVisible();
  });

  test("premium templates can't be customized without purchase", async ({ page }) => {
    await page.goto("/templates/garden-wedding-invitation");
    await expect(page.getByRole("button", { name: "Customize this template" })).toHaveCount(0);
    // Without Paystack keys the page explains payments are off; with keys it offers a Buy button.
    await expect(
      page.getByText(/Online payments aren.t switched on yet/).or(page.getByRole("button", { name: /Buy 7-day access/ })),
    ).toBeVisible();

    // The API refuses too, even if the UI is bypassed.
    const status = await page.evaluate(async () => {
      const t = await (await fetch("/api/v1/templates/garden-wedding-invitation")).json();
      const res = await fetch("/api/v1/designs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ templateId: t.id }),
      });
      return res.status;
    });
    expect(status).toBe(403);
  });

  test("another customer cannot open my design", async ({ page, browser }) => {
    await page.goto("/templates/certificate-of-achievement");
    await page.getByRole("button", { name: "Customize this template" }).click();
    await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/, { timeout: 60_000 }); // cold dev server compiles the editor on first load
    const designUrl = page.url();

    const other = await browser.newContext({ storageState: userB });
    const res = await (await other.newPage()).goto(designUrl);
    expect(res?.status()).toBe(404);
    await other.close();
  });
});

test("dashboard requires sign-in", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fdashboard/);
});

test.describe("photos", () => {
  test.use({ storageState: userA });

  test("uploads a photo, frames it and downloads a PNG containing it", async ({ page }) => {
    await page.goto("/templates/birthday-photo-post");
    await page.getByRole("button", { name: "Customize this template" }).click();
    await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/, { timeout: 60_000 }); // cold dev server compiles the editor on first load

    await page.locator('input[type="file"]').setInputFiles("tests/e2e/fixtures/photo.jpg");
    await expect(page.getByLabel("Zoom")).toBeVisible();
    await page.getByLabel("Zoom").fill("1.5");
    await expect(page.getByText("All changes saved")).toBeVisible();
    // The live preview shows the uploaded photo (owner-only URL).
    await expect(page.locator('[aria-label="Live preview of your design"] image')).toHaveAttribute("href", /\/api\/v1\/uploads\/[0-9a-f-]{36}\/content$/);

    await page.getByRole("button", { name: /Download/ }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByText("PNG", { exact: true }).click()]);
    expect(download.suggestedFilename()).toBe("birthday-photo-post.png");
    const file = readFileSync(await download.path());
    expect(file.subarray(1, 4).toString()).toBe("PNG");
    expect(file.readUInt32BE(16)).toBe(1080);
  });
});
