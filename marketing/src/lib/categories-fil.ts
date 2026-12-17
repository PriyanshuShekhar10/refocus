// Blog categories of the /fil section, from the fil site settings.
import { categoryHelpers, type CategoryMeta } from "./categories";

export type CategoryMetaFil = CategoryMeta;

const H = categoryHelpers("fil");

export const CATEGORIES_FIL: Record<string, CategoryMetaFil> = H.map;

export function categoryLabelFil(id?: string): string {
  return H.label(id);
}

export function categoryMetaFil(id?: string): CategoryMetaFil {
  return H.meta(id);
}
