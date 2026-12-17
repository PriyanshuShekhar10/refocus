import type { SiteLocale } from "./constants";

/** Public URL path of a blog post. */
export function postUrlPath(locale: SiteLocale, slug: string): string {
  return locale === "en" ? `/blog/${slug}` : `/${locale}/blog/${slug}`;
}

/** Public URL path of a page. English pages live at the root, others under /<locale>. */
export function pageUrlPath(locale: SiteLocale, path: string): string {
  if (locale === "en") return path;
  return path === "/" ? `/${locale}` : `/${locale}${path}`;
}

/** Strip a trailing slash (except for "/"), as the site never uses them. */
export function normalizePath(path: string): string {
  if (path.length > 1 && path.endsWith("/")) return path.replace(/\/+$/, "") || "/";
  return path;
}
