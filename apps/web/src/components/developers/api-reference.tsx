"use client";

import { Button } from "@pryntkit/ui/components/button";
import { cn } from "@pryntkit/ui/lib/utils";
import { Check, ChevronDown, Copy } from "lucide-react";
import { useMemo, useState } from "react";

type Schema = { $ref?: string; type?: string | string[]; properties?: Record<string, Schema>; items?: Schema; enum?: readonly unknown[]; allOf?: Schema[]; required?: string[]; description?: string; format?: string; maxItems?: number; additionalProperties?: unknown; example?: unknown };
interface Param {
  name: string;
  in: "path" | "header" | "query";
  required?: boolean;
  description?: string;
  schema?: Schema;
}
interface Operation {
  tags?: string[];
  summary: string;
  description?: string;
  security?: { apiKey: string[] }[];
  parameters?: Param[];
  requestBody?: { content: { "application/json": { schema: Schema; example?: unknown } } };
  responses: Record<string, { description: string }>;
}
export interface OpenApiSpec {
  info: { title: string; version: string; description: string };
  tags: { name: string; description?: string }[];
  paths: Record<string, Partial<Record<"get" | "post" | "put" | "patch" | "delete", Operation>>>;
  webhooks: Record<string, { post: Operation }>;
  components: { schemas: Record<string, Schema> };
}

function resolve(spec: OpenApiSpec, s: Schema | undefined, depth = 0): Schema | undefined {
  if (!s || depth > 6) return s;
  if (s.$ref) return resolve(spec, spec.components.schemas[s.$ref.split("/").pop()!], depth + 1);
  if (s.allOf) {
    const parts = s.allOf.map((p) => resolve(spec, p, depth + 1) ?? {});
    return { type: "object", properties: Object.assign({}, ...parts.map((p) => p.properties ?? {})), required: parts.flatMap((p) => p.required ?? []) };
  }
  return s;
}

/** A plausible example body built from the schema (strings show their name). */
function example(spec: OpenApiSpec, s: Schema | undefined, name = "value", depth = 0): unknown {
  const r = resolve(spec, s);
  if (!r || depth > 4) return null;
  if (r.enum) return r.enum[0];
  const t = Array.isArray(r.type) ? r.type[0] : r.type;
  if (t === "object" || r.properties) {
    if (!r.properties) return {};
    return Object.fromEntries(
      Object.entries(r.properties)
        .filter(([k]) => r.required?.includes(k) || depth === 0)
        .map(([k, v]) => [k, example(spec, v, k, depth + 1)]),
    );
  }
  if (t === "array") return [example(spec, r.items, name, depth + 1)];
  if (t === "integer" || t === "number") return name === "version" ? 1 : 0;
  if (t === "boolean") return true;
  const samples: Record<string, string> = { externalEventId: "EVT-2027-001", externalTicketId: "TKT-82931", categoryId: "cat-vip", categoryName: "VIP", returnUrl: "https://tickets.example.com/my-tickets" };
  return samples[name] ?? (r.format === "uuid" ? "00000000-0000-0000-0000-000000000000" : `<${name}>`);
}

