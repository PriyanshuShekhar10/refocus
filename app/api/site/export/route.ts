import { gzipSync } from "node:zlib";
import { NextResponse } from "next/server";
import { buildExport } from "@/lib/site/export";
import { errorResponse } from "@/lib/site/errors";
import { siteDb } from "@/lib/site/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Public, read-only: the published content of refocus.co.in in a fixed
 * order. The marketing site's build reads this. Drafts and deleted content
 * are never included. Sent gzipped (to clients that accept it) so the whole
 * site stays well under the function response size limit as it grows.
 */
export async function GET(req: Request) {
  try {
    const db = await siteDb();
    const body = JSON.stringify(await buildExport(db));
    const headers: Record<string, string> = {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    };
    if (/\bgzip\b/.test(req.headers.get("accept-encoding") ?? "")) {
      return new NextResponse(gzipSync(body), { headers: { ...headers, "Content-Encoding": "gzip", Vary: "Accept-Encoding" } });
    }
    return new NextResponse(body, { headers });
  } catch (err) {
    return errorResponse(err);
  }
}
