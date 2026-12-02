import type { DesignDocument, TemplateField } from "@pryntkit/design-schema";

export interface PageSection {
  page: number;
  name: string;
  fields: TemplateField[];
}

/**
 * Groups fields by the page of their first target element, in page order (fields keep their
 * template order within a page). Pages without editable fields are left out.
 */
export function pageSections(doc: DesignDocument, fields: TemplateField[]): PageSection[] {
  const pageOf = new Map<string, number>();
  doc.pages.forEach((p, i) => p.elements.forEach((e) => pageOf.set(e.id, i)));
  const sections: PageSection[] = doc.pages.map((p, i) => ({ page: i, name: p.name ?? `Page ${i + 1}`, fields: [] }));
  for (const f of fields) sections[pageOf.get(f.targets[0]?.elementId ?? "") ?? 0]!.fields.push(f);
  return sections.filter((s) => s.fields.length > 0);
}
