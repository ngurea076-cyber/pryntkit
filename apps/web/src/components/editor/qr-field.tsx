"use client";

import {
  buildEmailLink,
  buildPhoneLink,
  buildWhatsAppLink,
  buildWifiPayload,
  QR_CONTENT_TYPES,
  type QrContentType,
  validateQrContent,
} from "@pryntkit/design-schema";
import { Input, Textarea } from "@pryntkit/ui/components/input";
import { Label } from "@pryntkit/ui/components/primitives";
import { cn } from "@pryntkit/ui/lib/utils";
import { useId, useState } from "react";

const LABELS: Record<QrContentType, string> = {
  url: "Website",
  whatsapp: "WhatsApp",
  email: "Email",
  phone: "Phone",
  text: "Text",
  wifi: "Wi-Fi",
  location: "Location",
};

interface Parts {
  url: string;
  phone: string;
  message: string;
  email: string;
  subject: string;
  text: string;
  ssid: string;
  password: string;
  security: "WPA" | "WEP" | "nopass";
}

function unescapeWifi(v: string): string {
  return v.replace(/\\([\\;,:"])/g, "$1");
}

/** Recovers the friendly inputs from an existing QR payload so editing feels natural. */
function parse(content: string): { type: QrContentType; parts: Parts } {
  const parts: Parts = { url: "", phone: "", message: "", email: "", subject: "", text: "", ssid: "", password: "", security: "WPA" };
  const check = validateQrContent(content);
  const type: QrContentType = check.ok ? check.type : "url";
  try {
    if (type === "whatsapp") {
      const u = new URL(content);
      parts.phone = `+${u.pathname.replace(/\D/g, "")}`;
      parts.message = u.searchParams.get("text") ?? "";
    } else if (type === "email") {
      const [addr = "", query = ""] = content.slice("mailto:".length).split("?");
      parts.email = addr;
      parts.subject = new URLSearchParams(query).get("subject") ?? "";
    } else if (type === "phone") {
      parts.phone = content.slice("tel:".length);
    } else if (type === "wifi") {
      const body = content.slice("WIFI:".length);
      const fields = body.match(/(?:\\.|[^;])+/g) ?? [];
      for (const f of fields) {
        const [k, ...rest] = f.split(":");
        const v = unescapeWifi(rest.join(":"));
        if (k === "S") parts.ssid = v;
        if (k === "P") parts.password = v;
        if (k === "T") parts.security = v === "WEP" ? "WEP" : v === "nopass" ? "nopass" : "WPA";
      }
    } else if (type === "text") {
      parts.text = content;
    } else {
      parts.url = content;
    }
  } catch {
    parts.url = content;
  }
  return { type, parts };
}

function build(type: QrContentType, p: Parts): string {
  switch (type) {
    case "whatsapp":
      return p.phone.trim() ? buildWhatsAppLink(p.phone, p.message) : "";
    case "email":
      return p.email.trim() ? buildEmailLink(p.email, p.subject) : "";
    case "phone":
      return p.phone.trim() ? buildPhoneLink(p.phone) : "";
    case "wifi":
      return p.ssid ? buildWifiPayload(p.ssid, p.password, p.security) : "";
    case "text":
      return p.text;
    default:
      return p.url.trim();
  }
}

export function QrField({
  value,
  allowed = QR_CONTENT_TYPES,
  onChange,
  invalid,
}: {
  value: string;
  allowed?: readonly QrContentType[];
  onChange: (value: string) => void;
  invalid?: boolean;
}) {
  const id = useId();
  const initial = parse(value);
  const [type, setType] = useState<QrContentType>(allowed.includes(initial.type) ? initial.type : allowed[0]!);
  const [parts, setParts] = useState<Parts>(initial.parts);

  const update = (patch: Partial<Parts>, nextType = type) => {
    const next = { ...parts, ...patch };
    setParts(next);
    onChange(build(nextType, next));
  };

  const input = (key: keyof Parts, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`${id}-${key}`} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Input
        id={`${id}-${key}`}
        value={parts[key]}
        aria-invalid={invalid}
        onChange={(e) => update({ [key]: e.target.value } as Partial<Parts>)}
        {...props}
      />
    </div>
  );

  return (
    <div className="grid gap-3">
      {allowed.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="QR code type">
          {allowed.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={type === t}
              onClick={() => {
                setType(t);
                onChange(build(t, parts));
              }}
              className={cn(
                "h-8 rounded-md px-3 text-xs font-medium transition-colors",
                type === t ? "bg-ink text-ink-foreground" : "bg-secondary hover:bg-secondary-hover",
              )}
            >
              {LABELS[t]}
            </button>
          ))}
        </div>
      )}
      {(type === "url" || type === "location") &&
        input("url", type === "location" ? "Google Maps link" : "Web address", { type: "url", placeholder: "https://", inputMode: "url" })}
      {type === "whatsapp" && (
        <>
          {input("phone", "WhatsApp number", { type: "tel", placeholder: "0712 345 678", inputMode: "tel" })}
          {input("message", "Pre-filled message (optional)", { maxLength: 200 })}
        </>
      )}
      {type === "email" && (
        <>
          {input("email", "Email address", { type: "email" })}
          {input("subject", "Subject (optional)", { maxLength: 100 })}
        </>
      )}
      {type === "phone" && input("phone", "Phone number", { type: "tel", placeholder: "+254 712 345 678", inputMode: "tel" })}
      {type === "text" && (
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-text`} className="text-xs text-muted-foreground">
            Text
          </Label>
          <Textarea id={`${id}-text`} rows={3} maxLength={500} value={parts.text} onChange={(e) => update({ text: e.target.value })} />
        </div>
      )}
      {type === "wifi" && (
        <>
          {input("ssid", "Network name", { maxLength: 32 })}
          {parts.security !== "nopass" && input("password", "Password", { maxLength: 63 })}
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-security`} className="text-xs text-muted-foreground">
              Security
            </Label>
            <select
              id={`${id}-security`}
              className="h-10 rounded-md bg-secondary px-3 text-sm"
              value={parts.security}
              onChange={(e) => update({ security: e.target.value as Parts["security"] })}
            >
              <option value="WPA">WPA / WPA2</option>
              <option value="WEP">WEP</option>
              <option value="nopass">No password</option>
            </select>
          </div>
        </>
      )}
    </div>
  );
}
