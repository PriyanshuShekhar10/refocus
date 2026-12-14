import { getDb } from "@/lib/mongodb";
import { areUsersBlocked } from "@/lib/blocking";
import { FOUNDER_USER_ID } from "@/constants/founder";

/**
 * Make `userId` friends with the founder account. Turns any existing
 * pending/declined request between the pair into an accepted friendship;
 * otherwise inserts an accepted one. Skips blocked pairs. Never throws.
 */
export async function ensureFounderFriendship(userId: string): Promise<void> {
  try {
    if (!userId || userId === FOUNDER_USER_ID) return;
    if (await areUsersBlocked(userId, FOUNDER_USER_ID)) return;
    const db = await getDb();
    const col = db.collection("friend_requests");
    const pair = {
      $or: [
        { from_user_id: FOUNDER_USER_ID, to_user_id: userId },
        { from_user_id: userId, to_user_id: FOUNDER_USER_ID },
      ],
    };
    const now = new Date();
    if (await col.findOne({ ...pair, status: "accepted" })) return;
    const existing = await col.findOne(pair, { sort: { created_at: -1 } });
    if (existing) {
      await col.updateOne(
        { _id: existing._id },
        { $set: { status: "accepted", responded_at: now, auto_founder: true } },
      );
      return;
    }
    await col.insertOne({
      from_user_id: FOUNDER_USER_ID,
      to_user_id: userId,
      status: "accepted",
      created_at: now,
      responded_at: now,
      auto_founder: true,
    });
  } catch (err) {
    console.error("[founderFriendship] failed for", userId, err);
  }
}
