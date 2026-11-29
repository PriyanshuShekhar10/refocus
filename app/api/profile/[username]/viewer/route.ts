import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { ObjectId } from "mongodb";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { isBlockedByMe } from "@/lib/blocking";

type Participant = { user_id: string; call_joined_at?: Date | string | null };
type SessionDoc = {
  _id: ObjectId;
  start_time: Date;
  end_time: Date;
  session_participants?: Participant[];
};

/**
 * GET /api/profile/:username/viewer: how the signed-in viewer relates to this
 * person (friendship, pending requests, block) and their sessions together.
 */
export async function GET(
  _req: NextRequest,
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

  const db = await getDb();
  const [target, me] = await Promise.all([
    db.collection("users").findOne({ username: normalized }, { projection: { _id: 1 } }),
    ObjectId.isValid(viewerId)
      ? db.collection("users").findOne({ _id: new ObjectId(viewerId) }, { projection: { interests: 1 } })
      : null,
  ]);
  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }
  const targetId = String(target._id);
  const myInterests: string[] = Array.isArray(me?.interests) ? me.interests : [];

  if (targetId === viewerId) {
    return NextResponse.json({ isMe: true, viewerId, relationship: "none", myInterests });
  }

  const now = new Date();
  const [requests, blocked, past, next] = await Promise.all([
    db
      .collection("friend_requests")
      .find({
        status: { $in: ["pending", "accepted"] },
        $or: [
          { from_user_id: viewerId, to_user_id: targetId },
          { from_user_id: targetId, to_user_id: viewerId },
        ],
      })
      .project({ from_user_id: 1, status: 1 })
      .toArray(),
    isBlockedByMe(viewerId, targetId),
    db
      .collection<SessionDoc>("sessions")
      .find({
        end_time: { $lt: now },
        "session_participants.user_id": { $all: [viewerId, targetId] },
      })
      .project({ end_time: 1, session_participants: 1 })
      .sort({ end_time: -1 })
      .limit(500)
      .toArray() as Promise<SessionDoc[]>,
    db
      .collection<SessionDoc>("sessions")
      .find({
        end_time: { $gt: now },
        "session_participants.user_id": { $all: [viewerId, targetId] },
      })
      .project({ start_time: 1, end_time: 1 })
      .sort({ start_time: 1 })
      .limit(1)
      .toArray() as Promise<SessionDoc[]>,
  ]);

  let relationship: "friend" | "pending_out" | "pending_in" | "none" = "none";
  let requestId: string | null = null;
  const accepted = requests.find((r) => r.status === "accepted");
  if (accepted) relationship = "friend";
  else {
    const pending = requests.find((r) => r.status === "pending");
    if (pending) {
      relationship = pending.from_user_id === viewerId ? "pending_out" : "pending_in";
      requestId = String(pending._id);
    }
  }

  // Sessions you both actually joined.
  const together = past.filter((s) => {
    const parts = s.session_participants ?? [];
    const joined = (id: string) => parts.some((p) => String(p.user_id) === id && p.call_joined_at);
    return joined(viewerId) && joined(targetId);
  });

  const upcoming = next[0];
  return NextResponse.json({
    isMe: false,
    viewerId,
    relationship,
    requestId,
    blocked,
    myInterests,
    sharedCount: together.length,
    lastTogether: together[0] ? new Date(together[0].end_time).toISOString() : null,
    nextTogether: upcoming
      ? {
          start: new Date(upcoming.start_time).toISOString(),
          durationMin: Math.round(
            (new Date(upcoming.end_time).getTime() - new Date(upcoming.start_time).getTime()) / 60000,
          ),
        }
      : null,
  });
}
