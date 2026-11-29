import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ObjectId } from "mongodb";
import { blockUser } from "@/lib/blocking";
import { checkRateLimit, rateLimitedResponse } from "@/lib/ratelimit";
import { getDb } from "@/lib/mongodb";
import { resolveAvatarUrl } from "@/lib/userAvatar";

// GET /api/users/blocks: the users I have blocked, newest first.
export async function GET() {
  const session = await getServerSession(authOptions);
  const currentUserId = (session?.user as { id?: string } | undefined)?.id;
  if (!currentUserId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const blocks = await db
    .collection<{ blocker_id: string; blocked_id: string; created_at: Date }>("user_blocks")
    .find({ blocker_id: currentUserId, created_by_admin: { $exists: false } })
    .sort({ created_at: -1 })
    .limit(200)
    .toArray();

  const ids = blocks.map((b) => b.blocked_id).filter((id) => ObjectId.isValid(id));
  const users = ids.length
    ? await db
        .collection("users")
        .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } })
        .project({ name: 1, firstname: 1, lastname: 1, username: 1, avatar_url: 1, image: 1 })
        .toArray()
    : [];
  const byId = new Map(users.map((u) => [String(u._id), u]));

  const blocked = blocks
    .filter((b) => byId.has(b.blocked_id))
    .map((b) => {
      const u = byId.get(b.blocked_id)!;
      const name =
        [u.firstname, u.lastname].filter(Boolean).join(" ") || (u.name as string | null) || null;
      return {
        userId: b.blocked_id,
        name,
        username: (u.username as string | null) ?? null,
        avatarUrl: resolveAvatarUrl(u as { avatar_url?: string | null; image?: string | null }),
        blockedAt: new Date(b.created_at).toISOString(),
      };
    });

  return NextResponse.json({ blocked });
}

// POST /api/users/blocks { blocked_user_id }
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const currentUserId = (session?.user as { id?: string } | undefined)?.id;
  if (!currentUserId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = await checkRateLimit(currentUserId, "api");
  if (!rl.success) return rateLimitedResponse(rl);

  const body = await req.json().catch(() => ({}));
  const { blocked_user_id } = body as { blocked_user_id?: string };
  if (!blocked_user_id) {
    return NextResponse.json(
      { error: "Missing blocked_user_id" },
      { status: 400 },
    );
  }
  if (!ObjectId.isValid(blocked_user_id)) {
    return NextResponse.json({ error: "Invalid user id" }, { status: 400 });
  }
  if (blocked_user_id === currentUserId) {
    return NextResponse.json(
      { error: "Cannot block yourself" },
      { status: 400 },
    );
  }

  try {
    const result = await blockUser(currentUserId, blocked_user_id);
    return NextResponse.json({ ok: true, created: result.created });
  } catch (e) {
    const message = (e as Error).message;
    if (message === "User not found") {
      return NextResponse.json({ error: message }, { status: 404 });
    }
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
