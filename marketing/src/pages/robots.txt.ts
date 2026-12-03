import type { APIRoute } from "astro";
import { SITE_URL } from "../lib/site";

/**
 * Each domain's robots.txt points at its own sitemap. Everything is crawlable;
 * duplicate hosts (*.pages.dev) are kept out of the index by the X-Robots-Tag
 * header in functions/_middleware.ts instead.
 */
export const GET: APIRoute = () =>
  new Response(`User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
