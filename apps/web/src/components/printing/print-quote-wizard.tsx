"use client";

import { Button } from "@pryntkit/ui/components/button";
import { cn } from "@pryntkit/ui/lib/utils";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  CreditCard,
  FileImage,
  Flag,
  LayoutTemplate,
  Mail,
  MessageCircle,
  Minus,
  Newspaper,
  Palette,
  Plus,
  Sticker,
  Trash2,
  Upload,
  UtensilsCrossed,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import { DESIGN_CHOICES, type DesignChoice, estimate, ksh, type PrintCatalogData, type PrintItem } from "@/lib/print-catalog";

const ITEM_ICONS: Record<string, typeof Award> = {
  posters: Newspaper,
  flyers: FileImage,
  "business-cards": CreditCard,
  invitations: Mail,
  certificates: Award,
  banners: Flag,
  menus: UtensilsCrossed,
  stickers: Sticker,
};
const DESIGN_ICONS: Record<DesignChoice, typeof Award> = { own: Upload, template: LayoutTemplate, design: Palette };
const STEPS = ["Price list", "Quantity & design", "Your quote"] as const;

/** A selected price-list line: one product in one size. */
interface Line {
  key: string;
  item: PrintItem;
  sizeLabel: string;
  quantity: number;
}
const lineKey = (itemId: string, size: string) => `${itemId}::${size}`;

/**
 * Three-step print quote:
 * 1) price list: pick one product or several (a bundle), each in a size;
 * 2) quantity per product and whether the customer has a design (with a link to our templates);
 * 3) the quote: send it to us, or ask for a custom quote on WhatsApp.
 */
