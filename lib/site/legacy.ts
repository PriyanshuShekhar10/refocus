import type { Db } from "mongodb";
import { COLLECTIONS } from "./constants";

/**
 * Bridges for the original blog API (/api/blog/posts, /api/blog/publish).
 * Until the content migration has run, they keep using `blog_posts`; after
 * it, they read and write `site_posts` so nothing is lost either way.
 */

export async function isMigrated(db: Db): Promise<boolean> {
  return (await db.collection(COLLECTIONS.posts).countDocuments({ locale: "en" }, { limit: 1 })) > 0;
}

type SitePost = {
  slug: string;
  title: string;
  description: string;
  category: string;
  tags?: string[];
  author?: string;
  coverImage?: { src: string; alt?: string };
  faq?: { question: string; answer: string }[];
  pubDate: string;
  updatedDate?: string;
  body?: { type: string; props?: { markdown?: string } }[];
};

/** A site post in the shape the old /api/blog/posts returned. */
export function toLegacyPost(p: SitePost) {
  const markdown = (p.body ?? [])
    .filter((b) => b.type === "markdown")
    .map((b) => b.props?.markdown ?? "")
    .join("\n\n");
  return {
    slug: p.slug,
    title: p.title,
    description: p.description,
    markdown,
    category: p.category,
    tags: p.tags ?? [],
    author: p.author ?? "Refocus Team",
    coverImage: p.coverImage?.src ?? null,
    coverImageAlt: p.coverImage?.alt ?? null,
    faq: (p.faq ?? []).map((f) => ({ q: f.question, a: f.answer })),
    pubDate: p.pubDate,
    updatedAt: p.updatedDate ?? p.pubDate,
  };
}
