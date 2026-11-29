import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { ObjectId } from "mongodb";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { getBlockedUserIds } from "@/lib/blocking";
import { resolveAvatarUrl } from "@/lib/userAvatar";
import {
  escapeRegex,
  userDisplayName,
} from "@/lib/communityMentions";

type SearchUser = {
  _id: ObjectId;
  username?: string | null;
  firstname?: string | null;
  lastname?: string | null;
  name?: string | null;
  avatar_url?: string | null;
  image?: string | null;
};

function isVisibleToSearcher(
  user: SearchUser,
  userId: string,
  blocked: Set<string>,
): boolean {
  const id = String(user._id);
  return id !== userId && !blocked.has(id);
}

function buildSearchFilter(q: string): Record<string, unknown> {
  const terms = q.split(/\s+/).filter(Boolean);
  if (terms.length === 0) return {};

  return {
    $and: terms.map((term) => ({
      $or: [
        { username: { $regex: escapeRegex(term), $options: "i" } },
        { firstname: { $regex: escapeRegex(term), $options: "i" } },
        { lastname: { $regex: escapeRegex(term), $options: "i" } },
        { name: { $regex: escapeRegex(term), $options: "i" } },
      ],
    })),
  };
}

function matchesExactLabel(user: SearchUser, q: string): boolean {
  const key = q.trim().toLowerCase();
  return (
    user.username?.toLowerCase() === key ||
    userDisplayName(user).toLowerCase() === key
  );
}

// GET /api/community/users/search?q=dev&limit=8
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const exact = searchParams.get("exact") === "1";
  const limit = Math.min(
    Math.max(parseInt(searchParams.get("limit") || "8", 10) || 8, 1),
    20,
  );

  if (!q || q.length > 40 || !/^[a-z0-9_ .'.-]+$/i.test(q)) {
    return NextResponse.json({ users: [] });
  }

  const db = await getDb();
  const blocked = await getBlockedUserIds(userId);

  const candidates = (await db
    .collection("users")
    .find({
      ...buildSearchFilter(q),
      _id: { $ne: new ObjectId(userId) },
    })
    .project({
      username: 1,
      firstname: 1,
      lastname: 1,
      name: 1,
      avatar_url: 1,
      image: 1,
    })
    .limit(exact ? 10 : 40)
    .toArray()) as SearchUser[];

  const users = candidates
    .filter((user) => isVisibleToSearcher(user, userId, blocked))
    .filter((user) => (exact ? matchesExactLabel(user, q) : true))
    .slice(0, limit)
    .map((user) => ({
      id: String(user._id),
      username: user.username as string,
      name: userDisplayName(user),
      avatarUrl: resolveAvatarUrl(user),
    }));

  return NextResponse.json({ users });
}
