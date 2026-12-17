import { NextRequest, NextResponse } from "next/server";
import { unauthorizedCronResponse, verifyCronSecret } from "@/lib/cronAuth";
import { COLLECTIONS } from "@/lib/site/constants";
import { triggerSiteDeploy } from "@/lib/site/deploy";
import { siteDb } from "@/lib/site/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Rebuilds the site when a scheduled post's publishAt has passed. */
export async function GET(req: NextRequest) {
  if (!verifyCronSecret(req)) return unauthorizedCronResponse();
  try {
    const db = await siteDb();
    const now = new Date();
    const due = await db
      .collection(COLLECTIONS.posts)
      .find({ status: "scheduled", deletedAt: null, scheduledBuiltAt: { $in: [null, undefined] } }, { projection: { publishAt: 1 } })
      .toArray();
    const ready = due.filter((d) => typeof d.publishAt === "string" && new Date(d.publishAt) <= now);
    if (!ready.length) return NextResponse.json({ ok: true, due: 0 });
    const deploy = await triggerSiteDeploy();
    if (deploy.ok) {
      await db
        .collection(COLLECTIONS.posts)
        .updateMany({ _id: { $in: ready.map((d) => d._id) } }, { $set: { scheduledBuiltAt: now } });
    }
    return NextResponse.json({ ok: deploy.ok, due: ready.length, error: deploy.error });
  } catch (err) {
    console.error("[cron] site-scheduled failed:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
