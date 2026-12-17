// Blog categories of the /vi section, from the vi site settings.
import { categoryHelpers, type CategoryMeta } from "./categories";

export type CategoryMetaVi = CategoryMeta;

const H = categoryHelpers("vi");

export const CATEGORIES_VI: Record<string, CategoryMetaVi> = H.map;

export function categoryLabelVi(id?: string): string {
  return H.label(id);
}

export function categoryMetaVi(id?: string): CategoryMetaVi {
  return H.meta(id);
}
