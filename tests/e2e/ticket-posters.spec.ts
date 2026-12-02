import { type ChildProcess, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { expect, test } from "@playwright/test";

/**
 * Ticket-holder posters end to end: an organizer sets up an integration and a VIP-only campaign in
 * the dashboard; the real Node.js example ticketing site (examples/node-ticketing) syncs its tickets
 * and launches the hosted editor for a VIP attendee; a Regular ticket is refused.
 */
test.use({ storageState: "tests/e2e/.auth/user-a.json" });

const EXAMPLE_PORT = 4123;
const EVENT_ID = "EVT-2027-001";
let example: ChildProcess | null = null;

test.afterAll(() => {
  example?.kill();
});

test("organizer connects a ticketing site; VIP gets a poster, Regular is refused, keys never reach the attendee", async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000);
  const origin = { Origin: baseURL! };

  // ── Integration (sandbox): the key is shown once ──
  await page.goto("/dashboard/integrations");
  await page.getByLabel("Integration name").fill(`Tickets ${randomUUID().slice(0, 6)}`);
  await page.getByRole("button", { name: "Create integration" }).click();
  const key = (await page.getByTestId("secret-value").textContent())!.trim();
  expect(key).toMatch(/^chk_test_/);
  await page.getByRole("link", { name: /continue setting up/ }).click();
  await expect(page).toHaveURL(/\/dashboard\/integrations\/[0-9a-f-]{36}$/, { timeout: 60_000 }); // first visit compiles the page
  const integrationId = page.url().split("/").pop()!;

  // Sandbox fixtures load from the dashboard.
  await page.getByRole("button", { name: "Load test tickets" }).click();
  await expect(page.getByRole("cell", { name: "TKT-VIP-001" })).toBeVisible();

  // ── Campaign (sandbox): VIP category only, name locked from the ticket ──
  await page.goto("/dashboard/events");
  await page.getByLabel("Campaign name").fill("VIP — I Will Be Attending");
  await page.getByLabel("Mode").selectOption("SANDBOX");
  await page.getByRole("button", { name: "Create campaign" }).click();
  await expect(page).toHaveURL(/\/dashboard\/events\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const campaignId = page.url().split("/").pop()!;
  await page.getByRole("button", { name: "Open campaign" }).click();
  await expect(page.getByText("active", { exact: true })).toBeVisible();

  await page.getByLabel("Ticket categories").check();
  await page.getByRole("checkbox", { name: /Tickets / }).click();
  await page.getByLabel("Event IDs").fill(EVENT_ID);
  await page.getByLabel("Allowed category IDs").fill("cat-vip");
  await page.getByRole("button", { name: "Save ticket access" }).click();
  await expect(page.getByText("Ticket-only: this link alone")).toBeVisible();

  const detail = (await (await page.request.get(`/api/v1/organizer/campaigns/${campaignId}`)).json()) as { fields: { key: string; label: string; type: string }[] };
  const nameField = detail.fields.find((f) => f.type === "text")!;
  expect(nameField, "the first template needs a text field").toBeTruthy();
  await page.getByLabel(`Ticket data for ${nameField.label}`).selectOption("attendee.name");
  await page.getByLabel(`Attendee access for ${nameField.label}`).selectOption("READ_ONLY");
  await page.getByRole("button", { name: "Save fields" }).click();
  await expect(page.getByLabel(`Attendee access for ${nameField.label}`)).toHaveValue("READ_ONLY");
  const saved = (await (await page.request.get(`/api/v1/organizer/campaigns/${campaignId}`)).json()) as { fieldPolicies: Record<string, { mode: string; source?: string }> };
  expect(saved.fieldPolicies[nameField.key]).toEqual({ mode: "READ_ONLY", source: "attendee.name" });

  // The organizer's browser session can't be used as an API key.
  expect((await page.request.post(`/api/v1/campaigns/${campaignId}/launch-sessions`, { headers: origin, data: { externalEventId: EVENT_ID, externalTicketId: "TKT-82931" } })).status()).toBe(401);

  // ── The example ticketing site (server-side key) ──
  example = spawn(process.execPath, ["--experimental-strip-types", "--no-warnings", "server.ts", "--sync"], {
    cwd: path.join(process.cwd(), "examples/node-ticketing"),
    env: {
      ...process.env,
      PRYNTKIT_API_URL: `${baseURL}/api/v1`,
      PRYNTKIT_API_KEY: key,
      PRYNTKIT_INTEGRATION_ID: integrationId,
      PRYNTKIT_CAMPAIGN_ID: campaignId,
      EVENT_ID,
      PORT: String(EXAMPLE_PORT),
      FORCE_COLOR: "0", // Playwright forces colour; keep the child's log plain
      NO_COLOR: "1",
    },
    stdio: "pipe",
  });
  let exampleLog = "";
  example.stdout!.on("data", (d) => (exampleLog += d));
  example.stderr!.on("data", (d) => (exampleLog += d));
  const syncStarted = Date.now();
  while (!/sync: d+/.test(exampleLog) && Date.now() - syncStarted < 90_000) await page.waitForTimeout(250);
  expect(exampleLog).toMatch(/sync: 200/);

  // ── Attendee: a separate browser with no account ──
  const attendee = await browser.newContext();
  const seen: string[] = [];
  attendee.on("response", async (r) => {
    if (/json|html|javascript|text/.test(r.headers()["content-type"] ?? "")) seen.push(await r.text().catch(() => ""));
  });
  const a = await attendee.newPage();
  await a.goto(`http://localhost:${EXAMPLE_PORT}/`);
  // VIP: launch link → hosted editor with the verified name filled in and locked.
  await a.getByRole("listitem").filter({ hasText: "Jane Doe" }).getByRole("button").click();
  await expect(a).toHaveURL(/\/events\/[a-z0-9-]+$/, { timeout: 60_000 });
  const nameInput = a.getByLabel(nameField.label, { exact: true });
  await expect(nameInput).toHaveValue("Jane Doe");
  await expect(nameInput).toHaveAttribute("readonly", "");
  await expect(a.getByText("Filled in from your ticket.")).toBeVisible();
  await expect(a.getByRole("img", { name: "Live preview of your poster" })).toContainText(/jane doe/i);
  await expect(a.getByRole("link", { name: "Back to your tickets" })).toHaveAttribute("href", `http://localhost:${EXAMPLE_PORT}/`);

  await a.getByRole("button", { name: "Create my poster" }).click();
  await expect(a.getByText("Your poster is ready.")).toBeVisible({ timeout: 60_000 });
  const download = a.waitForEvent("download");
  await a.getByRole("link", { name: "Download poster" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);

  // Opening the poster again from the ticket site reuses the same poster: still one use.
  await a.goto(`http://localhost:${EXAMPLE_PORT}/`);
  await a.getByRole("listitem").filter({ hasText: "Jane Doe" }).getByRole("button").click();
  await expect(a.getByRole("link", { name: "Download poster" })).toBeVisible({ timeout: 60_000 });
  const after = (await (await page.request.get(`/api/v1/organizer/campaigns/${campaignId}`)).json()) as { usedCount: number };
  expect(after.usedCount).toBe(1);

  // Regular ticket: refused on the ticket site, no editor.
  await a.goto(`http://localhost:${EXAMPLE_PORT}/`);
  await a.getByRole("listitem").filter({ hasText: "John Mwangi" }).getByRole("button").click();
  await expect(a.getByRole("alert")).toHaveText("This ticket type can't use this poster.");
  await expect(a).toHaveURL(new RegExp(`localhost:${EXAMPLE_PORT}`));

  // Knowing the campaign URL doesn't help a guest without a ticket.
  const slug = (await (await page.request.get(`/api/v1/organizer/campaigns/${campaignId}`)).json()).slug as string;
  const stranger = await browser.newContext();
  const s = await stranger.newPage();
  await s.goto(`/events/${slug}`);
  await expect(s.getByText("This poster is for verified ticket holders")).toBeVisible();
  await expect(s.getByRole("button", { name: "Create my poster" })).toHaveCount(0);
  await stranger.close();

  // Nothing the attendee's browser received contains an API key or its secret part.
  expect(seen.length).toBeGreaterThan(5);
  for (const body of seen) {
    expect(body).not.toContain(key);
    expect(body).not.toMatch(/chk_(live|test)_[0-9A-Za-z]{12}/);
  }
  await attendee.close();

  // Dashboard shows the decisions.
  await page.goto(`/dashboard/events/${campaignId}`);
  await expect(page.getByText(/Wrong ticket category: 1/)).toBeVisible();
  await expect(page.getByText("Posters created", { exact: true }).locator("..")).toContainText("1 / 50");
});

test("developer portal and API reference render from the OpenAPI spec", async ({ page }) => {
  await page.goto("/developers");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Event posters for your ticketing platform");
  await expect(page.getByRole("cell", { name: "TKT-VIP-001" })).toBeVisible();
  await expect(page.getByText("CAPACITY_EXHAUSTED", { exact: true })).toBeVisible();
  await page.goto("/developers/reference");
  await page.getByRole("button", { name: /\/campaigns\/\{campaignId\}\/launch-sessions/ }).click();
  await page.getByLabel("campaignId").fill("abc");
  await expect(page.locator("pre").filter({ hasText: "launch-sessions" })).toContainText('/api/v1/campaigns/abc/launch-sessions');
  await expect(page.locator("pre").filter({ hasText: "launch-sessions" })).toContainText("$PRYNTKIT_API_KEY");
});
