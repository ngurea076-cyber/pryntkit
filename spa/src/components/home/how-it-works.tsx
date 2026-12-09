import { Button } from "@pryntkit/ui/components/button";
import { Download, LayoutTemplate, PenLine } from "lucide-react";
import { Link } from "react-router-dom";

const STEPS = [
  { icon: LayoutTemplate, title: "Choose", step: "01", body: "Pick from ready-made templates" },
  { icon: PenLine, title: "Personalize", step: "02", body: "Add your text, photos and colours" },
  { icon: Download, title: "Download", step: "03", body: "Get print-ready PDF or PNG files" },
] as const;

/** "How it works": heading + call to action, then three framed step cards. */
export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-heading" className="scroll-mt-24 mx-auto grid max-w-[1200px] gap-8 px-4 pt-12 pb-10 sm:gap-10 sm:px-8 sm:pt-16 sm:pb-14 lg:gap-12">
      <div className="flex flex-col items-center gap-6 text-center lg:flex-row lg:items-end lg:justify-between lg:text-left">
        <h2 id="how-heading" className="max-w-3xl text-[32px] leading-[1.1] font-medium tracking-tight sm:text-5xl lg:text-[64px]">
          Your Perfect Design in Three Easy <span className="text-primary-text">Steps</span>
        </h2>
        <Button asChild size="lg" className="h-11 min-w-0 px-6 text-sm sm:h-12 sm:px-7 sm:text-[15px] lg:mb-2">
          <Link to="/templates">View Templates</Link>
        </Button>
      </div>

      <ol className="grid gap-3 md:grid-cols-3 md:gap-5">
        {STEPS.map((s) => (
          <li key={s.step} className="rounded-[5px] border bg-surface/70 p-1.5">
            <div className="flex h-full items-center gap-4 rounded-[5px] border bg-white p-4 sm:gap-5 sm:p-5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-linear-to-b from-primary to-accent text-primary-foreground shadow-[0_8px_18px_-8px_rgb(4_171_239/0.9)] sm:size-14">
                <s.icon className="size-5 sm:size-6" strokeWidth={1.75} />
              </span>
              <div className="min-w-0">
                <p className="text-xl leading-none tracking-tight sm:text-2xl">
                  {s.title}
                  <span className="ml-1 align-top text-xs text-primary-text sm:text-sm">{s.step}</span>
                </p>
                <p className="mt-1.5 text-[13px] text-muted-foreground sm:text-sm">{s.body}</p>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
