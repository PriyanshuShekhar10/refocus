/**
 * Small client for the dashboard's site content API, used by scripts that
 * publish content (e.g. generate-post.mjs).
 *
 * SITE_API_URL  dashboard base URL (default https://dashboard.refocus.co.in)
 * SITE_API_KEY  a site API key with the write + publish (+ media) scopes
 */
import { readFile } from "node:fs/promises";

export const SITE_API_URL = (process.env.SITE_API_URL || "https://dashboard.refocus.co.in").replace(/\/+$/, "");
const SNAPSHOT = new URL("../../src/generated/site-content.json", import.meta.url);

export function siteApiKey() {
  return (process.env.SITE_API_KEY || "").trim();
}

async function call(path, init = {}) {
  const key = siteApiKey();
  if (!key) throw new Error("SITE_API_KEY is not set");
  const res = await fetch(`${SITE_API_URL}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, ...(init.headers || {}) },
    signal: AbortSignal.timeout(120_000),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function failure(what, { status, data }) {
  const details = Array.isArray(data?.details) ? `: ${data.details.join("; ")}` : "";
  return new Error(`${what} failed (HTTP ${status}): ${data?.error || "unknown error"}${details}`);
}

/**
 * Published posts for a locale, from the build snapshot when there is one
 * (npm run dev/build write it), otherwise straight from the export.
 */
export async function loadPublishedPosts(locale) {
  let data;
  try {
    data = JSON.parse(await readFile(SNAPSHOT, "utf8"));
  } catch {
    const res = await fetch(`${SITE_API_URL}/api/site/export`, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`Could not load existing posts: export returned HTTP ${res.status}`);
    data = await res.json();
  }
  return (data.posts || []).filter((p) => p.locale === locale);
}

/** Upload an image; returns { src, width, height }. */
export async function uploadImage(bytes, { filename, alt }) {
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: "image/png" }), filename);
  if (alt) form.append("alt", alt);
  const res = await call("/api/site/media", { method: "POST", body: form });
  if (res.status !== 201) throw failure("Image upload", res);
  return res.data.image;
}

/**
 * Create a post. Returns { ok: true, post, deploy } or { ok: false, conflict }
 * when the slug is taken (so the caller can pick another).
 */
export async function createPost(post) {
  const res = await call("/api/site/posts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(post),
  });
  if (res.status === 201) return { ok: true, post: res.data.post, deploy: res.data.deploy };
  if (res.status === 409) return { ok: false, conflict: res.data?.error || "slug taken" };
  throw failure("Publishing the post", res);
}
