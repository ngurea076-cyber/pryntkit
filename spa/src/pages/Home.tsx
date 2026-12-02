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
  const [hero, setHero] = useState<HeroSetting>({ left: null, center: null, right: null });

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
          <Alert variant="success" className="bg-background">
            <AlertDescription>Your account has been deleted.</AlertDescription>
          </Alert>
        </div>
      )}

      <Hero images={hero} />

      <HowItWorks />

      {promos.map((b) => (
        <PromoPanel key={b.id} banner={b} />
      ))}

      {featured.length > 0 && (
        <section className="mx-auto grid max-w-[1440px] gap-8 px-4 pt-6 pb-10 sm:gap-10 sm:px-8 sm:pt-8 sm:pb-14">
          <SectionHeading eyebrow="Featured" title="Popular templates" body="Professionally designed and ready to personalize. Many are free." />
          <TemplateGrid templates={featured} />
          <div className="flex justify-center">
            <Button asChild size="lg" variant="secondary">
              <Link to="/templates">View All Templates</Link>
            </Button>
          </div>
        </section>
      )}

      {showcase.length > 0 && (
        <section>
          <div className="mx-auto grid max-w-[1440px] gap-8 px-4 py-10 sm:gap-10 sm:px-8 sm:py-12">
            <SectionHeading eyebrow="Categories" title="A template for every occasion" />
            <CategoryTiles categories={showcase} />
          </div>
        </section>
      )}

      {posts.length > 0 && (
      <section aria-labelledby="blog-heading" className="mx-auto grid max-w-[1200px] gap-8 px-4 py-10 sm:gap-10 sm:px-8 sm:py-14">
        <h2 id="blog-heading" className="mx-auto max-w-3xl text-center text-[32px] leading-[1.1] font-medium tracking-tight sm:text-5xl lg:text-[64px]">
          Tips to Make Your Designs <span className="text-primary">Stand Out</span>
        </h2>
        <BlogGrid posts={posts.slice(0, 4)} carousel />
        <div className="flex justify-center">
          <Button asChild size="lg" variant="secondary">
            <Link to="/blog">Visit the Blog</Link>
          </Button>
        </div>
      </section>
      )}

      <section className="px-3 pt-6 pb-10 sm:px-4 sm:pt-8 sm:pb-14">
        <div className="bg-brand-gradient relative isolate mx-auto flex max-w-[1440px] flex-col items-center gap-6 overflow-hidden rounded-[2rem] px-6 py-14 text-center text-white sm:rounded-[2.5rem] sm:py-16">
          <div aria-hidden className="bg-grid-pattern absolute inset-0 -z-10" />
          <h2 className="text-4xl font-medium tracking-tight sm:text-5xl">Create Your Next Design Today</h2>
          <p className="max-w-xl text-[15px] leading-relaxed text-white/90">
            Pick a template, make it yours and download in minutes.{/* PHASE 2 (printing): " Printing available in Nairobi." */}
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg" variant="white">
              <Link to="/templates">Browse Templates</Link>
            </Button>
            {/* PHASE 2 (printing): "Printing Options" button
            <Button asChild size="lg" variant="outline" className="border-white/60 text-white hover:border-white hover:bg-white/10">
              <Link to="/printing">Printing Options</Link>
            </Button> */}
          </div>
        </div>
      </section>
    </>
  );
}

function SectionHeading({ eyebrow, title, body }: { eyebrow: string; title: string; body?: string }) {
  return (
    <div className="grid justify-items-center gap-3 text-center">
      <span className="rounded-full bg-secondary px-4 py-1.5 text-xs font-medium text-primary">{eyebrow}</span>
      <h2 className="text-3xl font-medium tracking-tight sm:text-[40px]">{title}</h2>
      {body && <p className="max-w-xl text-sm text-muted-foreground sm:text-[15px]">{body}</p>}
    </div>
  );
}
