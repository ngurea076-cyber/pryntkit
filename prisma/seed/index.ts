/**
 * Development sample catalog. Idempotent (upserts by slug; template versions are only added
 * when the design content actually changes). Run with `pnpm db:seed`. Refuses to run in production.
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { applyFields, checkFieldTargets, defaultValues, designDocument, templateFields } from "@pryntkit/design-schema";
import { createPrismaClient } from "@pryntkit/db";
import { renderSvg } from "@pryntkit/renderer";
import { categories, templates } from "./catalog.js";
import { buildDesign } from "./designs.js";

if (process.env.NODE_ENV === "production") {
  throw new Error("The sample catalog seed must not be run in production.");
}

const previewDir = path.join(import.meta.dirname, "../../apps/web/public/previews");
const prisma = createPrismaClient();

async function main(): Promise<void> {
  mkdirSync(previewDir, { recursive: true });

  const categoryIds = new Map<string, string>();
  for (const [index, c] of categories.entries()) {
    const row = await prisma.category.upsert({
      where: { slug: c.slug },
      create: { slug: c.slug, name: c.name, description: c.description, sortOrder: index },
      update: { name: c.name, description: c.description, sortOrder: index },
    });
    categoryIds.set(c.slug, row.id);
  }

  const now = Date.now();
  let newVersions = 0;
  for (const [index, t] of templates.entries()) {
    const categoryId = categoryIds.get(t.category);
    if (!categoryId) throw new Error(`Unknown category ${t.category} for ${t.slug}`);

    // Build and validate the editable design exactly as the admin builder will.
    const bundle = buildDesign(t.preview, { width: t.width, height: t.height, unit: t.unit === "MM" ? "mm" : "px" });
    const document = designDocument.parse(bundle.document);
    const fields = templateFields.parse(bundle.fields);
    const problems = checkFieldTargets(document, fields);
    if (problems.length) throw new Error(`${t.slug}: ${problems.join("; ")}`);

    writeFileSync(
      path.join(previewDir, `${t.slug}.svg`),
      renderSvg(applyFields(document, fields, defaultValues(fields))),
    );

    const data = {
      title: t.title,
      description: t.description,
      categoryId,
      status: "PUBLISHED" as const,
      access: t.priceKes > 0 ? ("PREMIUM" as const) : ("FREE" as const),
      priceCents: t.priceKes * 100,
      width: t.width,
      height: t.height,
      unit: t.unit,
      sizeLabel: t.sizeLabel,
      orientation: t.orientation,
      pageCount: document.pages.length,
      tags: t.tags,
      previewUrl: `/previews/${t.slug}.svg`,
      isFeatured: t.featuredRank !== undefined,
      featuredRank: t.featuredRank ?? null,
    };
    const template = await prisma.template.upsert({
      where: { slug: t.slug },
      // Stagger publish dates so "Newest" ordering is meaningful.
      create: { slug: t.slug, ...data, publishedAt: new Date(now - index * 36 * 60 * 60 * 1000) },
      update: data,
    });

    const contentHash = createHash("sha256").update(JSON.stringify({ document, fields })).digest("hex");
    let version = await prisma.templateVersion.findFirst({ where: { templateId: template.id, contentHash } });
    if (!version) {
      const latest = await prisma.templateVersion.aggregate({ where: { templateId: template.id }, _max: { version: true } });
      version = await prisma.templateVersion.create({
        data: {
          templateId: template.id,
          version: (latest._max.version ?? 0) + 1,
          document: document as object,
          fields: fields as object[],
          contentHash,
        },
      });
      newVersions++;
    }
    await prisma.template.update({ where: { id: template.id }, data: { currentVersionId: version.id } });
  }

  // Sample bundles (prices in KES cents; access days shown at checkout).
  const bundles = [
    { slug: "wedding-essentials", title: "Wedding Essentials", description: "An elegant invitation, a gold appreciation certificate for your committee and an event pass for the reception.", priceCents: 50_000, accessDays: 14, templates: ["garden-wedding-invitation", "appreciation-certificate-gold", "vip-event-pass"] },
    { slug: "business-starter-pack", title: "Business Starter Pack", description: "Launch with a professional business card, a promo flyer and a webinar announcement for social media.", priceCents: 40_000, accessDays: 7, templates: ["modern-professional-business-card", "salon-promo-flyer", "webinar-announcement-post"] },
  ];
  for (const b of bundles) {
    const ids = await prisma.template.findMany({ where: { slug: { in: b.templates } }, select: { id: true, slug: true } });
    const ordered = b.templates.map((slug) => ids.find((t) => t.slug === slug)!.id);
    const { templates: _t, ...data } = b;
    const bundle = await prisma.templateBundle.upsert({ where: { slug: b.slug }, create: { ...data, status: "PUBLISHED" }, update: { ...data, status: "PUBLISHED" } });
    await prisma.templateBundleItem.deleteMany({ where: { bundleId: bundle.id } });
    await prisma.templateBundleItem.createMany({ data: ordered.map((templateId, position) => ({ bundleId: bundle.id, templateId, position })) });
  }

  // Sample website banners and a launch offer (created once; edit or delete them in Admin).
  const banners = [
  ];
  for (const b of banners) {
    if (!(await prisma.siteBanner.findFirst({ where: { placement: b.placement, title: b.title } }))) await prisma.siteBanner.create({ data: b });
  }
  if (!(await prisma.campaign.findFirst({ where: { name: "Launch week" } }))) {
    await prisma.campaign.create({
      data: {
        name: "Launch week",
        description: "10% off every premium template and bundle while we launch.",
        type: "PERCENT",
        value: 10,
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        perCustomerLimit: 3,
        status: "ACTIVE",
      },
    });
  }

  console.info(
    `Seeded ${categories.length} categories and ${templates.length} templates (${newVersions} new template versions).`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
