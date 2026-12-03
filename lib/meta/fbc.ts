// Edge-safe helpers for Meta first-party attribution cookies (_fbc / _fbp).
// Format per Meta docs: fb.<subdomainIndex>.<creationTimeMs>.<value>.
// Mirrors marketing/functions/_middleware.ts on the landing branch.

import { cookieDomainForHost, secureCookiesEnabled } from "@/lib/domains";

export const FBC_COOKIE = "_fbc";
export const FBP_COOKIE = "_fbp";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 90; // 90 days, Meta's default

/** Shared with the marketing apex of the request's host (host-only elsewhere). */
export function metaCookieOptions(host: string | null) {
  const domain = cookieDomainForHost(host);
  return {
    path: "/",
    sameSite: "lax" as const,
    secure: secureCookiesEnabled(),
    maxAge: MAX_AGE_SECONDS,
    ...(domain ? { domain } : {}),
  };
}

/** New _fbc value when the URL carries a fbclid that differs from the cookie. */
export function nextFbc(fbclid: string | null, existing: string | undefined): string | null {
  const id = fbclid?.trim();
  if (!id) return null;
  if (existing && existing.endsWith(`.${id}`)) return null;
  return `fb.1.${Date.now()}.${id}`;
}

export function newFbp(): string {
  const rand = Math.floor(1_000_000_000 + Math.random() * 9_000_000_000);
  return `fb.1.${Date.now()}.${rand}`;
}
