import { PRIMARY_ORIGIN } from "./site";
import { SITE_CONTENT, pageUrlPath as cmsPageUrl } from "./cms/content";

export type Locale = "en" | "id" | "fil" | "vi" | "de";

export const DEFAULT_LOCALE: Locale = "en";

export const LOCALES: Record<
  Locale,
  { label: string; htmlLang: string; pathPrefix: string }
> = {
  en: { label: "English", htmlLang: "en", pathPrefix: "" },
  id: { label: "Bahasa Indonesia", htmlLang: "id", pathPrefix: "/id" },
  fil: { label: "Filipino (Tagalog)", htmlLang: "fil", pathPrefix: "/fil" },
  vi: { label: "Tiếng Việt", htmlLang: "vi", pathPrefix: "/vi" },
  de: { label: "Deutsch", htmlLang: "de", pathPrefix: "/de" },
};

export function localePath(locale: Locale, path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (locale === "en") return normalized;
  const prefix = LOCALES[locale].pathPrefix;
  if (normalized === "/") return prefix;
  return `${prefix}${normalized}`;
}

export type HreflangAlternate = { hreflang: string; href: string };

const LOCALE_PREFIX_RE = /^\/(id|fil|vi|de)(\/|$)/;

/** True for paths inside a non-English section (/id, /fil, /vi, /de). */
export function isLocalePath(path: string): boolean {
  return LOCALE_PREFIX_RE.test(path);
}

/**
 * Pages and posts that share a `translationKey` (set through the site content
 * API) are translations of each other; each one lists the whole group as
 * hreflang alternates. Noindex pages never join a group.
 */
function buildTranslationClusters(): Map<string, HreflangAlternate[]> {
  const groups = new Map<string, { locale: Locale; path: string }[]>();
  const add = (key: string | undefined, locale: Locale, path: string, noindex?: boolean) => {
    if (!key || noindex) return;
    const list = groups.get(key) ?? [];
    if (!list.some((x) => x.locale === locale)) list.push({ locale, path });
    groups.set(key, list);
  };
  for (const p of SITE_CONTENT.pages) add(p.translationKey, p.locale, cmsPageUrl(p.locale, p.path), p.seo?.noindex);
  for (const p of SITE_CONTENT.posts) {
    add(p.translationKey, p.locale, p.locale === "en" ? `/blog/${p.slug}` : `/${p.locale}/blog/${p.slug}`, p.seo?.noindex);
  }
  const order = Object.keys(LOCALES) as Locale[];
  const clusters = new Map<string, HreflangAlternate[]>();
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    members.sort((a, b) => order.indexOf(a.locale) - order.indexOf(b.locale));
    const alternates: HreflangAlternate[] = members.map((m) => ({
      hreflang: LOCALES[m.locale].htmlLang,
      href: abs(PRIMARY_ORIGIN, m.path),
    }));
    const en = members.find((m) => m.locale === "en") ?? members[0];
    alternates.push({ hreflang: "x-default", href: abs(PRIMARY_ORIGIN, en.path) });
    for (const m of members) clusters.set(m.path, alternates);
  }
  return clusters;
}

let clusters: Map<string, HreflangAlternate[]> | undefined;

/** Absolute URL in the house style: "https://x/" for home, no trailing slash elsewhere. */
function abs(origin: string, path: string): string {
  return path === "/" ? `${origin}/` : `${origin}${path}`;
}

function englishCluster(enPath: string): HreflangAlternate[] {
  return [
    { hreflang: "en", href: abs(PRIMARY_ORIGIN, enPath) },
    { hreflang: "x-default", href: abs(PRIMARY_ORIGIN, enPath) },
  ];
}

/**
 * hreflang cluster for a refocus.co.in page, identical on every URL in the
 * cluster. joinrefocus.com is a separate site with its own content, so it is
 * never part of a cluster (and Base.astro emits none there).
 *
 * - Blog hubs: every locale's blog index.
 * - Pages/posts with a translationKey shared across languages: that group.
 * - Other English pages: en / x-default.
 * - Other locale-only pages: none — they have no equivalent in another
 *   language/region.
 *
 * Callers must not emit these on noindex pages; Base.astro handles that.
 */
export function hreflangAlternates(path: string): HreflangAlternate[] {
  const normalized = path.length > 1 ? path.replace(/\/+$/, "") : path;

  if (normalized === "/blog" || /^\/(id|fil|vi|de)\/blog$/.test(normalized)) {
    return [
      { hreflang: "en", href: `${PRIMARY_ORIGIN}/blog` },
      { hreflang: "id", href: `${PRIMARY_ORIGIN}/id/blog` },
      { hreflang: "fil", href: `${PRIMARY_ORIGIN}/fil/blog` },
      { hreflang: "vi", href: `${PRIMARY_ORIGIN}/vi/blog` },
      { hreflang: "de", href: `${PRIMARY_ORIGIN}/de/blog` },
      { hreflang: "x-default", href: `${PRIMARY_ORIGIN}/blog` },
    ];
  }

  clusters ??= buildTranslationClusters();
  const translated = clusters.get(normalized);
  if (translated) return translated;

  if (isLocalePath(normalized)) return [];

  return englishCluster(normalized);
}

/** Short copy for /id/ money pages (human-reviewed, not auto-translated blog). */
export const ID_PAGE_COPY = {
  home: {
    title: "Refocus — Ruang fokus virtual & coworking untuk deep work",
    description:
      "Ruang fokus virtual gratis untuk belajar dan kerja: 25, 50, atau 75 menit dengan partner. Body doubling — bukan lobby ramai.",
    h1: "Ruang fokus virtual untuk belajar dan kerja mendalam",
    lead: "Sesi terjadwal dengan timer bersama. Body doubling online — tanpa kartu kredit selama periode gratis.",
  },
  bodyDoubling: {
    title: "Body doubling",
    heading: "Apa itu body doubling?",
    lead: "Body doubling berarti bekerja atau belajar di samping orang lain (secara virtual) agar lebih mudah memulai dan tetap fokus — tanpa harus ngobrol.",
  },
  virtualCoworking: {
    title: "Coworking virtual",
    heading: "Coworking virtual untuk kerja dan belajar sendirian",
    lead: "Energi kantor atau perpustakaan — dari rumah. Sesi fokus dengan orang lain yang juga sedang mengerjakan tugasnya.",
  },
  focusRoom: {
    title: "Ruang fokus",
    heading: "Ruang fokus online",
    lead: "Masuk sesi, nyalakan kamera jika mau, dan kerjakan daftar tugasmu sambil timer berjalan.",
  },
  features: {
    title: "Fitur",
    heading: "Fitur Refocus",
    lead: "Sesi terjadwal, partner fokus, mode quiet, teman, dan chat global — dirancang untuk deep work, bukan meeting.",
  },
  pricing: {
    title: "Harga",
    heading: "Harga Refocus",
    lead: "Periode gratis: tanpa kartu kredit, tanpa batas sesi mingguan selama kampanye berlangsung. Daftar dan mulai sesi fokus.",
  },
  blog: {
    title: "Blog",
    heading: "Catatan tentang fokus, ujian, ADHD & coworking",
    lede: "Tips praktis tentang deep work, persiapan UTBK/SNBT, belajar sendirian, dan kerja remote — dalam Bahasa Indonesia.",
  },
} as const;
