import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import type { BlogCard } from "../lib/types";
import { Card, Section, Spinner } from "../components/ui";

export function Blog() {
  const [posts, setPosts] = useState<BlogCard[] | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [active, setActive] = useState<string>("");

  useEffect(() => {
    api.get<{ data: BlogCard[]; categories: string[] }>(`/blog${active ? `?category=${active}` : ""}`).then((r) => {
      setPosts(r.data);
      if (categories.length === 0) setCategories(r.categories);
    });
  }, [active]);

  return (
    <Section className="py-8">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Blog</h1>
      <div className="grid gap-8 md:grid-cols-[1fr_200px]">
        <div>
          {!posts ? <Spinner /> : posts.length === 0 ? (
            <p className="text-muted-foreground">No posts yet.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {posts.map((p) => (
                <Link key={p.id} to={`/blog/${p.slug}`} className="rounded-2xl border border-border bg-card p-5 shadow-card hover:shadow-float">
                  <span className="text-xs font-medium text-primary-text">{p.category}</span>
                  <h2 className="mt-1 font-medium">{p.title}</h2>
                  <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{p.excerpt}</p>
                </Link>
              ))}
            </div>
          )}
        </div>
        <aside className="hidden md:block">
          <Card className="p-4">
            <p className="mb-2 text-sm font-medium">Categories</p>
            <ul className="grid gap-1 text-sm">
              <li><button onClick={() => setActive("")} className={`hover:text-primary-text ${active === "" ? "text-primary-text" : "text-muted-foreground"}`}>All posts</button></li>
              {categories.map((c) => (
                <li key={c}><button onClick={() => setActive(c)} className={`hover:text-primary-text ${active === c ? "text-primary-text" : "text-muted-foreground"}`}>{c}</button></li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </Section>
  );
}

export function BlogPost() {
  const { slug } = useParams();
  const [post, setPost] = useState<{ title: string; category: string; body: string; publishedAt: string | null } | null | false>(null);

  useEffect(() => {
    if (!slug) return;
    api.get<{ title: string; category: string; body: string; publishedAt: string | null }>(`/blog/${slug}`).then(setPost).catch(() => setPost(false));
  }, [slug]);

  if (post === null) return <Spinner />;
  if (post === false) return <Section className="py-16 text-center text-muted-foreground">Post not found. <Link to="/blog" className="text-primary-text">Back to blog</Link></Section>;

  return (
    <Section className="py-10">
      <article className="mx-auto max-w-2xl">
        <Link to="/blog" className="text-sm text-primary-text hover:underline">← Blog</Link>
        <span className="mt-4 block text-sm font-medium text-primary-text">{post.category}</span>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">{post.title}</h1>
        {post.publishedAt && <p className="mt-2 text-sm text-muted-foreground">{new Date(post.publishedAt).toLocaleDateString()}</p>}
        <div className="prose mt-6 whitespace-pre-wrap text-[15px] leading-relaxed text-foreground/90">{post.body}</div>
      </article>
    </Section>
  );
}
