// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import { readFile, writeFile, readdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

// Dashboard origin for this build (refocus.co.in → dashboard.refocus.co.in,
// joinrefocus.com → dashboard.joinrefocus.com).
const APP_URL = (process.env.PUBLIC_APP_URL || "https://dashboard.refocus.co.in").replace(/\/+$/, "");

const IS_US_BUILD = process.env.PUBLIC_SITE_LOCALE === "en-US";
const PRIMARY_ORIGIN = "https://refocus.co.in";

// Keep in sync with US_PAGES in src/lib/site.ts (plus the error pages).
const US_KEEP = new Set(["index.html", "pricing.html", "about.html", "contact.html", "404.html", "500.html"]);
// Whole sections that only exist on refocus.co.in.
const US_SPLAT_SECTIONS = ["blog", "id", "fil", "vi", "de"];
// Generated non-HTML files that describe refocus.co.in's content.
const US_DROP_FILES = ["rss.xml", "llms.txt", "llms-full.txt"];

async function listHtml(root, rel = "") {
  const out = [];
  for (const entry of await readdir(path.join(root, rel), { withFileTypes: true })) {
    const child = path.posix.join(rel, entry.name);
    if (entry.isDirectory()) out.push(...(await listHtml(root, child)));
    else if (entry.name.endsWith(".html")) out.push(child);
  }
  return out;
}

/**
 * joinrefocus.com serves only its own pages (src/components/us). Delete every
 * other built page and 301 it to the same path on refocus.co.in, so the two
 * domains never serve duplicate content. Returns the extra _redirects lines.
 */
async function pruneUsBuild(root) {
  const lines = ["", "# --- joinrefocus.com: pages that only exist on refocus.co.in ---"];
  for (const section of US_SPLAT_SECTIONS) {
    await rm(path.join(root, section), { recursive: true, force: true });
    await rm(path.join(root, `${section}.html`), { force: true });
    // Drop a trailing slash in the same hop; refocus.co.in would 308 it again.
    lines.push(`/${section}/ ${PRIMARY_ORIGIN}/${section} 301`);
    lines.push(`/${section}/:a/ ${PRIMARY_ORIGIN}/${section}/:a 301`);
    lines.push(`/${section}/:a/:b/ ${PRIMARY_ORIGIN}/${section}/:a/:b 301`);
    lines.push(`/${section} ${PRIMARY_ORIGIN}/${section} 301`);
    lines.push(`/${section}/* ${PRIMARY_ORIGIN}/${section}/:splat 301`);
  }
  for (const file of await listHtml(root)) {
    if (US_KEEP.has(file)) continue;
    await rm(path.join(root, file), { force: true });
    const route = `/${file.replace(/\.html$/, "").replace(/(^|\/)index$/, "")}`;
    lines.push(`${route} ${PRIMARY_ORIGIN}${route} 301`);
  }
  for (const file of US_DROP_FILES) {
    await rm(path.join(root, file), { force: true });
    lines.push(`/${file} ${PRIMARY_ORIGIN}/${file} 301`);
  }
  return lines.join("\n") + "\n";
}

/** Writes dist/_redirects from redirects.template for this build's dashboard. */
function domainRedirects() {
  return {
    name: "refocus-domain-redirects",
    hooks: {
      "astro:build:done": async ({ dir }) => {
        const template = await readFile(new URL("./redirects.template", import.meta.url), "utf8");
        let redirects = template.replaceAll("{{APP_URL}}", APP_URL);
        if (IS_US_BUILD) redirects += await pruneUsBuild(fileURLToPath(dir));
        await writeFile(new URL("_redirects", dir), redirects);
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
