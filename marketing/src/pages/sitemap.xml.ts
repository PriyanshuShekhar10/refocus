import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { SITE_URL } from "../lib/seo";
import { CATEGORY_IDS } from "../lib/categories";
import { IS_US } from "../lib/site";
import { hreflangAlternates, isLocalePath } from "../lib/i18n";
import { LOCALES, pageUrlPath, type CmsPage } from "../lib/cms/content";

const site = SITE_URL;

type Entry = {
  loc: string;
  lastmod?: string;
  changefreq: string;
  priority: string;
};

export const GET: APIRoute = async () => {
  const posts = await getCollection("blog", ({ data }) => !data.draft);
  const postsId = await getCollection("blogId", ({ data }) => !data.draft);
  const postsFil = await getCollection("blogFil", ({ data }) => !data.draft);
  const postsVi = await getCollection("blogVi", ({ data }) => !data.draft);
  const postsDe = await getCollection("blogDe", ({ data }) => !data.draft);

  const latestPost = posts
    .map((p) => +new Date(p.data.updatedDate ?? p.data.pubDate))
    .sort((a, b) => b - a)[0];
  const blogLastmod = latestPost
    ? new Date(latestPost).toISOString()
    : new Date().toISOString();

  const latestPostId = postsId
    .map((p) => +new Date(p.data.updatedDate ?? p.data.pubDate))
    .sort((a, b) => b - a)[0];
  const blogIdLastmod = latestPostId
    ? new Date(latestPostId).toISOString()
    : new Date().toISOString();

  const latestPostFil = postsFil
    .map((p) => +new Date(p.data.updatedDate ?? p.data.pubDate))
    .sort((a, b) => b - a)[0];
  const blogFilLastmod = latestPostFil
    ? new Date(latestPostFil).toISOString()
    : new Date().toISOString();

  const latestPostVi = postsVi
    .map((p) => +new Date(p.data.updatedDate ?? p.data.pubDate))
    .sort((a, b) => b - a)[0];
  const blogViLastmod = latestPostVi
    ? new Date(latestPostVi).toISOString()
    : new Date().toISOString();

  const latestPostDe = postsDe
    .map((p) => +new Date(p.data.updatedDate ?? p.data.pubDate))
    .sort((a, b) => b - a)[0];
  const blogDeLastmod = latestPostDe
    ? new Date(latestPostDe).toISOString()
    : new Date().toISOString();

  // Pages from the site content API (each page's `sitemap` settings), with
  // each language's blog index after its hub page.
  const blogIndex: Record<string, Entry> = {
    en: { loc: `${site}/blog`, lastmod: blogLastmod, changefreq: "daily", priority: "0.8" },
    id: { loc: `${site}/id/blog`, lastmod: blogIdLastmod, changefreq: "daily", priority: "0.8" },
    fil: { loc: `${site}/fil/blog`, lastmod: blogFilLastmod, changefreq: "daily", priority: "0.8" },
    vi: { loc: `${site}/vi/blog`, lastmod: blogViLastmod, changefreq: "daily", priority: "0.8" },
    de: { loc: `${site}/de/blog`, lastmod: blogDeLastmod, changefreq: "daily", priority: "0.8" },
  };
  const pages = (await getCollection("pages"))
    .map((e) => e.data as unknown as CmsPage)
    .filter((p) => !(p.locale === "en" && (p.path === "/404" || p.path === "/500")))
    .filter((p) => !p.seo?.noindex && p.sitemap?.include !== false);
  const staticEntries: Entry[] = [];
  for (const locale of LOCALES) {
    const own = pages
      .filter((p) => p.locale === locale)
      .sort(
        (a, b) =>
          Number(b.path === "/") - Number(a.path === "/") ||
          (b.sitemap?.priority ?? 0.5) - (a.sitemap?.priority ?? 0.5) ||
          (a.path < b.path ? -1 : a.path > b.path ? 1 : 0),
      );
    own.forEach((p, i) => {
      const lastmod = p.sitemap?.lastmod;
      staticEntries.push({
        loc: `${site}${pageUrlPath(p.locale, p.path) === "/" ? "/" : pageUrlPath(p.locale, p.path)}`,
        lastmod: lastmod === "build" ? new Date().toISOString() : lastmod ? new Date(lastmod).toISOString() : undefined,
        changefreq: p.sitemap?.changefreq ?? "monthly",
        priority: (p.sitemap?.priority ?? 0.5).toFixed(1),
      });
      if (i === 0 && p.path === "/") staticEntries.push(blogIndex[locale]);
    });
    if (!own.some((p) => p.path === "/")) staticEntries.push(blogIndex[locale]);
  }

  // Category archive pages. Paginated /blog/2…N stay out of the sitemap
  // (those pages are noindex,follow — crawlable via prev/next only).
  const categoryEntries: Entry[] = CATEGORY_IDS.map((id) => ({
    loc: `${site}/blog/category/${id}`,
    changefreq: "weekly",
    priority: "0.6",
  }));

  const postEntries: Entry[] = posts.map((post) => ({
    loc: `${site}/blog/${post.id}`,
    lastmod: new Date(
      post.data.updatedDate ?? post.data.pubDate,
    ).toISOString(),
    changefreq: "monthly",
    priority: "0.7",
  }));

  const postIdEntries: Entry[] = postsId.map((post) => ({
    loc: `${site}/id/blog/${post.id}`,
    lastmod: new Date(
      post.data.updatedDate ?? post.data.pubDate,
    ).toISOString(),
    changefreq: "monthly",
    priority: "0.7",
  }));

  const postFilEntries: Entry[] = postsFil.map((post) => ({
    loc: `${site}/fil/blog/${post.id}`,
    lastmod: new Date(
      post.data.updatedDate ?? post.data.pubDate,
    ).toISOString(),
    changefreq: "monthly",
    priority: "0.7",
  }));

  const postViEntries: Entry[] = postsVi.map((post) => ({
    loc: `${site}/vi/blog/${post.id}`,
    lastmod: new Date(
      post.data.updatedDate ?? post.data.pubDate,
    ).toISOString(),
    changefreq: "monthly",
    priority: "0.7",
  }));

  const postDeEntries: Entry[] = postsDe.map((post) => ({
    loc: `${site}/de/blog/${post.id}`,
    lastmod: new Date(
      post.data.updatedDate ?? post.data.pubDate,
    ).toISOString(),
    changefreq: "monthly",
    priority: "0.7",
  }));

  const allEntries = [
    ...staticEntries,
    ...categoryEntries,
    ...postEntries,
    ...postIdEntries,
    ...postFilEntries,
    ...postViEntries,
    ...postDeEntries,
  ];

  // Each domain lists only its own indexable URLs. joinrefocus.com serves the
  // locale sections as noindex mirrors, so they stay out of its sitemap.
  const entries = IS_US
    ? allEntries.filter((e) => !isLocalePath(new URL(e.loc).pathname))
    : allEntries;

  const alternateLinks = (loc: string) =>
    hreflangAlternates(new URL(loc).pathname)
      .map(
        (a) =>
          `    <xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${a.href}"/>\n`,
      )
      .join("");

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries
  .map(
    (e) => `  <url>
    <loc>${e.loc}</loc>
${alternateLinks(e.loc)}${e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>\n` : ""}    <changefreq>${e.changefreq}</changefreq>
    <priority>${e.priority}</priority>
  </url>`,
  )
  .join("\n")}
</urlset>
`;

  return new Response(body, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};
