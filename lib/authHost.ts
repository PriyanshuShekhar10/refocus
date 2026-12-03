// Pure, host-dependent pieces of the NextAuth config (no DB imports), split
// out of lib/auth.ts so they can be unit-tested directly.
import type { NextAuthOptions } from "next-auth";
import { SITES, secureCookiesEnabled } from "@/lib/domains";

const useSecureCookies = secureCookiesEnabled();
const cookiePrefix = useSecureCookies ? "__Secure-" : "";

/**
 * Session + callback cookies are shared with the marketing apex so the
 * Cloudflare middleware can spot signed-in visitors. The Domain comes from the
 * request host — `.refocus.co.in` on dashboard.refocus.co.in,
 * `.joinrefocus.com` on dashboard.joinrefocus.com — because a browser drops a
 * cookie whose Domain doesn't match the host. Unknown hosts (localhost,
 * *.vercel.app) get host-only cookies. Names never change, so reads
 * (getServerSession, middleware getToken) work on every host.
 */
export function authCookies(domain: string | undefined): NextAuthOptions["cookies"] {
  return {
    sessionToken: {
      name: `${cookiePrefix}next-auth.session-token`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: useSecureCookies,
        ...(domain ? { domain } : {}),
      },
    },
    callbackUrl: {
      name: `${cookiePrefix}next-auth.callback-url`,
      options: {
        sameSite: "lax",
        path: "/",
        secure: useSecureCookies,
        ...(domain ? { domain } : {}),
      },
    },
    // CSRF token stays host-only: the __Host- prefix forbids a Domain
    // attribute, and auth flows only run on the dashboard host anyway.
    csrfToken: {
      name: `${useSecureCookies ? "__Host-" : ""}next-auth.csrf-token`,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: useSecureCookies,
      },
    },
  };
}

/**
 * Post-auth redirect target. Relative URLs resolve against the host the user
 * is on; absolute URLs are allowed only to that host or one of our own
 * dashboard/marketing origins. Anything else falls back to the current origin.
 */
export function resolveAuthRedirect(url: string, origin: string): string {
  if (url.startsWith("/") && !url.startsWith("//")) return `${origin}${url}`;
  try {
    const target = new URL(url);
    const allowed = new Set<string>([new URL(origin).origin]);
    for (const site of Object.values(SITES)) {
      allowed.add(site.app);
      allowed.add(site.marketing);
    }
    if (allowed.has(target.origin)) return target.toString();
  } catch {
    // fall through
  }
  return origin;
}
