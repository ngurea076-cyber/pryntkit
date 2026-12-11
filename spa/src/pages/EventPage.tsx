import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Download } from "lucide-react";
import { applyFields, defaultValues, type DesignDocument, isFieldVisible, type TemplateField, validateValues } from "@pryntkit/design-schema";
import { renderSvg } from "@pryntkit/renderer";
import { api, ApiError } from "../lib/api";
import { exportPdf, exportRaster, imageUrl, saveBlob } from "../lib/export";
import { Button, Card, Input, Section, Spinner } from "../components/ui";
import { FieldInput } from "../components/editor/field-input";

interface EventData { slug: string; title: string; description: string | null; open: boolean; requiresInvite: boolean; fields: TemplateField[]; document: DesignDocument | null }

/** Event attendee poster: fill in the event template's fields, then download the poster. */
export function EventPage({ embed = false }: { embed?: boolean }) {
  const { slug } = useParams();
  const [event, setEvent] = useState<EventData | null | false>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [email, setEmail] = useState("");
  const [part, setPart] = useState<{ id: string; token: string } | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    api.get<EventData>(`/events/${slug}`).then((e) => {
      setEvent(e);
      setValues(defaultValues(e.fields));
    }).catch((reason) => {
      setError(reason instanceof ApiError ? reason.message : "We couldn't load this event poster. Please check the link and try again.");
      setEvent(false);
    });
  }, [slug]);

  const doc = event ? event.document : null;
  const resolved = useMemo(() => (event && doc ? applyFields(doc, event.fields, values) : null), [event, doc, values]);
  const preview = useMemo(() => (resolved ? renderSvg(resolved, { page: 0, imageResolver: imageUrl }) : ""), [resolved]);
  const errors = useMemo(() => (event ? validateValues(event.fields, values).errors : {}), [event, values]);

  if (event === null) return <Spinner />;
  if (event === false) return <Section className="py-20 text-center text-muted-foreground">{error ?? "This event link isn't available."}</Section>;

  async function submit() {
    if (Object.keys(errors).length) return setError(Object.values(errors)[0]!);
    setBusy(true);
    setError(null);
    try {
      let p = part;
      if (!p) {
        p = await api.post<{ id: string; token: string }>(`/events/${slug}/participations`, { values, email: email || null });
        setPart(p);
      } else {
        await api.patch(`/events/${slug}/participations/${p.id}`, { values, token: p.token });
      }
      await api.post(`/events/${slug}/participations/${p.id}/finalize`, { token: p.token });
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not create your poster");
    }
    setBusy(false);
  }

  async function download(kind: "png" | "pdf") {
    if (!resolved) return;
    const name = `${(event as EventData).slug}-poster`;
    if (kind === "pdf") saveBlob(await exportPdf(resolved, { title: (event as EventData).title }), `${name}.pdf`);
    else saveBlob(await exportRaster(resolved, { format: "png", dpi: resolved.physical.unit === "mm" ? 600 : undefined, scale: resolved.physical.unit === "mm" ? undefined : 3 }), `${name}.png`);
  }

  const posterPreview = (
    // Safe: the document is schema-validated and the renderer escapes every value.
    <div className="mx-auto w-full max-w-xs overflow-hidden rounded-lg shadow-card [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: preview }} />
  );

  return (
    <Section className={embed ? "py-4" : "py-10"}>
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 text-center">
          <span className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">Event poster</span>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">{event.title}</h1>
          {event.description && <p className="mt-1 text-muted-foreground">{event.description}</p>}
        </div>

        {done ? (
          <Card className="grid gap-4 p-8 text-center">
            <p className="text-lg font-medium">Your poster is ready 🎉</p>
            {posterPreview}
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => void download("png")}><Download className="size-4" /> Download PNG</Button>
              {doc?.physical.unit === "mm" && <Button variant="outline" onClick={() => void download("pdf")}>Print-ready PDF</Button>}
            </div>
          </Card>
        ) : !event.open ? (
          <Card className="p-8 text-center text-muted-foreground">This event has reached its limit. Please check with the organiser.</Card>
        ) : (
          <div className="grid gap-6 md:grid-cols-[1fr_320px]">
            <Card className="grid h-fit gap-4 p-6">
              {event.requiresInvite && (
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">Your invited email</span>
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="the email you were invited with" />
                </label>
              )}
              {event.fields.filter((f) => isFieldVisible(f, values) && f.type !== "image").map((f) => (
                <FieldInput key={f.key} field={f} value={values[f.key] ?? ""} error={errors[f.key]} document={doc ?? undefined} onChange={(v) => setValues({ ...values, [f.key]: v })} />
              ))}
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button onClick={submit} disabled={busy}>{busy ? "Creating…" : "Create my poster"}</Button>
            </Card>
            {preview ? posterPreview : <div />}
          </div>
        )}
      </div>
    </Section>
  );
}
