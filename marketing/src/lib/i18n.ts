import { PRIMARY_ORIGIN, US_ORIGIN } from "./site";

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
 * English pages that have a human-written Indonesian twin under /id.
 * Both sides of each pair carry the same hreflang cluster.
 */
const ID_PAIRED_PATHS = new Set([
  "/",
  "/features",
  "/pricing",
  "/body-doubling",
  "/virtual-coworking",
  "/focus-room",
  "/study-with-me",
]);

/** Absolute URL in the house style: "https://x/" for home, no trailing slash elsewhere. */
function abs(origin: string, path: string): string {
  return path === "/" ? `${origin}/` : `${origin}${path}`;
}

function englishCluster(enPath: string): HreflangAlternate[] {
  const out: HreflangAlternate[] = [
    { hreflang: "en", href: abs(PRIMARY_ORIGIN, enPath) },
    { hreflang: "en-US", href: abs(US_ORIGIN, enPath) },
  ];
  if (ID_PAIRED_PATHS.has(enPath)) {
    out.push({ hreflang: "id", href: abs(PRIMARY_ORIGIN, localePath("id", enPath)) });
  }
  out.push({ hreflang: "x-default", href: abs(PRIMARY_ORIGIN, enPath) });
  return out;
}

/**
 * hreflang cluster for a page, identical on every URL in the cluster and on
 * both domains (refocus.co.in = en + x-default, joinrefocus.com = en-US).
 *
 * - English pages (served on both domains): en / en-US / x-default, plus the
 *   /id twin where one exists.
 * - Blog hubs: every locale's blog index + en-US.
 * - /id money pages: same cluster as their English twin.
 * - Other locale-only pages (locale posts, /fil /vi /de hubs): none — they
 *   have no equivalent in another language/region.
 *
 * Callers must not emit these on noindex pages; Base.astro handles that.
 */
export function hreflangAlternates(path: string): HreflangAlternate[] {
  const normalized = path.length > 1 ? path.replace(/\/+$/, "") : path;

  if (normalized === "/blog" || /^\/(id|fil|vi|de)\/blog$/.test(normalized)) {
    return [
      { hreflang: "en", href: `${PRIMARY_ORIGIN}/blog` },
      { hreflang: "en-US", href: `${US_ORIGIN}/blog` },
      { hreflang: "id", href: `${PRIMARY_ORIGIN}/id/blog` },
      { hreflang: "fil", href: `${PRIMARY_ORIGIN}/fil/blog` },
      { hreflang: "vi", href: `${PRIMARY_ORIGIN}/vi/blog` },
      { hreflang: "de", href: `${PRIMARY_ORIGIN}/de/blog` },
      { hreflang: "x-default", href: `${PRIMARY_ORIGIN}/blog` },
    ];
  }

  if (normalized === "/id" || normalized.startsWith("/id/")) {
    const enPath = normalized.replace(/^\/id/, "") || "/";
    return ID_PAIRED_PATHS.has(enPath) ? englishCluster(enPath) : [];
  }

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
