// Blog niche metadata used across the UI (listing, post header, category
// archives, sitemap). The categories of each language live in that
// language's site settings (GET/PATCH /api/site/settings/{locale}).

import { categoriesFor, type Locale } from "./cms/content";

export type CategoryId = string;
/** Kept for older imports; categories are per-language settings now. */
export type LocaleCategoryId = string;

export type CategoryMeta = {
  id: CategoryId;
  label: string;
  /** Short meta description for the archive page. */
  description: string;
  /** Longer intro paragraph shown at the top of the archive. */
  intro: string;
  /** Cluster pillar/landing page this niche feeds into (topic-cluster model). */
  pillar: { path: string; label: string };
};

/** Categories of a language, in their display order. */
export function categoryMap(locale: Locale): Record<CategoryId, CategoryMeta> {
  return Object.fromEntries(categoriesFor(locale).map((c) => [c.id, c]));
}

export function categoryIdsFor(locale: Locale): CategoryId[] {
  return categoriesFor(locale).map((c) => c.id);
}

/** Label/meta lookups for a language, falling back to its first category. */
export function categoryHelpers(locale: Locale) {
  const map = categoryMap(locale);
  const first = categoriesFor(locale)[0];
  return {
    map,
    label: (id?: string): string => (id && map[id]?.label) || first.label,
    meta: (id?: string): CategoryMeta => (id && map[id]) || first,
  };
}

const EN = categoryHelpers("en");

export const CATEGORIES: Record<CategoryId, CategoryMeta> = EN.map;
export const CATEGORY_IDS: CategoryId[] = categoryIdsFor("en");

export function categoryLabel(id?: string): string {
  return EN.label(id);
}

export function categoryMeta(id?: string): CategoryMeta {
  return EN.meta(id);
}
