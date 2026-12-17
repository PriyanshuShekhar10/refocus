import { requireSiteKey } from "@/lib/site/auth";
import { deployAfterWrite } from "@/lib/site/deploy";
import { errorResponse } from "@/lib/site/errors";
import { json, readJson, writeFlags } from "@/lib/site/http";
import { listRedirects, upsertRedirect } from "@/lib/site/redirects";
import { siteDb } from "@/lib/site/store";
import { isPathLive } from "@/lib/site/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const shape = (r: { _id: unknown; [k: string]: unknown }) => {
  const { _id, ...rest } = r;
  return { id: String(_id), ...rest };
};

/** GET: every redirect. POST { from, to, status?, note? }: create or replace the redirect for `from`. */
export async function GET(req: Request) {
  const auth = await requireSiteKey(req, "read");
  if (!auth.ok) return auth.response;
  try {
    const db = await siteDb();
    return json({ redirects: (await listRedirects(db)).map(shape) });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(req: Request) {
  const auth = await requireSiteKey(req, "publish");
  if (!auth.ok) return auth.response;
  try {
    const db = await siteDb();
    const body = await readJson(req);
    const flags = writeFlags(req);
    const { redirect, collapsed } = await upsertRedirect(db, body, {
      by: auth.caller.keyName,
      isLive: (p) => isPathLive(db, p),
    });
    return json(
      { ok: true, redirect: shape(redirect), collapsed, deploy: await deployAfterWrite(flags.deploy) },
      201,
    );
  } catch (err) {
    return errorResponse(err);
  }
}
