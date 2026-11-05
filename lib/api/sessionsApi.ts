/**
 * Sessions API layer – centralizes all /api/sessions calls.
 * Each method returns { ok, data?, error? }; callers can throw ApiError for consistent handling.
 */

import type { FetchedSession, OccupiedSession } from "@/types/calendar";
import type { DurationMin, SessionType } from "@/constants/calendar";

// ============================================
// Types
// ============================================

export type ApiResult<T> =
  | { ok: true; data: T; error?: never; code?: never }
  | { ok: false; data?: never; error: string; code?: string };

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly body?: unknown,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type ListSessionsPayload = {
  currentUserId: string | null;
  sessions: FetchedSession[];
  occupied: OccupiedSession[];
};

export type CreateSessionPayload = { id: string };

export type OpenSlotPerson = {
  sessionId: string;
  name: string;
  username?: string | null;
  avatarUrl?: string | null;
  attendance?: { percent: number; booked: number; attended: number } | null;
};

export type PatchSessionPayload = Partial<Pick<FetchedSession, "name" | "color">>;

// ============================================
// Helpers
// ============================================

async function parseJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function getErrorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "error" in data && typeof (data as { error: unknown }).error === "string") {
    return (data as { error: string }).error;
  }
  return fallback;
}

function getErrorCode(data: unknown): string | undefined {
  if (
    data &&
    typeof data === "object" &&
    "code" in data &&
    typeof (data as { code: unknown }).code === "string"
  ) {
    return (data as { code: string }).code;
  }
  return undefined;
}

function errorResult(data: unknown, fallback: string): ApiResult<never> {
  return {
    ok: false,
    error: getErrorMessage(data, fallback),
    code: getErrorCode(data),
  };
}

// ============================================
// API methods
// ============================================

const BASE = "/api/sessions";

/**
 * GET /api/sessions?from=ISO&to=ISO
 */
export async function list(
  from: string,
  to: string,
): Promise<ApiResult<ListSessionsPayload>> {
  const url = `${BASE}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const res = await fetch(url);
  const data = await parseJson(res);

  if (!res.ok) {
    return errorResult(data, res.statusText || "Failed to load sessions");
  }

  const payload = (data || {}) as {
    currentUserId?: string | null;
    sessions?: FetchedSession[];
    occupied?: OccupiedSession[];
  };
  return {
    ok: true,
    data: {
      currentUserId: payload.currentUserId ?? null,
      sessions: payload.sessions ?? [],
      occupied: payload.occupied ?? [],
    },
  };
}

/**
 * GET /api/sessions?mineUpcoming=1 — all of the caller's future/in-progress sessions
 */
export async function listMineUpcoming(): Promise<ApiResult<ListSessionsPayload>> {
  const res = await fetch(`${BASE}?mineUpcoming=1`);
  const data = await parseJson(res);

  if (!res.ok) {
    return errorResult(data, res.statusText || "Failed to load sessions");
  }

  const payload = (data || {}) as {
    currentUserId?: string | null;
    sessions?: FetchedSession[];
    occupied?: OccupiedSession[];
  };
  return {
    ok: true,
    data: {
      currentUserId: payload.currentUserId ?? null,
      sessions: payload.sessions ?? [],
      occupied: payload.occupied ?? [],
    },
  };
}

/**
 * GET /api/sessions/open-slots?start=ISO&durationMin=N — other people's open
 * sessions at this exact start+duration, for the "book with them instead" prompt.
 */
export async function listOpenSlots(
  start: string,
  durationMin: DurationMin,
): Promise<ApiResult<{ people: OpenSlotPerson[] }>> {
  const url = `${BASE}/open-slots?start=${encodeURIComponent(start)}&durationMin=${durationMin}`;
  const res = await fetch(url);
  const data = await parseJson(res);

  if (!res.ok) {
    return errorResult(data, "Failed to check availability");
  }
  const payload = (data || {}) as { people?: OpenSlotPerson[] };
  return { ok: true, data: { people: payload.people ?? [] } };
}

/**
 * POST /api/sessions – create a session
 */
export async function create(params: {
  start: string;
  durationMin: DurationMin;
  sessionType: SessionType;
  quietOwner?: boolean;
}): Promise<ApiResult<CreateSessionPayload>> {
  const res = await fetch(BASE, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      start: params.start,
      durationMin: params.durationMin,
      sessionType: params.sessionType,
      quietOwner: params.quietOwner ?? false,
    }),
  });
  const data = await parseJson(res);

  if (!res.ok) {
    return errorResult(data, "Failed to create session");
  }

  const id = (data as { id?: string } | null)?.id;
  if (!id) {
    return { ok: false, error: "Invalid response: missing id" };
  }
  return { ok: true, data: { id } };
}

/**
 * POST /api/sessions/:id/join – join/book a session
 */
export async function join(
  id: string,
  quiet?: boolean,
): Promise<ApiResult<Record<string, never>>> {
  const res = await fetch(`${BASE}/${id}/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ quiet: quiet ?? false }),
  });
  const data = await parseJson(res);

  if (!res.ok) {
    return errorResult(data, "Failed to join session");
  }
  return { ok: true, data: {} };
}

/**
 * POST /api/sessions/:id/leave – leave a session (participant only; session stays available for owner)
 */
export async function leave(
  id: string,
  message?: string,
): Promise<ApiResult<Record<string, never>>> {
  const res = await fetch(`${BASE}/${id}/leave`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(message ? { message } : {}),
  });
  const data = await parseJson(res);

  if (!res.ok) {
    return errorResult(data, "Failed to leave session");
  }
  return { ok: true, data: {} };
}

/**
 * DELETE /api/sessions/:id – owner deletes; if session has 2 participants, transfers ownership to the other person
 */
export async function deleteSession(
  id: string,
  message?: string,
): Promise<ApiResult<Record<string, never>>> {
  const res = await fetch(`${BASE}/${id}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(message ? { message } : {}),
  });
  const data = await parseJson(res);

  if (!res.ok) {
    return errorResult(data, "Failed to delete session");
  }
  return { ok: true, data: {} };
}

/**
 * PATCH /api/sessions/:id – update name/color
 */
export async function patch(
  id: string,
  body: PatchSessionPayload,
): Promise<ApiResult<Record<string, never>>> {
  const res = await fetch(`${BASE}/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await parseJson(res);

  if (!res.ok) {
    return errorResult(data, "Failed to update session");
  }
  return { ok: true, data: {} };
}

// Optional: throw helpers for callers that prefer try/catch
export function assertOk<T>(result: ApiResult<T>): asserts result is { ok: true; data: T } {
  if (!result.ok) {
    throw new ApiError(result.error, undefined, undefined, result.code);
  }
}
