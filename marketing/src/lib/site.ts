// Which marketing site this build is for. The same source builds twice:
//   refocus.co.in   — default/global site (PUBLIC_SITE_LOCALE unset or "en")
//   joinrefocus.com — US copy             (PUBLIC_SITE_LOCALE="en-US")
// Both are static builds, so these are fixed at build time.

/** The global site. hreflang `en` + `x-default` always point here. */
export const PRIMARY_ORIGIN = "https://refocus.co.in";
/** The US site. hreflang `en-US` always points here. */
export const US_ORIGIN = "https://joinrefocus.com";

function normalize(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

/** Absolute origin of THIS build (canonicals, OG, sitemap, robots). */
export const SITE_URL = normalize(
  import.meta.env.PUBLIC_SITE_URL || PRIMARY_ORIGIN,
);

export type SiteLocale = "en" | "en-US";
export const SITE_LOCALE: SiteLocale =
  import.meta.env.PUBLIC_SITE_LOCALE === "en-US" ? "en-US" : "en";

/** True for the joinrefocus.com build. */
export const IS_US = SITE_LOCALE === "en-US";

/** Bare host for visible copy, e.g. "refocus.co.in". */
export const SITE_HOST = new URL(SITE_URL).host;
