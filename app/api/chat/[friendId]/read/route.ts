import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { chatChannel, userChannel } from "@/lib/sse";
import { broadcastEvent } from "@/lib/broadcaster";
import { areFriends } from "@/lib/friendship";

// POST /api/chat/:friendId/read
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ friendId: string }> },
) {
  const session = await getServerSession(authOptions);
  const currentUserId = (session?.user as { id?: string } | undefined)?.id;
  if (!currentUserId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { friendId } = await params;

  if (!(await areFriends(currentUserId, friendId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = await getDb();
  const now = new Date();
  const marked = await db
    .collection("messages")
    .updateMany(
      { from_user_id: friendId, to_user_id: currentUserId, read_at: null },
      { $set: { read_at: now } },
    );

  // publish to current user channel with updated count for that friend
  const unread = await db.collection("messages").countDocuments({
    from_user_id: friendId,
    to_user_id: currentUserId,
    read_at: null,
  });

  // Publish event (async for Redis support)
  const event = {
    type: "unread:update" as const,
    payload: { friendId, count: unread },
  };
  await broadcastEvent(userChannel(currentUserId), event);

  // Read receipt for the sender, who is subscribed to the shared chat channel.
  if (marked.modifiedCount > 0) {
    await broadcastEvent(chatChannel(currentUserId, friendId), {
      type: "messages:read",
      payload: { readerId: currentUserId, readAt: now.toISOString() },
    });
  }

  return NextResponse.json({ ok: true });
}
