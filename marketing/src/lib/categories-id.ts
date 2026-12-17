// Blog categories of the /id section, from the id site settings.
import { categoryHelpers, type CategoryMeta } from "./categories";

export type CategoryMetaId = CategoryMeta;

const H = categoryHelpers("id");

export const CATEGORIES_ID: Record<string, CategoryMetaId> = H.map;

export function categoryLabelId(id?: string): string {
  return H.label(id);
}

export function categoryMetaId(id?: string): CategoryMetaId {
  return H.meta(id);
}
