import { describe, it, expect, vi, beforeEach } from "vitest";
import { mockRequest, parseResponse, mockCollection, mockDb, mockSession } from "../../helpers";
import { ObjectId } from "mongodb";

const rl = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  rateLimitedResponse: vi.fn(),
}));
vi.mock("@/lib/ratelimit", () => ({
  checkRateLimit: rl.checkRateLimit,
  rateLimitedResponse: rl.rateLimitedResponse,
}));

const getBlockedUserIds = vi.hoisted(() => vi.fn());
vi.mock("@/lib/blocking", () => ({ getBlockedUserIds }));

const sessionsCol = mockCollection();
const usersCol = mockCollection();
const db = mockDb({ sessions: sessionsCol, users: usersCol });

vi.mock("@/lib/mongodb", () => ({
  getDb: vi.fn().mockImplementation(() => Promise.resolve(db)),
}));

import { GET } from "@/app/api/sessions/open-slots/route";

const USER_ID = "user123";
const OTHER_OWNER = String(new ObjectId());
const CANDIDATE_SESSION_ID = new ObjectId();
const FUTURE_START = new Date(Date.now() + 60 * 60 * 1000);

function req(start: string, durationMin: number | string) {
  return mockRequest(
    `/api/sessions/open-slots?start=${encodeURIComponent(start)}&durationMin=${durationMin}`,
    { method: "GET" },
  );
}

describe("GET /api/sessions/open-slots", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession(USER_ID);
    getBlockedUserIds.mockResolvedValue(new Set());
    rl.checkRateLimit.mockResolvedValue({
      success: true,
      limit: 100,
      remaining: 99,
      reset: Date.now() + 60_000,
    });
    rl.rateLimitedResponse.mockReturnValue(
      new Response(JSON.stringify({ error: "Too many" }), { status: 429 }),
    );
    sessionsCol.find.mockReturnValue({
      sort: () => ({ limit: () => ({ toArray: async () => [] }) }),
    });
    usersCol.find.mockReturnValue({
      project: () => ({ toArray: async () => [] }),
    });
  });

  it("returns 401 when not authenticated", async () => {
    mockSession(null);
    const { status, json } = await parseResponse(
      await GET(req(FUTURE_START.toISOString(), 25)),
    );
    expect(status).toBe(401);
    expect(json.error).toBe("Unauthorized");
  });

  it("returns 400 for an invalid durationMin", async () => {
    const { status, json } = await parseResponse(
      await GET(req(FUTURE_START.toISOString(), 40)),
    );
    expect(status).toBe(400);
    expect(json.error).toMatch(/Invalid/);
  });

  it("returns 400 for a missing/invalid start", async () => {
    const { status, json } = await parseResponse(
      await GET(req("not-a-date", 25)),
    );
    expect(status).toBe(400);
    expect(json.error).toMatch(/Invalid/);
  });

  it("returns an empty list for a start time in the past", async () => {
    const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { status, json } = await parseResponse(await GET(req(past, 25)));
    expect(status).toBe(200);
    expect(json.people).toEqual([]);
  });

  it("returns an empty list when no candidates exist", async () => {
    const { status, json } = await parseResponse(
      await GET(req(FUTURE_START.toISOString(), 25)),
    );
    expect(status).toBe(200);
    expect(json.people).toEqual([]);
  });

  it("lists a candidate's owner info, excluding blocked owners", async () => {
    sessionsCol.find.mockReturnValue({
      sort: () => ({
        limit: () => ({
          toArray: async () => [
            {
              _id: CANDIDATE_SESSION_ID,
              owner_id: OTHER_OWNER,
              start_time: FUTURE_START,
              participant_count: 1,
            },
          ],
        }),
      }),
    });
    usersCol.find.mockReturnValue({
      project: () => ({
        toArray: async () => [
          {
            _id: new ObjectId(OTHER_OWNER),
            firstname: "Asha",
            lastname: "K",
            username: "asha",
            avatar_url: "https://example.com/a.png",
            publicAttendance: { percent: 80, booked: 5, attended: 4 },
          },
        ],
      }),
    });

    const { status, json } = await parseResponse(
      await GET(req(FUTURE_START.toISOString(), 25)),
    );
    expect(status).toBe(200);
    expect(json.people).toEqual([
      {
        sessionId: String(CANDIDATE_SESSION_ID),
        name: "Asha K",
        username: "asha",
        avatarUrl: "https://example.com/a.png",
        attendance: { percent: 80, booked: 5, attended: 4 },
      },
    ]);
  });

  it("excludes a candidate whose owner is blocked", async () => {
    getBlockedUserIds.mockResolvedValue(new Set([OTHER_OWNER]));
    sessionsCol.find.mockReturnValue({
      sort: () => ({
        limit: () => ({
          toArray: async () => [
            {
              _id: CANDIDATE_SESSION_ID,
              owner_id: OTHER_OWNER,
              start_time: FUTURE_START,
              participant_count: 1,
            },
          ],
        }),
      }),
    });

    const { status, json } = await parseResponse(
      await GET(req(FUTURE_START.toISOString(), 25)),
    );
    expect(status).toBe(200);
    expect(json.people).toEqual([]);
  });

  it("queries sessions by the exact start+duration, excluding the caller", async () => {
    await GET(req(FUTURE_START.toISOString(), 50));
    const filter = sessionsCol.find.mock.calls[0][0];
    expect(filter.duration_min).toBe(50);
    expect(filter.owner_id).toEqual({ $ne: USER_ID });
    expect(filter["session_participants.user_id"]).toEqual({ $ne: USER_ID });
  });
});
