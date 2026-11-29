import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import {
  buildSessionTimelines,
  TIMELINE_SESSION_PROJECTION,
  type TimelineSessionDoc,
} from "@/lib/sessionTimeline";

const PAGE_SIZE = 10;
const MAX_SESSIONS = 500;

/**
 * GET /api/profile/:username/sessions?offset=N[&with=me]: this person's past sessions,
 * newest first, each with a timeline of when every member was in the call,
 * plus totals across all of them.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ username: string }> },
) {
  const session = await getServerSession(authOptions);
  const viewerId = (session?.user as { id?: string } | undefined)?.id;
  if (!viewerId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { username } = await params;
  const normalized = username.trim().toLowerCase();
  if (!/^[a-z0-9_-]{3,20}$/.test(normalized)) {
    return NextResponse.json({ error: "Invalid username" }, { status: 400 });
  }
  const onlyWithMe = req.nextUrl.searchParams.get("with") === "me";
  const offset = Math.max(0, Number.parseInt(req.nextUrl.searchParams.get("offset") ?? "0", 10) || 0);

  const db = await getDb();
  const target = await db
    .collection("users")
    .findOne({ username: normalized }, { projection: { _id: 1 } });
  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }
  const targetId = String(target._id);

  const docs = await db
    .collection<TimelineSessionDoc>("sessions")
    .find(
      { end_time: { $lt: new Date() }, "session_participants.user_id": targetId },
      { projection: TIMELINE_SESSION_PROJECTION },
    )
    .sort({ start_time: -1 })
    .limit(MAX_SESSIONS)
    .toArray();

  // Skip solo slots nobody could join; keep everything that was booked with a
  // partner, and solo sessions they actually sat.
  const relevant = docs.filter((d) => {
    const parts = d.session_participants ?? [];
    if (parts.length >= 2) return true;
    return parts.some((p) => String(p.user_id) === targetId && p.call_joined_at);
  });

  const timelines = await buildSessionTimelines(db, relevant);

  const totals = { sessions: timelines.length, attended: 0, completed: 0, minutes: 0, withYou: 0 };
  for (const t of timelines) {
    const me = t.members.find((m) => m.userId === targetId);
    if (me?.joinedAt) totals.attended += 1;
    if (me?.status === "completed") totals.completed += 1;
    totals.minutes += me?.minutes ?? 0;
    if (viewerId !== targetId && t.members.some((m) => m.userId === viewerId)) totals.withYou += 1;
  }

  const shown = onlyWithMe ? timelines.filter((t) => t.members.some((m) => m.userId === viewerId)) : timelines;
  return NextResponse.json({
    sessions: shown.slice(offset, offset + PAGE_SIZE),
    total: shown.length,
    hasMore: offset + PAGE_SIZE < shown.length,
    totals,
  });
}
