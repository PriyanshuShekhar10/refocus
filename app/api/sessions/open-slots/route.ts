import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { ObjectId } from "mongodb";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { checkRateLimit, rateLimitedResponse } from "@/lib/ratelimit";
import { requireVerifiedEmail } from "@/lib/requireVerifiedEmail";
import { getBlockedUserIds } from "@/lib/blocking";
import { hasSessionStarted } from "@/lib/sessionWindow";
import { isValidDuration, type DurationMin } from "@/constants/calendar";

type DbSession = {
  _id: ObjectId;
  owner_id: string;
  start_time: Date;
  participant_count?: number;
};

type DbUser = {
  _id: ObjectId;
  firstname?: string | null;
  lastname?: string | null;
  name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
  image?: string | null;
  publicAttendance?: { percent: number; booked: number; attended: number } | null;
};

/**
 * GET /api/sessions/open-slots?start=ISO&durationMin=25|50|75
 *
 * Other people's open (joinable) sessions at an exact start+duration — the
 * "these people are available, book with them instead" prompt shown before
 * creating a brand-new session. Read-only: unlike POST /api/sessions'
 * autoMatch, this never claims/joins anything.
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const emailGate = await requireVerifiedEmail(userId);
  if (emailGate) return emailGate;

  const rl = await checkRateLimit(userId, "api");
  if (!rl.success) return rateLimitedResponse(rl);

  const { searchParams } = req.nextUrl;
  const startParam = searchParams.get("start");
  const durationParam = Number(searchParams.get("durationMin"));
  const start = startParam ? new Date(startParam) : null;
  if (!start || Number.isNaN(start.getTime()) || !isValidDuration(durationParam)) {
    return NextResponse.json({ error: "Invalid start or durationMin" }, { status: 400 });
  }
  const durationMin = durationParam as DurationMin;

  const now = new Date();
  if (start.getTime() <= now.getTime()) {
    return NextResponse.json({ people: [] });
  }

  const db = await getDb();
  const col = db.collection<DbSession>("sessions");

  // Same candidate shape as POST /api/sessions' autoMatch, minus the claim.
  const candidates = await col
    .find({
      review_solo: { $ne: true },
      start_time: start,
      duration_min: durationMin,
      owner_id: { $ne: userId },
      "session_participants.user_id": { $ne: userId },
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
    })
    .sort({ created_at: 1 })
    .limit(10)
    .toArray();

  const blockedIds = await getBlockedUserIds(userId);
  const filtered = candidates.filter(
    (c) => !blockedIds.has(String(c.owner_id)) && !hasSessionStarted(c.start_time, now),
  );
  if (filtered.length === 0) return NextResponse.json({ people: [] });

  const ownerIds = filtered
    .map((c) => String(c.owner_id))
    .filter((id) => ObjectId.isValid(id));
  const users = ownerIds.length
    ? ((await db
        .collection("users")
        .find({ _id: { $in: ownerIds.map((id) => new ObjectId(id)) } })
        .project({
          firstname: 1,
          lastname: 1,
          name: 1,
          username: 1,
          avatar_url: 1,
          image: 1,
          publicAttendance: 1,
        })
        .toArray()) as unknown as DbUser[])
    : [];
  const usersById = Object.fromEntries(users.map((u) => [String(u._id), u]));

  const people = filtered.map((c) => {
    const owner = usersById[String(c.owner_id)];
    const name =
      [owner?.firstname, owner?.lastname].filter(Boolean).join(" ").trim() ||
      owner?.name?.trim() ||
      owner?.username ||
      "Someone";
    return {
      sessionId: String(c._id),
      name,
      username: owner?.username ?? null,
      avatarUrl: owner?.avatar_url ?? owner?.image ?? null,
      attendance: owner?.publicAttendance ?? null,
    };
  });

  return NextResponse.json({ people });
}
