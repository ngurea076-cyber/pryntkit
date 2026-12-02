# Tasks

Legend: `[x]` done and verified · `[~]` implemented but not yet verified against real infrastructure · `[ ]` to do

## Phase 1: Foundation & Better Auth

- [x] Monorepo (pnpm workspaces, Turborepo, shared tsconfig, version catalog)
- [x] Prisma 7 config, schema conventions, generated client package
- [~] Initial migration (generated offline; not yet applied to a database)
- [x] Better Auth shared config: email/password, verification, reset, deletion, rate limits, admin plugin
- [x] Roles (9) and granular permissions with unit tests
- [x] NestJS: env validation, Prisma, auth guards (Origin/CSRF, session, permissions), Zod pipe
- [~] `/me`, `/admin/users` list + role assignment (DB integration tests written, skipped until a DB is available)
- [~] Health checks (database, Redis)
- [x] Storage service (R2/S3 signed URLs, server-generated keys)
- [~] BullMQ queue module + worker email processor (unit-tested; Redis not yet available)
- [x] Design system (`@pryntkit/ui`) and site shell
- [x] Auth pages, account settings, admin overview, admin users & roles
- [~] Secure initial admin provisioning (`pnpm admin:bootstrap`)
- [x] Apply migrations; run DB integration tests
- [ ] Playwright setup + E2E: register → verify → sign in → account (scenario 1)
- [x] Email verification switch (AUTH_REQUIRE_EMAIL_VERIFICATION)
- [ ] Send auth emails through the queue instead of inline delivery
- [ ] Redis-backed API rate limiting for non-auth endpoints
- [ ] ESLint + Prettier config; CI workflow (build, typecheck, test, migration check)
- [ ] Sentry (web, api, worker) and PostHog wiring
- [ ] Account deletion: anonymise instead of cascade once financial tables exist (Phase 4)

## Phase 2: Envato-inspired marketplace

- [x] Schema: Category, Template (+ CHECK constraints)
- [x] Schema: Favorite, RecentlyViewedTemplate, TemplateCollection(+Items), ContactMessage
- [ ] Schema: TemplateVersion (immutable; with design schema), TemplateAsset
- [x] Public API: list/search/filter/sort, details, related, suggestions (DB-tested)
- [x] Development sample catalog seed with original SVG previews
- [x] Homepage featured + categories, /templates browse with filters, search results, template details
- [x] Category menu panel, search suggestions, mobile menu
- [ ] Trending (view counts are now recorded; ranking rule still to do)
- [x] Favorites, collections, recently viewed (dedup upsert, privacy controls), DB-tested
- [x] Customer dashboard: overview, favorites, collections, recently viewed, settings
- [ ] Dashboard sections for later phases: designs, folders, purchases, downloads, print orders, bundles, payments, tickets, notifications
- [x] Info pages incl. working contact form
- [ ] Legal review of Terms/Privacy/Refunds (Kenya DPA 2019, Consumer Protection Act)
- [ ] Admin UI for contact messages
- [x] Tesla-inspired redesign, no gradients
- [x] SEO metadata, Product JSON-LD, sitemap, robots

## Phase 3: Design schema & customer editor

- [x] `packages/design-schema` (canonical document + fields + validation + QR safety), unit-tested
- [x] `packages/renderer` (single SVG renderer; vector QR verified scannable; bleed; physical size; watermark)
- [x] TemplateVersion (immutable), Design, DesignRevision (optimistic concurrency); ownership-enforced APIs, DB-tested
- [x] Form editor: text, multiline, date, colour palette, select, checkbox, QR (website/WhatsApp/email/phone/text/Wi-Fi/location), conditional fields
- [x] Autosave, undo/redo, revision history + restore, duplicate, delete, overflow warnings, live preview
- [x] Server-side field-permission validation (unknown keys / locked properties rejected)
- [x] Vector SVG download (exact size, optional bleed)
- [x] Playwright E2E: browse, customize + download, premium blocked, privacy, auth redirect
- [ ] Image/logo upload with crop, zoom, rotate, flip and DPI warnings (needs R2/S3 credentials)
- [ ] Design folders (create/rename/delete/move, delete-folder keeps designs)
- [ ] Multipage editor thumbnails; mobile editor refinements
- [ ] Accurate font metrics for overflow detection (bundled fonts) — with Phase 6 renderer

## Phase 4: Payments & entitlements

- [ ] Paystack init, webhook HMAC verification, transaction verification, idempotency, reconciliation
- [ ] Orders, payments, entitlements (7-day access, extension from the later of expiry or payment time)
- [ ] Bundles (admin + checkout), receipts, payment history, refunds

## Phase 5: Admin template builder

- [ ] Canvas: artboards, pages, layers, groups, align/distribute, snapping, guides, rulers, text, images,
  SVG, shapes, paths, gradients, masks, QR, components, bleed/safe margins
- [ ] Field configuration, versioning/publishing/archiving, preview mode
- [ ] SVG/PDF import with conversion reports; template families and size variants

## Phase 6: Rendering & bulk personalization

- [ ] `packages/renderer` shared by preview and export; PDF/SVG/PNG/JPG/ZIP; bleed and crop marks; preflight
- [ ] Rendering worker; private exports; signed downloads; watermarking of previews
- [ ] Bulk jobs: streaming CSV/XLSX parse, mapping, validation, formula-injection protection, quotas, ZIP/PDF

## Phase 7: AI assistance

- [ ] AI generate/rewrite endpoints, constraints, usage limits, cost tracking, admin controls

## Phases 8–12

- [ ] Printing commerce: catalog, pricing rule versions, quantity tiers, rush, quotations, artwork approval
- [ ] Production & fulfillment: queue, calendar, estimates, delivery zones, pickup codes, reorders
- [ ] Marketing & service: checkout and expiry reminders, segments, campaigns, support tickets, reviews
- [ ] Finance & analytics: costs, profitability, reconciliation, exports
- [ ] QA & deployment: full E2E suite (32 scenarios), rendering regression tests, security review, deploy
