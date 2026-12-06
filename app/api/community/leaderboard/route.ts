import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { buildLeaderboard } from "@/lib/communityLeaderboard";

export type { LeaderboardMember } from "@/lib/communityLeaderboard";

// GET /api/community/leaderboard
//
// Ranks community members by completed-session count, time in session
// calls and focus streak.
// A member is visible on the board the same way they're visible in
// community search: friends always, everyone else unless they opted out of
// a public profile or either side blocked the other. The viewer's own row
// is always included, even with zero sessions.
export async function GET() {
  try {
    return await handleGet();
  } catch (err) {
    console.error("GET /api/community/leaderboard failed", err);
    return NextResponse.json(
      { error: "Service temporarily unavailable" },
      { status: 503 },
    );
  }
}

async function handleGet() {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const members = await buildLeaderboard(userId);
  return NextResponse.json({ members });
}
