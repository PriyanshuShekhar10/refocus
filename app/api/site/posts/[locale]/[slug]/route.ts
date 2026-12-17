import { handleItem } from "@/lib/site/handlers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ locale: string; slug: string }> };

/** One post: GET, PUT (replace), PATCH (change some fields), DELETE (soft; ?hard=true to purge). */
async function handle(req: Request, { params }: Ctx) {
  const { locale, slug } = await params;
  return handleItem(req, "post", locale, slug);
}
export { handle as GET, handle as PUT, handle as PATCH, handle as DELETE };
