import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

/** Grouped layers, boxed-letter text and the 1:1 listing thumbnail. */
test.skip(!process.env.E2E_ADMIN_EMAIL, "Set E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD to run builder E2E tests");
test.use({ storageState: "tests/e2e/.auth/admin.json" });

interface Doc {
  pages: { elements: { id: string; type: string; groupId?: string; width: number; boxes?: { fill: string | null; stroke: string | null; shape: string } }[] }[];
}

test("groups show as folders in Layers, text gets boxed letters, and the template gets a square thumbnail", async ({ page }) => {
  const slug = `e2e-boxed-${randomUUID().slice(0, 6)}`;
  const title = `E2E Boxed ${slug.slice(-6)}`;
  await page.goto("/admin/templates");
  await page.getByRole("button", { name: "New template" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("URL").fill(slug);
  await page.getByRole("button", { name: "Create and open builder" }).click();
  await page.waitForURL(/\/builder\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const id = page.url().split("/").pop()!;

  // Group two shapes: Layers shows one folder row holding both.
  // Shapes live in one "Shapes" library.
  await page.getByRole("button", { name: "Shapes", exact: true }).click();
  await page.getByRole("button", { name: "Add Square" }).click();
  await page.getByRole("button", { name: "Shapes", exact: true }).click();
  await page.getByRole("button", { name: "Add Circle" }).click();
  await page.locator("body").press("Control+a");
  await page.locator("body").press("Control+g");
  const layers = page.getByRole("list", { name: "Layers" });
  const folder = layers.getByRole("listitem", { name: /^Group group-/ });
  await expect(folder).toBeVisible();
  await expect(folder.getByRole("listitem")).toHaveCount(2);
  await folder.getByRole("button", { name: "Collapse group" }).click();
  await expect(folder.getByRole("listitem")).toHaveCount(0);

  // Boxed letters on a text element, tall cells, custom colours.
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.getByLabel("Text", { exact: true }).fill("KARIBU");
  await page.getByLabel("Boxed letters").check();
  await page.getByLabel("Box background", { exact: true }).fill("#123456");
  await page.getByLabel("Box outline", { exact: true }).fill("#ff0000");
  await page.getByLabel("Box shape").selectOption("tall");
  await page.getByRole("button", { name: /Fit width to 6 characters/ }).click();

  await expect(page.getByText("Draft saved")).toBeVisible({ timeout: 20_000 });
  const doc = ((await (await page.request.get(`/api/v1/admin/templates/${id}/builder`)).json()) as { document: Doc }).document;
  const els = doc.pages[0]!.elements;
  expect(els.filter((e) => e.groupId)).toHaveLength(2);
  const text = els.find((e) => e.type === "text")!;
  expect(text.boxes).toMatchObject({ fill: "#123456", stroke: "#ff0000", shape: "tall" });

  // Publishing works with boxed text and groups, and the preview image shows the boxes.
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText(/Published version 1/)).toBeVisible({ timeout: 30_000 });
  const preview = await page.request.get(`/api/v1/templates/${slug}/preview.svg?v=1`);
  expect(preview.status()).toBe(200);
  expect(await preview.text()).toContain('fill="#123456" stroke="#ff0000"');

  // Square listing thumbnail from the template's Edit dialog (the landscape photo is centre-cropped).
  await page.goto("/admin/templates");
  await page.getByRole("row").filter({ hasText: title }).getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Thumbnail image file").setInputFiles("tests/e2e/fixtures/photo.jpg");
  await expect(page.getByRole("status").filter({ hasText: /Saved/ })).toBeVisible({ timeout: 30_000 });
  const src = await page.getByRole("img", { name: "Listing thumbnail" }).getAttribute("src");
  expect(src).toMatch(new RegExp(`^/api/v1/template-thumbnails/${id}/[0-9a-f-]+\\.jpg$`));
  const img = await page.request.get(src!);
  expect(img.headers()["content-type"]).toBe("image/jpeg");
});
