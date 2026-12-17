import { handleAction } from "@/lib/site/handlers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ locale: string; slug: string; action: string[] }> };

/**
 * publish, unpublish, duplicate, restore, revisions[/N[/restore]],
 * blocks[/id[/move]] and blocks/reorder for one post.
 */
async function handle(req: Request, { params }: Ctx) {
  const { locale, slug, action } = await params;
  return handleAction(req, "post", locale, slug, action);
}
export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
