import { requireSiteKey } from "@/lib/site/auth";
import { errorResponse } from "@/lib/site/errors";
import { json } from "@/lib/site/http";
import { getBuildStatus } from "@/lib/site/deploy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The last few site builds: queued / in_progress / completed, and whether they succeeded. */
export async function GET(req: Request) {
  const auth = await requireSiteKey(req, "read");
  if (!auth.ok) return auth.response;
  try {
    const res = await getBuildStatus();
    return res.ok ? json({ runs: res.runs }) : json({ error: res.error }, 502);
  } catch (err) {
    return errorResponse(err);
  }
}
