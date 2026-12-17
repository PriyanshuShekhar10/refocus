import { requireSiteKey } from "@/lib/site/auth";
import { COLLECTIONS, LIMITS } from "@/lib/site/constants";
import { errorResponse, SiteError } from "@/lib/site/errors";
import { json, readJson } from "@/lib/site/http";
import { fetchImage, serializeMedia, storeImage, type MediaDoc } from "@/lib/site/media";
import { siteDb } from "@/lib/site/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET: list uploaded images (?q, page, pageSize).
 * POST multipart/form-data { file, alt, title?, caption? } (up to 4 MB), or
 * JSON { url, alt, title?, caption? } to import an https image (up to 10 MB).
 * Returns the stored image with its URL, width and height, ready for an
 * `image` block or `coverImage`.
 */
export async function GET(req: Request) {
  const auth = await requireSiteKey(req, "read");
  if (!auth.ok) return auth.response;
  try {
    const db = await siteDb();
    const q = new URL(req.url).searchParams;
    const pageSize = Math.min(Math.max(Number(q.get("pageSize") ?? 50) || 50, 1), LIMITS.pageSize);
    const page = Math.max(Number(q.get("page") ?? 1) || 1, 1);
    const filter: Record<string, unknown> = {};
    const term = q.get("q");
    if (term) {
      const rx = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").slice(0, 100), "i");
      filter.$or = [{ alt: rx }, { title: rx }, { pathname: rx }];
    }
    const col = db.collection<MediaDoc>(COLLECTIONS.media);
    const [items, total] = await Promise.all([
      col.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).toArray(),
      col.countDocuments(filter),
    ]);
    return json({ items: items.map(serializeMedia), total, page, pageSize });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(req: Request) {
  const auth = await requireSiteKey(req, "media");
  if (!auth.ok) return auth.response;
  try {
    const db = await siteDb();
    const type = req.headers.get("content-type") ?? "";
    let buf: Buffer;
    let meta: { filename?: string; alt?: string; title?: string; caption?: string };
    if (type.startsWith("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) throw new SiteError(400, 'Send the image as a "file" field');
      if (file.size > LIMITS.mediaUploadBytes) {
        throw new SiteError(413, 'Uploads are limited to 4 MB; for larger images send JSON { "url": "https://…" } instead');
      }
      buf = Buffer.from(await file.arrayBuffer());
      meta = {
        filename: file.name,
        alt: String(form.get("alt") ?? ""),
        title: form.get("title") ? String(form.get("title")) : undefined,
        caption: form.get("caption") ? String(form.get("caption")) : undefined,
      };
    } else {
      const body = await readJson(req);
      if (typeof body.url !== "string") throw new SiteError(400, 'Send multipart "file" or JSON { "url": "https://…" }');
      buf = await fetchImage(body.url);
      meta = {
        filename: new URL(body.url).pathname.split("/").pop(),
        alt: typeof body.alt === "string" ? body.alt : "",
        title: typeof body.title === "string" ? body.title : undefined,
        caption: typeof body.caption === "string" ? body.caption : undefined,
      };
    }
    const doc = await storeImage(db, buf, { ...meta, by: auth.caller.keyName });
    return json(
      {
        ok: true,
        media: serializeMedia(doc),
        image: { src: doc.url, alt: doc.alt, width: doc.width ?? undefined, height: doc.height ?? undefined },
        ...(doc.alt ? {} : { warning: "No alt text. Add it when you use the image (alt is required unless decorative: true)." }),
      },
      201,
    );
  } catch (err) {
    return errorResponse(err);
  }
}
