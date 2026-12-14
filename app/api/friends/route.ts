import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { resolveAvatarUrl } from "@/lib/userAvatar";
import { ADMIN_ROLE } from "@/lib/admin";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

// GET /api/friends - list accepted friends for current user
// Supports pagination: ?limit=50&cursor=<user_id>
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const limit = Math.min(
    Math.max(parseInt(searchParams.get("limit") || String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT, 1),
    MAX_LIMIT,
  );
  const cursor = searchParams.get("cursor"); // user_id to start after

  const db = await getDb();

  // Use aggregation to extract & deduplicate friend IDs at the DB level
  // instead of loading all accepted friend_requests into memory.
  type FriendAggResult = { _id: string; since: Date };
  const pipeline: Record<string, unknown>[] = [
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
        since: {
          $ifNull: ["$responded_at", { $ifNull: ["$updated_at", "$created_at"] }],
        },
      },
    },
    // Deduplicate: keep earliest friendship date per friend
    {
      $group: {
        _id: "$friendId",
        since: { $min: "$since" },
      },
    },
    { $sort: { _id: 1 } },
  ];

  // Apply cursor: skip everything up to and including the cursor value
  if (cursor) {
    pipeline.push({ $match: { _id: { $gt: cursor } } });
  }

  // Without a cursor the list is ordered by latest chat activity (newest first),
  // so every friend is loaded and ranked. With a cursor, the legacy id order is kept.
  const byActivity = !cursor;
  if (!byActivity) {
    // Fetch one extra to determine hasMore
    pipeline.push({ $limit: limit + 1 });
  }

  const allFriends = (await db
    .collection("friend_requests")
    .aggregate(pipeline)
    .toArray()) as FriendAggResult[];

  // Last message and unread count per friend.
  type ActivityAgg = {
    _id: string;
    at: Date;
    type?: string;
    content?: string | null;
    from_user_id: string;
    deleted?: boolean;
    unread: number;
  };
  const activityById = new Map<string, ActivityAgg>();
  const activityIds = allFriends.map((r) => r._id).filter(Boolean);
  if (activityIds.length > 0) {
    const activity = (await db
      .collection("messages")
      .aggregate([
        {
          $match: {
            $or: [
              { from_user_id: userId, to_user_id: { $in: activityIds } },
              { to_user_id: userId, from_user_id: { $in: activityIds } },
            ],
          },
        },
        { $sort: { created_at: -1 } },
        {
          $group: {
            _id: {
              $cond: [{ $eq: ["$from_user_id", userId] }, "$to_user_id", "$from_user_id"],
            },
            at: { $first: "$created_at" },
            type: { $first: "$type" },
            content: { $first: "$content" },
            from_user_id: { $first: "$from_user_id" },
            deleted: { $first: "$deleted" },
            unread: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ["$to_user_id", userId] }, { $eq: [{ $ifNull: ["$read_at", null] }, null] }] },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ])
      .toArray()) as ActivityAgg[];
    for (const a of activity) activityById.set(a._id, a);
  }

  const lastActive = (r: FriendAggResult) =>
    new Date(activityById.get(r._id)?.at ?? r.since ?? 0).getTime();
  const aggResult = byActivity
    ? [...allFriends].sort((a, b) => lastActive(b) - lastActive(a))
    : allFriends;

  const hasMore = aggResult.length > limit;
  const pageItems = hasMore ? aggResult.slice(0, limit) : aggResult;

  const otherIds = pageItems
    .map((r) => r._id)
    .filter((id): id is string => Boolean(id) && ObjectId.isValid(id));

  let usersById: Record<
    string,
    {
      email?: string;
      name?: string;
      username?: string;
      avatarUrl?: string | null;
      isAdmin?: boolean;
    }
  > = {};
  if (otherIds.length > 0) {
    const users = await db
      .collection<{
        _id: ObjectId;
        email?: string;
        name?: string;
        username?: string;
        avatar_url?: string | null;
        image?: string | null;
        role?: string | null;
      }>("users")
      .find({ _id: { $in: otherIds.map((id: string) => new ObjectId(id)) } })
      .project({ email: 1, name: 1, username: 1, avatar_url: 1, image: 1, role: 1 })
      .toArray();
    usersById = Object.fromEntries(
      users.map((u) => [
        String(u._id),
        {
          email: u.email,
          name: u.name,
          username: u.username,
          avatarUrl: resolveAvatarUrl(u),
          isAdmin: u.role === ADMIN_ROLE,
        },
      ]),
    );
  }

  const friends = pageItems.map((r) => {
    const user = usersById[r._id] || {};
    return {
      user_id: r._id,
      email: user.email || undefined,
      name: user.name || undefined,
      username: user.username || undefined,
      avatarUrl: user.avatarUrl ?? null,
      isAdmin: user.isAdmin ?? false,
      since: r.since ? new Date(r.since).toISOString() : undefined,
      lastMessage: lastMessageOf(activityById.get(r._id), userId),
      unread: activityById.get(r._id)?.unread ?? 0,
    };
  });

  // Activity order has no stable cursor; callers wanting every friend pass a larger limit.
  const nextCursor = hasMore && !byActivity
    ? pageItems[pageItems.length - 1]?._id ?? null
    : null;

  // Count total friends (lightweight — just count docs, not load them)
  const total = await db.collection("friend_requests").countDocuments({
    status: "accepted",
    $or: [{ from_user_id: userId }, { to_user_id: userId }],
  });

  return NextResponse.json({ friends, nextCursor, total });
}

function lastMessageOf(
  a: { at: Date; type?: string; content?: string | null; from_user_id: string; deleted?: boolean } | undefined,
  userId: string,
) {
  if (!a) return null;
  const content = a.deleted
    ? "Message deleted"
    : a.type === "session-request"
      ? "Session request"
      : (a.content ?? "").slice(0, 140);
  return {
    content,
    type: a.type ?? "text",
    fromMe: a.from_user_id === userId,
    at: new Date(a.at).toISOString(),
  };
}
