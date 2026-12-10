import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Alert, AlertDescription } from "@pryntkit/ui/components/alert";
import { Button } from "@pryntkit/ui/components/button";
import { TemplateGrid } from "@/components/catalog/template-card";
import { Hero } from "@/components/home/hero";
import { HowItWorks } from "@/components/home/how-it-works";
import { CategoryTiles } from "@/components/home/category-tiles";
import { BlogGrid } from "@/components/blog/blog-card";
import { getPosts, type BlogPost } from "@/lib/blog";
import { getSetting, type HeroSetting } from "@/lib/settings";
import { PromoPanel } from "@/components/marketing/banners";
import { getBanners, type Banner } from "@/lib/banners";
import { getCategories, listTemplates, type CategorySummary, type TemplateCard } from "@/lib/catalog";

const FEATURED_COUNT = 8;

export function Home() {
  const [params] = useSearchParams();
  const [featured, setFeatured] = useState<TemplateCard[]>([]);
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [promos, setPromos] = useState<Banner[]>([]);
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [hero, setHero] = useState<HeroSetting>({ left: null, center: null, right: null, categories: [] });

  useEffect(() => {
    listTemplates(new URLSearchParams({ sort: "featured", pageSize: String(FEATURED_COUNT) })).then((l) => setFeatured(l.data.slice(0, FEATURED_COUNT)));
    getCategories().then(setCategories);
    getBanners("HOME_PROMO").then(setPromos);
    getPosts().then(setPosts);
    getSetting("home.hero").then(setHero);
  }, []);

  const showcase = categories.filter((c) => c.templateCount > 0).slice(0, 6);

  return (
    <>
      {params.get("account") === "deleted" && (
        <div className="fixed inset-x-0 top-16 z-50 mx-auto max-w-md px-4">
          <Alert variant="success" className="bg-background"><AlertDescription>Your account has been deleted.</AlertDescription></Alert>
        </div>
      )}

      <Hero images={hero} />
      <HowItWorks />

      {promos.map((banner) => <PromoPanel key={banner.id} banner={banner} />)}

      {featured.length > 0 && (
        <section className="mx-auto grid max-w-[1440px] gap-8 px-4 pt-6 pb-10 sm:gap-10 sm:px-8 sm:pt-8 sm:pb-14">
          <SectionHeading title="Popular templates" body="Professionally designed and ready to personalize." />
          <TemplateGrid templates={featured} />
          <div className="flex justify-center"><Button asChild size="lg" variant="secondary"><Link to="/templates">View All Templates</Link></Button></div>
        </section>
      )}

      {showcase.length > 0 && (
        <section>
          <div className="mx-auto grid max-w-[1440px] gap-8 px-4 py-10 sm:gap-10 sm:px-8 sm:py-12">
            <SectionHeading title="A template for every occasion" />
            <CategoryTiles categories={showcase} />
          </div>
        </section>
      )}

      {posts.length > 0 && (
        <section aria-labelledby="blog-heading" className="mx-auto grid max-w-[1200px] gap-8 px-4 py-10 sm:gap-10 sm:px-8 sm:py-14">
          <h2 id="blog-heading" className="mx-auto max-w-3xl text-center text-3xl leading-[1.1] font-medium tracking-tight sm:text-[40px]">
            Tips to Make Your Designs <span className="text-[#04ABEF]">Stand Out</span>
          </h2>
          <BlogGrid posts={posts.slice(0, 4)} carousel />
        </section>
      )}

      <section className="px-3 pt-6 pb-10 sm:px-4 sm:pt-8 sm:pb-14">
        <div className="relative isolate mx-auto flex max-w-[1440px] flex-col items-center gap-3 overflow-hidden rounded-[5px] bg-[linear-gradient(90deg,#EE008E_0%,#FB29AE_50%,#EE008E_100%)] px-5 py-7 text-center text-white sm:gap-6 sm:px-6 sm:py-16">
          <div aria-hidden className="pointer-events-none absolute inset-0 z-0 bg-pink-banner-pattern opacity-75" />
          <h2 className="relative z-10 text-2xl font-medium tracking-tight sm:text-5xl">Create Your Next Design Today</h2>
          <p className="relative z-10 max-w-xl text-sm leading-relaxed text-white/90 sm:text-[15px]">Pick a template, make it yours and download in minutes.</p>
          <Button asChild size="lg" variant="white" className="relative z-10 text-black"><Link to="/templates">Browse Templates</Link></Button>
        </div>
      </section>

      <section aria-labelledby="home-faq-heading" className="mx-auto grid max-w-4xl gap-6 px-4 py-10 sm:px-8 sm:py-14">
        <SectionHeading title="Frequently asked questions" />
        <div className="divide-y divide-slate-200 border-y border-slate-200">
          {FAQS.map((item, index) => (
            <details key={item.question} className="group py-4 sm:py-5" open={index === 0}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-left text-base font-medium sm:text-lg [&::-webkit-details-marker]:hidden">
                {item.question}<span aria-hidden="true" className="text-xl font-normal text-[#EE008E] transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="max-w-3xl pt-3 pr-8 text-sm leading-relaxed text-slate-600 sm:text-[15px]">{item.answer}</p>
            </details>
          ))}
        </div>
        <p className="text-center text-sm text-slate-600">Need more help? <Link to="/faqs" className="font-medium text-primary underline-offset-4 hover:underline">Visit all FAQs</Link></p>
      </section>
    </>
  );
}

const FAQS = [
  { question: "How do I create a design?", answer: "Choose a template, customize its text and images in the editor, then preview and download your finished design." },
  { question: "Do I need an account to edit or download?", answer: "It depends on the template. Some templates allow guest editing and downloads, while others require an account or purchase. The template page shows its access requirements." },
  { question: "Which file formats can I download?", answer: "Available formats depend on the template. You may see print-ready PDF options, including bleed, as well as PNG for digital sharing." },
  { question: "Can I order printed copies?", answer: "Where print ordering is available, you can request printing from the design flow and follow the order status in your account." },
];

function SectionHeading({ eyebrow, title, body }: { eyebrow?: string; title: string; body?: string }) {
  return (
    <div className="grid justify-items-center gap-3 text-center">
      {eyebrow && <span className="rounded-full bg-secondary px-4 py-1.5 text-xs font-medium text-primary-text">{eyebrow}</span>}
      <h2 className="text-3xl font-medium tracking-tight sm:text-[40px]">{title}</h2>
      {body && <p className="max-w-xl text-sm text-muted-foreground sm:text-[15px]">{body}</p>}
    </div>
  );
}