export function PrintQuoteWizard({
  catalog,
  defaults,
  whatsapp,
}: {
  /** Price list from Admin → Printing. */
  catalog: PrintCatalogData;
  defaults?: { name: string; email: string };
  whatsapp: string | null;
}) {
  const items = catalog.items.filter((i) => i.active && i.sizes.length > 0);
  const [step, setStep] = useState(0);
  const [lines, setLines] = useState<Line[]>([]);
  const [design, setDesign] = useState<DesignChoice | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);

  // Each new step starts at the top of the wizard.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    top.current?.scrollIntoView({ block: "start" });
  }, [step]);

  const toggle = (item: PrintItem, sizeLabel: string) => {
    const key = lineKey(item.id, sizeLabel);
    setLines((cur) => (cur.some((l) => l.key === key) ? cur.filter((l) => l.key !== key) : [...cur, { key, item, sizeLabel, quantity: item.quantities[0]! }]));
  };
  const setQuantity = (key: string, quantity: number) =>
    setLines((cur) => cur.map((l) => (l.key === key ? { ...l, quantity: Math.max(0, Math.min(100000, Math.floor(quantity) || 0)) } : l)));
  const remove = (key: string) => setLines((cur) => cur.filter((l) => l.key !== key));

  const priced = useMemo(
    () =>
      lines.map((l) => {
        const size = l.item.sizes.find((s) => s.label === l.sizeLabel)!;
        // Design fee is added once for the whole order (below), so price each line as "own design".
        return { ...l, ...estimate(size, l.quantity, catalog.discounts), error: l.quantity < l.item.minQuantity ? `Minimum ${l.item.minQuantity}` : null };
      }),
    [lines, catalog.discounts],
  );
  const designFee = design === "design" ? catalog.designFee : 0;
  const total = priced.reduce((sum, l) => sum + l.printing, 0) + designFee;
  const step2Ready = lines.length > 0 && priced.every((l) => !l.error && l.quantity > 0) && !!design;
  const templateLink = lines.length === 1 && lines[0]!.item.templateCategory ? `/templates?category=${lines[0]!.item.templateCategory}` : "/templates";

  return (
    <div ref={top} className="grid scroll-mt-28 gap-8">
      <Stepper step={step} onJump={(i) => i < step && setStep(i)} />

      <div className="rounded-[1.75rem] border bg-surface/70 p-2">
        <div className="rounded-[1.4rem] border bg-white p-5 sm:p-8">
          {/* STEP 1: price list */}
          {step === 0 && (
            <section aria-labelledby="step-1" className="grid gap-6">
              <StepHeading id="step-1" title="Price list" body="Tick one product, or several to bundle them into one order. Prices are per item." />
              <ul className="grid gap-4 md:grid-cols-2">
                {items.map((item) => {
                  const Icon = ITEM_ICONS[item.icon] ?? BookOpen;
                  return (
                    <li key={item.id} className="rounded-2xl border p-4 sm:p-5">
                      <div className="flex items-center gap-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-linear-to-b from-primary to-accent text-white">
                          <Icon className="size-[18px]" strokeWidth={1.75} />
                        </span>
                        <div className="min-w-0">
                          <h3 className="font-medium">{item.name}</h3>
                          <p className="truncate text-xs text-muted-foreground">{item.description}</p>
                        </div>
                      </div>
                      <ul className="mt-4 grid gap-1.5">
                        {item.sizes.map((s) => {
                          const selected = lines.some((l) => l.key === lineKey(item.id, s.label));
                          return (
                            <li key={s.label}>
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={selected}
                                onClick={() => toggle(item, s.label)}
                                className={cn(
                                  "flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors",
                                  selected ? "border-primary bg-secondary/70" : "border-transparent bg-surface/70 hover:border-primary/40",
                                )}
                              >
                                <span
                                  className={cn(
                                    "flex size-5 shrink-0 items-center justify-center rounded-md border",
                                    selected ? "border-primary bg-primary text-primary-foreground" : "bg-white",
                                  )}
                                >
                                  {selected && <Check className="size-3.5" />}
                                </span>
                                <span className="flex-1">{s.label}</span>
                                <span className="font-medium tabular-nums">{ksh(s.unitPrice)}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                      <p className="mt-3 text-xs text-muted-foreground">Minimum order: {item.minQuantity.toLocaleString("en-KE")}</p>
                    </li>
                  );
                })}
              </ul>

              {/* Sticky selection bar */}
              <div className="sticky bottom-4 z-10 flex flex-col items-stretch gap-3 rounded-2xl border bg-white/95 p-3 shadow-float backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:pl-5">
                <p className="text-sm">
                  {lines.length === 0 ? (
                    <span className="text-muted-foreground">Select at least one product</span>
                  ) : (
                    <>
                      <span className="font-medium">{lines.length}</span> {lines.length === 1 ? "product" : "products"} selected
                      {lines.length > 1 && <span className="ml-2 rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success">Bundle</span>}
                    </>
                  )}
                </p>
                <Button size="lg" disabled={lines.length === 0} onClick={() => setStep(1)}>
                  Continue <ArrowRight />
                </Button>
              </div>
            </section>
          )}

          {/* STEP 2: quantities + design */}
          {step === 1 && (
            <section aria-labelledby="step-2" className="grid gap-8">
              <StepHeading id="step-2" title="Quantity & design" body="Set how many you need of each product, then tell us about your design." />

              <ul className="grid gap-3">
                {priced.map((l) => (
                  <li key={l.key} className="grid gap-3 rounded-2xl border p-4 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-5">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {l.item.name} <span className="font-normal text-muted-foreground">· {l.sizeLabel}</span>
                      </p>
                      <p className="mt-0.5 flex flex-wrap gap-1.5">
                        {l.item.quantities.map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => setQuantity(l.key, q)}
                            className={cn(
                              "rounded-full px-2.5 py-0.5 text-xs transition-colors",
                              l.quantity === q ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground hover:bg-secondary-hover",
                            )}
                          >
                            {q.toLocaleString("en-KE")}
                          </button>
                        ))}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Stepper2 value={l.quantity} onChange={(v) => setQuantity(l.key, v)} step={l.item.minQuantity >= 50 ? 50 : 1} label={`${l.item.name} ${l.sizeLabel} quantity`} />
                      <button type="button" onClick={() => remove(l.key)} aria-label={`Remove ${l.item.name} ${l.sizeLabel}`} className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-destructive">
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    <div className="text-sm sm:w-28 sm:text-right">
                      {l.error ? <span className="text-destructive">{l.error}</span> : <span className="font-medium tabular-nums">{ksh(l.printing)}</span>}
                    </div>
                  </li>
                ))}
              </ul>
              {lines.length === 0 && (
                <p className="rounded-2xl bg-surface p-6 text-center text-sm text-muted-foreground">
                  No products selected.{" "}
                  <button type="button" className="font-medium text-primary hover:underline" onClick={() => setStep(0)}>
                    Back to the price list
                  </button>
                </p>
              )}

              <fieldset className="grid gap-3">
                <legend className="mb-3 text-sm font-medium">Do you have a design?</legend>
                <div className="grid gap-3 md:grid-cols-3" role="radiogroup">
                  {DESIGN_CHOICES.map((d) => {
                    const Icon = DESIGN_ICONS[d.id];
                    const active = design === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setDesign(d.id)}
                        className={cn(
                          "relative grid content-start gap-2 rounded-2xl border p-4 text-left transition-colors hover:border-primary/50",
                          active ? "border-primary bg-secondary/60" : "bg-white",
                        )}
                      >
                        <span className="flex items-center gap-2 pr-6 font-medium">
                          <Icon className="size-4 text-primary" aria-hidden />
                          {d.title}
                        </span>
                        <span className="text-xs leading-relaxed text-muted-foreground">{d.description}</span>
                        {active && <Check className="absolute top-4 right-4 size-4 text-primary" aria-hidden />}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <div className="bg-brand-gradient relative isolate flex flex-col items-start gap-4 overflow-hidden rounded-2xl p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
                <div aria-hidden className="bg-grid-pattern absolute inset-0 -z-10" />
                <div className="grid gap-1">
                  <p className="font-medium">No design yet? Start from a template.</p>
                  <p className="text-sm text-white/85">Personalize a ready-made design in minutes, then come back to print it.</p>
                </div>
                <Button asChild variant="white" className="shrink-0">
                  <Link href={templateLink as never} target="_blank">
                    Explore our design templates <ArrowRight />
                  </Link>
                </Button>
              </div>

              <Nav onBack={() => setStep(0)} onNext={() => setStep(2)} nextDisabled={!step2Ready} nextLabel="Get my quote" />
            </section>
          )}

          {/* STEP 3: quote */}
          {step === 2 && design && (
            <QuoteStep lines={priced} design={design} designFee={designFee} total={total} defaults={defaults} whatsapp={whatsapp} onBack={() => setStep(1)} />
          )}
        </div>
      </div>
    </div>
  );
}

function QuoteStep({
  lines,
  design,
  designFee,
  total,
  defaults,
  whatsapp,
  onBack,
}: {
  lines: (Line & { unit: number; discount: number; printing: number })[];
  design: DesignChoice;
  designFee: number;
  total: number;
  defaults?: { name: string; email: string };
  whatsapp: string | null;
  onBack: () => void;
}) {
  const [name, setName] = useState(defaults?.name ?? "");
  const [email, setEmail] = useState(defaults?.email ?? "");
  const [phone, setPhone] = useState("");
  const [fulfilment, setFulfilment] = useState<"delivery" | "pickup">("delivery");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const designTitle = DESIGN_CHOICES.find((d) => d.id === design)!.title;

  const summary = [
    ...lines.map((l) => `• ${l.item.name} (${l.sizeLabel}) × ${l.quantity.toLocaleString("en-KE")} = ${ksh(l.printing)}`),
    `Design: ${designTitle}${designFee ? ` (+${ksh(designFee)})` : ""}`,
    `Estimated total: ${ksh(total)}`,
  ];
  const whatsappHref = whatsapp
    ? `https://wa.me/${whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(["Hello PryntKit, I'd like a custom printing quote:", ...summary, notes.trim() ? `Notes: ${notes.trim()}` : ""].filter(Boolean).join("\n"))}`
    : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) return setError("Please enter your name.");
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Please enter a valid email address.");
    if (phone && !/^\+?[0-9 ]{9,20}$/.test(phone.trim())) return setError("Please enter a valid phone number.");
    setStatus("sending");
    const message = [
      "PRINT QUOTE REQUEST",
      ...summary,
      `Fulfilment: ${fulfilment === "delivery" ? "Delivery" : "Pickup in Nairobi"}`,
      notes.trim() ? `Notes: ${notes.trim()}` : "",
    ]
      .filter(Boolean)
      .join("\n")
      .slice(0, 4000);
    try {
      await apiFetch("/contact", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), email: email.trim(), phone: phone.trim(), topic: "printing", message, website: "" }),
      });
      setStatus("sent");
    } catch (err) {
      setStatus("idle");
      setError(err instanceof ApiError && err.status === 429 ? "You've sent several requests recently. Please try again later." : "We couldn't send your request. Please try again.");
    }
  }

  if (status === "sent") {
    return (
      <section className="grid justify-items-center gap-4 py-8 text-center" aria-live="polite">
        <span className="flex size-14 items-center justify-center rounded-full bg-success-soft text-success">
          <Check className="size-7" />
        </span>
        <h2 className="text-2xl font-medium tracking-tight">Quote request sent</h2>
        <p className="max-w-md text-sm text-muted-foreground">
          Thanks, {name.split(" ")[0]}. We&apos;ll confirm your final price and turnaround by email{phone ? " or phone" : ""}, usually within one working day.
        </p>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <Button asChild>
            <Link href="/templates">Browse templates</Link>
          </Button>
          <Button variant="secondary" onClick={() => window.location.reload()}>
            Start another quote
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="step-3" className="grid gap-8">
      <StepHeading id="step-3" title="Your quote" body="Review your estimate, then send it to us or chat with us on WhatsApp for a custom quote." />

      <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <div className="grid content-start gap-4 rounded-2xl border bg-surface/60 p-5 sm:p-6">
          <ul className="grid gap-3 text-sm">
            {lines.map((l) => (
              <li key={l.key} className="flex justify-between gap-4">
                <span>
                  <span className="font-medium">{l.item.name}</span> <span className="text-muted-foreground">· {l.sizeLabel}</span>
                  <span className="block text-xs text-muted-foreground">
                    {l.quantity.toLocaleString("en-KE")} × {ksh(l.unit)}
                    {l.discount > 0 && <span className="text-success"> · {l.discount}% bulk discount</span>}
                  </span>
                </span>
                <span className="shrink-0 font-medium tabular-nums">{ksh(l.printing)}</span>
              </li>
            ))}
            <li className="flex justify-between gap-4 border-t pt-3">
              <span>
                Design: <span className="font-medium">{designTitle}</span>
              </span>
              <span className="shrink-0 tabular-nums">{designFee ? ksh(designFee) : "—"}</span>
            </li>
          </ul>
          <div className="flex items-end justify-between gap-4 border-t pt-4">
            <span className="text-sm font-medium">Estimated total</span>
            <span className="text-3xl font-medium tracking-tight text-primary tabular-nums">{ksh(total)}</span>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Estimate only, excluding delivery. Paper, finishing and artwork checks can change the final price, which we confirm before you pay.
          </p>
          {whatsappHref && (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#25d366] px-6 text-sm font-medium text-white shadow-[0_8px_20px_-8px_rgb(37_211_102/0.7)] transition-colors hover:bg-[#1ebe5b]"
            >
              <MessageCircle className="size-5" /> Request custom quote on WhatsApp
            </a>
          )}
        </div>

        <form onSubmit={submit} className="grid content-start gap-4" noValidate>
          <p className="text-sm font-medium">Get this quote confirmed</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" value={name} onChange={setName} autoComplete="name" required />
            <Field label="Phone (optional)" value={phone} onChange={setPhone} autoComplete="tel" type="tel" placeholder="0712 345 678" />
          </div>
          <Field label="Email" value={email} onChange={setEmail} autoComplete="email" type="email" required />
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">Delivery or pickup?</legend>
            <div className="flex flex-wrap gap-2">
              <Chip active={fulfilment === "delivery"} onClick={() => setFulfilment("delivery")}>
                Deliver to me
              </Chip>
              <Chip active={fulfilment === "pickup"} onClick={() => setFulfilment("pickup")}>
                Pick up in Nairobi
              </Chip>
            </div>
          </fieldset>
          <label className="grid gap-2 text-sm font-medium">
            Notes (optional)
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value.slice(0, 1500))}
              rows={3}
              placeholder="Paper type, finish, deadline or anything else we should know"
              className="rounded-2xl border bg-white px-4 py-3 font-normal outline-none focus-visible:border-primary/60 focus-visible:ring-[3px] focus-visible:ring-ring/20"
            />
          </label>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-between">
            <Button type="button" variant="ghost" onClick={onBack}>
              <ArrowLeft /> Back
            </Button>
            <Button type="submit" size="lg" loading={status === "sending"}>
              Get quote
            </Button>
          </div>
        </form>
      </div>
    </section>
  );
}

