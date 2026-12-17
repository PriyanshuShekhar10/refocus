#!/usr/bin/env node
/**
 * Fetches the site's content (pages, posts, settings, redirects) from the
 * dashboard's content API into src/generated/site-content.json before a
 * build. One fetch = one consistent snapshot for the whole build.
 *
 * If the fetch fails the build fails, so Cloudflare keeps serving the last
 * good version instead of a site with missing pages.
 *
 * SITE_CONTENT_FILE=path  use a local export instead (tests, offline work)
 * SITE_CONTENT_URL=url    another export endpoint (e.g. a local dashboard)
 */
import { mkdir, readFile, writeFile, access } from "node:fs/promises";

const OUT = new URL("../../src/generated/site-content.json", import.meta.url);
const URL_ = process.env.SITE_CONTENT_URL || "https://dashboard.refocus.co.in/api/site/export";
const isDev = process.argv.includes("--dev");

function check(data) {
  if (!data || data.schemaVersion !== 1 || !Array.isArray(data.posts) || !Array.isArray(data.pages)) {
    throw new Error("Unexpected export format");
  }
  if (data.pages.length === 0) throw new Error("Export has no pages; refusing to build an empty site");
  // A half-imported or wiped database must never replace the live site.
  if (!data.pages.some((p) => p.locale === "en" && p.path === "/")) {
    throw new Error("Export has no English homepage; refusing to build");
  }
  if (!data.posts.some((p) => p.locale === "en")) {
    throw new Error("Export has no English blog posts; refusing to build");
  }
  if (!data.settings || !data.settings.en) throw new Error("Export has no English site settings; refusing to build");
  return data;
}

async function main() {
  let data;
  if (process.env.SITE_CONTENT_FILE) {
    data = check(JSON.parse(await readFile(process.env.SITE_CONTENT_FILE, "utf8")));
    console.log(`[cms] using ${process.env.SITE_CONTENT_FILE}`);
  } else {
    try {
      const res = await fetch(URL_, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`${URL_} returned HTTP ${res.status}`);
      data = check(await res.json());
    } catch (err) {
      // In dev, fall back to the last snapshot so the site still runs offline.
      if (isDev && (await access(OUT).then(() => true, () => false))) {
        console.warn(`[cms] ${err.message}; using the previous snapshot`);
        return;
      }
      throw err;
    }
  }
  await mkdir(new URL(".", OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(data));
  console.log(`[cms] ${data.pages.length} pages, ${data.posts.length} posts, ${data.redirects.length} redirects`);
}

main().catch((err) => {
  console.error(`[cms] could not load site content: ${err.message}`);
  process.exit(1);
});
