import { ObjectId } from "mongodb";
import { requireSiteKey } from "@/lib/site/auth";
import { COLLECTIONS } from "@/lib/site/constants";
import { deployAfterWrite } from "@/lib/site/deploy";
import { errorResponse, SiteError } from "@/lib/site/errors";
import { json, readJson, writeFlags } from "@/lib/site/http";
import { deleteRedirect, upsertRedirect } from "@/lib/site/redirects";
import { siteDb } from "@/lib/site/store";
import { isPathLive } from "@/lib/site/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH { from?, to?, status?, note? } or DELETE one redirect. */
async function handle(req: Request, { params }: Ctx) {
  const auth = await requireSiteKey(req, req.method === "DELETE" ? "delete" : "publish");
  if (!auth.ok) return auth.response;
  try {
    const { id } = await params;
    if (!ObjectId.isValid(id)) throw new SiteError(400, "Invalid id");
    const db = await siteDb();
    const col = db.collection(COLLECTIONS.redirects);
    const current = await col.findOne({ _id: new ObjectId(id) });
    if (!current) throw new SiteError(404, "No such redirect");
    const flags = writeFlags(req);
    if (req.method === "DELETE") {
      await deleteRedirect(db, id);
      return json({ ok: true, deleted: true, deploy: await deployAfterWrite(flags.deploy) });
    }
    if (req.method !== "PATCH" && req.method !== "PUT") return json({ error: "Method not allowed" }, 405);
    const body = await readJson(req);
    const next = { from: current.from, to: current.to, status: current.status, note: current.note, ...body };
    if (next.from !== current.from) await col.deleteOne({ _id: current._id });
    const { redirect, collapsed } = await upsertRedirect(db, next, {
      by: auth.caller.keyName,
      isLive: (p) => isPathLive(db, p),
    });
    const { _id, ...rest } = redirect;
    return json({ ok: true, redirect: { id: String(_id), ...rest }, collapsed, deploy: await deployAfterWrite(flags.deploy) });
  } catch (err) {
    return errorResponse(err);
  }
}
export { handle as PATCH, handle as PUT, handle as DELETE };
