import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import type { Db } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { checkRateLimit, getClientIp, rateLimitedResponse } from "@/lib/ratelimit";
import { API_SCOPES, COLLECTIONS, type ApiScope } from "./constants";

/**
 * API keys for the site content API. Keys are random 32-byte secrets shown
 * once at creation; only their SHA-256 is stored (site_api_keys). The legacy
 * BLOG_PUBLISH_KEY_SHA256 env key keeps working with every scope.
 */

export type ApiKeyDoc = {
  name: string;
  sha256: string;
  prefix: string;
  scopes: ApiScope[];
  createdAt: Date;
  createdBy?: string;
  lastUsedAt?: Date;
  revokedAt?: Date | null;
};

export type SiteCaller = { keyName: string; scopes: ApiScope[] };

const sha256Hex = (v: string) => createHash("sha256").update(v).digest("hex");

export function generateApiKey(): { key: string; sha256: string; prefix: string } {
  const key = `rfk_${randomBytes(32).toString("base64url")}`;
  return { key, sha256: sha256Hex(key), prefix: key.slice(0, 10) };
}

export function readPresentedKey(headers: Headers): string {
  const auth = headers.get("authorization") ?? "";
  if (auth.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return (headers.get("x-api-key") ?? "").trim();
}

function matchesLegacyKey(key: string): boolean {
  const expectedHex = process.env.BLOG_PUBLISH_KEY_SHA256?.trim().toLowerCase();
  if (!expectedHex || !/^[0-9a-f]{64}$/.test(expectedHex)) return false;
  return timingSafeEqual(
    createHash("sha256").update(key).digest(),
    Buffer.from(expectedHex, "hex"),
  );
}

/** Look a presented key up. Returns null when it is unknown or revoked. */
export async function resolveCaller(key: string, db?: Db): Promise<SiteCaller | null> {
  if (!key || key.length > 200) return null;
  if (matchesLegacyKey(key)) return { keyName: "legacy BLOG_PUBLISH_KEY", scopes: [...API_SCOPES] };
  const database = db ?? (await getDb());
  const hash = sha256Hex(key);
  const doc = await database
    .collection<ApiKeyDoc>(COLLECTIONS.keys)
    .findOne({ sha256: hash, revokedAt: null });
  if (!doc) return null;
  // Best effort; never block the request on it.
  void database
    .collection<ApiKeyDoc>(COLLECTIONS.keys)
    .updateOne({ sha256: hash }, { $set: { lastUsedAt: new Date() } })
    .catch(() => {});
  return { keyName: doc.name, scopes: doc.scopes };
}

export type AuthResult = { ok: true; caller: SiteCaller } | { ok: false; response: NextResponse };

/**
 * Authenticate a request and check it has `scope`. Failed attempts are rate
 * limited per IP; authenticated calls per key.
 */
export async function requireSiteKey(
  req: Request,
  scope: ApiScope,
): Promise<AuthResult> {
  const key = readPresentedKey(req.headers);
  if (!key) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Missing API key. Send Authorization: Bearer <key> or x-api-key." },
        { status: 401 },
      ),
    };
  }
  const caller = await resolveCaller(key);
  if (!caller) {
    const limit = await checkRateLimit(`site_api_fail:${getClientIp(req)}`, "auth");
    if (!limit.success) return { ok: false, response: rateLimitedResponse(limit) };
    return { ok: false, response: NextResponse.json({ error: "Invalid or revoked API key" }, { status: 401 }) };
  }
  const limit = await checkRateLimit(`site_api:${caller.keyName}`, "site_api");
  if (!limit.success) return { ok: false, response: rateLimitedResponse(limit) };
  if (!caller.scopes.includes(scope)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: `This key lacks the "${scope}" scope`, scopes: caller.scopes },
        { status: 403 },
      ),
    };
  }
  return { ok: true, caller };
}
