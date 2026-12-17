import { requireSiteKey } from "@/lib/site/auth";
import { errorResponse } from "@/lib/site/errors";
import { json } from "@/lib/site/http";
import { triggerSiteDeploy } from "@/lib/site/deploy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Rebuild and redeploy refocus.co.in now (e.g. after a batch of ?deploy=false edits). */
export async function POST(req: Request) {
  const auth = await requireSiteKey(req, "publish");
  if (!auth.ok) return auth.response;
  try {
    const res = await triggerSiteDeploy();
    if (!res.ok) return json({ ok: false, error: res.error }, 502);
    return json({ ok: true, message: "Rebuild started; changes are live in about 2–3 minutes. Track it at GET /api/site/build-status." });
  } catch (err) {
    return errorResponse(err);
  }
}
