import { ensureFounderFriendship } from "@/lib/founderFriendship";
import type { DecodedIdToken } from "firebase-admin/auth";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { resolveAvatarUrl } from "@/lib/userAvatar";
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
import { notifyOpsSignup } from "@/lib/email/opsNotify";
import { after } from "next/server";
import {
  attributionToStore,
  sendMetaEvent,
  type MetaRequestContext,
} from "@/lib/meta/capi";

export type AuthProviderKey = "google" | "apple";

export type UpsertFirebaseUserResult = {
  id: string;
  email: string;
  name?: string;
  image?: string;
  isNewUser: boolean;
};

type UserDoc = {
  _id: ObjectId;
  email: string;
  canonicalEmail?: string;
  username?: string;
  name?: string | null;
  firstname?: string | null;
  lastname?: string | null;
  hashedPassword?: string;
  avatar_url?: string | null;
  image?: string | null;
  emailVerified?: Date | null;
  firebaseUid?: string;
  authProviders?: Partial<Record<AuthProviderKey, string>>;
};

function parseProvider(
  firebase: DecodedIdToken["firebase"],
): AuthProviderKey | null {
  if (firebase?.sign_in_provider === "google.com") return "google";
  if (firebase?.sign_in_provider === "apple.com") return "apple";
  return null;
}

function resolveEmailVerified(
  decoded: DecodedIdToken,
  provider: AuthProviderKey | null,
): Date | null {
  // Google and Apple only issue tokens for addresses they have verified.
  if (provider === "google" || provider === "apple") return new Date();
  if (decoded.email_verified === true) return new Date();
  return null;
}

function splitDisplayName(displayName?: string | null): {
  firstname: string | null;
  lastname: string | null;
  fullName: string | null;
} {
  const trimmed = displayName?.trim();
  if (!trimmed) {
    return { firstname: null, lastname: null, fullName: null };
  }
  const parts = trimmed.split(/\s+/);
  const firstname = parts[0] ?? null;
  const lastname = parts.length > 1 ? parts.slice(1).join(" ") : null;
  return {
    firstname,
    lastname,
    fullName: trimmed,
  };
}

export async function upsertFirebaseUser(
  decoded: DecodedIdToken,
  displayName?: string | null,
  clientIp?: string | null,
  deviceId?: string | null,
  browserFingerprint?: string | null,
  metaCtx?: MetaRequestContext,
): Promise<UpsertFirebaseUserResult> {
  const email = decoded.email ? displayEmail(decoded.email) : "";
  if (!email) {
    throw new Error(
      "No email returned from the sign-in provider. Try another method or contact support.",
    );
  }

  const provider = parseProvider(decoded.firebase);
  const uid = decoded.uid;
  const picture =
    typeof decoded.picture === "string" && decoded.picture.trim()
      ? decoded.picture.trim()
      : null;
  const tokenName =
    typeof decoded.name === "string" && decoded.name.trim()
      ? decoded.name.trim()
      : null;
  const resolvedName = displayName?.trim() || tokenName;
  const { firstname, lastname, fullName } = splitDisplayName(resolvedName);
  const emailVerified = resolveEmailVerified(decoded, provider);

  const db = await getDb();
  const usersCol = db.collection<UserDoc>("users");

  const existing = (await findUserByEmailIdentity(email)) as UserDoc | null;

  if (existing) {
    const providerPatch: Partial<Record<AuthProviderKey, string>> = {
      ...(existing.authProviders ?? {}),
    };
    if (provider) {
      providerPatch[provider] = uid;
    }

    const $set: Record<string, unknown> = {
      updatedAt: new Date(),
      firebaseUid: uid,
      authProviders: providerPatch,
    };

    if (!existing.firstname && firstname) $set.firstname = firstname;
    if (!existing.lastname && lastname) $set.lastname = lastname;
    if (!existing.name && fullName) $set.name = fullName;
    if (!existing.avatar_url && !existing.image && picture) {
      $set.image = picture;
    }
    if (emailVerified && !existing.emailVerified) {
      $set.emailVerified = emailVerified;
    }
    if (!existing.canonicalEmail) {
      $set.canonicalEmail = canonicalEmail(existing.email || email);
    }

    await usersCol.updateOne({ _id: existing._id }, { $set });

    const image = resolveAvatarUrl({
      avatar_url: existing.avatar_url,
      image: (picture && !existing.avatar_url && !existing.image
        ? picture
        : existing.image) ?? null,
    });

    return {
      id: String(existing._id),
      email: existing.email,
      name: existing.name ?? fullName ?? undefined,
      image: image ?? undefined,
      isNewUser: false,
    };
  }

  if (await isDisposableEmail(email)) {
    void logBannedIpSignupAttempt({
      ip: clientIp,
      attemptedEmail: email,
      outcome: "rejected_other",
    });
    throw new Error(DISPOSABLE_EMAIL_ERROR);
  }

  if (await isEmailBanned(email)) {
    void logBannedIpSignupAttempt({
      ip: clientIp,
      attemptedEmail: email,
      outcome: "rejected_email",
    });
    throw new Error(BANNED_EMAIL_ERROR);
  }

  const username = await generateUsername(usersCol, email);
  const now = new Date();
  const metaAttribution = metaCtx ? attributionToStore(metaCtx) : null;
  const authProviders: Partial<Record<AuthProviderKey, string>> = {};
  if (provider) {
    authProviders[provider] = uid;
  }

  const doc = {
    email,
    canonicalEmail: canonicalEmail(email),
    username,
    name: fullName,
    firstname,
    lastname,
    image: picture,
    firebaseUid: uid,
    authProviders,
    emailVerified,
    createdAt: now,
    updatedAt: now,
    ...(metaAttribution ? { metaAttribution } : {}),
    metaEvents: { CompleteRegistration: now },
  };

  const res = await usersCol.insertOne(doc as never);
  const userId = String(res.insertedId);

  await ensureFounderFriendship(userId);
  void recordSignupIp(userId, clientIp);
  void recordDeviceSeen({
    userId,
    deviceId,
    fingerprint: browserFingerprint,
    ip: clientIp,
    source: "signup",
  });
  void logBannedIpSignupAttempt({
    ip: clientIp,
    attemptedEmail: email,
    outcome: "created",
    createdUserId: userId,
  });
  void notifyOpsSignup({
    userId,
    email,
    firstName: firstname,
    method: provider === "apple" ? "apple" : "google",
  });

  const sendRegistration = () =>
    sendMetaEvent({
      eventName: "CompleteRegistration",
      eventId: `reg:${userId}`,
      userId,
      email,
      ctx: metaCtx,
      customData: {
        registration_method: provider === "apple" ? "apple" : "google",
      },
    });
  try {
    after(sendRegistration);
  } catch {
    // Outside a request scope (scripts/tests) — fire and forget.
    void sendRegistration();
  }

  try {
    const { createWelcomeAnnouncement } = await import(
      "@/lib/welcomeAnnouncements"
    );
    await createWelcomeAnnouncement({
      userId,
      username,
      displayName: fullName || firstname || username,
      avatarUrl: picture,
      createdAt: now,
    });
  } catch (err) {
    console.error("[upsertFirebaseUser] Welcome announcement failed:", err);
  }

  return {
    id: userId,
    email,
    name: fullName ?? undefined,
    image: picture ?? undefined,
    isNewUser: true,
  };
}
