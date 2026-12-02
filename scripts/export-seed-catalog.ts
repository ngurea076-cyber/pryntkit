/**
 * One-off developer tool: exports the original sample catalog (prisma/seed) for the Laravel
 * seeder, so the replatformed app ships the exact same templates as before.
 *
 *   node_modules/.bin/tsx scripts/export-seed-catalog.ts
 *
 * Writes laravel/database/seeders/data/catalog.json and one preview JPEG per template
 * (rendered with the old exporter and its bundled fonts). Re-run after editing prisma/seed.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { applyFields, checkFieldTargets, defaultValues, designDocument, templateFields } from "../packages/design-schema/src/index.ts";
import { exportJpg } from "../packages/exporter/src/index.ts";
import { categories, templates } from "../prisma/seed/catalog.ts";
import { buildDesign } from "../prisma/seed/designs.ts";

const out = path.join(import.meta.dirname, "../laravel/database/seeders/data");
mkdirSync(path.join(out, "previews"), { recursive: true });

const rows = templates.map((t) => {
  const bundle = buildDesign(t.preview, { width: t.width, height: t.height, unit: t.unit === "MM" ? "mm" : "px" });
  const document = designDocument.parse(bundle.document);
  const fields = templateFields.parse(bundle.fields);
  const problems = checkFieldTargets(document, fields);
  if (problems.length) throw new Error(`${t.slug}: ${problems.join("; ")}`);

  // Card preview ~900 px wide, like the old /preview.jpg.
  const sample = applyFields(document, fields, defaultValues(fields));
  const opts = document.physical.unit === "mm" ? { dpi: Math.round(900 / (document.physical.width / 25.4)) } : { scale: 900 / document.physical.width };
  writeFileSync(path.join(out, "previews", `${t.slug}.jpg`), exportJpg(sample, { ...opts, quality: 85 }).data);

  return {
    slug: t.slug,
    title: t.title,
    description: t.description,
    category: t.category,
    priceKes: t.priceKes,
    width: t.width,
    height: t.height,
    unit: t.unit,
    sizeLabel: t.sizeLabel,
    orientation: t.orientation,
    tags: t.tags,
    featuredRank: t.featuredRank ?? null,
    document,
    fields,
  };
});

const bundles = [
  { slug: "wedding-essentials", title: "Wedding Essentials", description: "An elegant invitation, a gold appreciation certificate for your committee and an event pass for the reception.", priceCents: 50_000, accessDays: 14, templates: ["garden-wedding-invitation", "appreciation-certificate-gold", "vip-event-pass"] },
  { slug: "business-starter-pack", title: "Business Starter Pack", description: "Launch with a professional business card, a promo flyer and a webinar announcement for social media.", priceCents: 40_000, accessDays: 7, templates: ["modern-professional-business-card", "salon-promo-flyer", "webinar-announcement-post"] },
];
const campaign = { name: "Launch week", description: "10% off every premium template and bundle while we launch.", type: "PERCENT", value: 10, days: 14, perCustomerLimit: 3 };

writeFileSync(path.join(out, "catalog.json"), JSON.stringify({ categories, templates: rows, bundles, campaign }, null, 1));
console.info(`Exported ${categories.length} categories, ${rows.length} templates, ${bundles.length} bundles to ${out}`);
