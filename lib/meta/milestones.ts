// One-time Meta milestone events, guarded by a compare-and-set on the user doc
// (`users.metaEvents.<name>`) so retries and concurrent requests fire once.

import { ObjectId, type Db } from "mongodb";
import {
  sendMetaEvent,
  type MetaAttribution,
  type MetaEventName,
  type MetaRequestContext,
} from "@/lib/meta/capi";

export const POWER_USER_SESSION_COUNT = 10;
export const RETAINED_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export type MilestoneUser = {
  _id: ObjectId;
  email?: string | null;
  createdAt?: Date | string | null;
  metaAttribution?: MetaAttribution | null;
  metaEvents?: Partial<Record<MetaEventName, Date>>;
};

/** Atomically mark a one-time milestone. Returns true only for the caller that
 * actually flipped it. */
export async function claimMilestone(
  db: Db,
  userId: ObjectId,
  name: MetaEventName,
): Promise<boolean> {
  const field = `metaEvents.${name}`;
  const res = await db
    .collection("users")
    .updateOne(
      { _id: userId, [field]: { $exists: false } },
      { $set: { [field]: new Date() } },
    );
  return res.modifiedCount === 1;
}

/** Run after a participant's session flips to completed. Fires Retained7Days
 * and PowerUser at most once each per user. */
export async function evaluateSessionMilestones(
  db: Db,
  user: MilestoneUser,
  ctx: MetaRequestContext,
): Promise<void> {
  const userId = String(user._id);
  const base = {
    userId,
    email: user.email,
    ctx,
    stored: user.metaAttribution,
  };

  const createdAt = user.createdAt ? new Date(user.createdAt) : null;
  if (
    !user.metaEvents?.Retained7Days &&
    createdAt &&
    !Number.isNaN(createdAt.getTime()) &&
    Date.now() - createdAt.getTime() >= RETAINED_AFTER_MS &&
    (await claimMilestone(db, user._id, "Retained7Days"))
  ) {
    await sendMetaEvent({
      ...base,
      eventName: "Retained7Days",
      eventId: `retained7d:${userId}`,
      customData: {
        days_since_signup: Math.floor(
          (Date.now() - createdAt.getTime()) / (24 * 60 * 60 * 1000),
        ),
      },
    });
  }

  if (!user.metaEvents?.PowerUser) {
    const completed = await db.collection("sessions").countDocuments({
      session_participants: {
        $elemMatch: {
          user_id: { $in: [userId, user._id] },
          call_completed: true,
        },
      },
    });
    if (
      completed >= POWER_USER_SESSION_COUNT &&
      (await claimMilestone(db, user._id, "PowerUser"))
    ) {
      await sendMetaEvent({
        ...base,
        eventName: "PowerUser",
        eventId: `poweruser:${userId}`,
        customData: { completed_sessions: completed },
      });
    }
  }
}
