import { handleAction } from "@/lib/site/handlers";
import { errorResponse } from "@/lib/site/errors";
import { pagePathParam } from "@/lib/site/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ locale: string; action: string[] }> };

/** Page actions (same as posts), addressed as ?path=/features. */
async function handle(req: Request, { params }: Ctx) {
  const { locale, action } = await params;
  try {
    return await handleAction(req, "page", locale, pagePathParam(req), action);
  } catch (err) {
    return errorResponse(err);
  }
}
export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
