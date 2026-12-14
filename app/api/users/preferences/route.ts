import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { ObjectId } from "mongodb";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { checkRateLimit, rateLimitedResponse } from "@/lib/ratelimit";

import {
  DEFAULT_SESSION_REMINDER_TIMING,
  SESSION_REMINDER_TIMINGS,
  type SessionReminderTiming,
} from "@/lib/sessionReminderPrefs";
import { isValidTimeZone } from "@/lib/zonedTime";
import { requireVerifiedEmail } from "@/lib/requireVerifiedEmail";

/**
 * Read and update the current user's preferences. Stored under
 * `users.preferences` as a nested doc. All flags are optional and merged
 * with sensible defaults on read.
 */

type Prefs = {
  defaultSessionLength: 25 | 50 | 75;
  focusModeDefault: boolean;
  allowFriendRequests: boolean;
  showInGlobalChat: boolean;
  showFullLastNames: boolean;
  emailSessionReminders: boolean;
  sessionReminderTiming: SessionReminderTiming;
  emailFriendRequests: boolean;
  emailWeeklyDigest: boolean;
  emailCommunityMentions: boolean;
  pushSessionReminders: boolean;
  pushFriendRequests: boolean;
  pushChatMessages: boolean;
  /** "auto" = device timezone; otherwise an IANA timezone id */
  timezone: string;
  /** Custom dashboard background image URL, or null for default grid */
  dashboardWallpaperUrl: string | null;
};

const DEFAULTS: Prefs = {
  defaultSessionLength: 50,
  focusModeDefault: true,
  allowFriendRequests: true,
  showInGlobalChat: true,
  showFullLastNames: false,
  emailSessionReminders: true,
  sessionReminderTiming: DEFAULT_SESSION_REMINDER_TIMING,
  emailFriendRequests: false,
  emailWeeklyDigest: false,
  emailCommunityMentions: true,
  pushSessionReminders: true,
  pushFriendRequests: true,
  pushChatMessages: true,
  timezone: "auto",
  dashboardWallpaperUrl: null,
};

export async function GET() {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = await getDb();
  const user = await db
    .collection("users")
    .findOne(
      { _id: new ObjectId(userId) },
      { projection: { preferences: 1 } }
    );

  const stored = (user?.preferences ?? {}) as Partial<Prefs>;
  return NextResponse.json({ preferences: { ...DEFAULTS, ...stored } });
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const emailGate = await requireVerifiedEmail(userId);
  if (emailGate) return emailGate;


  const rl = await checkRateLimit(userId, "api");
  if (!rl.success) return rateLimitedResponse(rl);

  const body = (await req.json().catch(() => ({}))) as Partial<Prefs> & {
    /** The device's own timezone, reported by the client for streak days. */
    detectedTimezone?: string;
  };
  const update: Record<string, unknown> = { updatedAt: new Date() };

  if (
    body.defaultSessionLength === 25 ||
    body.defaultSessionLength === 50 ||
    body.defaultSessionLength === 75
  ) {
    update["preferences.defaultSessionLength"] = body.defaultSessionLength;
  }
  const boolKeys: (keyof Prefs)[] = [
    "focusModeDefault",
    "allowFriendRequests",
    "showInGlobalChat",
    "showFullLastNames",
    "emailSessionReminders",
    "emailFriendRequests",
    "emailWeeklyDigest",
    "emailCommunityMentions",
    "pushSessionReminders",
    "pushFriendRequests",
    "pushChatMessages",
  ];
  for (const k of boolKeys) {
    if (typeof body[k] === "boolean") {
      update[`preferences.${k}`] = body[k];
    }
  }
  if (
    body.sessionReminderTiming &&
    SESSION_REMINDER_TIMINGS.includes(body.sessionReminderTiming)
  ) {
    update["preferences.sessionReminderTiming"] = body.sessionReminderTiming;
  }
  if (typeof body.timezone === "string") {
    if (body.timezone === "auto") {
      update["preferences.timezone"] = "auto";
    } else if (isValidTimeZone(body.timezone)) {
      update["preferences.timezone"] = body.timezone;
    }
  }

  if (
    typeof body.detectedTimezone === "string" &&
    body.detectedTimezone.length <= 64 &&
    isValidTimeZone(body.detectedTimezone)
  ) {
    update["preferences.detected_timezone"] = body.detectedTimezone;
  }

  if (Object.keys(update).length === 1) {
    // Only updatedAt — nothing to do.
    return NextResponse.json({ ok: true, noop: true });
  }

  const db = await getDb();
  await db
    .collection("users")
    .updateOne({ _id: new ObjectId(userId) }, { $set: update });

  return NextResponse.json({ ok: true });
}
