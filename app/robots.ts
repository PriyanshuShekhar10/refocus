import type { MetadataRoute } from "next";

/**
 * Dashboard robots.txt (dashboard.refocus.co.in, dashboard.joinrefocus.com,
 * *.vercel.app). Nothing is blocked: every response carries
 * `X-Robots-Tag: noindex, nofollow` (next.config.ts), and Google can only see
 * that header on URLs it is allowed to crawl. No sitemap — the dashboard has
 * no indexable pages; each marketing apex publishes its own.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/" }],
  };
}
