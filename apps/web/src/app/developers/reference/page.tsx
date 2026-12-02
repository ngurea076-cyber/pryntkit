import type { Metadata } from "next";
import { ApiReference, type OpenApiSpec } from "@/components/developers/api-reference";

export const metadata: Metadata = { title: "API reference", alternates: { canonical: "/developers/reference" } };

const API_URL = process.env.API_URL ?? "http://localhost:4000";

export default async function ReferencePage() {
  const res = await fetch(`${API_URL}/api/v1/developer/openapi.json`, { next: { revalidate: 300 } });
  if (!res.ok) throw new Error(`OpenAPI spec responded ${res.status}`);
  const spec = (await res.json()) as OpenApiSpec;
  return <ApiReference spec={spec} />;
}
