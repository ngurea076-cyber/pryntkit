# Project Progress

_Last updated: 2026-11-02_

## Status summary

| Phase | Status |
| --- | --- |
| 1. Foundation & Better Auth | **Running locally; verified against a real database. Redis, email and storage providers still pending** |
| 2. Marketplace | **Done**, except customer-dashboard sections for features in later phases (designs, orders, payments, tickets) |
| 3. Design schema & customer editor | **Mostly done:** editor, QR codes, photo upload/crop, PDF/PNG/JPG/SVG downloads. Still to do: design folders, multipage UI polish |
| 4. Payments & entitlements | **Built and tested with a simulated Paystack; real charges need Paystack keys.** Admin bundle UI still to do |
| 5. Admin template builder | Not started |
| 6. Rendering & bulk personalization | Not started |
| 7. AI assistance | Not started |
| 8. Printing commerce | Not started |
| 9. Production & fulfillment | Not started |
| 10. Marketing & customer service | Not started |
| 11. Finance & analytics | Not started |
| 12. QA & deployment | Not started |

The platform is **not** complete. Only Phase 1 has been implemented.

## 2026-11-03: organizer poster templates, grouped sidebars, settings fix

- **Organizers' own templates** (`/dashboard/poster-templates`, builder at `/design-studio/[id]`).
  - Organizers use the same builder as staff, through `BuilderEndpoints` context. Owner-scoped API: `/api/v1/organizer/my-templates…` and `/organizer/template-assets` (a separate image library).
  - `Template.ownerId` and `TemplateAsset.ownerId` mark private items. Every marketplace query excludes them: `published`, category counts, the admin template list, bundles and preview images.
  - Staff builder calls only reach marketplace templates.
  - The campaign template picker lists "Your templates" first. Another organizer's template is refused.
  - Archiving is blocked while an open campaign uses the template.
  - Tests: 4 integration tests and 1 Playwright test.
- **Grouped, collapsible sidebars** (`components/layout/grouped-nav.tsx`).
  - Dashboard groups: My work · Purchases & payments · Events. Admin groups: Catalog · Sales & marketing · Platform · Support.
  - The current section starts open. Open/closed state is remembered in localStorage.
- **Account settings crash fixed** ("Session is not fresh"). Better Auth 1.7 lists devices only for sessions under a day old; the page now shows a "Sign in again" prompt instead of failing.
- **Launch links** now use a full page redirect after the token exchange (the soft navigation could stall). The Node and Laravel examples use a new Idempotency-Key per click.
- Verified: API 106 tests; Playwright 20 of 20.

## 2026-11-02 (night): event poster campaigns, ticket-based eligibility, developer API (master prompt v4.1)

The spec assumed an existing event-campaign module, but none existed. The only `Campaign` model is the discount coupon one. So a minimal foundation was built first, then v4.1 on top.

**Foundation (new):**

- Models: `EventCampaign`, `EventCampaignGroup`, `CampaignParticipation` (guest or ticket-bound) and `ParticipationUpload` (attendee photos, no account).
- `CampaignUsageEntry` is the capacity ledger. Its unique FINALIZATION entry per participation means a participation is charged at most once.
- Capacity packages are bought through the existing Paystack flow (`OrderKind.CAMPAIGN_CAPACITY`). Capacity is added only in `fulfill`, after verification.
- Sandbox campaigns get 50 free test uses and watermarked posters.

**v4.1:**

- The models from section 11, plus `IdempotencyRecord`, `ApiRequestLog` and `TicketGroupEntitlement` (the event-wide one-poster-per-ticket claim).
- Database CHECK constraints, including `usedCount <= capacity`.
- Machine authentication is separate from Better Auth. API keys look like `chk_live_…` or `chk_test_…`, are stored as SHA-256 hashes, and carry scopes. Supported: rotation with a grace period, revocation, admin suspension, a per-integration rate limit, HTTPS enforcement in production, request logging and `Idempotency-Key`.
- Provider and webhook secrets are encrypted with AES-256-GCM.
- Three ways to check tickets:
  - Sync API: versioned, so replays are ignored. Handles transfers, cancellations, refunds and revocations.
  - Provider verification API: SSRF-safe client that is HTTPS-only, resolves and pins public IPs, follows no redirects, and limits size and time. It fails closed, apart from a configurable freshness window.
  - Signed single-use launch links that open the hosted editor (`/launch/[token]` → `/events/[slug]`).
