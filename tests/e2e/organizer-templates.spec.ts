import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

/** An event organizer (ordinary customer account) designs a private poster template and uses it in a campaign. */
test.use({ storageState: "tests/e2e/.auth/user-a.json" });

test("organizer designs a private poster template, publishes it and uses it in a campaign", async ({ page }) => {
  test.setTimeout(240_000);
  const title = `Summit Poster ${randomUUID().slice(0, 6)}`;

  // Grouped sidebar: Events opens to reveal the new section.
  await page.goto("/dashboard");
  const nav = page.getByRole("navigation", { name: "Dashboard" });
  const events = nav.getByRole("button", { name: "Events" });
  await expect(events).toHaveAttribute("aria-expanded", "false");
  await expect(nav.getByRole("link", { name: "My poster templates" })).toBeHidden();
  await events.click();
  await expect(events).toHaveAttribute("aria-expanded", "true");
  await nav.getByRole("link", { name: "My poster templates" }).click();
  await expect(page).toHaveURL(/\/dashboard\/poster-templates$/, { timeout: 60_000 });
  // The current section stays open, and can still be collapsed.
  await expect(events).toHaveAttribute("aria-expanded", "true");
  await nav.getByRole("button", { name: "My work" }).click();
  await expect(nav.getByRole("link", { name: "My designs" })).toBeVisible();

  // Create → the builder opens on the organizer's own route.
  await page.getByLabel("Template name").fill(title);
  await page.getByLabel("Size").selectOption("INSTAGRAM_POST");
  await page.getByRole("button", { name: "Create & open builder" }).click();
  await expect(page).toHaveURL(/\/design-studio\/[0-9a-f-]{36}$/, { timeout: 90_000 });
  const id = page.url().split("/").pop()!;
  await expect(page.getByRole("link", { name: "← My poster templates" })).toBeVisible();

  // Add a headline and hand it to attendees as an editable field.
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.getByLabel("Text", { exact: true }).fill("I WILL BE ATTENDING");
  await page.getByRole("button", { name: "Customer can edit", exact: true }).click();
  await page.getByRole("checkbox", { name: /^Text/ }).first().check();
  await page.getByRole("button", { name: "Design", exact: true }).click();
  await expect(page.getByText("Draft saved")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText(/Published version 1/)).toBeVisible({ timeout: 30_000 });

  // The organizer's API only; the staff builder and the marketplace never see it.
  expect((await page.request.get(`/api/v1/admin/templates/${id}/builder`)).status()).toBe(403);
  const own = await page.request.get(`/api/v1/organizer/my-templates/${id}/builder`);
  const slug = ((await own.json()) as { template: { slug: string } }).template.slug;
  expect((await page.request.get(`/api/v1/templates/${slug}`)).status()).toBe(404);
  await page.goto(`/templates/${slug}`);
  await expect(page.getByRole("heading", { name: title })).toHaveCount(0);

  // Listed with a preview, and offered first when creating a campaign.
  await page.goto("/dashboard/poster-templates");
  const card = page.getByRole("listitem").filter({ hasText: title });
  await expect(card.getByText("Published v1")).toBeVisible();
  await expect(card.locator("svg")).toContainText("I WILL BE ATTENDING");
  await card.getByRole("link", { name: "Use in a campaign" }).click();
  await expect(page).toHaveURL(/\/dashboard\/events$/, { timeout: 60_000 });
  const select = page.getByLabel("Template", { exact: true });
  await expect(select.locator('optgroup[label="Your templates"] option').first()).toHaveText(new RegExp(title));
  await page.getByLabel("Campaign name").fill(`${title} campaign`);
  await select.selectOption({ label: `${title} (Instagram post)` });
  await page.getByRole("button", { name: "Create campaign" }).click();
  await expect(page).toHaveURL(/\/dashboard\/events\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.getByText(`Template: ${title}`)).toBeVisible();
});