function SchemaTable({ spec, schema }: { spec: OpenApiSpec; schema: Schema | undefined }) {
  const r = resolve(spec, schema);
  if (!r?.properties) return null;
  return (
    <dl className="grid gap-1 text-xs sm:grid-cols-[180px_1fr]">
      {Object.entries(r.properties).map(([k, v]) => {
        const rv = resolve(spec, v);
        const type = rv?.enum ? rv.enum.join(" | ") : Array.isArray(rv?.type) ? rv?.type.join(" | ") : (rv?.type ?? "object");
        return (
          <div key={k} className="contents">
            <dt className="font-mono">
              {k}
              {r.required?.includes(k) && <span className="text-destructive">*</span>}
            </dt>
            <dd className="text-muted-foreground">
              <span className="font-mono">{type}</span>
              {rv?.description && ` — ${rv.description}`}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function Endpoint({ spec, method, path, op }: { spec: OpenApiSpec; method: string; path: string; op: Operation }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const pathParams = (op.parameters ?? []).filter((p) => p.in === "path");
  const [params, setParams] = useState<Record<string, string>>(() => Object.fromEntries(pathParams.map((p) => [p.name, ""])));
  const bodySchema = op.requestBody?.content["application/json"];
  const [body, setBody] = useState(() => (bodySchema ? JSON.stringify(bodySchema.example ?? example(spec, bodySchema.schema), null, 2) : ""));
  const idem = (op.parameters ?? []).some((p) => p.name === "Idempotency-Key");

  const curl = useMemo(() => {
    const filled = path.replace(/\{(\w+)\}/g, (_, n: string) => (params[n] ? encodeURIComponent(params[n]) : `{${n}}`));
    const origin = typeof window === "undefined" ? "" : window.location.origin;
    const lines = [`curl -X ${method.toUpperCase()} "${origin}/api/v1${filled}"`, `  -H "Authorization: Bearer $PRYNTKIT_API_KEY"`];
    if (idem) lines.push(`  -H "Idempotency-Key: $(uuidgen)"`);
    if (body) lines.push(`  -H "Content-Type: application/json"`, `  -d '${body.replace(/'/g, "'\\''")}'`);
    return lines.join(" \\\n");
  }, [method, path, params, body, idem]);

  const id = `${method}-${path}`.replace(/[^\w]+/g, "-");
  return (
    <li className="rounded-md border">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className={cn("w-14 shrink-0 rounded px-1.5 py-0.5 text-center font-mono text-xs font-semibold", method === "get" ? "bg-secondary" : "bg-ink text-ink-foreground")}>{method.toUpperCase()}</span>
        <code className="min-w-0 flex-1 truncate text-sm">{path}</code>
        <span className="hidden text-sm text-muted-foreground sm:block">{op.summary}</span>
        <ChevronDown className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div id={id} className="grid gap-4 border-t px-4 py-4">
          <p className="text-sm font-medium sm:hidden">{op.summary}</p>
          {op.description && <p className="text-sm text-muted-foreground">{op.description}</p>}
          {op.security?.[0]?.apiKey.length ? (
            <p className="text-xs">
              Scope: <code className="font-mono">{op.security[0].apiKey.join(", ")}</code>
            </p>
          ) : null}
          {pathParams.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {pathParams.map((p) => (
                <label key={p.name} className="grid gap-1 text-xs">
                  <span className="font-mono">{p.name}</span>
                  <input value={params[p.name] ?? ""} onChange={(e) => setParams((x) => ({ ...x, [p.name]: e.target.value }))} placeholder={p.description ?? p.schema?.format ?? "value"} className="h-9 rounded-md bg-secondary px-2 font-mono text-xs" />
                </label>
              ))}
            </div>
          )}
          {bodySchema && (
            <div className="grid gap-2">
              <p className="text-xs font-medium">Request body</p>
              <SchemaTable spec={spec} schema={bodySchema.schema} />
              <textarea aria-label="Request body" value={body} onChange={(e) => setBody(e.target.value)} rows={Math.min(14, body.split("\n").length + 1)} className="rounded-md bg-secondary p-2 font-mono text-xs" spellCheck={false} />
            </div>
          )}
          <div className="grid gap-1">
            <p className="text-xs font-medium">Responses</p>
            <ul className="grid gap-0.5 text-xs text-muted-foreground">
              {Object.entries(op.responses).map(([code, r]) => (
                <li key={code}>
                  <span className="font-mono text-foreground">{code}</span> {r.description}
                </li>
              ))}
            </ul>
          </div>
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium">Run from your server or terminal</p>
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  await navigator.clipboard.writeText(curl).catch(() => undefined);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <pre className="overflow-x-auto rounded-md bg-ink p-3 text-xs text-ink-foreground">
              <code>{curl}</code>
            </pre>
            <p className="text-xs text-muted-foreground">
              The command reads your key from the <code>PRYNTKIT_API_KEY</code> environment variable. Never paste API keys into web pages.
            </p>
          </div>
        </div>
      )}
    </li>
  );
}

export function ApiReference({ spec }: { spec: OpenApiSpec }) {
  const [tag, setTag] = useState<string | null>(null);
  const ops = Object.entries(spec.paths).flatMap(([path, methods]) => Object.entries(methods).map(([method, op]) => ({ path, method, op: op! })));
  const shown = ops.filter((o) => !tag || o.op.tags?.includes(tag));
  return (
    <div className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="text-[32px] font-medium">API reference</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {spec.info.title} v{spec.info.version}. Base URL <code>/api/v1</code>. {spec.info.description}
        </p>
      </header>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by section">
        {[null, ...spec.tags.map((t) => t.name)].map((t) => (
          <button key={t ?? "all"} type="button" aria-pressed={tag === t} onClick={() => setTag(t)} className={cn("rounded-full px-3 py-1 text-sm", tag === t ? "bg-ink text-ink-foreground" : "bg-secondary")}>
            {t ?? "All"}
          </button>
        ))}
      </div>
      <ul className="grid gap-2">
        {shown.map((o) => (
          <Endpoint key={`${o.method} ${o.path}`} spec={spec} method={o.method} path={o.path} op={o.op} />
        ))}
      </ul>
      <section className="grid gap-2">
        <h2 className="text-lg font-medium">Webhook events</h2>
        <ul className="grid gap-1 text-sm">
          {Object.keys(spec.webhooks).map((w) => (
            <li key={w}>
              <code className="font-mono">{w}</code> <span className="text-muted-foreground">— POST to your endpoint, signed with PryntKit-Signature</span>
            </li>
          ))}
        </ul>
        <SchemaTable spec={spec} schema={{ $ref: "#/components/schemas/WebhookEvent" }} />
      </section>
    </div>
  );
}
