import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { ObjectId } from "mongodb";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { getBlockedUserIds } from "@/lib/blocking";
import { resolveAvatarUrl } from "@/lib/userAvatar";
import { userDisplayName } from "@/lib/communityMentions";
import { resolveUserTimeZone } from "@/lib/sessionReminders";
import { ymdInTimeZone } from "@/lib/zonedTime";
import { computeStreaksFromCompletedDays } from "@/lib/sessionStreaks";

export type LeaderboardMember = {
  id: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
  isMe: boolean;
  /** Completed sessions in the trailing 7 / 30 days, and all-time. */
  s7: number;
  s30: number;
  sAll: number;
  /** Completed sessions in the 7 / 30 day window immediately before the current one, for the delta shown next to a member's rank. */
  p7: number;
  p30: number;
  currentStreak: number;
  bestStreak: number;
};

type SessionAgg = {
  _id: string;
  starts: Date[];
  sAll: number;
  s7: number;
  s30: number;
  p7: number;
  p30: number;
};

type FriendAgg = { _id: string };

type MemberUserDoc = {
  _id: ObjectId;
  username?: string | null;
  firstname?: string | null;
  lastname?: string | null;
  name?: string | null;
  avatar_url?: string | null;
  image?: string | null;
  preferences?: { timezone?: string; publicProfile?: boolean } | null;
};

// GET /api/community/leaderboard
//
// Ranks community members by completed-session count and focus streak.
// A member is visible on the board the same way they're visible in
// community search: friends always, everyone else unless they opted out of
// a public profile or either side blocked the other. The viewer's own row
// is always included, even with zero sessions.
export async function GET() {
  try {
    return await handleGet();
  } catch (err) {
    console.error("GET /api/community/leaderboard failed", err);
    return NextResponse.json(
      { error: "Service temporarily unavailable" },
      { status: 503 },
    );
  }
}

async function handleGet() {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const now = new Date();

  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  const d7 = new Date(now.getTime() - 7 * ONE_DAY_MS);
  const d14 = new Date(now.getTime() - 14 * ONE_DAY_MS);
  const d30 = new Date(now.getTime() - 30 * ONE_DAY_MS);
  const d60 = new Date(now.getTime() - 60 * ONE_DAY_MS);

  const sessionAgg = (await db
    .collection("sessions")
    .aggregate([
      { $match: { end_time: { $lt: now } } },
      { $unwind: "$session_participants" },
      { $match: { "session_participants.call_completed": true } },
      {
        $project: {
          userId: { $toString: "$session_participants.user_id" },
          start_time: 1,
        },
      },
      {
        $group: {
          _id: "$userId",
          starts: { $push: "$start_time" },
          sAll: { $sum: 1 },
          s7: { $sum: { $cond: [{ $gte: ["$start_time", d7] }, 1, 0] } },
          s30: { $sum: { $cond: [{ $gte: ["$start_time", d30] }, 1, 0] } },
          p7: {
            $sum: {
              $cond: [
                { $and: [{ $gte: ["$start_time", d14] }, { $lt: ["$start_time", d7] }] },
                1,
                0,
              ],
            },
          },
          p30: {
            $sum: {
              $cond: [
                { $and: [{ $gte: ["$start_time", d60] }, { $lt: ["$start_time", d30] }] },
                1,
                0,
              ],
            },
          },
        },
      },
    ])
    .toArray()) as unknown as SessionAgg[];

  const aggById = new Map(sessionAgg.map((a) => [a._id, a]));

  const blocked = await getBlockedUserIds(userId);

  const friends = (await db
    .collection("friend_requests")
    .aggregate([
      {
        $match: {
          status: "accepted",
          $or: [{ from_user_id: userId }, { to_user_id: userId }],
        },
      },
      {
        $project: {
          friendId: {
            $cond: {
              if: { $eq: ["$from_user_id", userId] },
              then: "$to_user_id",
              else: "$from_user_id",
            },
          },
        },
      },
      { $group: { _id: "$friendId" } },
    ])
    .toArray()) as FriendAgg[];
  const friendIds = new Set(friends.map((f) => String(f._id)));

  const candidateIds = new Set<string>([...aggById.keys(), ...friendIds, userId]);
  const objectIds = [...candidateIds]
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));

  const users = (await db
    .collection("users")
    .find({ _id: { $in: objectIds } })
    .project({
      username: 1,
      firstname: 1,
      lastname: 1,
      name: 1,
      avatar_url: 1,
      image: 1,
      preferences: 1,
    })
    .toArray()) as MemberUserDoc[];

  const members: LeaderboardMember[] = [];
  for (const u of users) {
    const id = String(u._id);
    const isMe = id === userId;
    if (!isMe) {
      if (blocked.has(id)) continue;
      const visible = friendIds.has(id) || u.preferences?.publicProfile !== false;
      if (!visible) continue;
    }

    const agg = aggById.get(id);
    const timeZone = resolveUserTimeZone(u.preferences ?? undefined);
    const completedDays = new Set(
      (agg?.starts ?? []).map((d) => ymdInTimeZone(new Date(d), timeZone)),
    );
    const { currentStreak, longestStreak } = computeStreaksFromCompletedDays(
      completedDays,
      now,
      timeZone,
    );

    members.push({
      id,
      name: userDisplayName(u),
      username: u.username ?? null,
      avatarUrl: resolveAvatarUrl(u),
      isMe,
      s7: agg?.s7 ?? 0,
      s30: agg?.s30 ?? 0,
      sAll: agg?.sAll ?? 0,
      p7: agg?.p7 ?? 0,
      p30: agg?.p30 ?? 0,
      currentStreak,
      bestStreak: longestStreak,
    });
  }

  return NextResponse.json({ members });
}