- Eligibility is evaluated by `events/eligibility.ts` on every authorization and every finalization:
  - Access modes: public, ticket required, category restricted (by stable category ID; names are only a fallback), and allowlist.
  - Also checks event, permitted statuses, validity window and organizer attributes.
  - Cancelled, refunded, revoked and transferred tickets never qualify.
- Field policies: read-only, editable, required or hidden, with autofill from attendee name, role, organization, category or event reference. Locked fields are enforced on the server (`422 LOCKED_FIELD`).
- Headless API: asynchronous render (202, then poll), a short-lived HMAC-signed download link, and free revisions up to the limit.
- Outbound webhooks for the 6 spec events:
  - Written to an outbox in the same transaction as the change.
  - Signed (`PryntKit-Signature: t=,v1=`).
  - Retried at 30 s, 2 min, 10 min, 1 h and 6 h.
  - The event ID is stable across retries and replays, and there's a delivery log and a replay action.
- Organizer dashboard: `/dashboard/events` and `/dashboard/integrations` (keys shown once, verification config, webhooks, test verification, sandbox fixtures, ticket list and logs).
- Admin page `/admin/integrations`: traffic, abuse alerts, access decisions, suspend, revoke keys, rate limits, complimentary capacity (audited), rendering consumption and audit trail. This adds a new `integration` permission.
- Developer portal: `/developers` (guide, errors, limits and sandbox fixtures) and `/developers/reference` (interactive reference built from `GET /api/v1/developer/openapi.json`).
- Examples: `examples/node-ticketing` (Node.js/TypeScript) and `examples/laravel`.

**Tests:**

- 13 unit tests: eligibility, field policies, keys and secrets, webhook signatures, SSRF.
- 14 database/HTTP integration tests, covering:
  - all 18 mandatory scenarios;
  - provider outage and timeout;
  - idempotency;
  - failed renders;
  - group limits;
  - concurrency;
  - public guests;
  - one Paystack capacity-purchase test.
- 2 Playwright tests, where the real Node example site drives the hosted editor.
- Totals: API 102 tests; Playwright 19 of 19.

**Bugs found by these tests and fixed:**

- The `order_items` CHECK constraints rejected capacity packages.
- `sourceVersion` overflowed with the documented millisecond versions (now BIGINT).

**Not verified or known limits:**

- Laravel files are syntax-checked (`php -l`) and the signature check was cross-verified in plain PHP. They have not been run inside a Laravel app.
- Real Paystack charges still need keys.
- Package prices in `events/capacity-packages.ts` are placeholders.
- Rendering jobs and webhook delivery run inside the API process (no Redis yet), so a crash mid-render is recovered by a 5-minute sweep.
- Rate limits are per process.
- OAuth client credentials are not implemented; API keys only.
- The interactive reference builds curl commands rather than sending requests from the browser, so keys never touch the browser.
- Webhook endpoints on localhost need `INTEGRATION_ALLOW_PRIVATE_NETWORK=true` (development only).

## 2026-11-02 (later): frame shapes, Shapes and Icons libraries, colour links

- **34 frame shapes** (`builder/shape-library.ts`, 100 × 100 outlines, including square, rounded, circle, pill, arches, polygons, stars, burst, seal, heart, stamp, flowers, shield, drop, leaf, speech bubble, cross, ticket, cloud, moon and blob).
  - Photo frames show a picker: hovering previews the shape on the canvas through the store's transient `preview` (never saved or undoable); clicking applies it.
