// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import { readFile, writeFile } from "node:fs/promises";

// Dashboard origin for this build (refocus.co.in → dashboard.refocus.co.in,
// joinrefocus.com → dashboard.joinrefocus.com).
const APP_URL = (process.env.PUBLIC_APP_URL || "https://dashboard.refocus.co.in").replace(/\/+$/, "");

/**
 * Writes dist/_redirects: redirects.template (this build's dashboard links),
 * then the redirects managed through the site content API
 * (src/generated/site-content.json), each with and without a trailing slash.
 */
function domainRedirects() {
  return {
    name: "refocus-domain-redirects",
    hooks: {
      "astro:build:done": async ({ dir }) => {
        const template = await readFile(new URL("./redirects.template", import.meta.url), "utf8");
        const content = JSON.parse(
          await readFile(new URL("./src/generated/site-content.json", import.meta.url), "utf8"),
        );
        const lines = [];
        for (const r of content.redirects ?? []) {
          if (!/^\/[^\s]*$/.test(r.from) || /\s/.test(r.to)) continue;
          const from = r.from.length > 1 ? r.from.replace(/\/+$/, "") : r.from;
          lines.push(`${from} ${r.to} ${r.status}`);
          if (from !== "/") lines.push(`${from}/ ${r.to} ${r.status}`);
        }
        const managed = lines.length
          ? `\n# Managed through the site content API (/api/site/redirects).\n${lines.join("\n")}\n`
          : "";
        await writeFile(new URL("_redirects", dir), template.replaceAll("{{APP_URL}}", APP_URL) + managed);
      },
    },
  };
}

// Static output for Cloudflare Pages. The logged-in -> dashboard redirect is
// handled by a Cloudflare Pages Function in `functions/_middleware.ts`.
export default defineConfig({
  // refocus.co.in by default; the US build sets PUBLIC_SITE_URL=https://joinrefocus.com.
  site: (process.env.PUBLIC_SITE_URL || "https://refocus.co.in").replace(/\/+$/, ""),
  output: "static",
  trailingSlash: "never",
  build: {
    // Emit `about.html` (served at `/about`) instead of `about/index.html`
    // so URLs avoid trailing-slash 308 redirects on Cloudflare Pages.
    format: "file",
  },
  integrations: [react(), domainRedirects()],
  image: {
    // Images uploaded through the site content API live on Vercel Blob; they
    // are optimised (AVIF/WebP, srcset) at build time like local images.
    remotePatterns: [{ protocol: "https", hostname: "**.public.blob.vercel-storage.com" }],
  },
});
