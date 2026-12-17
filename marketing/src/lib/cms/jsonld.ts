// Structured data for CMS pages. `seo.jsonLd` lists objects (emitted as-is)
// and "auto:*" tokens that are generated from the page's own fields, so they
// never drift from what the page shows.

import { articleJsonLd, breadcrumbJsonLd, faqJsonLd, organizationJsonLd } from "../seo";
import type { CmsFaq, CmsPage } from "./content";

export type JsonLdContext = {
  /** Canonical path of the page. */
  canonical: string;
  homeLabel: string;
  homePath: string;
  /** <title> without the site suffix (og:title). */
  headline: string;
  description: string;
  faqs: CmsFaq[];
};

/** The structured data a template emits when `seo.jsonLd` is not set. */
export function defaultJsonLd(page: CmsPage, faqs: CmsFaq[]): string[] {
  if (page.template === "landing") {
    return [
      "auto:breadcrumb",
      ...(page.header?.updated ? ["auto:article"] : []),
      ...(faqs.length ? ["auto:faq"] : []),
    ];
  }
  if (page.template === "content") return ["auto:breadcrumb"];
  if (page.template === "home") return ["auto:organization", ...(faqs.length ? ["auto:faq"] : [])];
  return [];
}

export function autoJsonLd(token: string, page: CmsPage, ctx: JsonLdContext): unknown | null {
  switch (token) {
    case "auto:breadcrumb":
      return breadcrumbJsonLd([
        { name: ctx.homeLabel, path: ctx.homePath },
        { name: page.header?.heading ?? ctx.headline, path: ctx.canonical },
      ]);
    case "auto:article":
      return articleJsonLd({
        headline: ctx.headline,
        description: ctx.description,
        path: ctx.canonical,
        dateModified: page.header?.updated ?? new Date().toISOString().slice(0, 10),
        ...(page.seo.ogImage ? { image: page.seo.ogImage } : {}),
      });
    case "auto:faq":
      return ctx.faqs.length ? faqJsonLd(ctx.faqs) : null;
    case "auto:organization":
      return organizationJsonLd();
    default:
      return null;
  }
}

export function resolveJsonLd(page: CmsPage, ctx: JsonLdContext): unknown[] {
  const list = page.seo.jsonLd ?? defaultJsonLd(page, ctx.faqs);
  return list
    .map((entry) => (typeof entry === "string" ? autoJsonLd(entry, page, ctx) : entry))
    .filter((x) => x != null);
}