- **Shapes:** a single "Shapes" button opens the library (all 34 plus line and dashed line). Library shapes are `path` elements with `view: {100,100}`, so they scale when resized.
- **Path schema:** `view` (d is in that box and stretched to the element; strokeWidth in view units) and `rounded` (round caps/joins). Rotated paths are now wrapped in a `<g>`. Before this, a rotated path got two `transform` attributes, which is invalid XML.
- **Icons:** 134 Lucide line icons (ISC) in 8 groups, generated into `builder/icon-library.ts` by `apps/web/scripts/gen-icons.mjs`. The dialog has search and categories.
  - Icons can be added on their own, in a circle holder or in a rounded-square holder; with a holder, the holder and icon are grouped.
- **Colour links:** `colorLink` on any element.
  - Select several elements → "Colour of N elements" recolours them all, and "Link colours" keeps them matched.
  - Editing a linked element's main colour updates the rest in `updateElement`.
  - Ticking a colour for customers on a linked element creates one field targeting every linked element.
  - The "main colour" is text colour, shape fill (stroke for outline-only shapes and icons), QR foreground, calendar marker, or frame outline.
- **Tests:** 175 unit and integration tests and 17 Playwright tests, all passing.

## 2026-11-02: calendar element, shaped photo frames, SEO

- **Calendar element** (`type: "calendar"` in `@pryntkit/design-schema`). The renderer draws the month of `date` as a 7-column grid (UTC, Sunday- or Monday-first) and marks the date itself with a heart, circle or square, outlined or filled.
  - Builder: a Calendar tool and its properties.
  - "Date (customer picks it)" creates a date field. Calendars take the raw ISO date and text targets get the formatted date, so one field can drive both.
  - Customers can also be given the marker colour.
  - Only real days get grid cells, as in the reference image. Without a date the preview shows a "Pick a date" placeholder, which exports hide.
- **Shapes to photo frames:**
  - Image elements accept an optional `clip`: `rect` (with radius), `ellipse`, or `path` with `viewWidth`/`viewHeight`, stretched to the frame. They also accept `frameStroke`/`frameStrokeWidth`.
  - "Convert to photo frame" on a rectangle, circle or path keeps the same id and layer, and drops field links that don't apply to photos.
  - "Use as frame (photo goes behind)" on artwork images adds a photo slot under a PNG frame.
  - Verified in SVG/PNG (renderer tests) and in the PDF export (rendered with mupdf).
- **SEO:**
  - `lib/seo.ts` holds per-category titles, descriptions, keywords, intros and FAQs, written for Kenyan buyer searches and limited to factual claims.
  - Root metadata and default OG image (`app/opengraph-image.tsx`): keywords, en-KE, Open Graph/Twitter tags, Organization + WebSite SearchAction JSON-LD.
  - Category pages: keyword H1 and title, canonical, ItemList, FAQPage and Breadcrumb JSON-LD, and intro and FAQ copy.
  - Template pages: titles like "X Template: Customize & Print in Kenya", Product + Breadcrumb JSON-LD, and `GET /api/v1/templates/:slug/preview.jpg` (share images, because social apps ignore SVG).
  - Home: a "Design templates and printing in Kenya" section with internal links.
  - Sitemap entries now include image URLs.
- **Not done:** category URLs stay `/templates?category=…` (canonical); clean paths would need FilterBar changes. `preview.jpg` renders on every uncached request (cached 1 h), so put a CDN in front in production.
- **Tests:** 169 unit and integration tests and 17 Playwright tests, all passing.

## 2026-11-01 (late): boxed letters, grouped layers, thumbnails, SEO slugs, editor layout

* **Grouped layers:** groups show as collapsible folders in Layers (show/hide, reorder, ungroup, delete as one).
  Grouping stacks the members together in the layer order.
* **Boxed letters** text style:
  * Each character sits in its own box with a background and/or outline colour, square or tall (1 : 1.5).
  * Padding, gap, outline width and corner radius are adjustable.
  * Box size comes from the font size, so shorter customer text keeps the size and only moves with the alignment.
  * "Fit width to N characters" reserves room for the field's character limit.
  * Rendered the same in preview, PNG/JPG and PDF.
* **Listing thumbnails (1:1):** upload in the template Edit dialog.
  * Images are centre-cropped to 1200 × 1200 JPEG.
  * Used on cards, category covers, collections, bundles and recently viewed.
  * Removing a thumbnail falls back to the design preview.