/** − [n] + quantity control. */
function Stepper2({ value, onChange, step, label }: { value: number; onChange: (v: number) => void; step: number; label: string }) {
  return (
    <div className="flex h-10 items-center rounded-full border bg-white">
      <button type="button" aria-label="Decrease" onClick={() => onChange(Math.max(0, value - step))} className="flex size-10 items-center justify-center rounded-full text-muted-foreground hover:text-primary">
        <Minus className="size-4" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        value={value || ""}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-16 [appearance:textfield] bg-transparent text-center text-sm font-medium outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button type="button" aria-label="Increase" onClick={() => onChange(value + step)} className="flex size-10 items-center justify-center rounded-full text-muted-foreground hover:text-primary">
        <Plus className="size-4" />
      </button>
    </div>
  );
}

function Stepper({ step, onJump }: { step: number; onJump: (i: number) => void }) {
  return (
    <ol className="mx-auto flex w-full max-w-2xl items-center" aria-label="Progress">
      {STEPS.map((label, i) => {
        const done = i < step;
        const current = i === step;
        return (
          <li key={label} className={cn("flex items-center", i < STEPS.length - 1 && "flex-1")}>
            <button type="button" onClick={() => onJump(i)} disabled={!done} aria-current={current ? "step" : undefined} className="flex items-center gap-2.5 disabled:cursor-default">
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-medium transition-colors",
                  (done || current) && "bg-primary text-primary-foreground",
                  current && "shadow-[0_6px_16px_-6px_rgb(11_79_217/0.7)]",
                  !done && !current && "border bg-white text-muted-foreground",
                )}
              >
                {done ? <Check className="size-4" /> : i + 1}
              </span>
              <span className={cn("hidden text-sm sm:inline", current ? "font-medium text-foreground" : "text-muted-foreground")}>{label}</span>
            </button>
            {i < STEPS.length - 1 && <span className={cn("mx-3 h-px flex-1", i < step ? "bg-primary" : "bg-border")} />}
          </li>
        );
      })}
    </ol>
  );
}

