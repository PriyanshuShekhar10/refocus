// The site's content for this build: pages, posts, settings and redirects,
// as published through the dashboard's site content API. Fetched once per
// build into src/generated/site-content.json (scripts/cms/fetch-content.mjs),
// so every page of a build sees the same snapshot.

import raw from "../../generated/site-content.json";

export const LOCALES = ["en", "id", "fil", "vi", "de"] as const;
export type Locale = (typeof LOCALES)[number];

export type CmsLink = { label: string; href: string; newTab?: boolean; rel?: string[] };

export type CmsImg = {
  src: string;
  alt: string;
  decorative?: boolean;
  title?: string;
  caption?: string;
  width?: number;
  height?: number;
  sizes?: string;
  priority?: boolean;
};

export type CmsButton = CmsLink & {
  variant?: "primary" | "white" | "secondary" | "link";
  ariaLabel?: string;
  arrow?: boolean;
};

export type CmsBlock = {
  id?: string;
  type: string;
  hidden?: boolean;
  // Block props are validated by the API; components read what they need.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  props: Record<string, any>;
};

export type CmsSeo = {
  title?: string;
  description?: string;
  canonical?: string;
  noindex?: boolean;
  nofollow?: boolean;
  robotsExtra?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogType?: "website" | "article" | "profile";
  ogImage?: string;
  ogImageAlt?: string;
  twitterCard?: "summary" | "summary_large_image";
  keywords?: string[];
  jsonLd?: (string | Record<string, unknown>)[];
  hreflang?: { hreflang: string; href: string }[];
};

export type CmsFaq = { question: string; answer: string };

export type CmsCta = { title?: string; text?: string; more?: string; label?: string; href?: string };

export type CmsPage = {
  path: string;
  locale: Locale;
  status: string;
  template: "home" | "landing" | "content" | "custom";
  header?: {
    eyebrow?: string;
    heading: string;
    lead?: string;
    updated?: string;
    backLabel?: string;
    backHref?: string;
  };
  blocks: CmsBlock[];
  faqs: CmsFaq[];
  faqSection?: { eyebrow?: string; heading?: string; label?: string };
  cta?: CmsCta | null;
  footer: "site" | "simple" | "none";
  footerLinks?: CmsLink[];
  translationKey?: string;
  seo: CmsSeo;
  sitemap?: { include?: boolean; priority?: number; changefreq?: string; lastmod?: string };
};

export type CmsPost = {
  slug: string;
  locale: Locale;
  title: string;
  description: string;
  category: string;
  tags: string[];
  author: string;
  pubDate: string;
  updatedDate?: string;
  coverImage?: CmsImg;
  faq: CmsFaq[];
  body: CmsBlock[];
  translationKey?: string;
  seo: CmsSeo;
};

export type CmsCategory = {
  id: string;
  label: string;
  description: string;
  intro: string;
  pillar: { path: string; label: string };
};

export type CmsSettings = {
  locale: Locale;
  categories: CmsCategory[];
  footerColumns: { head: string; links: CmsLink[] }[];
  footerMeta?: string;
  simpleFooter: CmsLink[];
  navLinks: CmsLink[];
  defaultCta?: CmsCta;
  organization?: { name: string; logo?: string; email?: string; sameAs: string[] };
  blogUi?: Record<string, string>;
  /** Page UI text: homeLabel, backLabel, faqHeading, faqEyebrow, updatedLabel. */
  pageUi?: Record<string, string>;
};

export type SiteContent = {
  schemaVersion: 1;
  posts: CmsPost[];
  pages: CmsPage[];
  settings: Record<Locale, CmsSettings | null>;
  redirects: { from: string; to: string; status: number }[];
};

export const SITE_CONTENT = raw as unknown as SiteContent;

const EMPTY_SETTINGS = (locale: Locale): CmsSettings => ({
  locale,
  categories: [],
  footerColumns: [],
  simpleFooter: [],
  navLinks: [],
});

export function settingsFor(locale: Locale): CmsSettings {
  return SITE_CONTENT.settings[locale] ?? EMPTY_SETTINGS(locale);
}