* **SEO URLs:**
  * New templates get their URL from the title; the Edit dialog's URL follows the title ("Use title").
  * Changing a URL keeps the old one as a permanent redirect (308 page, preview images still load).
  * Six seeded templates were renamed this way.
* **Customer editor:**
  * The form comes before the preview on phones.
  * Multi-page templates get one collapsible section per page, which also switches the preview.
  * "All changes saved" sits at the top in green.
  * Undo/redo/history buttons were removed (Ctrl+Z still works).
  * A confirmed "Reset to template defaults" sits at the bottom of the form.
* Tests: 160 unit and integration tests (75 API) and 16 Playwright tests, all passing.

## 2026-11-01 (night): builder images, multi-select, groups, alignment, multi-page

* **Template images:** in the builder, use the **Image** tool or **Choose image** on any image to upload from the
  computer (or drop files) or reuse the template image library.
  * Files are re-encoded by sharp (metadata stripped; JPG, PNG with transparency, or WebP only; no SVG) and stored
    in the configured storage (local disk in development, R2/S3 in production).
  * Images are served publicly at `/api/v1/template-assets/:id/content` because template artwork is public. They
    are embedded as data URIs in exports, dashboard thumbnails and published preview images.
  * An image used by any template version or draft can't be deleted.
* **Multi-select:** Shift-click (canvas or layers), drag a selection box on empty canvas, or Ctrl+A. The selection
  moves, nudges, duplicates and deletes together, and snaps its combined edges to the page.
* **Groups:** Group / Ungroup buttons or Ctrl+G / Ctrl+Shift+G. Clicking a member selects the whole group;
  double-click selects one member. Groups are stored as `groupId` on elements (schema-validated) and don't affect
  rendering. Duplicated groups get new ids.
* **Alignment:** left, centre, right, top, middle and bottom, "to selection" or "to page". A group aligns as one unit,
  and a single element or group always aligns to the page. Even spacing is available for 3 or more units. The logic
  lives in pure, unit-tested helpers (`apps/web/src/components/builder/align.ts`).
* **Multi-page:** choose 1–32 pages when creating a template; add, duplicate and delete pages in the builder.
  Publishing records the page count, customers get page navigation, and the PDF export contains every page
  (tested with 4 pages).
* Tests: 151 unit and integration tests (73 API, 14 web) and 14 Playwright E2E tests, all passing.

## 2026-11-01 (evening): template builder, reports, promotions, banners

* **Template builder** (`/builder/[id]`, from Admin › Templates & builder; requires `template:update`):
  * New template wizard with 12 size presets (A-sizes, business card, invitation, DL, roll-up, social media).
  * The canvas renders with the real renderer, so it is WYSIWYG. You can select, drag, resize (Shift keeps
    proportions), snap to page edges and centre with guide lines (Alt turns snapping off), and use keyboard nudge,
    delete, duplicate and undo/redo.
  * Elements: text, rectangle, circle, line, photo frame, QR code. Panels for layers (order, show/hide, duplicate,
    delete), pages (add, delete), zoom, and properties (fonts, weights, colours, outline, radius, QR settings, fit,
    position, size, rotation, opacity).
  * The "Customer can edit" tab: per-property toggles, linking several elements to one field, labels, help text,
    limits, input type (single line, several lines, date), allowed colours, required, and field order. Defaults
    follow the artwork automatically.
  * "Preview as customer" shows the real form and live render. Drafts autosave and are validated server-side.
    Publishing creates an immutable version, and existing customer designs keep their version.
  * Preview images are rendered from the published version at `/api/v1/templates/:slug/preview.svg`.
  * Not yet: importing SVG/PDF artwork, custom font uploads, and designer image uploads (fixed images need a site
    path or an https URL).
* **Reports** (`/admin/reports`, `analytics:read`):
  * Date range in Nairobi time with 7/30/90-day and 12-month presets.
  * Headline figures: revenue, gross, discounts, Paystack fees, net after fees, paid orders, average order, unpaid
    checkouts, new customers, designs, and orders per design.
  * Daily charts for revenue, orders, new customers and designs (single validated hue, hover and keyboard
    tooltips, table view, empty state).
  * Revenue by category and by payment method, template performance, promotions and top customers.
  * CSV exports (daily, templates, and orders; orders also needs `customer:export`) with formula-injection
    protection.
