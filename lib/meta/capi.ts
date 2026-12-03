// Meta Conversions API (server-side events).
//
// All milestone events are sent from the dashboard backend, never the browser.
// Click attribution (_fbc / _fbp) is planted as first-party cookies on the
// site's apex (.refocus.co.in or .joinrefocus.com) by the marketing site's
// Cloudflare middleware (and by our own middleware.ts for ads that deep-link
// to the dashboard), then read here.
//
// Sending is a no-op unless META_PIXEL_ID and META_CAPI_ACCESS_TOKEN are set,
// and it never throws — analytics must not break product flows.

import { createHash } from "node:crypto";
import { getClientIp } from "@/lib/ratelimit";
import { hostFromHeaders, siteForHost } from "@/lib/domains";

const GRAPH_API_VERSION = "v21.0";
const REQUEST_TIMEOUT_MS = 5_000;

export type MetaEventName =
  | "CompleteRegistration"
  | "CompleteSession"
  | "Retained7Days"
  | "PowerUser";

export type MetaAttribution = { fbp?: string | null; fbc?: string | null };

export type MetaRequestContext = MetaAttribution & {
  ip?: string | null;
  userAgent?: string | null;
  /** Request host; picks event_source_url for the site the event came from. */
  host?: string | null;
};

type RequestLike =
  | Request
  | {
      headers?:
        | Record<string, string | string[] | undefined>
        | { get?: (key: string) => string | null };
    };

function readHeader(req: RequestLike, name: string): string | null {
  const headers = req?.headers;
  if (!headers) return null;
  if ("get" in headers && typeof headers.get === "function") {
    return headers.get(name);
  }
  const record = headers as Record<string, string | string[] | undefined>;
  const val = record[name] ?? record[name.toLowerCase()];
  return Array.isArray(val) ? (val[0] ?? null) : (val ?? null);
}

function readCookie(req: RequestLike, name: string): string | null {
  const header = readHeader(req, "cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      const raw = part.slice(eq + 1).trim();
      try {
        return raw ? decodeURIComponent(raw) : null;
      } catch {
        return raw || null;
      }
    }
  }
  return null;
}

/** Pull IP, user-agent and Meta attribution cookies off a request. Works with
 * NextRequest and NextAuth's plain-headers-record request shape alike. */
export function metaRequestContext(req: RequestLike | null | undefined): MetaRequestContext {
  if (!req) return {};
  const ip = getClientIp(req);
  return {
    ip: ip === "127.0.0.1" ? null : ip,
    userAgent: readHeader(req, "user-agent"),
    fbp: readCookie(req, "_fbp"),
    fbc: readCookie(req, "_fbc"),
    host: hostFromHeaders(req.headers as Parameters<typeof hostFromHeaders>[0]),
  };
}

/** Attribution worth persisting on the user doc (only non-empty values). */
export function attributionToStore(ctx: MetaRequestContext): MetaAttribution | null {
  const out: MetaAttribution = {};
  if (ctx.fbp) out.fbp = ctx.fbp;
  if (ctx.fbc) out.fbc = ctx.fbc;
  return Object.keys(out).length ? out : null;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function config() {
  const pixelId = process.env.META_PIXEL_ID?.trim();
  const accessToken = process.env.META_CAPI_ACCESS_TOKEN?.trim();
  if (!pixelId || !accessToken) return null;
  return {
    pixelId,
    accessToken,
    testEventCode: process.env.META_CAPI_TEST_EVENT_CODE?.trim() || undefined,
  };
}

export type SendMetaEventInput = {
  eventName: MetaEventName;
  /** Stable id — Meta dedupes on (event_name, event_id). */
  eventId: string;
  userId: string;
  email?: string | null;
  /** Request-time context (wins over stored attribution). */
  ctx?: MetaRequestContext;
  /** Attribution captured at signup, used when cookies are absent. */
  stored?: MetaAttribution | null;
  customData?: Record<string, unknown>;
  eventTime?: Date;
};

export async function sendMetaEvent(input: SendMetaEventInput): Promise<void> {
  const cfg = config();
  if (!cfg) return;

  try {
    const ctx = input.ctx ?? {};
    const fbp = ctx.fbp || input.stored?.fbp || undefined;
    const fbc = ctx.fbc || input.stored?.fbc || undefined;
    const email = input.email?.trim().toLowerCase();

    const userData: Record<string, unknown> = {
      external_id: [sha256(input.userId)],
    };
    if (email) userData.em = [sha256(email)];
    if (ctx.ip) userData.client_ip_address = ctx.ip;
    if (ctx.userAgent) userData.client_user_agent = ctx.userAgent;
    if (fbp) userData.fbp = fbp;
    if (fbc) userData.fbc = fbc;

    const site = siteForHost(ctx.host);
    const appUrl =
      site?.app ||
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      "https://dashboard.refocus.co.in";

    const event: Record<string, unknown> = {
      event_name: input.eventName,
      event_time: Math.floor((input.eventTime ?? new Date()).getTime() / 1000),
      event_id: input.eventId,
      action_source: "website",
      event_source_url: appUrl,
      user_data: userData,
    };
    if (input.customData) event.custom_data = input.customData;

    const body: Record<string, unknown> = { data: [event] };
    if (cfg.testEventCode) body.test_event_code = cfg.testEventCode;

    const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(
      cfg.pixelId,
    )}/events?access_token=${encodeURIComponent(cfg.accessToken)}`;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error(
        `[meta-capi] ${input.eventName} failed: ${res.status} ${text.slice(0, 500)}`,
      );
    }
  } catch (err) {
    console.error(`[meta-capi] ${input.eventName} error:`, err);
  }
}
