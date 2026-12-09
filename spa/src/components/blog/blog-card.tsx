import { cn } from "@pryntkit/ui/lib/utils";
import { Link } from "react-router-dom";
import { ImageHolder } from "@/components/home/hero";
import type { BlogPost } from "@/lib/blog";

/** Framed blog card: image holder, title, excerpt and "Read More". */
export function BlogCard({ post }: { post: BlogPost }) {
  return (
    <article className="h-full rounded-[5px] border bg-surface/70 p-2">
      <Link
        to={`/blog/${post.slug}`}
        className="group flex h-full flex-col rounded-[5px] border bg-white p-4 transition-shadow hover:shadow-card sm:p-5"
      >
        <ImageHolder src={post.image} alt={post.title} className="aspect-[4/3] bg-brand-gradient-soft" />
        <span className="mt-5 w-fit rounded-full bg-secondary px-3 py-1 text-xs font-medium text-primary-text">{post.category}</span>
        <h3 className="mt-3 text-lg leading-snug font-medium text-foreground">{post.title}</h3>
        <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{post.excerpt}</p>
        <span className="mt-auto pt-6 text-[15px] font-medium text-primary-text group-hover:underline group-hover:underline-offset-4">Read More</span>
      </Link>
    </article>
  );
}

/**
 * Blog cards in a grid. `carousel`: on phones the row becomes a swipeable, snapping carousel with the
 * next card peeking in; from the `md` breakpoint it is a normal grid.
 */
export function BlogGrid({ posts, carousel = false }: { posts: BlogPost[]; carousel?: boolean }) {
  const cols = posts.length >= 4 ? "lg:grid-cols-4" : "lg:grid-cols-3";
  return (
    <ul
      aria-label={carousel ? "Blog articles (swipe for more)" : undefined}
      className={cn(
        carousel
          ? "-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-4 px-4 pb-2 [scrollbar-width:none] md:mx-0 md:grid md:snap-none md:grid-cols-2 md:gap-6 md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden"
          : "grid gap-5 md:grid-cols-2 md:gap-6",
        cols,
      )}
    >
      {posts.map((p) => (
        <li key={p.slug} className={carousel ? "w-[82%] max-w-[340px] shrink-0 snap-start md:w-auto md:max-w-none" : undefined}>
          <BlogCard post={p} />
        </li>
      ))}
    </ul>
  );
}