* **Promotions & offers** (`/admin/promotions`, `campaign:*`):
  * Coupon codes or automatic offers, percentage (at most 90%) or fixed KES.
  * Scope: everything, selected templates, categories or bundles. Minimum spend, dates, total uses, uses per
    customer, budget, first purchase only, and pause/resume.
  * The server calculates the discount (`POST /campaigns/validate` and again at checkout). Promotions never stack,
    and a sale never drops below `MIN_CHARGE_CENTS` (KES 10 by default).
  * A use is recorded only when payment is verified, and only once. An offer that has been used can't change its
    discount or code.
  * Public `/offers` page, plus a coupon box and price breakdown on template and bundle checkout.
* **Website banners** (`/admin/banners`):
  * Three placements: announcement bar (every page), homepage promo panel, and a strip above template listings.
  * Colours, button and link (site path or https only), optional image, scheduling, on/off, order, and a live
    preview. Changes are audit-logged and appear on the site within about 30 seconds.
* The development seed adds a sample announcement, a homepage wedding promo, and a "Launch week" 10%-off offer.
* Tests: 141 unit and integration tests (69 API) and 16 Playwright E2E tests. Admin E2E needs `E2E_ADMIN_EMAIL` /
  `E2E_ADMIN_PASSWORD`. All passing.

## 2026-11-01 (later): design folders and admin pages

* **Design folders:** create, rename and delete. Deleting keeps the designs (they become unfiled) unless you tick
  "also delete" and type the folder name. You can move designs between folders without changing their "last edited"
  time. My designs has a folder sidebar with counts, search, and sorting by last edited, newest or name. All of this
  is owner-only and database-tested.
* **Admin pages.** Each appears only for roles with the matching permission, and the API re-checks every request:
  * Overview: users, 30-day revenue and paid orders, pending checkouts, designs, published templates, new messages.
  * Templates: catalog table with views, designs and purchases. Edit title, description, category, tags, free or
    premium price, status and featured position. Price changes are audit-logged. A template can't be published
    without an editable design.
  * Bundles: create and edit with a template picker; the combined price is shown.
  * Orders & payments: search by email, reference or item; filter by status; "Re-check" reconciles a payment with
    Paystack.
  * Contact messages: inbox with mark as read, archive and unarchive.
* Marketing managers can now read templates (needed for bundles).
* Tooling fix: the Turbo cache now tracks `prisma/schema.prisma`, so a stale generated database client can't be
  restored.
* Tests: 128 unit and integration tests and 8 Playwright E2E tests, all passing. E2E waits up to 60 s for the first
  editor load on a cold dev server.

## 2026-11-01: downloads, payments and uploads

**Downloads (no Redis needed).** `@pryntkit/exporter` renders single-design exports inside the API, with at most 2
running at once per process and 30 per minute per user:
* **PDF:** vector, every page, exact physical size, Inter and Lora embedded (OFL), optional bleed and crop marks.
  Text stays real text.
* **PNG/JPG:** chosen DPI (300 by default), exact pixel sizes, limited to 40 MP.
* **SVG:** vector.
* One font set everywhere: the editor preview is now inline SVG using the same bundled Inter and Lora files as the
  exports.
* Shapes touching the page edge run into the bleed automatically, and canvas proportions must match the paper size
  (schema rule).
* Tests: QR codes scan in the PNG, the JPG and the PDF (rendered by MuPDF, which is test-only and AGPL), fonts are
  embedded, there are no raster images in PDFs, and page sizes are correct.
* Redis is still needed later for bulk personalization and background jobs, not for single downloads.

**Payments (Paystack).**
* Orders, payments, signature-verified webhook events and entitlements, plus database checks: totals add up,
  amounts are positive, and each order item is exactly one product.
* Checkout charges the database price in KES cents, and a pending checkout is reused instead of duplicated.
* The webhook checks the HMAC-SHA512 signature, logs every delivery, then **re-verifies with the Paystack API** before
  granting anything. It is idempotent: duplicate deliveries never grant twice.
