import "reflect-metadata";
import { randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { createPrismaClient, type PrismaClient } from "@pryntkit/db";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { configureApp } from "../src/app.factory.js";
import { AuditService } from "../src/audit/audit.service.js";
import type { Env } from "../src/config/env.js";
import { ENV } from "../src/config/env.js";
import { ApiKeyGuard, IdempotencyService, keyLimiter } from "../src/events/api-key.guard.js";
import { SecretBox, verifyWebhookSignature } from "../src/events/crypto.js";
import { DeveloperApiController } from "../src/events/developer-api.controller.js";
import { EventCampaignsService } from "../src/events/event-campaigns.service.js";
import { EventsPublicController } from "../src/events/events.controller.js";
import { IntegrationsService } from "../src/events/integrations.service.js";
import { OPENAPI } from "../src/events/openapi.js";
import { ParticipationService } from "../src/events/participation.service.js";
import { TicketsService } from "../src/events/tickets.service.js";
import { WebhooksService } from "../src/events/webhooks.service.js";
import { StorageService } from "../src/storage/storage.service.js";
import { TemplateAssetsService } from "../src/admin/assets/template-assets.controller.js";
import { PRISMA } from "../src/prisma/prisma.service.js";
import { resetDatabase } from "./db.js";
import { testServices } from "./helpers.js";

const url = process.env.TEST_DATABASE_URL;
const EVENT = "EVT-2027-001";
void keyLimiter;

const env = {
  NODE_ENV: "test",
  APP_URL: "https://pryntkit.test",
  BETTER_AUTH_SECRET: "b".repeat(40),
  INTEGRATION_ALLOW_PRIVATE_NETWORK: true,
  BACKGROUND_JOBS: "off",
  S3_BUCKET_PRIVATE: "private",
  S3_BUCKET_PUBLIC: "public",
} as unknown as Env;

const document = {
  schemaVersion: 1,
  canvas: { width: 540, height: 540 },
  physical: { width: 540, height: 540, unit: "px" },
  pages: [
    {
      id: "p1",
      background: "#111827",
      elements: [
        { id: "name", type: "text", x: 30, y: 300, width: 480, height: 50, text: "Your Name", fontFamily: "sans", fontSize: 36, color: "#ffffff" },
        { id: "role", type: "text", x: 30, y: 360, width: 480, height: 30, text: "Role", fontFamily: "sans", fontSize: 20, color: "#ffffff" },
        { id: "badge", type: "text", x: 30, y: 30, width: 480, height: 30, text: "I WILL BE ATTENDING", fontFamily: "sans", fontSize: 20, color: "#fbbf24" },
        { id: "photo", type: "image", x: 170, y: 80, width: 200, height: 200, src: "", fit: "cover" },
      ],
    },
  ],
};
const fields = [
  { key: "full_name", label: "Full name", type: "text", targets: [{ elementId: "name", property: "text" }], default: "Your Name", required: true, maxLength: 40 },
  { key: "role", label: "Role", type: "text", targets: [{ elementId: "role", property: "text" }], default: "", maxLength: 40 },
  { key: "category", label: "Attendance", type: "text", targets: [{ elementId: "badge", property: "text" }], default: "I WILL BE ATTENDING", maxLength: 40 },
  { key: "photo", label: "Photo", type: "image", targets: [{ elementId: "photo", property: "src" }], default: "" },
];

describe.skipIf(!url)("Event campaigns & developer API (database, HTTP)", () => {
  let prisma: PrismaClient;
  let app: NestExpressApplication;
  let posters: ParticipationService;
  let tickets: TicketsService;
  let webhooks: WebhooksService;
  let campaigns: EventCampaignsService;
  let integrations: IntegrationsService;
  let organizer: string;
  let otherOrganizer: string;
  let templateId: string;

  beforeAll(async () => {
    prisma = createPrismaClient(url);
    const { storage, assets } = testServices(prisma);
    const box = new SecretBox(env.BETTER_AUTH_SECRET);
    const audit = new AuditService(prisma);
    const moduleRef = await Test.createTestingModule({
      controllers: [DeveloperApiController, EventsPublicController],
      providers: [
        { provide: PRISMA, useValue: prisma },
        { provide: ENV, useValue: env },
        { provide: StorageService, useValue: storage },
        { provide: TemplateAssetsService, useValue: assets },
        { provide: AuditService, useValue: audit },
        { provide: SecretBox, useValue: box },
        TicketsService,
        ParticipationService,
        WebhooksService,
        IdempotencyService,
        ApiKeyGuard,
      ],
    }).compile();
    app = configureApp(moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false }));
    await app.init();
    posters = moduleRef.get(ParticipationService);
    tickets = moduleRef.get(TicketsService);
    webhooks = moduleRef.get(WebhooksService);
    campaigns = new EventCampaignsService(prisma, env, audit);
    integrations = new IntegrationsService(prisma, env, audit, tickets, webhooks, box);
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    const mk = (name: string) => prisma.user.create({ data: { id: randomUUID(), name, email: `${randomUUID()}@t.local`, emailVerified: true } });
    organizer = (await mk("Organizer")).id;
    otherOrganizer = (await mk("Other organizer")).id;
    const cat = await prisma.category.create({ data: { slug: "posters", name: "Posters" } });
    const t = await prisma.template.create({
      data: {
        slug: "attending", title: "I Will Be Attending", description: "d", categoryId: cat.id, status: "PUBLISHED", publishedAt: new Date(),
        access: "FREE", priceCents: 0, width: 540, height: 540, unit: "PX", sizeLabel: "Square", orientation: "SQUARE", previewUrl: "/p.svg", tags: [],
      },
    });
    const v = await prisma.templateVersion.create({ data: { templateId: t.id, version: 1, document, fields, contentHash: "h" } });
    await prisma.template.update({ where: { id: t.id }, data: { currentVersionId: v.id } });
    templateId = t.id;
  });

  const api = () => request(app.getHttpServer());

  /** Organizer + LIVE sync integration + VIP campaign with capacity, wired like the spec's example. */
  async function setup(opts: { capacity?: number; mode?: "CATEGORY_RESTRICTED" | "TICKET_REQUIRED" | "PUBLIC"; integrationType?: "TICKET_SYNC" | "VERIFICATION_API" | "HYBRID"; owner?: string } = {}) {
    const owner = opts.owner ?? organizer;
    const created = await integrations.create(owner, { name: "Tickets", environment: "LIVE", integrationType: opts.integrationType ?? "TICKET_SYNC" });
    const integrationId = created.integration.id;
    const key = created.apiKey.key;
    const { id: campaignId, slug } = await campaigns.create(owner, { name: "VIP — I Will Be Attending", templateId, environment: "LIVE" });
    await campaigns.update(owner, campaignId, { status: "ACTIVE" });
    if (opts.capacity !== 0) await campaigns.grant(owner, campaignId, { units: opts.capacity ?? 10, note: "test capacity" });
    await campaigns.setEligibility(owner, campaignId, {
      accessMode: opts.mode ?? "CATEGORY_RESTRICTED",
      allowedIntegrationIds: [integrationId],
      allowedEventIds: [EVENT],
      allowedCategoryIds: ["cat-vip"],
      allowedCategoryNames: [],
      permittedStatuses: ["VALID", "CHECKED_IN"],
      allowedTicketKeys: [],
      configuration: {},
    });
    await campaigns.setFieldPolicies(owner, campaignId, {
      full_name: { mode: "READ_ONLY", source: "attendee.name" },
      role: { mode: "EDITABLE", source: "attendee.role" },
      category: { mode: "HIDDEN", source: "ticket.categoryName" },
    });
    const auth = { Authorization: `Bearer ${key}` };
    const sync = (externalTicketId: string, over: Record<string, unknown> = {}) =>
      api()
        .put(`/api/v1/integrations/${integrationId}/tickets/${externalTicketId}`)
        .set(auth)
        .send({ externalEventId: EVENT, status: "VALID", categoryId: "cat-vip", categoryName: "VIP", attendee: { name: "Jane Doe", role: "CEO", organization: "Example Ltd" }, version: 1, ...over });
    return { integrationId, key, auth, campaignId, slug, sync };
  }

  const usedCount = async (id: string) => (await prisma.eventCampaign.findUniqueOrThrow({ where: { id } })).usedCount;

  async function waitFinal(auth: Record<string, string>, campaignId: string, posterId: string) {
    for (let i = 0; i < 100; i++) {
      const r = await api().get(`/api/v1/campaigns/${campaignId}/posters/${posterId}`).set(auth);
      if (r.body.status === "finalized" || r.body.status === "failed") return r.body;
      await new Promise((res) => setTimeout(res, 100));
    }
    throw new Error("poster did not finish");
  }

  // ── 1, 2, 3, 4, 11, 17 ───────────────────────────────────────

  it("1/2/11: a VIP ticket launches the hosted editor; a Regular ticket can't, even with the campaign ID", async () => {
    const s = await setup();
    await s.sync("TKT-82931").expect(200);
    await s.sync("TKT-REG", { categoryId: "cat-regular", categoryName: "Regular", attendee: { name: "Rob Regular" } }).expect(200);

    const ok = await api().post(`/api/v1/campaigns/${s.campaignId}/launch-sessions`).set(s.auth).send({ integrationId: s.integrationId, externalEventId: EVENT, externalTicketId: "TKT-82931", returnUrl: "https://tickets.example.com/my-tickets" });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ authorized: true, expiresIn: 300, existingPoster: false });
    expect(ok.body.launchUrl).toMatch(/^https:\/\/pryntkit\.test\/launch\/[A-Za-z0-9_-]{43}$/);

    const no = await api().post(`/api/v1/campaigns/${s.campaignId}/launch-sessions`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-REG" });
    expect(no.status).toBe(403);
    expect(no.body).toMatchObject({ code: "NOT_ELIGIBLE", reasonCode: "CATEGORY_NOT_ALLOWED", authorized: false });
    // No attendee information leaks in a rejection.
    expect(JSON.stringify(no.body)).not.toMatch(/Rob|Regular|cat-regular/);
    // The browser route can't be used to bypass the rule either.
    const guest = await api().post(`/api/v1/events/${s.slug}/participations`).set("Origin", env.APP_URL);
    expect(guest.status).toBe(403);
    expect(guest.body.code).toBe("TICKET_REQUIRED");

    // The launch token is single-use.
    const token = ok.body.launchUrl.split("/").pop();
    const ex = await api().post("/api/v1/launch/exchange").send({ token });
    expect(ex.status).toBe(200);
    expect(ex.body.slug).toBe(s.slug);
    expect((await api().post("/api/v1/launch/exchange").send({ token })).status).toBe(410);
  });

  it("3/4/17: autofills the verified name, refuses edits to locked fields, and never sends secrets to the browser", async () => {
    const s = await setup();
    await s.sync("TKT-82931").expect(200);
    const launch = await api().post(`/api/v1/campaigns/${s.campaignId}/launch-sessions`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-82931" });
    const ex = await api().post("/api/v1/launch/exchange").send({ token: launch.body.launchUrl.split("/").pop() });
    const cookie = ex.headers["set-cookie"] as unknown as string[];
    expect(cookie[0]).toMatch(/HttpOnly/i);
    expect(cookie[0]).toMatch(/Path=\/api\/v1\/events/);

    const pub = await api().get(`/api/v1/events/${s.slug}`);
    const me = await api().get(`/api/v1/events/${s.slug}/me`).set("Cookie", cookie);
    expect(me.status).toBe(200);
    expect(me.body.values).toMatchObject({ full_name: "Jane Doe", role: "CEO" });
    // Hidden fields aren't editable fields for the attendee…
    expect(me.body.values).not.toHaveProperty("category");
    expect(pub.body.fields.map((f: { key: string }) => f.key)).toEqual(["full_name", "role", "photo"]);
    expect(pub.body.fields.find((f: { key: string }) => f.key === "full_name").locked).toBe(true);
    // …but the poster still shows the ticket's category.
    expect(me.body.previewValues.category).toBe("VIP");

    const locked = await api().patch(`/api/v1/events/${s.slug}/me`).set("Cookie", cookie).set("Origin", env.APP_URL).send({ revision: me.body.revision, values: { full_name: "Someone Else" } });
    expect(locked.status).toBe(422);
    expect(locked.body.code).toBe("LOCKED_FIELD");
    const hidden = await api().patch(`/api/v1/events/${s.slug}/me`).set("Cookie", cookie).send({ revision: me.body.revision, values: { category: "SPEAKER" } });
    expect(hidden.status).toBe(422);
    const edit = await api().patch(`/api/v1/events/${s.slug}/me`).set("Cookie", cookie).send({ revision: me.body.revision, values: { role: "Founder" } });
    expect(edit.status).toBe(200);
    expect(edit.body.values).toMatchObject({ full_name: "Jane Doe", role: "Founder" });

    // Headless callers get the same lock.
    const headless = await api().post(`/api/v1/campaigns/${s.campaignId}/posters`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-82931", values: { full_name: "Fake Name" } });
    expect(headless.status).toBe(422);
    expect(headless.body.code).toBe("LOCKED_FIELD");

    // 17: nothing the browser receives contains an API key, key hash or provider secret.
    const browserFacing = JSON.stringify([pub.body, me.body, ex.body, edit.body, launch.body.launchUrl]);
    expect(browserFacing).not.toMatch(/chk_(live|test)_/);
    expect(browserFacing).not.toContain(s.key.split("_").pop()!);
    const cred = await prisma.integrationCredential.findFirstOrThrow({ where: { integrationId: s.integrationId } });
    expect(browserFacing).not.toContain(cred.keyHash);
    expect(cred.keyHash).not.toContain(s.key);
  });

  // ── 5, 6, 7, 12 ───────────────────────────────────────────────

  it("5/6/7/12: one ticket → one poster; repeats, downloads and new guest sessions consume nothing more", async () => {
    const s = await setup({ capacity: 5 });
    await s.sync("TKT-82931").expect(200);
    const body = { externalEventId: EVENT, externalTicketId: "TKT-82931", values: { role: "Keynote Speaker" } };

    const first = await api().post(`/api/v1/campaigns/${s.campaignId}/posters`).set(s.auth).send(body);
    expect(first.status).toBe(202);
    expect(["pending", "rendering"]).toContain(first.body.status);
    const done = await waitFinal(s.auth, s.campaignId, first.body.posterId);
    expect(done).toMatchObject({ status: "finalized", renderCount: 1 });
    expect(await usedCount(s.campaignId)).toBe(1);

    // Same ticket again (new request, new values): existing poster, nothing consumed or re-rendered.
    const again = await api().post(`/api/v1/campaigns/${s.campaignId}/posters`).set(s.auth).send({ ...body, values: { role: "Other" } });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ posterId: first.body.posterId, existingPoster: true, renderCount: 1 });

    // A new hosted-editor session for the same ticket lands on the same, finalized poster.
    const launch = await api().post(`/api/v1/campaigns/${s.campaignId}/launch-sessions`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-82931" });
    expect(launch.body).toMatchObject({ existingPoster: true, posterId: first.body.posterId });
    const ex = await api().post("/api/v1/launch/exchange").send({ token: launch.body.launchUrl.split("/").pop() });
    const cookie = ex.headers["set-cookie"] as unknown as string[];
    expect((await api().get(`/api/v1/events/${ex.body.slug}/me`).set("Cookie", cookie)).body.status).toBe("FINALIZED");

    // Downloads (API link and hosted editor) don't consume capacity.
    for (let i = 0; i < 3; i++) {
      const link = await api().get(`/api/v1/campaigns/${s.campaignId}/posters/${first.body.posterId}/download`).set(s.auth);
      expect(link.status).toBe(200);
      const file = await api().get(new URL(link.body.url).pathname + new URL(link.body.url).search);
      expect(file.status).toBe(200);
      expect(file.headers["content-type"]).toBe("image/png");
      expect((file.body as Buffer).subarray(0, 4).toString("hex")).toBe("89504e47");
    }
    const hosted = await api().get(`/api/v1/events/${ex.body.slug}/me/poster`).set("Cookie", cookie);
    expect(hosted.status).toBe(200);
    expect(await usedCount(s.campaignId)).toBe(1);
    expect(await prisma.campaignUsageEntry.count({ where: { campaignId: s.campaignId, kind: "FINALIZATION" } })).toBe(1);

    // A tampered or expired download link is refused.
    const link = await api().get(`/api/v1/campaigns/${s.campaignId}/posters/${first.body.posterId}/download`).set(s.auth);
    const u = new URL(link.body.url);
    u.searchParams.set("exp", String(Number(u.searchParams.get("exp")) + 1000));
    expect((await api().get(u.pathname + u.search)).status).toBe(403);

    // Revisions re-render without consuming capacity, up to the limit (2).
    const rev = await api().post(`/api/v1/campaigns/${s.campaignId}/posters/${first.body.posterId}/revision`).set(s.auth).send({ values: { role: "Chief Guest" } });
    expect(rev.status).toBe(200);
    expect(rev.body).toMatchObject({ renderCount: 2, revisionsLeft: 1 });
    await api().post(`/api/v1/campaigns/${s.campaignId}/posters/${first.body.posterId}/revision`).set(s.auth).send({}).expect(200);
    const over = await api().post(`/api/v1/campaigns/${s.campaignId}/posters/${first.body.posterId}/revision`).set(s.auth).send({});
    expect(over.body.code).toBe("REVISION_LIMIT_REACHED");
    expect(await usedCount(s.campaignId)).toBe(1);
  });

  // ── 8, 9, 10, 18 ──────────────────────────────────────────────

  it("8/18: synchronization drives eligibility; replays can't roll back; revoked tickets can't create posters", async () => {
    const s = await setup();
    await s.sync("TKT-1", { categoryId: "cat-regular", categoryName: "Regular" }).expect(200);
    const verify = () => api().post(`/api/v1/campaigns/${s.campaignId}/tickets/verify`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-1" });
    expect((await verify()).body).toMatchObject({ eligible: false, reasonCode: "CATEGORY_NOT_ALLOWED" });

    // Upgraded to VIP (version 2): now eligible.
    expect((await s.sync("TKT-1", { event: "ticket.category_changed", version: 2 })).body.result).toBe("updated");
    expect((await verify()).body).toMatchObject({ eligible: true, existingPoster: false });
    // A late, replayed version-1 message is ignored.
    expect((await s.sync("TKT-1", { categoryId: "cat-regular", version: 1 })).body.result).toBe("stale");
    expect((await verify()).body.eligible).toBe(true);
    // Unix-millisecond versions (as the docs suggest) fit and keep ordering.
    expect((await s.sync("TKT-1", { version: Date.now() })).body.result).toBe("updated");
    expect((await s.sync("TKT-1", { version: 3 })).body.result).toBe("stale");

    // Authorize (draft participation exists), then the ticket is revoked before finalizing.
    const auth = await api().post(`/api/v1/campaigns/${s.campaignId}/tickets/authorize`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-1" });
    expect(auth.body).toMatchObject({ authorized: true, existingPoster: false, autofill: { full_name: "Jane Doe", role: "CEO" } });
    expect(auth.body.autofill).not.toHaveProperty("category");
    const rv = await api().post(`/api/v1/integrations/${s.integrationId}/tickets/TKT-1/revoke`).set(s.auth).send({ externalEventId: EVENT });
    expect(rv.body).toMatchObject({ result: "updated", status: "REVOKED" });
    await expect(posters.finalize(auth.body.posterId)).rejects.toMatchObject({ response: { code: "NOT_ELIGIBLE", reasonCode: "TICKET_REVOKED" } });
    const launch = await api().post(`/api/v1/campaigns/${s.campaignId}/launch-sessions`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-1" });
    expect(launch.body.reasonCode).toBe("TICKET_REVOKED");
    expect(await usedCount(s.campaignId)).toBe(0);

    // Cancelled / refunded via sync events; transferred tickets move to the new holder.
    await s.sync("TKT-2", { version: 1 }).expect(200);
    await s.sync("TKT-2", { event: "ticket.refunded", version: 2 }).expect(200);
    const r2 = await api().post(`/api/v1/campaigns/${s.campaignId}/tickets/verify`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-2" });
    expect(r2.body.reasonCode).toBe("TICKET_REFUNDED");
    await s.sync("TKT-3", { version: 1 }).expect(200);
    await s.sync("TKT-3", { event: "ticket.transferred", version: 2, transferredTo: { externalTicketId: "TKT-3B", attendee: { name: "New Holder" } } }).expect(200);
    const r3 = await api().post(`/api/v1/campaigns/${s.campaignId}/tickets/verify`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-3" });
    expect(r3.body.reasonCode).toBe("TICKET_TRANSFERRED");
    const r3b = await api().post(`/api/v1/campaigns/${s.campaignId}/tickets/authorize`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-3B" });
    expect(r3b.body.autofill.full_name).toBe("New Holder");

    // Wrong event and unknown tickets.
    await s.sync("TKT-4", { externalEventId: "EVT-OTHER", version: 1 }).expect(200);
    const wrong = await api().post(`/api/v1/campaigns/${s.campaignId}/tickets/verify`).set(s.auth).send({ externalEventId: "EVT-OTHER", externalTicketId: "TKT-4" });
    expect(wrong.body.reasonCode).toBe("WRONG_EVENT");
    const missing = await api().post(`/api/v1/campaigns/${s.campaignId}/tickets/verify`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "NOPE" });
    expect(missing.body.reasonCode).toBe("TICKET_NOT_FOUND");
    expect(await prisma.ticketVerificationLog.count({ where: { campaignId: s.campaignId, outcome: "DENIED" } })).toBeGreaterThanOrEqual(6);
  });

  it("9/10: expiry blocks new posters but keeps old ones; a capacity upgrade keeps existing participations", async () => {
    const s = await setup({ capacity: 1 });
    await s.sync("TKT-A").expect(200);
    await s.sync("TKT-B", { attendee: { name: "Brian" } }).expect(200);
    const a = await api().post(`/api/v1/campaigns/${s.campaignId}/posters`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-A" });
    await waitFinal(s.auth, s.campaignId, a.body.posterId);

    const b = await api().post(`/api/v1/campaigns/${s.campaignId}/posters`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-B" });
    expect(b.status).toBe(409);
    expect(b.body.code).toBe("CAPACITY_EXHAUSTED");

    await campaigns.grant(organizer, s.campaignId, { units: 5, note: "upgrade" });
    const again = await api().post(`/api/v1/campaigns/${s.campaignId}/posters`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-A" });
    expect(again.body).toMatchObject({ posterId: a.body.posterId, existingPoster: true });
    const b2 = await api().post(`/api/v1/campaigns/${s.campaignId}/posters`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-B" });
    expect(b2.status).toBe(202);
    await waitFinal(s.auth, s.campaignId, b2.body.posterId);
    expect(await usedCount(s.campaignId)).toBe(2);

    // Campaign ends: no new posters, existing ones still download.
    await s.sync("TKT-C").expect(200);
    await prisma.eventCampaign.update({ where: { id: s.campaignId }, data: { endsAt: new Date(Date.now() - 1000) } });
    const c = await api().post(`/api/v1/campaigns/${s.campaignId}/posters`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-C" });
    expect(c.status).toBe(409);
    expect(c.body.code).toBe("CAMPAIGN_EXPIRED");
    expect((await api().get(`/api/v1/campaigns/${s.campaignId}/posters/${a.body.posterId}/download`).set(s.auth)).status).toBe(200);
    expect(await usedCount(s.campaignId)).toBe(2);
  });

  // ── 13, 14 ───────────────────────────────────────────────────

  it("13/14: invalid, revoked and other organizers' keys are rejected", async () => {
    const s = await setup();
    const other = await setup({ owner: otherOrganizer });
    await s.sync("TKT-82931").expect(200);

    for (const header of [undefined, "Bearer nonsense", `Bearer ${s.key.slice(0, -1)}x`, `Basic ${s.key}`]) {
      const r = await api().post(`/api/v1/campaigns/${s.campaignId}/tickets/verify`).set(header ? { Authorization: header } : {}).send({ externalEventId: EVENT, externalTicketId: "TKT-82931" });
      expect(r.status).toBe(401);
      expect(r.body.code).toBe("INVALID_API_KEY");
    }
    // Another organizer's valid key: the campaign "doesn't exist" for them, and they can't touch our tickets.
    const cross = await api().post(`/api/v1/campaigns/${s.campaignId}/launch-sessions`).set(other.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-82931" });
    expect(cross.status).toBe(404);
    expect(cross.body.code).toBe("CAMPAIGN_NOT_FOUND");
    expect((await api().put(`/api/v1/integrations/${s.integrationId}/tickets/TKT-X`).set(other.auth).send({ externalEventId: EVENT, status: "VALID", version: 1 })).status).toBe(404);
    expect((await api().get(`/api/v1/campaigns`).set(other.auth)).body.data.map((c: { id: string }) => c.id)).toEqual([other.campaignId]);

    // Scopes are enforced.
    const { apiKey } = await integrations.createKey(organizer, s.integrationId, { scopes: ["campaigns:read"] });
    const scoped = await api().post(`/api/v1/campaigns/${s.campaignId}/tickets/verify`).set({ Authorization: `Bearer ${apiKey.key}` }).send({ externalEventId: EVENT, externalTicketId: "TKT-82931" });
    expect(scoped.status).toBe(403);
    expect(scoped.body.code).toBe("INSUFFICIENT_SCOPE");

    // Rotation retires the old key; revocation stops everything; suspension is reported as such.
    const { apiKey: rotated } = await integrations.rotateKey(organizer, s.integrationId, { graceMinutes: 0 });
    expect((await api().get("/api/v1/campaigns").set(s.auth)).status).toBe(401);
    expect((await api().get("/api/v1/campaigns").set({ Authorization: `Bearer ${rotated.key}` })).status).toBe(200);
    await integrations.adminUpdate(organizer, s.integrationId, { status: "SUSPENDED", suspendedReason: "test" });
    expect((await api().get("/api/v1/campaigns").set({ Authorization: `Bearer ${rotated.key}` })).body.code).toBe("INTEGRATION_SUSPENDED");
    await integrations.revoke(organizer, s.integrationId);
    expect((await api().get("/api/v1/campaigns").set({ Authorization: `Bearer ${rotated.key}` })).status).toBe(401);
    // Request log captured traffic for monitoring.
    expect(await prisma.apiRequestLog.count({ where: { statusCode: 401 } })).toBeGreaterThanOrEqual(5);
  });

  // ── 15 ────────────────────────────────────────────────────────

  it("15: concurrent requests never consume duplicate uses or exceed capacity", async () => {
    const s = await setup({ capacity: 2 });
    for (const t of ["T1", "T2", "T3", "T4"]) await s.sync(t).expect(200);

    // Same ticket, many parallel submissions → one participation, one use.
    const same = await Promise.all(Array.from({ length: 6 }, () => api().post(`/api/v1/campaigns/${s.campaignId}/posters`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "T1" })));
    const ids = new Set(same.map((r) => r.body.posterId));
    expect(ids.size).toBe(1);
    await waitFinal(s.auth, s.campaignId, [...ids][0]!);
    // Direct parallel finalize calls on that participation do nothing more.
    await Promise.allSettled(Array.from({ length: 4 }, () => posters.finalize([...ids][0]!)));
    expect(await usedCount(s.campaignId)).toBe(1);

    // Three other tickets race for the single remaining use.
    const auths = await Promise.all(["T2", "T3", "T4"].map((t) => api().post(`/api/v1/campaigns/${s.campaignId}/tickets/authorize`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: t })));
    const results = await Promise.allSettled(auths.map((a) => posters.finalize(a.body.posterId)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected").map((r) => (r as PromiseRejectedResult).reason.response?.code)).toEqual(expect.arrayContaining(["CAPACITY_EXHAUSTED"]));
    expect(await usedCount(s.campaignId)).toBe(2);
    expect(await prisma.campaignUsageEntry.count({ where: { campaignId: s.campaignId, kind: "FINALIZATION" } })).toBe(2);
    expect(await prisma.campaignParticipation.count({ where: { campaignId: s.campaignId, status: "FINALIZED" } })).toBe(2);
  });

  it("failed renders consume nothing and can be retried; event-wide groups allow one poster per ticket", async () => {
    const s = await setup({ capacity: 5 });
    await s.sync("TKT-1").expect(200);
    const a = await api().post(`/api/v1/campaigns/${s.campaignId}/tickets/authorize`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-1" });
    const real = (posters as unknown as { render: (...x: unknown[]) => Promise<Buffer> }).render;
    (posters as unknown as { render: () => Promise<Buffer> }).render = async () => {
      throw new Error("renderer crashed");
    };
    await expect(posters.finalize(a.body.posterId)).rejects.toMatchObject({ response: { code: "RENDER_FAILED" } });
    (posters as unknown as { render: typeof real }).render = real;
    expect(await usedCount(s.campaignId)).toBe(0);
    expect((await prisma.campaignParticipation.findUniqueOrThrow({ where: { id: a.body.posterId } })).status).toBe("FAILED");
    await posters.finalize(a.body.posterId);
    expect(await usedCount(s.campaignId)).toBe(1);

    // Group: VIP + Delegate campaigns share a one-poster-per-ticket limit.
    const group = await campaigns.createGroup(organizer, { name: "Summit 2027", onePosterPerTicket: true });
    const { id: delegate } = await campaigns.create(organizer, { name: "Delegate — I Will Be Attending", templateId, environment: "LIVE" });
    await campaigns.update(organizer, delegate, { status: "ACTIVE", groupId: group.id });
    await campaigns.update(organizer, s.campaignId, { groupId: group.id });
    await campaigns.grant(organizer, delegate, { units: 5, note: "t" });
    await campaigns.setEligibility(organizer, delegate, { accessMode: "TICKET_REQUIRED", allowedIntegrationIds: [s.integrationId], allowedEventIds: [EVENT], allowedCategoryIds: [], allowedCategoryNames: [], permittedStatuses: ["VALID"], allowedTicketKeys: [], configuration: {} });
    await s.sync("TKT-2").expect(200);
    // TKT-2 makes a Delegate poster first…
    const d = await api().post(`/api/v1/campaigns/${delegate}/posters`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-2" });
    await waitFinal(s.auth, delegate, d.body.posterId);
    // …so it can't also make a VIP poster in the same group.
    const v = await api().post(`/api/v1/campaigns/${s.campaignId}/posters`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-2" });
    expect(v.status).toBe(409);
    expect(v.body.code).toBe("GROUP_LIMIT_REACHED");
  });

  // ── 16 ────────────────────────────────────────────────────────

  it("16: webhooks are signed, retried with the same event id, and emitted once per event", async () => {
    const received: { id: string; sig: string; body: string }[] = [];
    let failFirst = true;
    const receiver = http.createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        received.push({ id: String(req.headers["pryntkit-event-id"]), sig: String(req.headers["pryntkit-signature"]), body });
        res.statusCode = failFirst ? 500 : 200;
        failFirst = false;
        res.end();
      });
    });
    await new Promise<void>((r) => receiver.listen(0, "127.0.0.1", r));
    try {
      const s = await setup({ capacity: 3 });
      const { signingSecret } = await integrations.setWebhook(organizer, s.integrationId, { url: `http://127.0.0.1:${(receiver.address() as AddressInfo).port}/hook`, events: ["poster.finalized", "campaign.capacity_low"] });
      await prisma.eventCampaign.update({ where: { id: s.campaignId }, data: { lowCapacityThreshold: 2 } });
      await s.sync("TKT-1").expect(200);
      const p = await api().post(`/api/v1/campaigns/${s.campaignId}/posters`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "TKT-1" });
      await waitFinal(s.auth, s.campaignId, p.body.posterId);

      const deliveries = await prisma.integrationWebhookDelivery.findMany({ where: { integrationId: s.integrationId }, orderBy: { eventType: "asc" } });
      expect(deliveries.map((d) => d.eventType)).toEqual(["campaign.capacity_low", "poster.finalized"]);
      const finalized = deliveries.find((d) => d.eventType === "poster.finalized")!;

      // Emitting the same event again is a no-op (dedupe key).
      const { enqueueWebhook } = await import("../src/events/webhooks.service.js");
      expect(await enqueueWebhook(prisma, { campaignId: s.campaignId, type: "poster.finalized", dedupeKey: `finalized:${p.body.posterId}:1`, data: {} })).toBe(0);

      const now = new Date();
      await webhooks.dispatchDue(now); // first attempt of the first delivery fails (500)
      await webhooks.dispatchDue(new Date(now.getTime() + 61 * 60_000)); // retries
      const after = await prisma.integrationWebhookDelivery.findMany({ where: { integrationId: s.integrationId } });
      expect(after.every((d) => d.deliveryStatus === "SUCCEEDED")).toBe(true);
      expect(after.some((d) => d.attemptCount === 2)).toBe(true);

      // Retries reuse the event id, every request is signed, and a de-duplicating receiver acts once per event.
      for (const r of received) expect(verifyWebhookSignature(signingSecret!, r.body, r.sig)).toBe(true);
      expect(received.length).toBe(3);
      expect(new Set(received.map((r) => r.id)).size).toBe(2);

      // Replay sends the same event again (same id) for the receiver to ignore.
      await webhooks.replay(organizer, finalized.id);
      await webhooks.dispatchDue(new Date(Date.now() + 1000));
      expect(received.filter((r) => r.id === finalized.eventId).length).toBeGreaterThanOrEqual(2);
      expect(JSON.parse(received.at(-1)!.body)).toMatchObject({ id: finalized.eventId, type: "poster.finalized", data: { posterId: p.body.posterId, externalTicketId: "TKT-1" } });
    } finally {
      receiver.close();
    }
  });

  // ── Provider verification (Method A), outages, idempotency ────

  it("verifies with the provider, fails closed on outages, and falls back only to fresh records", async () => {
    let mode: "ok" | "down" | "slow" = "ok";
    let calls = 0;
    const provider = http.createServer((req, res) => {
      calls++;
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        if (req.headers.authorization !== "Bearer provider-secret-123") {
          res.statusCode = 401;
          return res.end();
        }
        if (mode === "down") {
          res.statusCode = 503;
          return res.end();
        }
        if (mode === "slow") return setTimeout(() => res.end("{}"), 3000);
        const { externalTicketId } = JSON.parse(body);
        if (externalTicketId === "GONE") {
          res.statusCode = 404;
          return res.end();
        }
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ data: { id: externalTicketId, event: EVENT, state: "active", tier: { id: externalTicketId === "REG" ? "cat-regular" : "cat-vip", name: "VIP" }, holder: { full_name: "Jane Doe", title: "CEO", email: "jane@example.com" } } }));
      });
    });
    await new Promise<void>((r) => provider.listen(0, "127.0.0.1", r));
    try {
      const s = await setup({ integrationType: "VERIFICATION_API" });
      await integrations.setVerification(organizer, s.integrationId, {
        baseUrl: `http://127.0.0.1:${(provider.address() as AddressInfo).port}`,
        verifyPath: "/verify",
        authType: "bearer",
        secret: "provider-secret-123",
        timeoutMs: 1000,
        retries: 1,
        mapping: { status: "data.state", eventId: "data.event", ticketId: "data.id", categoryId: "data.tier.id", categoryName: "data.tier.name", name: "data.holder.full_name", role: "data.holder.title" },
        statusMap: { active: "VALID" },
      });
      // The provider secret is stored encrypted.
      const stored = JSON.stringify((await prisma.developerIntegration.findUniqueOrThrow({ where: { id: s.integrationId } })).verificationConfiguration);
      expect(stored).not.toContain("provider-secret-123");

      const verify = (t: string) => api().post(`/api/v1/campaigns/${s.campaignId}/tickets/verify`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: t });
      expect((await verify("VIP-1")).body).toMatchObject({ eligible: true, ticket: { categoryId: "cat-vip" } });
      expect((await verify("REG")).body.reasonCode).toBe("CATEGORY_NOT_ALLOWED");
      expect((await verify("GONE")).body.reasonCode).toBe("TICKET_NOT_FOUND");
      // Contact details from the provider are never stored.
      const t = await prisma.externalTicket.findFirstOrThrow({ where: { externalTicketId: "VIP-1" } });
      expect(JSON.stringify(t.verifiedAttributes)).not.toContain("jane@example.com");

      // Outage with a fresh record (within freshnessSeconds): allowed from cache.
      mode = "down";
      expect((await verify("VIP-1")).body.eligible).toBe(true);
      // Outage with a stale record, or none at all: fail closed (503), nothing authorized.
      await prisma.externalTicket.updateMany({ where: { externalTicketId: "VIP-1" }, data: { lastVerifiedAt: new Date(Date.now() - 3600_000) } });
      const closed = await api().post(`/api/v1/campaigns/${s.campaignId}/launch-sessions`).set(s.auth).send({ externalEventId: EVENT, externalTicketId: "VIP-1" });
      expect(closed.status).toBe(503);
      expect(closed.body.code).toBe("PROVIDER_UNAVAILABLE");
      expect((await verify("VIP-NEW")).status).toBe(503);
      // Timeouts count as outages too (with one retry).
      mode = "slow";
      calls = 0;
      expect((await verify("VIP-NEW")).status).toBe(503);
      expect(calls).toBe(2);

      // The same URL is refused when private networks aren't allowed (production behaviour).
      (tickets as unknown as { env: Env }).env = { ...env, INTEGRATION_ALLOW_PRIVATE_NETWORK: false } as Env;
      mode = "ok";
      const ssrf = await verify("VIP-2");
      expect(ssrf.status).toBe(503);
      (tickets as unknown as { env: Env }).env = env;

      // Dashboard test tool goes through the same path and is logged.
      const test = await integrations.testVerification(organizer, s.integrationId, { externalEventId: EVENT, externalTicketId: "VIP-3", campaignId: s.campaignId });
      expect(test).toMatchObject({ found: true, via: "provider", eligible: true });
      expect(await prisma.ticketVerificationLog.count({ where: { action: "test" } })).toBe(1);
    } finally {
      provider.close();
    }
  });

  it("replays duplicate requests with the same Idempotency-Key, and rejects key reuse with a different body", async () => {
    const s = await setup();
    await s.sync("TKT-1").expect(200);
    const send = (body: object) => api().post(`/api/v1/campaigns/${s.campaignId}/launch-sessions`).set(s.auth).set("Idempotency-Key", "launch-82931").send(body);
    const a = await send({ externalEventId: EVENT, externalTicketId: "TKT-1" });
    const b = await send({ externalEventId: EVENT, externalTicketId: "TKT-1" });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(b.headers["idempotent-replayed"]).toBe("true");
    expect(b.body.launchUrl).toBe(a.body.launchUrl);
    expect(await prisma.posterLaunchSession.count()).toBe(1);
    const c = await send({ externalEventId: EVENT, externalTicketId: "TKT-2" });
    expect(c.status).toBe(422);
    expect(c.body.code).toBe("IDEMPOTENCY_KEY_REUSED");
  });

  it("public campaigns: guests personalise with a link, one participation per browser", async () => {
    const s = await setup({ mode: "PUBLIC" });
    const start = await api().post(`/api/v1/events/${s.slug}/participations`);
    expect(start.status).toBe(201);
    const cookie = start.headers["set-cookie"] as unknown as string[];
    expect((await api().post(`/api/v1/events/${s.slug}/participations`).set("Cookie", cookie)).status).toBe(200);
    const me = await api().get(`/api/v1/events/${s.slug}/me`).set("Cookie", cookie);
    // Public guests have no ticket, so locked fields keep the template default.
    expect(me.body.values.full_name).toBe("Your Name");
    await api().post(`/api/v1/events/${s.slug}/me/finalize`).set("Cookie", cookie).expect(200);
    expect(await usedCount(s.campaignId)).toBe(1);
    // "Update poster" after finalizing is a free revision.
    await api().patch(`/api/v1/events/${s.slug}/me`).set("Cookie", cookie).send({ revision: me.body.revision, values: { role: "Guest of honour" } }).expect(200);
    const rev = await api().post(`/api/v1/events/${s.slug}/me/finalize`).set("Cookie", cookie);
    expect(rev.body).toMatchObject({ status: "FINALIZED", renderCount: 2 });
    expect(await usedCount(s.campaignId)).toBe(1);
    expect((await api().get(`/api/v1/events/${s.slug}/me`)).status).toBe(401);
  });

  it("documents every developer route in the OpenAPI spec", () => {
    const paths = Object.keys(OPENAPI.paths);
    for (const p of [
      "/campaigns",
      "/campaigns/{campaignId}",
      "/integrations/{id}/tickets/batch",
      "/integrations/{id}/tickets/{externalTicketId}",
      "/integrations/{id}/tickets/{externalTicketId}/revoke",
      "/campaigns/{campaignId}/tickets/verify",
      "/campaigns/{campaignId}/tickets/authorize",
      "/campaigns/{campaignId}/launch-sessions",
      "/campaigns/{campaignId}/posters",
      "/campaigns/{campaignId}/posters/{posterId}",
      "/campaigns/{campaignId}/posters/{posterId}/download",
      "/campaigns/{campaignId}/posters/{posterId}/revision",
      "/webhooks/deliveries",
      "/webhooks/deliveries/{id}/replay",
    ]) {
      expect(paths).toContain(p);
    }
    expect(Object.keys(OPENAPI.webhooks)).toHaveLength(6);
  });
});
