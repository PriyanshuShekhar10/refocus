import { NextRequest, NextResponse } from "next/server";
import { buildLeaderboard } from "@/lib/communityLeaderboard";
import { checkRateLimit, getClientIp, rateLimitedResponse } from "@/lib/ratelimit";

/** Enough to fill the top 10 for each ranking (sessions this week, streak). */
const PER_RANKING = 10;

/**
 * GET /api/public/leaderboard
 *
 * Signed-out leaderboard for guests browsing the mobile app (App Store
 * guideline 5.1.1(v)). Same ranking as /api/community/leaderboard, limited to
 * the top members by sessions this week and by streak.
 */
export async function GET(req: NextRequest) {
  const rl = await checkRateLimit(`public-leaderboard:${getClientIp(req)}`, "api");
  if (!rl.success) return rateLimitedResponse(rl);

  try {
    const all = await buildLeaderboard(null);
    const top = (key: "s7" | "currentStreak") =>
      all
        .filter((m) => m[key] > 0)
        .sort((a, b) => b[key] - a[key] || a.name.localeCompare(b.name))
        .slice(0, PER_RANKING);
    const byId = new Map([...top("s7"), ...top("currentStreak")].map((m) => [m.id, m]));
    const members = [...byId.values()].map((m) => ({ ...m, isMe: false }));
    return NextResponse.json(
      { members },
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } },
    );
  } catch (err) {
    console.error("GET /api/public/leaderboard failed", err);
    return NextResponse.json({ error: "Service temporarily unavailable" }, { status: 503 });
  }
}