* A payment whose amount or currency doesn't match is never fulfilled.
* 7-day access; buying again while access is active extends from the current expiry. After expiry, designs stay but
  editing and downloads lock.
* Bundles grant every included template. The return page verifies on the server and checks again automatically
  while M-Pesa is pending.
* Dashboard pages: Purchases and Payment history. Admin API: bundle create and update, and payment reconciliation.
* Without `PAYSTACK_SECRET_KEY`, buy buttons are hidden and pages say payments aren't switched on.
* **Not verified against real Paystack.** Tests use a simulated Paystack. Next step: add test keys, set the
  webhook and callback URLs (see `.env.example`), and make a test M-Pesa or card payment.

**Uploads.**
* Storage uses S3/R2 when configured. In development without credentials it falls back to a local-disk driver
  (`.local/storage`), which is never used in production.
* Uploads are re-encoded by sharp: EXIF and GPS are stripped, orientation is applied, non-images, SVG and
  decompression bombs are rejected, size is capped at 4000 px, and a thumbnail is generated. They are served to
  their owner only.
* Image fields: upload or choose a recent photo, then zoom, pan, rotate and flip inside a fixed frame. The photo's
  proportions always come from the server, and the editor warns when print resolution is below 150 DPI.
* Designs can only use the owner's own uploads. Exports and thumbnails embed the photos.
* New free sample template: "Birthday Photo Post".

**Still needs you:** Paystack test keys; R2 credentials for production storage; Redis for bulk/background jobs;
a Kenyan lawyer to review Terms, Privacy and Refunds; and your real business details in the `BUSINESS_*` settings.

Tests: 121 unit and integration tests (49 API including database) and 8 Playwright E2E tests, all passing.

## Phase 3 (core) — customize & download (2026-10-31)

* `@pryntkit/design-schema`: the canonical design document (text, shapes, paths, QR and image elements) and the
  editable-field rules (text, multiline, date, colour palette, select, checkbox, QR, conditional visibility). It also
  has validation that rejects unknown keys and locked properties, plus QR content safety checks (blocked schemes)
  and builders for WhatsApp, Wi-Fi, email and phone codes.
* `@pryntkit/renderer`: one SVG renderer for live preview, catalog previews, thumbnails and downloads. QR codes are
  vector paths, and tests decode them with an independent reader to prove they scan. It supports physical-size
  output (mm), bleed and watermarks, and gives heuristic warnings when text may overflow.
* Database: `template_versions` (immutable, content-hashed), `designs` (pinned to a version, with a revision counter)
  and `design_revisions` (latest 50).
* API: `POST/GET /designs`, `GET/PATCH/DELETE /designs/:id` (atomic optimistic concurrency → 409 on conflict),
  `/duplicate`, `/revisions`, `/revisions/restore`, `/qr/validate` and `/export?format=svg&bleed=0|1`. All are
  owner-only and premium access is refused until payments exist.
* Web: a "Customize this template" button, and the editor at `/designs/[id]` with form fields, live preview,
  autosave, undo/redo (Ctrl+Z), version history and restore, title rename, unsaved-changes guard and download menu.
  The dashboard has a "My designs" page with thumbnails, duplicate and delete.
* All 18 sample templates are now editable design documents. QR codes were added to the poster, business card and
  event pass, and date fields to the invitations and certificates.
* Exports are **vector SVG** at exact physical size, optionally with 3 mm bleed. **PDF/PNG/JPG and crop marks are
  Phase 6** (rendering worker); they are not available yet.
* Tests: 95 unit/integration tests pass, plus a Playwright E2E suite (`pnpm test:e2e`) with 5 passing scenarios:
  browse/search, customize + download, premium blocked (UI and API), design privacy across users, and sign-in
  required.

## Design direction (changed 2026-10-31)

The site is now inspired by tesla.com instead of Envato. Changes:
* Minimal and monochrome: near-black ink on white, grey surfaces, a teal accent, Inter at medium weights and small radii.
* **No gradients.** A global CSS guard neutralises any gradient utility classes.
* Full-height showcase panels on the homepage, each with a flat-colour backdrop, a centred title and two actions.
* A transparent header over the homepage, a Templates panel with category thumbnails (the category menu), and a
  full-screen menu on mobile.
