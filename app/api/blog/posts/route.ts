import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { BLOG_POSTS_COLLECTION, type BlogPostDoc } from "@/lib/blogPosts";
import { COLLECTIONS } from "@/lib/site/constants";
import { isLive } from "@/lib/site/store";
import { isMigrated, toLegacyPost } from "@/lib/site/legacy";

export const dynamic = "force-dynamic";

/**
 * GET /api/blog/posts — public; read by older marketing-site builds.
 * Superseded by GET /api/site/export.
 */
export async function GET() {
  const db = await getDb();
  if (await isMigrated(db)) {
    const posts = await db
      .collection(COLLECTIONS.posts)
      .find({ locale: "en", deletedAt: null })
      .sort({ pubDate: -1, slug: 1 })
      .toArray();
    return NextResponse.json({ posts: posts.filter((p) => isLive(p)).map((p) => toLegacyPost(p as never)) });
  }
  const posts = await db
    .collection<BlogPostDoc>(BLOG_POSTS_COLLECTION)
    .find({}, { projection: { _id: 0, createdAt: 0 } })
    .sort({ pubDate: -1 })
    .toArray();
  return NextResponse.json({ posts });
}
