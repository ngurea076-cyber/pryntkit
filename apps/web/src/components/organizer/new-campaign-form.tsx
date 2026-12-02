"use client";

import { Button } from "@pryntkit/ui/components/button";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorText, Field, SelectInput, send, TextInput, useAction } from "./ui";

export function NewCampaignForm({ templates }: { templates: { id: string; title: string; sizeLabel: string; own: boolean }[] }) {
  const router = useRouter();
  const action = useAction();
  const [name, setName] = useState("");
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const [environment, setEnvironment] = useState("LIVE");
  // The organizer's own templates first (the API already returns them first).
  const groups = [
    { label: "Your templates", list: templates.filter((t) => t.own) },
    { label: "Marketplace templates", list: templates.filter((t) => !t.own) },
  ];

  return (
    <form
      className="grid gap-4 rounded-md bg-surface p-5 sm:grid-cols-[1fr_1fr_160px_auto] sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await action.run(() => send<{ id: string }>("/organizer/campaigns", "POST", { name, templateId, environment }), { refresh: false });
        if (r) router.push(`/dashboard/events/${r.id}`);
      }}
    >
      <TextInput label="Campaign name" value={name} onChange={(e) => setName(e.target.value)} placeholder="VIP — I Will Be Attending" required minLength={3} maxLength={80} error={action.fieldErrors.name} />
      <Field label="Template" htmlFor="campaign-template">
        <select id="campaign-template" value={templateId} onChange={(e) => setTemplateId(e.target.value)} className="h-10 rounded-md bg-secondary px-3 text-sm">
          {groups.map((g) =>
            g.list.length ? (
              <optgroup key={g.label} label={g.label}>
                {g.list.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.sizeLabel})
                  </option>
                ))}
              </optgroup>
            ) : null,
          )}
        </select>
      </Field>
      <SelectInput
        label="Mode"
        value={environment}
        onChange={(e) => setEnvironment(e.target.value)}
        options={[
          { value: "LIVE", label: "Live" },
          { value: "SANDBOX", label: "Sandbox (test)" },
        ]}
      />
      <Button type="submit" loading={action.busy} disabled={!templateId}>
        Create campaign
      </Button>
      <div className="flex flex-wrap gap-x-4 sm:col-span-4">
        <p className="text-xs text-muted-foreground">
          Want your own design?{" "}
          <Link href="/dashboard/poster-templates" className="underline underline-offset-4">
            Create a poster template
          </Link>
        </p>
        <ErrorText error={action.error} />
      </div>
    </form>
  );
}