* A minimal one-line footer, and template pages laid out like a product-order screen.

## Phase 2 additions (2026-10-31)

* Favorites, recently viewed (one row per template, view count, 30-item cap, remove one, clear all, and a privacy
  switch that also erases history) and collections (private to their owner, unique names, limits).
* Customer dashboard: overview, favorites, collections (create, rename, delete, remove items), recently viewed and
  account settings (moved from /account, which now redirects).
* Search suggestions with keyboard support (combobox), a category panel in the header, and a mobile menu.
* Info pages: About, How it works, Pricing & access, Printing, Delivery & pickup, FAQs, Contact (stored messages,
  honeypot, 5 per hour per IP), Terms, Privacy and Refunds. **The legal pages are sensible drafts and need review by a
  Kenyan lawyer before launch.**
* Business contact details come from `BUSINESS_*` environment variables and are only shown when set.
* `sitemap.xml` (static pages, categories and templates) and `robots.txt`.
* Admin API for contact messages: `GET /admin/contact-messages` and `PATCH /admin/contact-messages/:id`. The admin
  UI page is still to do.
* Playwright is installed and has been used for screenshot review. The E2E suite is still to be written.
* Tests: 52 passing, including 16 database tests. One monorepo test run had a task failure that did not reproduce on
  a forced re-run; this is recorded as unexplained.

## Phase 2 (first part): what exists

* Schema: `categories` and `templates`, with database CHECK constraints (free templates cost 0, premium templates
  have a price above 0, positive dimensions, published templates have a publish date). Prices are stored in KES cents.
* Public API (no login needed): `GET /api/v1/categories`, `/templates` (search, category, access, orientation,
  size, price range, sort, pagination, size facets), `/templates/featured`, `/templates/suggestions` and
  `/templates/:slug` (with related templates). Drafts, archived templates and inactive categories are never shown.
* Web: the homepage has a hero search, popular searches, featured templates and browse-by-category; `/templates` has
  filters (URL-driven, so results can be shared and indexed); `/templates/[slug]` shows details, specs, tags, related
  templates and Product JSON-LD. The header has nav links and search.
* Development sample catalog: `pnpm db:seed` creates 9 categories and 18 templates with original SVG preview
  artwork. It is idempotent and refuses to run in production. There are no fake view or popularity metrics.
* Email verification is switchable with `AUTH_REQUIRE_EMAIL_VERIFICATION`. It is set to `false` in the local
  `.env`, and the code defaults to required.
* Not yet built for Phase 2: favorites, collections, recently viewed, category mega menu, the customer dashboard,
  static pages (About, FAQ, Terms…), sitemap/robots, and "trending" (needs real view tracking). Template detail pages
  say that customization and downloads are coming; there are no dead buttons.

Tests: `pnpm test` passes 46 tests, including 10 database tests (API 19/19). Run it with
`TEST_DATABASE_URL` exported.

## Phase 1: what exists

* A pnpm + Turborepo monorepo (ESM, TypeScript 6 strict) with pinned versions: Next 16.4.3, React 19.3,
  NestJS 12.3, Prisma 7.10.1, Better Auth 1.7.14, BullMQ 6.5, Tailwind 4.3, Zod 4.6.
* The Prisma schema and initial SQL migration (`prisma/migrations/20261031000000_phase1_auth_foundation`) cover
  users, sessions, accounts, verifications, rate limits and audit logs.
* `@pryntkit/auth` provides a shared Better Auth config with the following:
  * Required email verification, password reset and revocation of other sessions.
  * Account deletion confirmed by email, plus database rate limiting.
  * The admin plugin, nine roles and granular permission statements.
* `apps/web` includes the following:
  * Auth pages: sign-up, sign-in (with resend verification), verify email, and forgot/reset password.
  * Account settings: profile, password change, signed-in devices with revocation, and account deletion.
  * An admin overview with live database counts.
  * Admin › Users & roles: search, role filter, pagination and role editing.
  * A branded homepage, an optimistic proxy redirect and the `/api/v1` rewrite to NestJS.
