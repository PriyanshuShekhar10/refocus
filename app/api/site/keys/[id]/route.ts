import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { COLLECTIONS } from "@/lib/site/constants";
import { errorResponse, SiteError } from "@/lib/site/errors";
import { siteDb } from "@/lib/site/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Admin-only: revoke a key. It stops working immediately. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    const { id } = await params;
    if (!ObjectId.isValid(id)) throw new SiteError(400, "Invalid id");
    const db = await siteDb();
    const res = await db
      .collection(COLLECTIONS.keys)
      .updateOne({ _id: new ObjectId(id), revokedAt: null }, { $set: { revokedAt: new Date(), revokedBy: guard.admin.email } });
    if (res.matchedCount === 0) throw new SiteError(404, "No active key with that id");
    return NextResponse.json({ ok: true, revoked: true });
  } catch (err) {
    return errorResponse(err);
  }
}
