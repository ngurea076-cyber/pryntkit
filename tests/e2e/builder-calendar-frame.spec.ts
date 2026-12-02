import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

/** Calendar element driven by a customer date field, and a shape converted into a photo frame. */
test.skip(!process.env.E2E_ADMIN_EMAIL, "Set E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD to run builder E2E tests");
test.use({ storageState: "tests/e2e/.auth/admin.json" });

interface El {
  id: string;
  type: string;
  date?: string;
  clip?: { shape: string; d?: string };
  groupId?: string;
  colorLink?: string;
  fill?: string | null;
  stroke?: string;
  view?: { width: number };
}

test("a calendar redraws for the customer's date, and a circle becomes a round photo frame", async ({ page }) => {
  const title = `Save The Date ${randomUUID().slice(0, 6)}`;
  await page.goto("/admin/templates");
  await page.getByRole("button", { name: "New template" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("button", { name: "Create and open builder" }).click();
  await page.waitForURL(/\/builder\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const id = page.url().split("/").pop()!;
  const tab = (name: string) => page.getByRole("button", { name, exact: true }).click();

  // Calendar, with its date handed to the customer.
  await page.getByRole("button", { name: "Calendar", exact: true }).click();
  await page.getByLabel("Marker", { exact: true }).selectOption("heart");
  await tab("Customer can edit");
  await page.getByRole("checkbox", { name: /Date \(customer picks it\)/ }).check();
  await tab("Design");

  // A circle (from the Shapes library) converted into a photo frame, then reshaped from the frame picker.
  await page.getByRole("button", { name: "Shapes", exact: true }).click();
  await expect(page.getByRole("list", { name: "Shapes" }).getByRole("button")).toHaveCount(34);
  await page.getByRole("button", { name: "Add Circle" }).click();
  await page.getByRole("button", { name: "Convert to photo frame" }).click();
  const frameShapes = page.getByRole("radiogroup", { name: "Frame shape" });
  await expect(frameShapes.getByRole("radio")).toHaveCount(34);
  await expect(frameShapes.getByRole("radio", { name: "Circle" })).toHaveAttribute("aria-checked", "true");
  // Hovering previews on the canvas only; clicking applies.
  await frameShapes.getByRole("radio", { name: "Star", exact: true }).hover();
  await frameShapes.getByRole("radio", { name: "Heart" }).click();
  await expect(frameShapes.getByRole("radio", { name: "Heart" })).toHaveAttribute("aria-checked", "true");
  await tab("Customer can edit");
  await page.getByRole("checkbox", { name: "Photo" }).check();
  await tab("Design");

  // A phone icon in a circle holder, then its two parts linked and recoloured together.
  await page.getByRole("button", { name: "Icons", exact: true }).click();
  await page.getByRole("radio", { name: "In a circle" }).click();
  await page.getByLabel("Search icons").fill("phone");
  await page.getByRole("button", { name: "Add Phone icon" }).click();
  await page.getByRole("button", { name: "Link colours" }).click();
  await page.getByLabel("Colour of all selected").fill("#be185d");
  await expect(page.getByRole("button", { name: "Unlink colours" })).toBeVisible();

  await expect(page.getByText("Draft saved")).toBeVisible({ timeout: 20_000 });
  const builder = (await (await page.request.get(`/api/v1/admin/templates/${id}/builder`)).json()) as { document: { pages: { elements: El[] }[] }; template: { slug: string } };
  const els = builder.document.pages[0]!.elements;
  expect(els.find((e) => e.type === "calendar")?.date).toBe("2027-02-14");
  expect(els.find((e) => e.type === "image")?.clip).toMatchObject({ shape: "path", d: expect.stringMatching(/^M50 97C/) }); // heart
  const holder = els.find((e) => e.id.startsWith("icon-holder"))!;
  const icon = els.find((e) => e.id.startsWith("icon-phone"))!;
  expect(icon.view).toEqual({ width: 24, height: 24 });
  expect(holder.groupId).toBeTruthy();
  expect(icon.groupId).toBe(holder.groupId);
  expect(icon.colorLink).toBe(holder.colorLink);
  expect([holder.fill, icon.stroke]).toEqual(["#be185d", "#be185d"]);
  expect(els.filter((e) => e.type === "ellipse").map((e) => e.id)).toEqual([holder.id]); // the circle became the frame

  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText(/Published version 1/)).toBeVisible({ timeout: 30_000 });
  const slug = builder.template.slug;

  // The public page carries the SEO title and product data; the share image is a JPEG.
  await page.goto(`/templates/${slug}`);
  await expect(page).toHaveTitle(new RegExp(`^${title} Template: .*Print in Kenya`));
  expect(await page.locator('script[type="application/ld+json"]').allTextContents()).toEqual(expect.arrayContaining([expect.stringContaining('"@type":"Product"')]));
  const og = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect((await page.request.get(og!)).headers()["content-type"]).toBe("image/jpeg");

  // Customer picks a new date: the calendar switches month and marks the day.
  await page.getByRole("button", { name: "Customize this template" }).click();
  await expect(page).toHaveURL(/\/designs\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const preview = page.getByRole("img", { name: "Live preview of your design" });
  await expect(preview).toContainText("FEBRUARY 2027");
  await page.getByLabel("Date", { exact: true }).fill("2027-12-25");
  await expect(preview).toContainText("DECEMBER 2027");
  await expect(preview).not.toContainText("FEBRUARY 2027");
  await expect(page.getByText("All changes saved")).toBeVisible({ timeout: 20_000 });
});
