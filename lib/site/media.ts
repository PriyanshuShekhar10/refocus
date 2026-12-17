import { ObjectId, type Db } from "mongodb";
import { del, put } from "@vercel/blob";
import { imageSize } from "image-size";
import { COLLECTIONS, LIMITS } from "./constants";
import { SiteError } from "./errors";
import { slugify } from "@/lib/blogPosts";

/**
 * Images for pages and posts, stored on Vercel Blob (public). Width and
 * height are read from the file so the site can reserve space (no layout
 * shift) and Astro can produce optimised AVIF/WebP sizes at build time.
 */

export type MediaDoc = {
  _id: ObjectId;
  url: string;
  pathname: string;
  alt: string;
  title?: string;
  caption?: string;
  width: number | null;
  height: number | null;
  mime: string;
  bytes: number;
  createdAt: Date;
  updatedAt: Date;
  createdBy?: string;
};

const MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
  "image/svg+xml": "svg",
};

export const MEDIA_TYPES = Object.keys(MIME_EXT);

/** Sniff the real type from the bytes; never trust the declared one alone. */
export function sniffImage(buf: Buffer): { mime: string; width: number | null; height: number | null } {
  const head = buf.subarray(0, 512).toString("utf8").trimStart().toLowerCase();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) {
    const svg = buf.toString("utf8");
    if (/<script|<foreignobject|\son[a-z]+\s*=|javascript:|<iframe|<embed|<object/i.test(svg)) {
      throw new SiteError(400, "SVG contains scripts, event handlers or embedded content");
    }
    let width: number | null = null;
    let height: number | null = null;
    try {
      const size = imageSize(buf);
      width = size.width ?? null;
      height = size.height ?? null;
    } catch {
      /* dimensions optional for SVG */
    }
    return { mime: "image/svg+xml", width, height };
  }
  let size;
  try {
    size = imageSize(buf);
  } catch {
    throw new SiteError(400, "Not a supported image (png, jpeg, webp, avif, gif or svg)");
  }
  const mime =
    size.type === "jpg" ? "image/jpeg" : size.type === "png" ? "image/png" : size.type === "webp" ? "image/webp"
      : size.type === "gif" ? "image/gif" : size.type === "heif" ? "image/avif" : "";
  if (!mime) throw new SiteError(400, `Unsupported image type "${size.type}"`);
  return { mime, width: size.width ?? null, height: size.height ?? null };
}

export async function storeImage(
  db: Db,
  buf: Buffer,
  meta: { filename?: string; alt?: string; title?: string; caption?: string; by?: string },
): Promise<MediaDoc> {
  if (buf.length === 0) throw new SiteError(400, "Empty file");
  if (buf.length > LIMITS.mediaImportBytes) throw new SiteError(413, "Image is larger than 10 MB");
  const { mime, width, height } = sniffImage(buf);
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new SiteError(503, "Image storage isn't configured (BLOB_READ_WRITE_TOKEN)");
  const base = slugify((meta.filename ?? "image").replace(/\.[a-z0-9]+$/i, "")) || "image";
  const pathname = `site/${base}-${Date.now().toString(36)}.${MIME_EXT[mime]}`;
  const blob = await put(pathname, buf, {
    access: "public",
    token,
    contentType: mime,
    cacheControlMaxAge: 31536000,
  });
  const now = new Date();
  const doc: MediaDoc = {
    _id: new ObjectId(),
    url: blob.url,
    pathname: blob.pathname,
    alt: (meta.alt ?? "").trim().slice(0, 300),
    ...(meta.title ? { title: meta.title.trim().slice(0, 300) } : {}),
    ...(meta.caption ? { caption: meta.caption.trim().slice(0, 600) } : {}),
    width,
    height,
    mime,
    bytes: buf.length,
    createdAt: now,
    updatedAt: now,
    createdBy: meta.by,
  };
  await db.collection<MediaDoc>(COLLECTIONS.media).insertOne(doc);
  return doc;
}

/** Download an https image (for importing from another site). */
export async function fetchImage(url: string): Promise<Buffer> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new SiteError(400, "url must be a valid https URL");
  }
  if (parsed.protocol !== "https:") throw new SiteError(400, "url must be https");
  const res = await fetch(parsed, { redirect: "follow", signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new SiteError(502, `Couldn't download the image (HTTP ${res.status})`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > LIMITS.mediaImportBytes) throw new SiteError(413, "Image is larger than 10 MB");
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > LIMITS.mediaImportBytes) throw new SiteError(413, "Image is larger than 10 MB");
  return buf;
}

/** Pages and posts whose content mentions this image URL. */
export async function mediaUsage(db: Db, url: string): Promise<string[]> {
  const used: string[] = [];
  for (const [col, key] of [[COLLECTIONS.posts, "slug"], [COLLECTIONS.pages, "path"]] as const) {
    const docs = await db.collection(col).find({ deletedAt: null }).toArray();
    for (const d of docs) {
      if (JSON.stringify(d).includes(url)) used.push(`${col === COLLECTIONS.posts ? "post" : "page"} ${d.locale}:${d[key]}`);
    }
  }
  const settings = await db.collection(COLLECTIONS.settings).find({}).toArray();
  for (const s of settings) if (JSON.stringify(s).includes(url)) used.push(`settings ${s.locale}`);
  return used;
}

export async function deleteImage(db: Db, doc: MediaDoc): Promise<void> {
  await db.collection(COLLECTIONS.media).deleteOne({ _id: doc._id });
  await del(doc.url, { token: process.env.BLOB_READ_WRITE_TOKEN }).catch((err) => {
    console.error("[site-media] blob delete failed:", err);
  });
}

export function serializeMedia(doc: MediaDoc) {
  const { _id, ...rest } = doc;
  return { id: String(_id), ...JSON.parse(JSON.stringify(rest)) };
}
