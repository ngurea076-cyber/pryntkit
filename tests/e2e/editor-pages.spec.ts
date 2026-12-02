import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

/** Multi-page editing: fields collapse per page, and on phones the form comes before the preview. */
test.skip(!process.env.E2E_ADMIN_EMAIL, "Set E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD to run admin E2E tests");
test.use({ storageState: "tests/e2e/.auth/admin.json", viewport: { width: 390, height: 844 } });

const text = (id: string, value: string) => ({
  id, type: "text", x: 40, y: 40, width: 500, height: 60, text: value, fontFamily: "sans", fontSize: 40,
  fontWeight: 700, italic: false, color: "#111111", align: "left", lineHeight: 1.2, letterSpacing: 0, uppercase: false,
});

test("a two-page template shows one collapsible section per page, form above the preview on mobile", async ({ page }) => {
  // Mutating API calls must pass the same-origin (CSRF) check, like a browser would.
  const headers = { Origin: process.env.E2E_BASE_URL ?? "http://localhost:3000" };
  // Build and publish a 2-page template through the admin API.
  const cats = (await (await page.request.get("/api/v1/categories")).json()) as { slug: string }[];
  const admin = (await (await page.request.get("/api/v1/admin/templates")).json()) as { categories: { id: string }[] };
  expect(cats.length).toBeGreaterThan(0);
  const title = `Church Programme ${randomUUID().slice(0, 6)}`;
  const created = await page.request.post("/api/v1/admin/templates", {
    headers,
    data: { title, categoryId: admin.categories[0]!.id, size: "A5", pages: 2 },
  });
  expect(created.status()).toBe(201);
  const { id, slug } = (await created.json()) as { id: string; slug: string };
  expect(slug).toBe(title.toLowerCase().replace(/ /g, "-")); // URL generated from the title

  const builder = (await (await page.request.get(`/api/v1/admin/templates/${id}/builder`)).json()) as { document: { pages: { elements: unknown[] }[] } };
  const doc = builder.document;
  doc.pages[0]!.elements = [text("cover", "Sunday Service")];
  doc.pages[1]!.elements = [text("order", "Order of service"), text("pastor", "Rev. Kamau")];
  const fields = [
    { key: "cover_title", label: "Cover title", type: "text", targets: [{ elementId: "cover", property: "text" }], default: "Sunday Service" },
    { key: "inside_title", label: "Inside title", type: "text", targets: [{ elementId: "order", property: "text" }], default: "Order of service" },
    { key: "pastor", label: "Preacher", type: "text", targets: [{ elementId: "pastor", property: "text" }], default: "Rev. Kamau" },
  ];
  expect((await page.request.put(`/api/v1/admin/templates/${id}/draft`, { headers, data: { document: doc, fields } })).ok()).toBe(true);
  expect((await page.request.post(`/api/v1/admin/templates/${id}/publish`, { headers })).ok()).toBe(true);

  await page.goto(`/templates/${slug}`);
  await page.getByRole("button", { name: "Customize this template" }).click();
  await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/, { timeout: 60_000 });

  // Page 1 is open, page 2 collapsed.
  const page1 = page.getByRole("button", { name: /^Page 1/ });
  const page2 = page.getByRole("button", { name: /^Page 2/ });
  await expect(page1).toHaveAttribute("aria-expanded", "true");
  await expect(page2).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByLabel("Cover title")).toBeVisible();
  await expect(page.getByLabel("Preacher")).toHaveCount(0);

  // On a phone the form sits above the preview.
  const formBox = (await page.getByLabel("Cover title").boundingBox())!;
  const previewBox = (await page.getByRole("img", { name: "Live preview of your design" }).boundingBox())!;
  expect(formBox.y).toBeLessThan(previewBox.y);

  // Opening page 2 collapses page 1 and switches the preview to page 2.
  await page2.click();
  await expect(page.getByLabel("Preacher")).toBeVisible();
  await expect(page.getByLabel("Cover title")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: "2" })).toHaveAttribute("aria-current", "page");
  await page.getByLabel("Preacher").fill("Rev. Wanjiru");
  await expect(page.getByText("All changes saved")).toBeVisible();
  await expect(page.getByRole("img", { name: "Live preview of your design" })).toContainText("Rev. Wanjiru");

  // No undo/redo/history buttons; "All changes saved" sits at the top of the form, above the fields.
  await expect(page.getByRole("button", { name: /^(Undo|Redo|History)$/ })).toHaveCount(0);
  const saved = (await page.getByText("All changes saved").boundingBox())!;
  expect(saved.y).toBeLessThan((await page.getByLabel("Preacher").boundingBox())!.y);

  // Reset asks first; cancelling keeps the edit, confirming restores the template defaults.
  await page.getByRole("button", { name: "Reset to template defaults" }).click();
  await page.getByRole("button", { name: "Keep my changes" }).click();
  await expect(page.getByLabel("Preacher")).toHaveValue("Rev. Wanjiru");
  await page.getByRole("button", { name: "Reset to template defaults" }).click();
  await page.getByRole("button", { name: "Reset all fields" }).click();
  await expect(page.getByLabel("Preacher")).toHaveValue("Rev. Kamau");
  await expect(page.getByText("All changes saved")).toBeVisible();
});
