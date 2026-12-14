import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { SITE_URL } from "../lib/seo";
import { CATEGORY_IDS } from "../lib/categories";
import { IS_US, US_PAGES } from "../lib/site";
import { hreflangAlternates } from "../lib/i18n";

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

  const staticEntries: Entry[] = [
    {
      loc: `${site}/`,
      lastmod: new Date().toISOString(),
      changefreq: "weekly",
      priority: "1.0",
    },
    {
      loc: `${site}/blog`,
      lastmod: blogLastmod,
      changefreq: "daily",
      priority: "0.8",
    },
    // Core product pages.
    {
      loc: `${site}/features`,
      lastmod: new Date().toISOString(),
      changefreq: "monthly",
      priority: "0.9",
    },
    {
      loc: `${site}/pricing`,
      lastmod: new Date().toISOString(),
      changefreq: "monthly",
      priority: "0.9",
    },
    {
      loc: `${site}/free`,
      lastmod: new Date().toISOString(),
      changefreq: "weekly",
      priority: "0.9",
    },
    // Topic-cluster landing pages.
    { loc: `${site}/body-doubling`, changefreq: "monthly", priority: "0.8" },
    { loc: `${site}/virtual-coworking`, changefreq: "monthly", priority: "0.8" },
    { loc: `${site}/study-with-me`, changefreq: "monthly", priority: "0.8" },
    { loc: `${site}/focus-room`, changefreq: "monthly", priority: "0.8" },
    { loc: `${site}/study-partner`, changefreq: "monthly", priority: "0.8" },
    // Competitor comparison / alternative pages.
    { loc: `${site}/focusmate-alternative`, changefreq: "monthly", priority: "0.7" },
    { loc: `${site}/flown-alternative`, changefreq: "monthly", priority: "0.7" },
    { loc: `${site}/cofocus-alternative`, changefreq: "monthly", priority: "0.7" },
    { loc: `${site}/studystream-alternative`, changefreq: "monthly", priority: "0.7" },
    { loc: `${site}/about`, changefreq: "monthly", priority: "0.6" },
    { loc: `${site}/contact`, changefreq: "yearly", priority: "0.4" },
    { loc: `${site}/support`, changefreq: "yearly", priority: "0.4" },
    { loc: `${site}/privacy`, changefreq: "yearly", priority: "0.3" },
    { loc: `${site}/terms`, changefreq: "yearly", priority: "0.3" },
    { loc: `${site}/community-guidelines`, changefreq: "yearly", priority: "0.4" },
    { loc: `${site}/delete-account`, changefreq: "yearly", priority: "0.3" },
    // Indonesian (id) money pages + blog index.
    {
      loc: `${site}/id`,
      lastmod: new Date().toISOString(),
      changefreq: "weekly",
      priority: "0.9",
    },
    {
      loc: `${site}/id/blog`,
      lastmod: blogIdLastmod,
      changefreq: "daily",
      priority: "0.8",
    },
    { loc: `${site}/id/features`, changefreq: "monthly", priority: "0.9" },
    { loc: `${site}/id/pricing`, changefreq: "monthly", priority: "0.9" },
    { loc: `${site}/id/body-doubling`, changefreq: "monthly", priority: "0.8" },
    { loc: `${site}/id/virtual-coworking`, changefreq: "monthly", priority: "0.8" },
    { loc: `${site}/id/study-with-me`, changefreq: "monthly", priority: "0.8" },
    { loc: `${site}/id/focus-room`, changefreq: "monthly", priority: "0.8" },
    // Filipino (fil) blog-first hub.
    {
      loc: `${site}/fil`,
      lastmod: new Date().toISOString(),
      changefreq: "weekly",
      priority: "0.8",
    },
    {
      loc: `${site}/fil/blog`,
      lastmod: blogFilLastmod,
      changefreq: "daily",
      priority: "0.8",
    },
    // Vietnamese (vi) blog-first hub.
    {
      loc: `${site}/vi`,
      lastmod: new Date().toISOString(),
      changefreq: "weekly",
      priority: "0.8",
    },
    {
      loc: `${site}/vi/blog`,
      lastmod: blogViLastmod,
      changefreq: "daily",
      priority: "0.8",
    },
    // German (de) blog-first hub.
    {
      loc: `${site}/de`,
      lastmod: new Date().toISOString(),
      changefreq: "weekly",
      priority: "0.8",
    },
    {
      loc: `${site}/de/blog`,
      lastmod: blogDeLastmod,
      changefreq: "daily",
      priority: "0.8",
    },
  ];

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

  // Each domain lists only its own URLs. joinrefocus.com serves just its own
  // handful of pages; everything else there redirects to refocus.co.in.
  const usPages = new Set<string>(US_PAGES);
  const entries = IS_US
    ? allEntries.filter((e) => usPages.has(new URL(e.loc).pathname))
    : allEntries;

  // joinrefocus.com has its own content, so it never carries hreflang.
  const alternateLinks = (loc: string) =>
    (IS_US ? [] : hreflangAlternates(new URL(loc).pathname))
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