export function categoriesFor(locale: Locale): CmsCategory[] {
  const own = settingsFor(locale).categories;
  if (own.length) return own;
  throw new Error(`[cms] no blog categories in the ${locale} settings`);
}

/** Public URL path of a page: "/" + locale prefix for non-English pages. */
export function pageUrlPath(locale: Locale, path: string): string {
  if (locale === "en") return path;
  return path === "/" ? `/${locale}` : `/${locale}${path}`;
}

export function postsFor(locale: Locale): CmsPost[] {
  return SITE_CONTENT.posts.filter((p) => p.locale === locale);
}

export function getPage(locale: Locale, path: string): CmsPage | undefined {
  return SITE_CONTENT.pages.find((p) => p.locale === locale && p.path === path);
}

/** Pages served by the catch-all route (everything but the error pages). */
export function routablePages(): CmsPage[] {
  return SITE_CONTENT.pages.filter((p) => !(p.locale === "en" && (p.path === "/404" || p.path === "/500")));
}

/** Year placeholder for text that shows the current year. */
export function fillPlaceholders(html: string): string {
  return html.includes("{{year}}") ? html.replaceAll("{{year}}", String(new Date().getFullYear())) : html;
}

/** rel for a link, adding noopener for new-tab links. */
export function relFor(item: { newTab?: boolean; rel?: string[] }): string | undefined {
  const rel = new Set(item.rel ?? []);
  if (item.newTab) rel.add("noopener");
  return rel.size ? [...rel].join(" ") : undefined;
}

/** Deep equality for plain JSON values. */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((v, i) => sameJson(v, bb[i]));
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const ak = Object.keys(ao).filter((k) => ao[k] !== undefined);
  const bk = Object.keys(bo).filter((k) => bo[k] !== undefined);
  return ak.length === bk.length && ak.every((k) => sameJson(ao[k], bo[k]));
}

const PAGE_UI: Record<Locale, Record<string, string>> = {
  en: { homeLabel: "Home", backLabel: "home", faqHeading: "Frequently asked questions", faqEyebrow: "faq", updatedLabel: "Last updated" },
  id: { homeLabel: "Beranda", backLabel: "Beranda", faqHeading: "Pertanyaan umum", faqEyebrow: "faq", updatedLabel: "Last updated" },
  fil: { homeLabel: "Home", backLabel: "Home", faqHeading: "Mga madalas itanong", faqEyebrow: "faq", updatedLabel: "Last updated" },
  vi: { homeLabel: "Trang chủ", backLabel: "Trang chủ", faqHeading: "Câu hỏi thường gặp", faqEyebrow: "faq", updatedLabel: "Last updated" },
  de: { homeLabel: "Start", backLabel: "Start", faqHeading: "Häufige Fragen", faqEyebrow: "faq", updatedLabel: "Last updated" },
};

/** Page UI text of a language, with the settings' pageUi on top. */
export function pageUi(locale: Locale): Record<string, string> {
  return { ...PAGE_UI[locale], ...(settingsFor(locale).pageUi ?? {}) };
}

/** Every FAQ shown on a page: its FAQ section, else its FAQ blocks. */
export function pageFaqs(page: CmsPage): CmsFaq[] {
  if (page.faqs?.length) return page.faqs;
  const out: CmsFaq[] = [];
  const walk = (blocks: CmsBlock[]) => {
    for (const b of blocks ?? []) {
      if (b.hidden) continue;
      if (b.type === "faq") out.push(...(b.props.items ?? []));
      if (b.type === "homeFaq") out.push(...(b.props.items ?? []));
      if (b.type === "section") walk(b.props.blocks ?? []);
    }
  };
  walk(page.blocks);
  return out;
}

/** robots meta value from a page's or post's SEO settings. */
export function robotsFor(seo: CmsSeo | undefined): string | undefined {
  if (!seo) return undefined;
  const parts: string[] = [];
  if (seo.noindex) parts.push("noindex", seo.nofollow ? "nofollow" : "follow");
  else if (seo.nofollow) parts.push("nofollow");
  if (seo.robotsExtra) parts.push(seo.robotsExtra);
  return parts.length ? parts.join(", ") : undefined;
}
