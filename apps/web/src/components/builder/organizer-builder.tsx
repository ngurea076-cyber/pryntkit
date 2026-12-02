"use client";

import { ORGANIZER_BUILDER } from "./builder-endpoints";
import { type BuilderData, TemplateBuilder } from "./template-builder";

/** The template builder, saving to the organizer's own private templates and image library. */
export function OrganizerBuilder({ data }: { data: BuilderData }) {
  return <TemplateBuilder data={data} endpoints={ORGANIZER_BUILDER} />;
}
