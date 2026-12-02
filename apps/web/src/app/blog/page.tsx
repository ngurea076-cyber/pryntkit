import { Button } from "@pryntkit/ui/components/button";
import { cn } from "@pryntkit/ui/lib/utils";
import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BlogCard } from "@/components/blog/blog-card";
import { ImageHolder } from "@/components/home/hero";
import { blogCategories, categorySlug, formatPostDate, getPosts, type BlogPost } from "@/lib/blog";

export const metadata: Metadata = {
  title: "Blog: Design & Printing Tips",
  description: "Practical design and printing tips for posters, business cards, invitations and more, from the PryntKit team in Nairobi.",
  alternates: { canonical: "/blog" },
};

export default async function BlogIndexPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const requested = (await searchParams).category;
  const all = await getPosts();
  const categories = blogCategories(all);
  const active = categories.find((c) => c.slug === requested) ?? null;
  const posts = active ? all.filter((p) => categorySlug(p.category) === active.slug) : all;
  // The newest article is featured on the main list only; a category view shows a plain grid.
  const featured: BlogPost | undefined = active ? undefined : posts[0];
  const rest = active ? posts : posts.slice(1);

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-8 sm:py-16">
      <header className="grid gap-4 border-b pb-10">
        <span className="w-fit rounded-full bg-secondary px-4 py-1.5 text-xs font-medium text-primary">Blog</span>
        <h1 className="max-w-3xl text-[36px] leading-[1.1] font-medium tracking-tight sm:text-5xl">
          {active ? (
            <>
              <span className="text-primary">{active.name}</span> articles
            </>
          ) : (
            <>
              Tips to Make Your Designs <span className="text-primary">Stand Out</span>
            </>
          )}
        </h1>
        <p className="max-w-xl text-[15px] text-muted-foreground">Simple, practical advice for posters, business cards, invitations and print-ready files.</p>
      </header>

      {/* Mobile / tablet: categories as a scrollable chip row. */}
      <nav aria-label="Blog categories" className="-mx-4 mt-6 overflow-x-auto px-4 [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden">
        <ul className="flex w-max gap-2">
          <li>
            <CategoryChip href="/blog" active={!active} label="All" count={all.length} />
          </li>
          {categories.map((c) => (
            <li key={c.slug}>
              <CategoryChip href={`/blog?category=${c.slug}`} active={active?.slug === c.slug} label={c.name} count={c.count} />
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-8 grid gap-12 lg:mt-12 lg:grid-cols-[1fr_300px]">
        <main className="grid content-start gap-8">
          {featured && <FeaturedPost post={featured} />}
          {rest.length > 0 ? (
            <ul className="grid gap-6 sm:grid-cols-2">
              {rest.map((p) => (
                <li key={p.slug}>
                  <BlogCard post={p} />
                </li>
              ))}
            </ul>
          ) : (
            !featured && <p className="rounded-2xl bg-surface p-8 text-center text-muted-foreground">No articles in this category yet.</p>
          )}
        </main>

        {/* Desktop sidebar. */}
        <aside className="hidden content-start gap-6 lg:sticky lg:top-28 lg:grid lg:self-start">
          <SidebarBox title="Categories">
            <ul className="grid gap-1">
              <li>
                <SidebarCategory href="/blog" active={!active} label="All articles" count={all.length} />
              </li>
              {categories.map((c) => (
                <li key={c.slug}>
                  <SidebarCategory href={`/blog?category=${c.slug}`} active={active?.slug === c.slug} label={c.name} count={c.count} />
                </li>
              ))}
            </ul>
          </SidebarBox>

          <SidebarBox title="Recent posts">
            <ul className="grid gap-4">
              {all.slice(0, 4).map((p) => (
                <li key={p.slug}>
                  <Link href={`/blog/${p.slug}`} className="group grid gap-1">
                    <span className="text-sm leading-snug font-medium group-hover:text-primary">{p.title}</span>
                    <time dateTime={p.date} className="text-xs text-muted-foreground">
                      {formatPostDate(p.date)}
                    </time>
                  </Link>
                </li>
              ))}
            </ul>
          </SidebarBox>

          <div className="bg-brand-gradient relative isolate overflow-hidden rounded-[1.75rem] p-6 text-white">
            <div aria-hidden className="bg-grid-pattern absolute inset-0 -z-10" />
            <p className="text-lg font-medium">Make yours in minutes</p>
            <p className="mt-2 text-sm text-white/85">Pick a template, fill in your details and download or print.</p>
            <Button asChild variant="white" className="mt-5 w-full">
              <Link href="/templates">View Templates</Link>
            </Button>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Latest article, shown large: image beside the text on wide screens. */
function FeaturedPost({ post }: { post: BlogPost }) {
  return (
    <article className="rounded-[1.75rem] border bg-surface/70 p-2">
      <Link href={`/blog/${post.slug}`} className="group grid gap-6 rounded-[1.4rem] border bg-white p-4 transition-shadow hover:shadow-card sm:p-5 md:grid-cols-2 md:items-center">
        <ImageHolder src={post.image} alt={post.title} className="bg-brand-gradient-soft aspect-[4/3]" />
        <div className="grid gap-3 md:pr-4">
          <div className="flex items-center gap-3 text-xs">
            <span className="rounded-full bg-secondary px-3 py-1 font-medium text-primary">{post.category}</span>
            <time dateTime={post.date} className="text-muted-foreground">
              {formatPostDate(post.date)}
            </time>
          </div>
          <h2 className="text-2xl leading-snug font-medium tracking-tight sm:text-[28px]">{post.title}</h2>
          <p className="text-[15px] leading-relaxed text-muted-foreground">{post.excerpt}</p>
          <span className="mt-2 inline-flex items-center gap-1.5 text-[15px] font-medium text-primary">
            Read More <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </Link>
    </article>
  );
}

function SidebarBox({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[1.75rem] border bg-surface/70 p-2">
      <div className="rounded-[1.4rem] border bg-white p-5">
        <h2 className="mb-4 text-xs font-medium tracking-[0.2em] text-muted-foreground uppercase">{title}</h2>
        {children}
      </div>
    </section>
  );
}

function SidebarCategory({ href, active, label, count }: { href: string; active: boolean; label: string; count: number }) {
  return (
    <Link
      href={href as never}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center justify-between rounded-xl px-3 py-2.5 text-sm transition-colors",
        active ? "bg-primary font-medium text-primary-foreground" : "hover:bg-secondary hover:text-primary",
      )}
    >
      {label}
      <span className={cn("rounded-full px-2 py-0.5 text-xs", active ? "bg-white/20" : "bg-secondary text-muted-foreground")}>{count}</span>
    </Link>
  );
}

function CategoryChip({ href, active, label, count }: { href: string; active: boolean; label: string; count: number }) {
  return (
    <Link
      href={href as never}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm whitespace-nowrap transition-colors",
        active ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground hover:bg-secondary-hover",
      )}
    >
      {label}
      <span className={cn("text-xs", active ? "text-white/80" : "text-muted-foreground")}>{count}</span>
    </Link>
  );
}
