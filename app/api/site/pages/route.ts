import { handleCollection } from "@/lib/site/handlers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET: list pages (?locale, status, template, q, deleted, full, page, pageSize). POST: create a page. */
export const GET = (req: Request) => handleCollection(req, "page");
export const POST = (req: Request) => handleCollection(req, "page");
