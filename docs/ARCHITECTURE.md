# PryntKit Studio — Architecture

PryntKit Studio is a template marketplace with form-based customization, print-ready export and Kenya-only print
fulfillment. It is a **modular monolith** (Next.js + NestJS) with **dedicated background workers**.

## 1. Runtime topology

```
Browser ──► Next.js (Vercel)  apps/web
             ├─ /api/auth/*     Better Auth handler (the only authentication authority)
             ├─ /api/v1/*       rewrite ─────────────► NestJS API (Render/Railway/VPS)  apps/api
             └─ pages (RSC)     server-side session via Better Auth          │
                                                                              ├─ PostgreSQL (Prisma)
                                                                              ├─ Redis (BullMQ)
                                                                              └─ R2 / S3 (private + public buckets)
                                          Workers  apps/worker  ◄── BullMQ ───┘
                                          (email now; rendering/export/bulk jobs from Phase 6)
```

* The browser only ever talks to the Next.js origin. `/api/v1/*` is proxied to NestJS by a Next.js rewrite, so
  session cookies stay first-party, CORS stays disabled on the API, and there is a single origin to defend.
* NestJS validates every request by calling `auth.api.getSession()` on **the same Better Auth configuration**
  (`@pryntkit/auth`), with the same secret and database. Cookie caching is disabled, so revoked sessions and bans take
  effect immediately in both apps. There is no second auth system and no token minting in NestJS.

## 2. Repository layout

| Path | Purpose |
| --- | --- |
| `apps/web` | Next.js 16 App Router: marketplace, customer dashboard, admin UI, Better Auth mount |
| `apps/api` | NestJS 12 REST API (`/api/v1`): authoritative business rules, access control, payments |
| `apps/worker` | BullMQ consumers (email; rendering, exports and bulk jobs in later phases) |
| `packages/db` | Prisma 7 generated client + pg driver adapter |
| `packages/auth` | Better Auth server factory, browser client, roles and permission statements |
| `packages/email` | Resend transport and transactional templates |
| `packages/queue` | Queue names, job payload schemas, Redis connection parsing |
| `packages/ui` | Design tokens (Tailwind v4) and shadcn-pattern components |
| `prisma/` | `schema.prisma` + SQL migrations (single source of truth for the database) |
| `infrastructure/` | Dockerfiles for API and worker |

Packages planned for later phases (created when implemented): `design-schema`, `editor-core`, `form-editor`,
`admin-builder`, `renderer`, `bulk-personalization`, `pricing-engine`, `validation`.

All packages are ESM (`"type": "module"`, NodeNext resolution). Node-side packages compile to `dist/`;
`@pryntkit/ui` is consumed as source by Next.js.

## 3. Authentication and authorization

* **Better Auth 1.7** with the Prisma adapter, email/password, required email verification, password reset,
  session listing and revocation, and account deletion confirmed by email. Rate limiting is stored in the database,
  with strict rules on sign-in, sign-up and reset endpoints. Sessions last 7 days and refresh daily.
* **Roles** live in Better Auth's admin-plugin `role` column as a comma-separated list. The roles are:
  `super_admin, template_designer, print_manager, print_operator, finance_manager, dispatch_officer,
  support_agent, marketing_manager, customer`.
* **Permissions** are granular `resource:action` statements (`packages/auth/src/permissions.ts`) built on Better
  Auth's access-control primitives. A user's permissions are the union of their roles' permissions.
* **Enforcement** happens in NestJS through three global guards, in this order:
  1. `OriginGuard` (CSRF): state-changing requests must carry the site `Origin`. Signed webhooks opt out with
     `@SkipOriginCheck()`.
  2. `SessionGuard`: resolves the Better Auth session. Every route is private unless marked `@Public()`.
  3. `PermissionsGuard`: checks `@RequirePermissions({...})`.
  Resource ownership (for example "this design belongs to the caller") is enforced inside each service's queries.
* Next.js gates pages with `requireSession` / `requireStaff`. These gates are for UX only; the API re-checks
  every request.
* **Initial admin provisioning** uses `pnpm admin:bootstrap`. It is a one-time script that refuses to run once a
  Super Admin exists. It never prints or accepts a password; the owner sets theirs through a reset link. After
  that, Super Admins assign roles in Admin › Users & roles. The last Super Admin cannot be removed, and admins
  cannot remove their own Super Admin role. Every change is audit-logged in the same transaction.

