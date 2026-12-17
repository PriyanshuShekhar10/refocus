import { handleCollection } from "@/lib/site/handlers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET: list posts (?locale, status, category, tag, q, deleted, full, page, pageSize). POST: create a post. */
export const GET = (req: Request) => handleCollection(req, "post");
export const POST = (req: Request) => handleCollection(req, "post");
