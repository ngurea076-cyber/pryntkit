import { Button } from "@pryntkit/ui/components/button";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ImageHolder } from "@/components/home/hero";
import { blogCategories, categorySlug, formatPostDate, getPost, getPosts, type BlogPost } from "@/lib/blog";

export const revalidate = 30;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const post = await getPost((await params).slug);
  if (!post) return {};
  return {
    title: post.title,
    description: post.excerpt,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: { type: "article", title: post.title, description: post.excerpt, publishedTime: post.date },
  };
}

const APP_URL = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

/**
 * Article layout: header and wide cover image, then the article beside a sidebar (recent posts,
 * categories, a call to action), then related articles as thumbnail rows.
 */
export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const post = await getPost((await params).slug);
  if (!post) notFound();
  const all = await getPosts();
  const others = all.filter((p) => p.slug !== post.slug);
  // Same category first, then the newest of the rest.
  const related = [...others.filter((p) => p.category === post.category), ...others.filter((p) => p.category !== post.category)].slice(0, 3);
  const shareText = encodeURIComponent(`${post.title} ${APP_URL}/blog/${post.slug}`);

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-8 sm:py-14">
      <header className="grid max-w-4xl gap-4">
        <Link href="/blog" className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-primary hover:underline">
          <ArrowLeft className="size-4" /> All articles
        </Link>
        <div className="flex items-center gap-3 text-sm">
          <CategoryTag post={post} />
          <time dateTime={post.date} className="text-muted-foreground">
            {formatPostDate(post.date)}
          </time>
        </div>
        <h1 className="text-[32px] leading-[1.12] font-medium tracking-tight sm:text-5xl">{post.title}</h1>
      </header>

      <div className="mt-8 rounded-[2rem] border bg-surface/70 p-2">
        <ImageHolder src={post.image} alt={post.title} className="bg-brand-gradient-soft aspect-video rounded-[1.6rem] sm:aspect-[21/9]" />
      </div>

      <div className="mt-10 grid gap-12 lg:mt-14 lg:grid-cols-[1fr_320px] lg:gap-16">
        <article className="grid content-start gap-5 text-[16px] leading-[1.8] text-foreground/85">
          <p className="text-lg leading-relaxed text-foreground">{post.excerpt}</p>
          {renderBody(post.body)}

          <footer className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t pt-6">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              Filed under <CategoryTag post={post} />
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">Share</span>
              <a
                href={`https://wa.me/?text=${shareText}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-secondary px-4 py-1.5 font-medium text-primary hover:bg-secondary-hover"
              >
                WhatsApp
              </a>
              <a
                href={`https://x.com/intent/post?text=${shareText}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-secondary px-4 py-1.5 font-medium text-primary hover:bg-secondary-hover"
              >
                X
              </a>
            </div>
          </footer>
        </article>

        <aside className="hidden content-start gap-6 lg:sticky lg:top-28 lg:grid lg:self-start">
          {others.length > 0 && (
            <SidebarBox title="Recent posts">
              <ul className="grid gap-4">
                {others.slice(0, 4).map((p) => (
                  <li key={p.slug}>
                    <Link href={`/blog/${p.slug}`} className="group flex items-start gap-3">
                      <ImageHolder src={p.image} alt={p.title} className="aspect-square w-16 shrink-0 rounded-lg" compact />
                      <span className="grid gap-1">
                        <span className="text-[11px] font-medium tracking-wide text-primary uppercase">{p.category}</span>
                        <span className="text-sm leading-snug font-medium group-hover:text-primary">{p.title}</span>
                        <time dateTime={p.date} className="text-xs text-muted-foreground">
                          {formatPostDate(p.date)}
                        </time>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </SidebarBox>
          )}

          <SidebarBox title="Categories">
            <ul className="flex flex-wrap gap-2">
              {blogCategories(all).map((c) => (
                <li key={c.slug}>
                  <Link
                    href={`/blog?category=${c.slug}` as never}
                    className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-sm text-secondary-foreground hover:bg-secondary-hover hover:text-primary"
                  >
                    {c.name} <span className="text-xs text-muted-foreground">{c.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </SidebarBox>

          <div className="bg-brand-gradient relative isolate overflow-hidden rounded-[1.75rem] p-6 text-white">
            <div aria-hidden className="bg-grid-pattern absolute inset-0 -z-10" />
            <p className="text-xl leading-snug font-medium">Ready to make yours?</p>
            <p className="mt-2 text-sm text-white/85">Pick a template, fill in your details and download or print in Nairobi.</p>
            <Button asChild variant="white" className="mt-5 w-full">
              <Link href="/templates">View Templates</Link>
            </Button>
          </div>
        </aside>
      </div>

      {related.length > 0 && (
        <section aria-labelledby="related-heading" className="mt-20 border-t pt-12">
          <h2 id="related-heading" className="text-2xl font-medium tracking-tight sm:text-3xl">
            Related <span className="text-primary">articles</span>
          </h2>
          <ul className="mt-8 grid gap-4 lg:max-w-[calc(100%-320px-4rem)]">
            {related.map((p) => (
              <li key={p.slug}>
                <RelatedRow post={p} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function CategoryTag({ post }: { post: BlogPost }) {
  return (
    <Link
      href={`/blog?category=${categorySlug(post.category)}` as never}
      className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-primary hover:bg-secondary-hover"
    >
      {post.category}
    </Link>
  );
}

/** Related article: thumbnail on the left, text on the right. */
function RelatedRow({ post }: { post: BlogPost }) {
  return (
    <Link href={`/blog/${post.slug}`} className="group flex gap-4 rounded-[1.5rem] border bg-white p-3 transition-shadow hover:shadow-card sm:gap-6 sm:p-4">
      <ImageHolder src={post.image} alt={post.title} className="bg-brand-gradient-soft aspect-[4/3] w-28 shrink-0 sm:w-52" compact />
      <div className="grid min-w-0 content-center gap-1.5">
        <span className="text-[11px] font-medium tracking-wide text-primary uppercase">{post.category}</span>
        <h3 className="text-base leading-snug font-medium group-hover:text-primary sm:text-lg">{post.title}</h3>
        <p className="line-clamp-2 hidden text-sm text-muted-foreground sm:block">{post.excerpt}</p>
        <time dateTime={post.date} className="text-xs text-muted-foreground">
          {formatPostDate(post.date)}
        </time>
      </div>
    </Link>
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

/** "## " headings, "> " pull quotes, consecutive "- " lines as one list, everything else paragraphs. */
function renderBody(lines: string[]) {
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) {
      out.push(
        <ul key={`l${out.length}`} className="grid list-disc gap-2 pl-6 marker:text-primary">
          {list.map((li) => (
            <li key={li}>{li}</li>
          ))}
        </ul>,
      );
      list = [];
    }
  };
  for (const line of lines) {
    if (line.startsWith("- ")) {
      list.push(line.slice(2));
      continue;
    }
    flush();
    if (line.startsWith("## ")) {
      out.push(
        <h2 key={`h${out.length}`} className="mt-6 text-2xl leading-snug font-medium tracking-tight text-foreground">
          {line.slice(3)}
        </h2>,
      );
    } else if (line.startsWith("> ")) {
      out.push(
        <blockquote key={`q${out.length}`} className="my-6 rounded-r-2xl border-l-4 border-primary bg-secondary/60 py-6 pr-6 pl-6 sm:pl-8">
          <p className="text-2xl leading-snug font-medium tracking-tight text-primary sm:text-[28px]">{line.slice(2)}</p>
        </blockquote>,
      );
    } else {
      out.push(<p key={`p${out.length}`}>{line}</p>);
    }
  }
  flush();
  return out;
}
