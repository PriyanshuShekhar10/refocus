// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import { readFile, writeFile } from "node:fs/promises";

// Dashboard origin for this build (refocus.co.in → dashboard.refocus.co.in,
// joinrefocus.com → dashboard.joinrefocus.com).
const APP_URL = (process.env.PUBLIC_APP_URL || "https://dashboard.refocus.co.in").replace(/\/+$/, "");

/** Writes dist/_redirects from redirects.template for this build's dashboard. */
function domainRedirects() {
  return {
    name: "refocus-domain-redirects",
    hooks: {
      "astro:build:done": async ({ dir }) => {
        const template = await readFile(new URL("./redirects.template", import.meta.url), "utf8");
        await writeFile(new URL("_redirects", dir), template.replaceAll("{{APP_URL}}", APP_URL));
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
});
