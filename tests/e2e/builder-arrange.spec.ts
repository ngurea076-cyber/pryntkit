import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";

/** Multi-select, grouping, alignment to the page and multi-page templates in the builder. */
test.skip(!process.env.E2E_ADMIN_EMAIL, "Set E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD to run builder E2E tests");
test.use({ storageState: "tests/e2e/.auth/admin.json" });

interface Doc {
  canvas: { width: number; height: number };
  pages: { elements: { id: string; x: number; y: number; width: number; height: number; groupId?: string }[] }[];
}

async function savedDraft(page: Page, id: string): Promise<Doc> {
  await expect(page.getByText("Draft saved")).toBeVisible({ timeout: 20_000 });
  const res = await page.request.get(`/api/v1/admin/templates/${id}/builder`);
  return ((await res.json()) as { document: Doc }).document;
}

test("selects several elements, groups them and centres the group on the page", async ({ page }) => {
  const slug = `e2e-arrange-${randomUUID().slice(0, 6)}`;
  await page.goto("/admin/templates");
  await page.getByRole("button", { name: "New template" }).click();
  await page.getByLabel("Title").fill("E2E Arrange Programme");
  await page.getByLabel("URL").fill(slug);
  await page.getByLabel("Pages").selectOption("2");
  await page.getByRole("button", { name: "Create and open builder" }).click();
  await page.waitForURL(/\/builder\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const id = page.url().split("/").pop()!;

  // Two pages exist from the start.
  await expect(page.getByRole("button", { name: "1", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "2", exact: true })).toBeVisible();

  // Shapes live in one "Shapes" library.
  await page.getByRole("button", { name: "Shapes", exact: true }).click();
  await page.getByRole("button", { name: "Add Square" }).click();
  await page.getByRole("button", { name: "Shapes", exact: true }).click();
  await page.getByRole("button", { name: "Add Circle" }).click();

  // Select both and group them.
  await page.locator("body").press("Control+a");
  await expect(page.getByText("2 items selected")).toBeVisible();
  await page.getByRole("button", { name: "Group", exact: true }).click();
  await expect(page.getByText(/Group \(2 items\)/)).toBeVisible();

  // Align the whole group to the page centre (horizontal and vertical).
  await page.getByRole("button", { name: /Align centre/ }).click();
  await page.getByRole("button", { name: /Align middle/ }).click();

  const doc = await savedDraft(page, id);
  const els = doc.pages[0]!.elements;
  expect(els).toHaveLength(2);
  expect(new Set(els.map((e) => e.groupId)).size).toBe(1);
  expect(els[0]!.groupId).toMatch(/^group-\d+$/);
  const left = Math.min(...els.map((e) => e.x));
  const right = Math.max(...els.map((e) => e.x + e.width));
  const top = Math.min(...els.map((e) => e.y));
  const bottom = Math.max(...els.map((e) => e.y + e.height));
  expect(Math.abs((left + right) / 2 - doc.canvas.width / 2)).toBeLessThan(0.5);
  expect(Math.abs((top + bottom) / 2 - doc.canvas.height / 2)).toBeLessThan(0.5);
  expect(doc.pages).toHaveLength(2);

  // Ungroup, then align the two items to each other (left edges).
  await page.getByRole("button", { name: "Ungroup", exact: true }).click();
  await page.getByRole("radio", { name: "To selection" }).click();
  await page.getByRole("button", { name: /Align left/ }).click();
  const after = (await savedDraft(page, id)).pages[0]!.elements;
  expect(after.every((e) => !e.groupId)).toBe(true);
  expect(after[0]!.x).toBe(after[1]!.x);

  // Duplicate page 1 → three pages.
  await page.locator("body").press("Escape");
  await page.getByRole("button", { name: "Duplicate this page" }).click();
  expect((await savedDraft(page, id)).pages).toHaveLength(3);
});
