"use client";

import { Button } from "@pryntkit/ui/components/button";
import Link from "next/link";
import { useState } from "react";
import { ErrorText, SecretOnce, SelectInput, send, TextInput, useAction } from "./ui";

export function NewIntegrationForm() {
  const action = useAction();
  const [name, setName] = useState("");
  const [environment, setEnvironment] = useState("SANDBOX");
  const [integrationType, setType] = useState("TICKET_SYNC");
  const [created, setCreated] = useState<{ id: string; key: string } | null>(null);

  if (created) {
    return (
      <div className="grid gap-3">
        <SecretOnce label="Your API key" value={created.key} />
        <Link href={`/dashboard/integrations/${created.id}`} className="justify-self-start text-sm font-medium underline underline-offset-4">
          I&apos;ve stored it — continue setting up
        </Link>
      </div>
    );
  }

  return (
    <form
      className="grid gap-4 rounded-md bg-surface p-5 sm:grid-cols-[1fr_160px_200px_auto] sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await action.run(() => send<{ integration: { id: string }; apiKey: { key: string } }>("/developer/integrations", "POST", { name, environment, integrationType }));
        if (r) setCreated({ id: r.integration.id, key: r.apiKey.key });
      }}
    >
      <TextInput label="Integration name" value={name} onChange={(e) => setName(e.target.value)} placeholder="My ticketing site" required minLength={2} maxLength={80} />
      <SelectInput
        label="Environment"
        value={environment}
        onChange={(e) => setEnvironment(e.target.value)}
        options={[
          { value: "SANDBOX", label: "Sandbox (test)" },
          { value: "LIVE", label: "Live" },
        ]}
      />
      <SelectInput
        label="How we check tickets"
        value={integrationType}
        onChange={(e) => setType(e.target.value)}
        options={[
          { value: "TICKET_SYNC", label: "You send us tickets" },
          { value: "VERIFICATION_API", label: "We call your API" },
          { value: "HYBRID", label: "Both" },
        ]}
      />
      <Button type="submit" loading={action.busy}>
        Create integration
      </Button>
      <div className="sm:col-span-4">
        <ErrorText error={action.error} />
      </div>
    </form>
  );
}
