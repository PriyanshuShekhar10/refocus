import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { checkRateLimit, rateLimitedResponse } from "@/lib/ratelimit";
import { requireVerifiedEmail } from "@/lib/requireVerifiedEmail";
import { metaRequestContext, sendMetaEvent } from "@/lib/meta/capi";
import {
  evaluateSessionMilestones,
  type MilestoneUser,
} from "@/lib/meta/milestones";

// How close to end_time a leave needs to be for the session to count as
// "completed". Mirrors the client-side COMPLETION_GRACE_MS in ClientCall.tsx.
const COMPLETION_GRACE_MS = 60_000;

type SessionDoc = {
  _id: ObjectId;
  start_time?: Date | string;
  end_time: Date | string;
  session_participants?: Array<{
    user_id: string;
    call_joined_at?: Date | string;
    call_completed?: boolean;
    call_left_at?: Date | string;
  }>;
};

// POST /api/sessions/[id]/attendance
//
// Called by ClientCall when the user wraps up a session — either because the
// timer hit zero or they manually left near the end. The server validates
// completion independently of the client claim so a tampered client can't
// fake a clean completion.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const emailGate = await requireVerifiedEmail(userId);
  if (emailGate) return emailGate;

  const rl = await checkRateLimit(userId, "api");
  if (!rl.success) return rateLimitedResponse(rl);

  const { id: sessionId } = await params;
  if (!ObjectId.isValid(sessionId)) {
    return NextResponse.json({ error: "Invalid session id" }, { status: 400 });
  }

  const db = await getDb();
  const col = db.collection<SessionDoc>("sessions");
  const s = await col.findOne({ _id: new ObjectId(sessionId) });
  if (!s) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const participant = (s.session_participants ?? []).find(
    (p) => String(p.user_id) === String(userId),
  );
  if (!participant) {
    return NextResponse.json(
      { error: "Not a participant" },
      { status: 403 },
    );
  }

  const now = new Date();
  const endTime = new Date(s.end_time);
  // A session is considered "completed" when the user leaves within the grace
  // window of the official end (or after it). Earlier leaves are recorded
  // but don't count as completed.
  const completed = endTime.getTime() - now.getTime() < COMPLETION_GRACE_MS;

  // Always record the leave time.
  await col.updateOne(
    {
      _id: new ObjectId(sessionId),
      "session_participants.user_id": userId,
    },
    { $set: { "session_participants.$.call_left_at": now } },
  );

  // Flip completion with a compare-and-set so only the first completing call
  // wins (drives the once-per-session Meta event). Once true, stays true.
  let newlyCompleted = false;
  if (completed) {
    const res = await col.updateOne(
      {
        _id: new ObjectId(sessionId),
        session_participants: {
          $elemMatch: { user_id: userId, call_completed: { $ne: true } },
        },
      },
      { $set: { "session_participants.$.call_completed": true } },
    );
    newlyCompleted = res.modifiedCount === 1;
  }

  if (newlyCompleted) {
    const metaCtx = metaRequestContext(req);
    const startTime = s.start_time ? new Date(s.start_time) : null;
    const durationMin =
      startTime && !Number.isNaN(startTime.getTime())
        ? Math.round((endTime.getTime() - startTime.getTime()) / 60_000)
        : undefined;
    after(async () => {
      try {
        if (!ObjectId.isValid(userId)) return;
        const user = await db.collection<MilestoneUser>("users").findOne(
          { _id: new ObjectId(userId) },
          {
            projection: {
              email: 1,
              createdAt: 1,
              metaAttribution: 1,
              metaEvents: 1,
            },
          },
        );
        if (!user) return;
        await sendMetaEvent({
          eventName: "CompleteSession",
          eventId: `sess:${sessionId}:${userId}`,
          userId,
          email: user.email,
          ctx: metaCtx,
          stored: user.metaAttribution,
          customData: {
            session_id: sessionId,
            ...(durationMin !== undefined ? { duration_min: durationMin } : {}),
          },
        });
        await evaluateSessionMilestones(db, user, metaCtx);
      } catch (err) {
        console.error("[attendance] Meta events failed:", err);
      }
    });
  }

  return NextResponse.json({ ok: true, completed });
}