## 4. Data conventions

* UUID primary keys, `timestamptz` UTC timestamps, snake_case table names.
* Money is stored as **integer minor units (KES cents)**, never floats.
* Business-calendar maths (production and delivery estimates) uses `Africa/Nairobi`. Storage is UTC.
* Financial writes use transactions plus idempotency keys. Payment-driven state changes come only from verified
  Paystack webhooks or server-side verification, never from browser redirects.
* Published template versions, approved artwork snapshots and pricing-rule versions are **immutable**. Changes
  create new versions.
* Design revisions use optimistic concurrency (a revision number checked on write).

### Core relationships (target model; built phase by phase)

```
User ─< Session, Account                              (Phase 1 ✔)
User ─< AuditLog (actor)                              (Phase 1 ✔)
Category ─< Template ─< TemplateVersion ─< EditableField
TemplateFamily ─< TemplateVariant ─< VariantFieldMapping
User ─< Design ─< DesignRevision ;  DesignFolder ─< Design
User ─< Order ─< Payment ;  Order ─< Entitlement (template, starts/expires)
TemplateBundle ─< BundleItem ;  BundlePurchase → Entitlements
Design ─< BulkJob ─< BulkJobRow / BulkOutput / BulkJobError
DesignRevision → ArtworkSnapshot (immutable) ─< PrintOrderItem ─< ProductionJob
PrintOrder ─< Payment ; PrintOrder ─ Delivery | Pickup ; PrintOrder ─< CostRecord
User ─< SupportTicket ─< SupportMessage
Verified purchase → TemplateReview | PrintingReview
Campaign ─< CampaignRule ; Campaign ─< Redemption
```

## 5. Background jobs

BullMQ on Redis. Queue names and payload schemas are shared through `@pryntkit/queue`. Defaults: 5 attempts with
exponential backoff. Client errors are marked `UnrecoverableError` so they are not retried. Email jobs use the job
ID as the provider idempotency key. Planned queues: `render`, `export`, `bulk`, `reminders`, `segments`,
`reconciliation`.

## 6. Storage

* **Private bucket**: customer uploads, exports, production artwork. Reachable only through short-lived signed URLs
  (5 minutes by default, 1 hour maximum), issued after entitlement and ownership checks.
* **Public bucket**: watermarked previews and marketing images.
* Object keys are always generated on the server (`buildObjectKey`); client filenames never become paths.

## 7. Security baseline

Helmet headers on the API and security headers in Next.js; a JSON body limit of 1 MB; Zod validation on every
input (`ZodPipe`); open-redirect protection on `?next=`; HTML escaping in emails; audit logging; secrets only in
environment variables (validated at API startup). Planned per phase: SVG sanitization, spreadsheet
formula-injection neutralisation, upload MIME/size checks, AI prompt-injection containment, and Paystack HMAC
verification.

## 8. Deployment

| Component | Target | Notes |
| --- | --- | --- |
| `apps/web` | Vercel | Set `API_URL` to the API's private or public URL; `APP_URL` = public site URL |
| `apps/api` | Render / Railway / VPS | `infrastructure/docker/api.Dockerfile`; run `pnpm db:deploy` before release |
| `apps/worker` | Same platform as API | `infrastructure/docker/worker.Dockerfile`; scale independently |
| PostgreSQL / Redis | Managed services | Redis must use `maxmemory-policy noeviction` for BullMQ |

## 9. Technical risks (tracked)

1. **Rendering fidelity.** The live preview and the PDF export must share one renderer (`packages/renderer`),
   targeting SVG→PDF with embedded fonts. Visual regression tests are mandatory in Phase 6.
2. **Imported artwork.** Only SVG and simple PDF become editable layers; everything else is locked artwork with
   editable overlays and a conversion report.
3. **Payments.** Webhook ordering and duplicates are handled with idempotent processing keyed on the Paystack
   reference, plus a reconciliation job.
4. **Prisma 7 / NestJS 12 / Next 16** are recent major versions; pinned exact versions in `pnpm-workspace.yaml`.
5. **Account deletion versus financial records.** Later-phase financial tables must not cascade-delete with users;
   the user is anonymised in a `beforeDelete` hook and records are kept (see TASKS.md).
