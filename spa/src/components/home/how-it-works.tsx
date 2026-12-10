import { Download, LayoutTemplate, PenLine } from "lucide-react";

const STEPS = [
  { icon: LayoutTemplate, title: "Choose", step: "01", body: "Pick from ready-made templates" },
  { icon: PenLine, title: "Personalize", step: "02", body: "Add your text, photos and colours" },
  { icon: Download, title: "Download", step: "03", body: "Get print-ready PDF or PNG files" },
] as const;

/** "How it works": heading followed by three framed step cards. */
export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-heading" className="scroll-mt-24 mx-auto grid max-w-[1200px] gap-8 px-4 pt-12 pb-10 sm:gap-10 sm:px-8 sm:pt-16 sm:pb-14 lg:gap-12">
      <div className="flex flex-col items-center text-center">
        <h2 id="how-heading" className="max-w-3xl text-3xl leading-[1.1] font-medium tracking-tight sm:text-[40px]">
          Your Perfect Design in <span className="text-[#04ABEF]">Three Easy Steps</span>
        </h2>
      </div>
      <ol className="grid grid-cols-3 gap-2 sm:gap-3 md:gap-5">
        {STEPS.map((s) => (
          <li key={s.step} className="min-w-0 rounded-[5px] border bg-surface/70 p-1 sm:p-1.5">
            <div className="flex h-full min-w-0 flex-col items-center gap-2 rounded-[5px] border bg-white p-2.5 text-center sm:flex-row sm:items-center sm:gap-5 sm:p-5 sm:text-left">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-[#FB29AE] to-[#EE008E] text-white sm:size-14">
                <s.icon className="size-4 sm:size-6" strokeWidth={1.75} />
              </span>
              <div className="min-w-0">
                <p className="text-[12px] leading-tight tracking-tight sm:text-2xl">{s.title}</p>
                <p className="mt-1 text-[10px] leading-snug text-muted-foreground sm:mt-1.5 sm:text-sm">{s.body}</p>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
