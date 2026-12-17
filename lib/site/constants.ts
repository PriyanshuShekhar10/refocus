/**
 * Site content API (refocus.co.in pages and blog posts). Shared constants.
 */

export const SITE_LOCALES = ["en", "id", "fil", "vi", "de"] as const;
export type SiteLocale = (typeof SITE_LOCALES)[number];

export const SITE_URL = "https://refocus.co.in";

export const COLLECTIONS = {
  posts: "site_posts",
  pages: "site_pages",
  settings: "site_settings",
  redirects: "site_redirects",
  media: "site_media",
  revisions: "site_revisions",
  keys: "site_api_keys",
} as const;

export const POST_STATUSES = ["draft", "published", "scheduled"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const PAGE_STATUSES = ["draft", "published"] as const;
export type PageStatus = (typeof PAGE_STATUSES)[number];

export const PAGE_TEMPLATES = ["home", "landing", "content", "custom"] as const;
export type PageTemplate = (typeof PAGE_TEMPLATES)[number];

export const API_SCOPES = ["read", "write", "delete", "publish", "media", "admin"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

/** Paths the API never lets a page claim; they belong to the blog and generated files. */
export const RESERVED_PAGE_PREFIXES = [
  "/blog",
  "/open-graph",
  "/_astro",
  "/api",
  "/rss.xml",
  "/sitemap.xml",
  "/robots.txt",
  "/llms.txt",
  "/llms-full.txt",
  // Language sections: an English page can't take /id, /fil, /vi or /de.
  "/id",
  "/fil",
  "/vi",
  "/de",
];

/**
 * Pages every build needs. They can be edited but not deleted or unpublished:
 * the English homepage (which must use the "home" template) and error pages.
 */
export const PROTECTED_PAGES = [
  { locale: "en", path: "/" },
  { locale: "en", path: "/404" },
  { locale: "en", path: "/500" },
] as const;

export function isProtectedPage(locale: string, path: string): boolean {
  return PROTECTED_PAGES.some((p) => p.locale === locale && p.path === path);
}

export const LIMITS = {
  title: 200,
  description: 400,
  slug: 120,
  path: 200,
  richHtml: 300_000,
  markdown: 200_000,
  inlineHtml: 4_000,
  blocks: 200,
  tags: 20,
  faq: 30,
  jsonLd: 20,
  mediaUploadBytes: 4 * 1024 * 1024,
  mediaImportBytes: 10 * 1024 * 1024,
  pageSize: 100,
} as const;