function StepHeading({ id, title, body }: { id: string; title: string; body: string }) {
  return (
    <div className="grid gap-1.5">
      <h2 id={id} className="text-2xl font-medium tracking-tight sm:text-[28px]">
        {title}
      </h2>
      <p className="text-sm text-muted-foreground">{body}</p>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors",
        active ? "border-primary bg-primary text-primary-foreground" : "bg-white hover:border-primary/50 hover:text-primary",
      )}
    >
      {children}
    </button>
  );
}

function Nav({ onBack, onNext, nextDisabled, nextLabel }: { onBack: () => void; onNext: () => void; nextDisabled: boolean; nextLabel: string }) {
  return (
    <div className="flex flex-col-reverse gap-3 border-t pt-6 sm:flex-row sm:justify-between">
      <Button type="button" variant="ghost" onClick={onBack}>
        <ArrowLeft /> Back
      </Button>
      <Button type="button" size="lg" onClick={onNext} disabled={nextDisabled}>
        {nextLabel} <ArrowRight />
      </Button>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  autoComplete,
  placeholder,
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <label className="grid gap-2 text-sm font-medium">
      {label}
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        required={required}
        className="h-11 rounded-full border bg-white px-4 font-normal outline-none focus-visible:border-primary/60 focus-visible:ring-[3px] focus-visible:ring-ring/20"
      />
    </label>
  );
}
