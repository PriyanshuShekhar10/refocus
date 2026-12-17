import { ObjectId } from "mongodb";
import { requireSiteKey } from "@/lib/site/auth";
import { COLLECTIONS } from "@/lib/site/constants";
import { errorResponse, SiteError } from "@/lib/site/errors";
import { json, readJson } from "@/lib/site/http";
import { deleteImage, mediaUsage, serializeMedia, type MediaDoc } from "@/lib/site/media";
import { siteDb } from "@/lib/site/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET one image (with where it's used), PATCH { alt?, title?, caption? }, or
 * DELETE (refused while a page or post uses it unless ?force=true).
 */
async function handle(req: Request, { params }: Ctx) {
  const scope = req.method === "GET" ? "read" : req.method === "DELETE" ? "delete" : "media";
  const auth = await requireSiteKey(req, scope);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    if (!ObjectId.isValid(id)) throw new SiteError(400, "Invalid id");
    const db = await siteDb();
    const col = db.collection<MediaDoc>(COLLECTIONS.media);
    const doc = await col.findOne({ _id: new ObjectId(id) });
    if (!doc) throw new SiteError(404, "No such image");
    if (req.method === "GET") {
      return json({ media: serializeMedia(doc), usedBy: await mediaUsage(db, doc.url) });
    }
    if (req.method === "PATCH") {
      const body = await readJson(req);
      const set: Record<string, unknown> = { updatedAt: new Date() };
      for (const [k, max] of [["alt", 300], ["title", 300], ["caption", 600]] as const) {
        if (typeof body[k] === "string") set[k] = (body[k] as string).trim().slice(0, max);
      }
      await col.updateOne({ _id: doc._id }, { $set: set });
      const updated = (await col.findOne({ _id: doc._id }))!;
      return json({
        ok: true,
        media: serializeMedia(updated),
        note: "This updates the library entry. Pages keep the alt text they were saved with; edit the block to change it there.",
      });
    }
    if (req.method === "DELETE") {
      const usedBy = await mediaUsage(db, doc.url);
      const force = new URL(req.url).searchParams.get("force") === "true";
      if (usedBy.length && !force) {
        throw new SiteError(409, "This image is still used; remove it from these first or pass ?force=true", usedBy);
      }
      await deleteImage(db, doc);
      return json({ ok: true, deleted: true });
    }
    return json({ error: "Method not allowed" }, 405);
  } catch (err) {
    return errorResponse(err);
  }
}
export { handle as GET, handle as PATCH, handle as DELETE };
