import { NextResponse } from "next/server";
import { ObjectId, type Db } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { isUserAdmin } from "@/lib/admin";
import { userIsReviewDemo } from "@/lib/reviewDemo";
import { resolvePublicAttendanceForUser } from "@/lib/sessionAttendanceQuery";
import {
  COMMUNITY_LOCKED_CODE,
  COMMUNITY_LOCKED_MESSAGE,
  COMMUNITY_REQUIRED_SESSIONS,
} from "@/lib/communityUnlock";

/**
 * Attended-session count, taken from the exact same source as the public
 * profile ("Attended" on /u/[username]): `resolvePublicAttendanceForUser`.
 * Like the profile, it is cached on the user doc for ~15 minutes.
 */
export async function countAttendedSessions(
  db: Db,
  userId: string,
): Promise<number> {
  const user = ObjectId.isValid(userId)
    ? await db.collection("users").findOne(
        { _id: new ObjectId(userId) },
        { projection: { publicAttendance: 1, publicAttendanceAt: 1 } },
      )
    : null;
  const attendance = await resolvePublicAttendanceForUser(db, userId, user);
  return attendance?.attended ?? 0;
}

export async function getCommunityUnlockStatus(userId: string) {
  // Admins moderate the feed and the App Review demo account must see it,
  // so neither is gated.
  if ((await isUserAdmin(userId)) || (await userIsReviewDemo(userId))) {
    return {
      attended: COMMUNITY_REQUIRED_SESSIONS,
      required: COMMUNITY_REQUIRED_SESSIONS,
      unlocked: true,
    };
  }
  const db = await getDb();
  const attended = await countAttendedSessions(db, userId);
  return {
    attended,
    required: COMMUNITY_REQUIRED_SESSIONS,
    unlocked: attended >= COMMUNITY_REQUIRED_SESSIONS,
  };
}

/** Returns a 403 response when the user has not attended enough sessions. */
export async function requireCommunityUnlocked(
  userId: string,
): Promise<NextResponse | null> {
  const status = await getCommunityUnlockStatus(userId);
  if (status.unlocked) return null;
  return NextResponse.json(
    {
      error: COMMUNITY_LOCKED_MESSAGE,
      code: COMMUNITY_LOCKED_CODE,
      attended: status.attended,
      required: status.required,
    },
    { status: 403 },
  );
}
