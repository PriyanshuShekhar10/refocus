import type { Db } from "mongodb";
import { SITE_LOCALES, type SiteLocale } from "./constants";
import { getDoc, isLive } from "./store";
import { normalizePath } from "./urls";

/** Which post or page a public URL path belongs to. */
export function resolveUrlPath(
  rawPath: string,
): { kind: "post"; locale: SiteLocale; key: string } | { kind: "page"; locale: SiteLocale; key: string } | { kind: "generated" } {
  const path = normalizePath(rawPath);
  const parts = path.split("/").filter(Boolean);
  let locale: SiteLocale = "en";
  if (parts.length && (SITE_LOCALES as readonly string[]).includes(parts[0]) && parts[0] !== "en") {
    locale = parts.shift() as SiteLocale;
  }
  if (parts[0] === "blog") {
    // /blog, /blog/2, /blog/category/x are generated listing pages.
    if (parts.length === 1 || /^\d+$/.test(parts[1] ?? "") || parts[1] === "category") return { kind: "generated" };
    if (parts.length === 2) return { kind: "post", locale, key: parts[1] };
    return { kind: "generated" };
  }
  if (["rss.xml", "sitemap.xml", "robots.txt", "llms.txt", "llms-full.txt", "open-graph", "_astro"].includes(parts[0] ?? "")) {
    return { kind: "generated" };
  }
  return { kind: "page", locale, key: parts.length ? `/${parts.join("/")}` : "/" };
}

/** True when a live page, post or generated listing is served at `path`. */
export async function isPathLive(db: Db, path: string): Promise<boolean> {
  const target = resolveUrlPath(path);
  if (target.kind === "generated") return true;
  const doc = await getDoc(db, target.kind, target.locale, target.key);
  return !!doc && isLive(doc);
}
