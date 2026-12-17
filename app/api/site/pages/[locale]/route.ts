import { handleItem } from "@/lib/site/handlers";
import { errorResponse } from "@/lib/site/errors";
import { pagePathParam } from "@/lib/site/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ locale: string }> };

/** One page, addressed as ?path=/features: GET, PUT, PATCH, DELETE. */
async function handle(req: Request, { params }: Ctx) {
  const { locale } = await params;
  try {
    return await handleItem(req, "page", locale, pagePathParam(req));
  } catch (err) {
    return errorResponse(err);
  }
}
export { handle as GET, handle as PUT, handle as PATCH, handle as DELETE };
