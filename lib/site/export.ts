import type { Db, Document } from "mongodb";
import { COLLECTIONS, SITE_LOCALES } from "./constants";
import { contentOf, isLive } from "./store";

/**
 * Everything the static site needs for one build, published content only,
 * in a fixed order so two builds of the same content are identical.
 */

const byString = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function clean(doc: Document): Record<string, unknown> {
  return JSON.parse(JSON.stringify(contentOf(doc)));
}

export async function buildExport(db: Db, now = new Date()) {
  const [posts, pages, settings, redirects] = await Promise.all([
    db.collection(COLLECTIONS.posts).find({ deletedAt: null }).toArray(),
    db.collection(COLLECTIONS.pages).find({ deletedAt: null }).toArray(),
    db.collection(COLLECTIONS.settings).find({}).toArray(),
    db.collection(COLLECTIONS.redirects).find({}).toArray(),
  ]);
  const livePosts = posts
    .filter((p) => isLive(p, now))
    .map((p) => ({ ...clean(p), status: "published" }) as Record<string, unknown>)
    .sort((a, b) =>
      byString(String(a.locale), String(b.locale)) ||
      byString(String(b.pubDate), String(a.pubDate)) ||
      byString(String(a.slug), String(b.slug)),
    );
  const livePages = pages
    .filter((p) => isLive(p, now))
    .map(clean)
    .sort((a, b) => byString(String(a.locale), String(b.locale)) || byString(String(a.path), String(b.path)));
  const settingsByLocale = Object.fromEntries(
    SITE_LOCALES.map((l) => {
      const s = settings.find((x) => x.locale === l);
      return [l, s ? clean(s) : null];
    }),
  );
  return {
    schemaVersion: 1,
    posts: livePosts,
    pages: livePages,
    settings: settingsByLocale,
    redirects: redirects
      .map((r) => ({ from: r.from as string, to: r.to as string, status: r.status as number }))
      .sort((a, b) => byString(a.from, b.from)),
  };
}
