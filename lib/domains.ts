// Edge-safe (no DB / Node imports): used by middleware.ts as well as route
// handlers and lib/auth.ts.
//
// The dashboard is one Vercel deployment served on two hosts:
//   dashboard.refocus.co.in   — default/global site ("in")
//   dashboard.joinrefocus.com — US site            ("us")
// Each pairs with its own marketing apex and shares cookies with it only.

export type SiteKey = "in" | "us";

export type SiteConfig = {
  key: SiteKey;
  /** Registrable apex, e.g. "refocus.co.in". */
  apex: string;
  /** Marketing origin (Astro site on Cloudflare Pages). */
  marketing: string;
  /** Dashboard origin (this Next.js app). */
  app: string;
  /** Cookie Domain attribute shared by apex + dashboard subdomain. */
  cookieDomain: string;
};

export const SITES: Record<SiteKey, SiteConfig> = {
  in: {
    key: "in",
    apex: "refocus.co.in",
    marketing: "https://refocus.co.in",
    app: "https://dashboard.refocus.co.in",
    cookieDomain: ".refocus.co.in",
  },
  us: {
    key: "us",
    apex: "joinrefocus.com",
    marketing: "https://joinrefocus.com",
    app: "https://dashboard.joinrefocus.com",
    cookieDomain: ".joinrefocus.com",
  },
};

export const DEFAULT_SITE_KEY: SiteKey = "in";

export function isSiteKey(value: unknown): value is SiteKey {
  return value === "in" || value === "us";
}

/** Lower-cased host without port; null when empty. */
export function normalizeHost(host: string | null | undefined): string | null {
  const h = host?.split(",")[0]?.trim().toLowerCase().replace(/:\d+$/, "");
  return h ? h : null;
}

/**
 * The production site a host belongs to (apex or any subdomain of it), or
 * null for anything else — localhost, *.vercel.app previews, unknown hosts.
 */
export function siteForHost(host: string | null | undefined): SiteConfig | null {
  const h = normalizeHost(host);
  if (!h) return null;
  for (const site of Object.values(SITES)) {
    if (h === site.apex || h.endsWith(`.${site.apex}`)) return site;
  }
  return null;
}

/** Site key for a host, falling back to the default (refocus.co.in). */
export function siteKeyForHost(host: string | null | undefined): SiteKey {
  return siteForHost(host)?.key ?? DEFAULT_SITE_KEY;
}

type HeadersLike =
  | Headers
  | { get?: (key: string) => string | null }
  | Record<string, string | string[] | undefined>;

/** Request host, preferring x-forwarded-host (set by Vercel) over host. */
export function hostFromHeaders(headers: HeadersLike | null | undefined): string | null {
  if (!headers) return null;
  const read = (name: string): string | null => {
    if (typeof (headers as Headers).get === "function") {
      return (headers as Headers).get(name);
    }
    const record = headers as Record<string, string | string[] | undefined>;
    const v = record[name] ?? record[name.toLowerCase()];
    return Array.isArray(v) ? v[0] ?? null : v ?? null;
  };
  return normalizeHost(read("x-forwarded-host") ?? read("host"));
}

/** Cookie Domain for a request host; undefined means host-only. */
export function cookieDomainForHost(host: string | null | undefined): string | undefined {
  return siteForHost(host)?.cookieDomain;
}

/**
 * Whether auth/attribution cookies get the Secure flag + __Secure- prefix.
 * Vercel (prod and previews) is always https. Otherwise follow NEXTAUTH_URL,
 * so local http dev keeps working. Must agree with next-auth's getToken(),
 * which uses the same rule to pick the cookie name.
 */
export function secureCookiesEnabled(): boolean {
  if (process.env.NEXTAUTH_URL) return process.env.NEXTAUTH_URL.startsWith("https://");
  return Boolean(process.env.VERCEL);
}
