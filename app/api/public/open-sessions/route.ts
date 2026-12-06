import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { checkRateLimit, getClientIp, rateLimitedResponse } from "@/lib/ratelimit";
import { readStoredPublicAttendance } from "@/lib/sessionAttendanceQuery";

type DbSession = {
  _id: ObjectId;
  owner_id: string;
  start_time: Date;
  end_time: Date;
  duration_min: number;
  session_type?: string;
  participant_count?: number;
  session_participants?: Array<{ user_id: string; joined_at: Date | string }>;
};

type DbUser = {
  _id: ObjectId;
  name?: string | null;
  firstname?: string | null;
  lastname?: string | null;
  username?: string | null;
  image?: string | null;
  avatar_url?: string | null;
  publicAttendance?: { percent: number; booked: number; attended: number } | null;
  publicAttendanceAt?: Date | string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DAYS = 7;
const MAX_DAYS = 14;
const MAX_SESSIONS = 200;

/**
 * GET /api/public/open-sessions?from=ISO&to=ISO   (or ?days=7)
 *
 * Signed-out, read-only list of upcoming open sessions (someone is waiting for
 * a partner), so the mobile app can be browsed as a guest (App Store guideline
 * 5.1.1(v)). Each session carries what a signed-in member sees on the agenda
 * card: the host's name, username, photo and attendance. Never emails, bios or
 * anything about booked sessions.
 */
export async function GET(req: NextRequest) {
  const rl = await checkRateLimit(`public-open-sessions:${getClientIp(req)}`, "api");
  if (!rl.success) return rateLimitedResponse(rl);

  const now = new Date();
  const params = req.nextUrl.searchParams;
  const fromParam = params.get("from") ? new Date(params.get("from") as string) : null;
  const toParam = params.get("to") ? new Date(params.get("to") as string) : null;
  const requestedDays = Number(params.get("days"));
  const days =
    Number.isFinite(requestedDays) && requestedDays > 0
      ? Math.min(Math.floor(requestedDays), MAX_DAYS)
      : DEFAULT_DAYS;

  const from =
    fromParam && !Number.isNaN(fromParam.getTime()) && fromParam > now ? fromParam : now;
  const horizon = new Date(now.getTime() + MAX_DAYS * DAY_MS);
  let to =
    toParam && !Number.isNaN(toParam.getTime()) ? toParam : new Date(from.getTime() + days * DAY_MS);
  if (to > horizon) to = horizon;
  if (to <= from) return NextResponse.json({ sessions: [] });

  const db = await getDb();
  const docs = await db
    .collection<DbSession>("sessions")
    .find(
      {
        review_solo: { $ne: true },
        start_time: { $gt: from, $lt: to },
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
      {
        projection: {
          owner_id: 1,
          start_time: 1,
          end_time: 1,
          duration_min: 1,
          session_type: 1,
          participant_count: 1,
          "session_participants.user_id": 1,
          "session_participants.joined_at": 1,
        },
      },
    )
    .sort({ start_time: 1 })
    .limit(MAX_SESSIONS)
    .toArray();

  const ids = [
    ...new Set(
      docs.flatMap((s) => [String(s.owner_id), ...(s.session_participants ?? []).map((p) => String(p.user_id))]),
    ),
  ].filter((id) => ObjectId.isValid(id));
  const users = ids.length
    ? ((await db
        .collection<DbUser>("users")
        .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } })
        .project({
          name: 1,
          firstname: 1,
          lastname: 1,
          username: 1,
          image: 1,
          avatar_url: 1,
          publicAttendance: 1,
          publicAttendanceAt: 1,
        })
        .toArray()) as unknown as DbUser[])
    : [];
  const people = new Map(
    users.map((u) => [
      String(u._id),
      {
        id: String(u._id),
        firstname: u.firstname ?? (u.name ? String(u.name).split(" ")[0] : null),
        lastname: u.lastname ?? null,
        username: u.username ?? null,
        avatar_url: u.avatar_url ?? u.image ?? null,
        attendance: readStoredPublicAttendance(u).attendance,
      },
    ]),
  );

  const sessions = docs.map((s) => {
    const owner = people.get(String(s.owner_id)) ?? null;
    return {
      id: String(s._id),
      owner_id: String(s.owner_id),
      start: new Date(s.start_time).toISOString(),
      end: new Date(s.end_time).toISOString(),
      durationMin: s.duration_min,
      sessionType: s.session_type ?? "focus",
      /** @deprecated kept for app build 1.0 (14); use sessionType. */
      type: s.session_type ?? "focus",
      name: null,
      color: null,
      status: "available",
      participants: (s.session_participants ?? []).map((p) => {
        const person = people.get(String(p.user_id));
        return {
          user_id: String(p.user_id),
          joined_at: String(p.joined_at),
          firstname: person?.firstname ?? undefined,
          lastname: person?.lastname ?? undefined,
          username: person?.username ?? undefined,
          avatar_url: person?.avatar_url ?? undefined,
          quiet: false,
          attendance: person?.attendance ?? null,
        };
      }),
      owner,
    };
  });

  return NextResponse.json(
    { sessions },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } },
  );
}