* `apps/api` includes the following:
  * Global Origin (CSRF), session and permission guards.
  * `GET /api/v1/me`, `GET /api/v1/admin/users` and `PATCH /api/v1/admin/users/:id/roles`. Role changes are
    transactional and audit-logged, with last-Super-Admin protection.
  * `GET /api/v1/health` (database + Redis) and `/health/live`.
  * Audit, storage (R2/S3 signed URLs) and BullMQ modules.
  * The `admin:bootstrap` script.
* `apps/worker` is a BullMQ email consumer with idempotent Resend delivery and graceful shutdown.
* `@pryntkit/ui` contains the design tokens and Button, Input, Textarea, Label, Checkbox, Badge, Card, Alert, Dialog,
  DropdownMenu, Table, Skeleton and Separator.
* Infrastructure: `docker-compose.yml` (Postgres, Redis, MinIO) and Dockerfiles for the API and worker.

## Verification performed (2026-10-31)

| Check | Result |
| --- | --- |
| `pnpm build` (7 tasks) | ✅ passed |
| `pnpm typecheck` (12 tasks) | ✅ passed |
| `pnpm test` | ✅ 35 passed, 3 skipped |
| `next build` (production) | ✅ passed, 11 routes |
| `prisma validate` / offline migration generation | ✅ |

What the passing tests cover: permission matrix and role parsing (10), the guard chain over real HTTP with
CSRF/401/403/banned cases (7), object-key sanitisation (2), safe redirects (8), email escaping (2), the email job
processor (3) and Redis URL parsing (3).

## Local run verified (2026-10-31, private Postgres 17 on port 5544)

* Migrations applied to `pryntkit` and `pryntkit_test`. The 3 database integration tests now **pass** (API: 12/12).
* Manual HTTP walkthrough against the running apps:
  * Sign-up works. Sign-in before verification is refused (403 EMAIL_NOT_VERIFIED).
  * The verification link signs the user in and redirects to `/account?verified=1`.
  * The session is accepted by Next.js and by NestJS through `/api/v1/me`.
  * A customer is blocked from `/admin` (redirect to /forbidden) and from the admin API (403).
  * `admin:bootstrap` promoted the account; a second run is refused.
  * Role changes: a request without Origin is rejected (403), self-demotion is rejected (400), and add/remove
    roles work (200).
  * `/health` reports database ok and redis error, which is correct with no Redis installed.
* The local database lives in `.local/pgdata` (gitignored). Start it after a reboot with:
  `"C:/Program Files/PostgreSQL/17/bin/pg_ctl.exe" -D .local/pgdata -o "-p 5544" -l .local/postgres.log start`

## Not yet verified (do not assume these work until checked)

* **Redis:** not installed locally. Queue processing and the `/health` Redis check have not run against a real
  Redis server.
* **End-to-end auth flow** (sign-up → verification email → sign-in → session in NestJS) has not been exercised
  in a browser.
* **Resend, R2/S3:** no credentials yet. Email falls back to console output in development (marked
  `NOT DELIVERED`).
* **Dockerfiles:** not built (Docker is not installed on this machine).

## Exact continuation point

Local environment: a private Postgres on port 5544 (start command above), the API at `apps/api` (`pnpm build` then
`node --env-file=../../.env dist/main.js`) and the web app (`pnpm --filter @pryntkit/web dev`). Redis is still not
installed.

Next, in order:
1. **Phase 4: payments and entitlements.** This needs Paystack test keys (`PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`).
   It covers orders, the payment webhook (HMAC), verification, 7-day entitlements, repurchase extension, premium
   editing, bundles and payment history.
2. Rest of Phase 3: image upload and crop (needs R2/S3 credentials), design folders, and multipage page thumbnails.
3. Phase 5: the admin template builder (canvas) to replace the seed-based templates.
4. Phase 6: the rendering worker (PDF with embedded fonts, PNG/JPG, crop marks) and bulk personalization (needs Redis).
5. Phases 7–12 as listed in TASKS.md.
