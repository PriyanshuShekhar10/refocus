import { ObjectId, type Db } from "mongodb";
import { publishAbly } from "@/lib/ably-server";
import { communityFeedChannel } from "@/lib/realtimeChannels";

/**
 * Live feed signals. Payloads carry only ids and counts; clients load the posts
 * through the normal API, which applies blocks and moderation.
 */
export async function publishCommunityEvent(
  type: "post:new" | "post:deleted" | "post:counts",
  payload: Record<string, unknown>,
): Promise<void> {
  try {
    await publishAbly(communityFeedChannel(), { type, payload });
  } catch (err) {
    console.error(`[realtime] ${type} failed:`, err);
  }
}

/** Never throws: the comment is already saved, so a failed live update must not fail the request. */
export async function publishCommentCount(db: Db, postId: string): Promise<void> {
  try {
    const commentsCount = await db.collection("community_comments").countDocuments({
      postId: new ObjectId(postId),
      deletedAt: { $exists: false },
    });
    await publishCommunityEvent("post:counts", { postId, commentsCount });
  } catch (err) {
    console.error("[realtime] post:counts failed:", err);
  }
}
