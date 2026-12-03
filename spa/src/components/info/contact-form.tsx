import { Alert, AlertDescription } from "@pryntkit/ui/components/alert";
import { Button } from "@pryntkit/ui/components/button";
import { Textarea } from "@pryntkit/ui/components/input";
import { Label } from "@pryntkit/ui/components/primitives";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { FormField } from "@/components/form-field";
import { ApiError, apiFetch } from "@/lib/api";

const TOPICS = [
  { value: "general", label: "General question" },
  { value: "templates", label: "Templates & designs" },
  // { value: "printing", label: "Printing & quotations" }, // PHASE 2 (printing)
  { value: "payments", label: "Payments & refunds" },
  { value: "partnerships", label: "Partnerships" },
  { value: "other", label: "Something else" },
] as const;

const schema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(100),
  email: z.string().email("Enter a valid email address"),
  phone: z
    .string()
    .trim()
    .regex(/^(\+?[0-9 ]{9,20})?$/, "Enter a valid phone number"),
  topic: z.enum(TOPICS.map((t) => t.value) as [string, ...string[]]),
  message: z.string().trim().min(10, "Please write at least 10 characters").max(4000),
  website: z.string().max(0),
});
type Values = z.infer<typeof schema>;

export function ContactForm({
  initialTopic,
  initialMessage,
  defaults,
}: {
  initialTopic: string;
  initialMessage?: string;
  defaults?: { name: string; email: string };
}) {
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: defaults?.name ?? "", email: defaults?.email ?? "", phone: "", topic: initialTopic, message: initialMessage ?? "", website: "" },
  });

  async function onSubmit(values: Values) {
    setServerError(null);
    try {
      await apiFetch("/contact", { method: "POST", body: JSON.stringify(values) });
      setSent(true);
    } catch (e) {
      setServerError(
        e instanceof ApiError && e.status === 429
          ? "You've sent several messages recently. Please try again later."
          : "We couldn't send your message. Please try again.",
      );
    }
  }

  if (sent) {
    return (
      <Alert variant="success">
        <AlertDescription>Thank you — your message has been received. We&apos;ll reply by email.</AlertDescription>
      </Alert>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-5" noValidate>
      {serverError && (
        <Alert variant="destructive">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField label="Name" autoComplete="name" error={errors.name} {...register("name")} />
        <FormField label="Email" type="email" autoComplete="email" error={errors.email} {...register("email")} />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField label="Phone (optional)" type="tel" autoComplete="tel" error={errors.phone} {...register("phone")} />
        <div className="grid gap-2">
          <Label htmlFor="contact-topic">Topic</Label>
          <select id="contact-topic" className="h-10 rounded-md bg-secondary px-3 text-sm" {...register("topic")}>
            {TOPICS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="contact-message">Message</Label>
        <Textarea id="contact-message" rows={6} aria-invalid={!!errors.message} {...register("message")} />
        {errors.message && <p className="text-sm text-destructive">{errors.message.message}</p>}
      </div>
      {/* Honeypot: hidden from people, tempting for bots. */}
      <input type="text" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" {...register("website")} />
      <Button type="submit" size="lg" loading={isSubmitting} className="justify-self-center">
        Send Message
      </Button>
    </form>
  );
}
