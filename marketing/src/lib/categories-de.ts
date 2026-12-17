// Blog categories of the /de section, from the de site settings.
import { categoryHelpers, type CategoryMeta } from "./categories";

export type CategoryMetaDe = CategoryMeta;

const H = categoryHelpers("de");

export const CATEGORIES_DE: Record<string, CategoryMetaDe> = H.map;

export function categoryLabelDe(id?: string): string {
  return H.label(id);
}

export function categoryMetaDe(id?: string): CategoryMetaDe {
  return H.meta(id);
}
