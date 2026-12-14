import { ensureFounderFriendship } from "@/lib/founderFriendship";
import { NextRequest, NextResponse } from "next/server";
import { hostFromHeaders, siteKeyForHost } from "@/lib/domains";
import { after } from "next/server";
import { getDb } from "@/lib/mongodb";
import bcrypt from "bcryptjs";
import { checkRateLimit, getClientIp, rateLimitedResponse } from "@/lib/ratelimit";
import { validatePassword } from "@/lib/validatePassword";
import { sendWelcomeVerificationEmail } from "@/lib/email/sendWelcomeEmail";
import { notifyOpsSignup } from "@/lib/email/opsNotify";
import { generateUsername } from "@/lib/users/generateUsername";
import {
  DISPOSABLE_EMAIL_ERROR,
  isDisposableEmail,
} from "@/lib/disposableEmail";
import {
  BANNED_EMAIL_ERROR,
  canonicalEmail,
  displayEmail,
} from "@/lib/normalizeEmail";
import { findUserByEmailIdentity, isEmailBanned } from "@/lib/bannedEmails";
import { logBannedIpSignupAttempt } from "@/lib/bannedIpWatch";
import { recordSignupIp } from "@/lib/userIps";
import { recordDeviceSeen } from "@/lib/userDevices";
import { getDeviceId } from "@/lib/deviceId";
import {
  attributionToStore,
  metaRequestContext,
  sendMetaEvent,
} from "@/lib/meta/capi";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rateLimitResult = await checkRateLimit(ip, "auth");
  if (!rateLimitResult.success) {
    return rateLimitedResponse(rateLimitResult);
  }

  const body = await req.json().catch(() => ({}));
  const { email, password, name, firstName, lastName, browserFingerprint } = body as {
    email?: string;
    password?: string;
    name?: string;
    firstName?: string;
    lastName?: string;
    browserFingerprint?: string;
  };
  const deviceId = getDeviceId(req);
  const fingerprint = browserFingerprint?.trim() || null;
  if (!email || !password) {
    return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  }

  const normalizedEmail = displayEmail(String(email));
  if (!normalizedEmail || !normalizedEmail.includes("@")) {
    return NextResponse.json({ error: "Invalid email" }, { status: 400 });
  }

  if (await isDisposableEmail(normalizedEmail)) {
    void logBannedIpSignupAttempt({
      ip,
      attemptedEmail: normalizedEmail,
      outcome: "rejected_other",
    });
    return NextResponse.json(
      { error: DISPOSABLE_EMAIL_ERROR },
      { status: 400 },
    );
  }

  // Validate password strength
  const { strength, requirements } = validatePassword(password);
  if (strength === "weak") {
    return NextResponse.json(
      {
        error: "Password is too weak",
        requirements,
      },
      { status: 400 }
    );
  }

  if (await isEmailBanned(normalizedEmail)) {
    void logBannedIpSignupAttempt({
      ip,
      attemptedEmail: normalizedEmail,
      outcome: "rejected_email",
    });
    return NextResponse.json({ error: BANNED_EMAIL_ERROR }, { status: 403 });
  }

  const existing = await findUserByEmailIdentity(normalizedEmail);
  if (existing) {
    void logBannedIpSignupAttempt({
      ip,
      attemptedEmail: normalizedEmail,
      outcome: "rejected_other",
    });
    return NextResponse.json({ error: "User already exists" }, { status: 409 });
  }

  const db = await getDb();
  const usersCol = db.collection("users");

  const hashedPassword = await bcrypt.hash(password, 10);
  const firstname = (firstName ?? name ?? "").trim() || null;
  const lastname = (lastName ?? "").trim() || null;
  const fullName =
    [firstname || undefined, lastname || undefined].filter(Boolean).join(" ") ||
    null;

  const username = await generateUsername(usersCol, normalizedEmail);
  const metaCtx = metaRequestContext(req);
  const metaAttribution = attributionToStore(metaCtx);

  const doc = {
    email: normalizedEmail,
    canonicalEmail: canonicalEmail(normalizedEmail),
    username,
    name: fullName,
    firstname,
    lastname,
    hashedPassword,
    emailVerified: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...(metaAttribution ? { metaAttribution } : {}),
    metaEvents: { CompleteRegistration: new Date() },
    // Which site they signed up on; email links go to that dashboard host.
    appSite: siteKeyForHost(hostFromHeaders(req.headers)),
  };

  try {
    const res = await db.collection("users").insertOne(doc);
    const userId = String(res.insertedId);

    await ensureFounderFriendship(userId);
    void recordSignupIp(userId, ip);
    void recordDeviceSeen({ userId, deviceId, fingerprint, ip, source: "signup" });
    void logBannedIpSignupAttempt({
      ip,
      attemptedEmail: normalizedEmail,
      outcome: "created",
      createdUserId: userId,
    });

    // Create welcome board announcement before responding so it exists
    // when the new user (or others) open Community.
    try {
      const { createWelcomeAnnouncement } = await import(
        "@/lib/welcomeAnnouncements"
      );
      await createWelcomeAnnouncement({
        userId,
        username: doc.username,
        displayName: doc.firstname || doc.name || doc.username,
        avatarUrl: null,
        createdAt: doc.createdAt,
      });
    } catch (err) {
      console.error("[register] Welcome board announcement failed:", err);
    }

    after(() => {
      sendWelcomeVerificationEmail({
        userId,
        email: doc.email,
        firstName: doc.firstname,
        site: doc.appSite,
      }).catch((emailErr) => {
        console.error("[register] Welcome email failed:", emailErr);
      });
      notifyOpsSignup({
        userId,
        email: doc.email,
        firstName: doc.firstname,
        method: "email",
      }).catch((err) => {
        console.error("[register] Ops signup email failed:", err);
      });
      return sendMetaEvent({
        eventName: "CompleteRegistration",
        eventId: `reg:${userId}`,
        userId,
        email: doc.email,
        ctx: metaCtx,
        customData: { registration_method: "email" },
      });
    });

    return NextResponse.json({ id: userId });
  } catch (e: unknown) {
    // MongoDB duplicate key error code is 11000
    if (e instanceof Error && "code" in e && (e as { code: number }).code === 11000) {
      return NextResponse.json({ error: "User already exists" }, { status: 409 });
    }
    throw e;
  }
}
