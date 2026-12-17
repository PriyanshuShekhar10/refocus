import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { generateApiKey, type ApiKeyDoc } from "@/lib/site/auth";
import { API_SCOPES, COLLECTIONS, type ApiScope } from "@/lib/site/constants";
import { errorResponse, SiteError } from "@/lib/site/errors";
import { readJson } from "@/lib/site/http";
import { siteDb } from "@/lib/site/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Admin-only (signed-in dashboard admin). GET lists keys (never the secret).
 * POST { name, scopes? } creates a key and returns the secret once.
 */
export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    const db = await siteDb();
    const keys = await db.collection<ApiKeyDoc>(COLLECTIONS.keys).find({}, { projection: { sha256: 0 } }).sort({ createdAt: -1 }).toArray();
    return NextResponse.json({ keys: keys.map(({ _id, ...k }) => ({ id: String(_id), ...k })) });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(req: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  try {
    const body = await readJson(req);
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
    if (!name) throw new SiteError(400, 'Give the key a "name" (who or what uses it)');
    const scopes = (Array.isArray(body.scopes) ? body.scopes : API_SCOPES) as ApiScope[];
    const bad = scopes.filter((s) => !(API_SCOPES as readonly string[]).includes(s));
    if (bad.length || !scopes.length) throw new SiteError(400, `scopes must be some of: ${API_SCOPES.join(", ")}`);
    const db = await siteDb();
    const col = db.collection<ApiKeyDoc>(COLLECTIONS.keys);
    if (await col.findOne({ name, revokedAt: null })) throw new SiteError(409, "An active key already has that name");
    const { key, sha256, prefix } = generateApiKey();
    const doc: ApiKeyDoc = { name, sha256, prefix, scopes: [...new Set(scopes)], createdAt: new Date(), createdBy: guard.admin.email, revokedAt: null };
    const res = await col.insertOne(doc);
    return NextResponse.json(
      { ok: true, id: String(res.insertedId), name, prefix, scopes: doc.scopes, key, note: "Store this key now; it can't be shown again." },
      { status: 201 },
    );
  } catch (err) {
    return errorResponse(err);
  }
}
