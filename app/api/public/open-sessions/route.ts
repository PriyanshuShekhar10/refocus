import { NextRequest, NextResponse } from "next/server";
import type { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { checkRateLimit, getClientIp, rateLimitedResponse } from "@/lib/ratelimit";

type DbSession = {
  _id: ObjectId;
  start_time: Date;
  end_time: Date;
  duration_min: number;
  session_type?: string;
};

const DEFAULT_DAYS = 7;
const MAX_DAYS = 14;
const MAX_SESSIONS = 200;

/**
 * GET /api/public/open-sessions?days=7
 *
 * Signed-out, read-only list of upcoming open sessions (someone is waiting for
 * a partner). Lets the mobile app show the schedule before sign-up (App Store
 * guideline 5.1.1(v)). Returns times and session details only: no names,
 * avatars or user ids.
 */
export async function GET(req: NextRequest) {
  const rl = await checkRateLimit(`public-open-sessions:${getClientIp(req)}`, "api");
  if (!rl.success) return rateLimitedResponse(rl);

  const requested = Number(req.nextUrl.searchParams.get("days"));
  const days =
    Number.isFinite(requested) && requested > 0
      ? Math.min(Math.floor(requested), MAX_DAYS)
      : DEFAULT_DAYS;

  const now = new Date();
  const until = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

  const db = await getDb();
  const sessions = await db
    .collection<DbSession>("sessions")
    .find(
      {
        review_solo: { $ne: true },
        start_time: { $gt: now, $lt: until },
        $or: [
          { participant_count: { $lt: 2 } },
          {
            participant_count: { $exists: false },
            $or: [
              { session_participants: { $exists: false } },
              { "session_participants.1": { $exists: false } },
            ],
          },
        ],
      },
      { projection: { start_time: 1, end_time: 1, duration_min: 1, session_type: 1 } },
    )
    .sort({ start_time: 1 })
    .limit(MAX_SESSIONS)
    .toArray();

  return NextResponse.json(
    {
      sessions: sessions.map((s) => ({
        id: String(s._id),
        start: new Date(s.start_time).toISOString(),
        end: new Date(s.end_time).toISOString(),
        durationMin: s.duration_min,
        type: s.session_type ?? "focus",
      })),
    },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } },
  );
}
