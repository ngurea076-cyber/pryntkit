import { Button } from "@pryntkit/ui/components/button";
import { cn } from "@pryntkit/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Loader2, RefreshCw, Sparkles, X } from "lucide-react";
import { useId, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";

/** What the AI should write (mirrors the API's aiTextBody). */
export interface AiContext {
  purpose?: "field" | "builder" | "description";
  templateTitle?: string;
  category?: string;
  fieldLabel: string;
  currentValue?: string;
  maxLength?: number;
  maxLines?: number;
  otherFields?: Record<string, string>;
}

/** Whether AI writing is configured (cached for the session). */
export function useAiEnabled(): boolean {
  const { data } = useQuery({
    queryKey: ["ai-config"],
    queryFn: () => apiFetch<{ enabled: boolean }>("/ai/config"),
    staleTime: 10 * 60_000,
    retry: false,
  });
  return data?.enabled ?? false;
}

/**
 * "✨ Write for me": optional request + language, then three suggestions that fit the field.
 * Clicking a suggestion applies it. Hidden when AI isn't configured.
 */
export function AiWrite({
  context,
  onApply,
  signInHref,
  className,
}: {
  context: AiContext;
  onApply: (text: string) => void;
  /** Signed-out visitors see a sign-in link instead (AI needs an account). */
  signInHref?: string;
  className?: string;
}) {
  const enabled = useAiEnabled();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [language, setLanguage] = useState<"en" | "sw">("en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [remaining, setRemaining] = useState<number | null>(null);

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ suggestions: string[]; remainingToday: number }>("/ai/text", {
        method: "POST",
        body: JSON.stringify({
          ...context,
          purpose: context.purpose ?? "field",
          templateTitle: context.templateTitle ?? "",
          currentValue: context.currentValue?.slice(0, 2000) || undefined,
          instruction: instruction.trim() || undefined,
          language,
        }),
      });
      setSuggestions(res.suggestions);
      setRemaining(res.remainingToday);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => { setOpen(true); if (enabled && !signInHref) void generate(); }}
        className={cn("inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium text-primary-text transition-colors hover:bg-secondary", className)}
      >
        <Sparkles className="size-3.5" aria-hidden /> Generate with AI
      </button>
    );
  }

  return (
    <div className={cn("grid gap-3 rounded-2xl border border-primary/20 bg-secondary/40 p-3", className)} role="group" aria-label={`AI suggestions for ${context.fieldLabel}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-primary-text">
          <Sparkles className="size-3.5" aria-hidden /> Write for me
        </span>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close AI suggestions" className="rounded-full p-1 text-muted-foreground hover:bg-white hover:text-foreground">
          <X className="size-3.5" />
        </button>
      </div>

      {!enabled ? (
        <p className="text-xs text-muted-foreground">AI writing is enabled for this field, but the site&apos;s AI API key is not configured yet.</p>
      ) : signInHref ? (
        <p className="text-xs text-muted-foreground">
          <a href={signInHref} className="font-medium text-primary-text underline underline-offset-4">
            Sign in
          </a>{" "}
          to get AI suggestions for this field. Your other changes are kept.
        </p>
      ) : (
        <>
          <div className="grid gap-2">
            <label htmlFor={`${id}-ask`} className="sr-only">
              What should it say?
            </label>
            <input
              id={`${id}-ask`}
              value={instruction}
              maxLength={300}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (!busy) void generate();
                }
              }}
              placeholder="Optional direction, e.g. warm, formal, youth event"
              className="h-9 rounded-full border bg-white px-3.5 text-xs outline-none focus-visible:border-primary/60 focus-visible:ring-[3px] focus-visible:ring-ring/20"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex rounded-full border bg-white p-0.5 text-[11px]" role="radiogroup" aria-label="Language">
                {(["en", "sw"] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    role="radio"
                    aria-checked={language === l}
                    onClick={() => setLanguage(l)}
                    className={cn("rounded-full px-2.5 py-1 font-medium", language === l ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-primary-text")}
                  >
                    {l === "en" ? "English" : "Kiswahili"}
                  </button>
                ))}
              </div>
              <Button type="button" size="sm" onClick={generate} disabled={busy}>
                {busy ? <Loader2 className="animate-spin" /> : suggestions.length ? <RefreshCw /> : <Sparkles />}
                {suggestions.length ? "Generate again" : "Generate"}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Uses this field&apos;s {context.maxLength ? `${context.maxLength}-character limit` : "text limit"}, current wording, and other filled fields for context.
            </p>
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          {suggestions.length > 0 && (
            <div className="grid gap-1.5">
              <p className="text-xs font-medium text-muted-foreground">Choose one of 3 suggestions</p>
              <ul className="grid gap-1.5" aria-live="polite">
              {suggestions.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => {
                      onApply(s);
                      setOpen(false);
                    }}
                    className="w-full rounded-xl border bg-white px-3 py-2 text-left text-sm whitespace-pre-line transition-colors hover:border-primary/50 hover:text-primary-text"
                  >
                    {s}
                  </button>
                </li>
              ))}
              </ul>
            </div>
          )}
          {remaining !== null && <p className="text-[11px] text-muted-foreground">{remaining} suggestions left today · AI can make mistakes, so check names and dates.</p>}
        </>
      )}
    </div>
  );
}
