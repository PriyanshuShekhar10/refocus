import { NextRequest, NextResponse, after } from "next/server";
import { publishCommentCount } from "@/lib/communityRealtime";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import { requireVerifiedEmail } from "@/lib/requireVerifiedEmail";
import { resolveAvatarUrl } from "@/lib/userAvatar";
import { ADMIN_ROLE } from "@/lib/admin";
import {
  collectThreadMentionedUserIds,
  resolveMentionedUserIds,
  toObjectIdList,
} from "@/lib/communityMentions.server";
import { notifyCommunityMentions } from "@/lib/notifyCommunityMention";
import { requireCommunityUnlocked } from "@/lib/communityUnlock.server";

// GET - Fetch comments for a post
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ postId: string }> }
) {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const unlockGate = await requireCommunityUnlocked(userId);
  if (unlockGate) return unlockGate;

  const { postId } = await params;

  if (!ObjectId.isValid(postId)) {
    return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
  }

  const db = await getDb();

  const comments = await db
    .collection("community_comments")
    .aggregate([
      {
        $match: {
          postId: new ObjectId(postId),
          deletedAt: { $exists: false },
        },
      },
      { $sort: { createdAt: 1 } },
      {
        $lookup: {
          from: "users",
          localField: "authorId",
          foreignField: "_id",
          as: "author",
        },
      },
      { $unwind: { path: "$author", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 1,
          content: 1,
          createdAt: 1,
          authorId: 1,
          "author.name": 1,
          "author.firstname": 1,
          "author.lastname": 1,
          "author.username": 1,
          "author.avatar_url": 1,
          "author.image": 1,
          "author.role": 1,
        },
      },
    ])
    .toArray();

  return NextResponse.json({
    comments: comments.map((c) => ({
      id: c._id.toString(),
      content: c.content,
      createdAt: c.createdAt,
      authorId: c.authorId.toString(),
      authorName:
        [c.author?.firstname, c.author?.lastname].filter(Boolean).join(" ") ||
        c.author?.name ||
        (c.author?.username ? `@${c.author.username}` : null) ||
        "Refocus member",
      authorUsername: c.author?.username || null,
      authorAvatarUrl: resolveAvatarUrl(c.author),
      authorInitials: `${(c.author?.firstname?.[0] || c.author?.name?.[0] || c.author?.username?.[0] || "U").toUpperCase()}${(c.author?.lastname?.[0] || "").toUpperCase()}`,
      authorIsAdmin: c.author?.role === ADMIN_ROLE,
    })),
  });
}

// POST - Add a comment to a post
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ postId: string }> }
) {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const emailGate = await requireVerifiedEmail(userId);
  if (emailGate) return emailGate;

  const { requireCommunityAccess } = await import("@/lib/communityModeration");
  const moderationGate = await requireCommunityAccess(userId);
  if (moderationGate) return moderationGate;
  const unlockGate = await requireCommunityUnlocked(userId);
  if (unlockGate) return unlockGate;

  const { postId } = await params;

  if (!ObjectId.isValid(postId)) {
    return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const { content } = body as { content?: string };

  if (!content || content.trim().length === 0) {
    return NextResponse.json({ error: "Content is required" }, { status: 400 });
  }

  if (content.length > 1000) {
    return NextResponse.json(
      { error: "Comment must be 1000 characters or less" },
      { status: 400 }
    );
  }

  const db = await getDb();

  // Check if post exists
  const post = await db
    .collection("community_posts")
    .findOne({ _id: new ObjectId(postId), deletedAt: { $exists: false } });

  if (!post) {
    return NextResponse.json({ error: "Post not found" }, { status: 404 });
  }

  const trimmedContent = content.trim();
  const mentionedUserIds = await resolveMentionedUserIds(
    db,
    userId,
    trimmedContent,
  );

  const comment = {
    postId: new ObjectId(postId),
    authorId: new ObjectId(userId),
    content: trimmedContent,
    mentionedUserIds: toObjectIdList(mentionedUserIds),
    createdAt: new Date(),
  };

  const result = await db.collection("community_comments").insertOne(comment);
  await publishCommentCount(db, postId);

  // Fetch author info
  const author = (await db
    .collection("users")
    .findOne(
      { _id: new ObjectId(userId) },
      { projection: { name: 1, firstname: 1, lastname: 1, username: 1, avatar_url: 1, image: 1, role: 1 } }
    )) as {
    name?: string | null;
    firstname?: string | null;
    lastname?: string | null;
    email?: string | null;
    username?: string | null;
    avatar_url?: string | null;
    image?: string | null;
    role?: string | null;
  } | null;

  const authorName =
    [author?.firstname, author?.lastname].filter(Boolean).join(" ") ||
    author?.name ||
    (author?.username ? `@${author.username}` : null) ||
    "Refocus member";

  const threadTaggedIds = await collectThreadMentionedUserIds(
    db,
    postId,
    String(result.insertedId),
  );
  const mentionSet = new Set(mentionedUserIds);
  const postAuthorId = String(post.authorId);
  const threadReplyIds = [
    ...new Set([
      ...threadTaggedIds.filter((id) => !mentionSet.has(id)),
      ...(postAuthorId !== userId && !mentionSet.has(postAuthorId)
        ? [postAuthorId]
        : []),
    ]),
  ];

  if (mentionedUserIds.length > 0) {
    after(() =>
      notifyCommunityMentions({
        db,
        kind: "mention",
        actorUserId: userId,
        actorName: authorName,
        contentPreview: comment.content,
        recipientIds: mentionedUserIds,
      }).catch((err) => {
        console.error("[email] community mention notify failed:", err);
      }),
    );
  }

  if (threadReplyIds.length > 0) {
    after(() =>
      notifyCommunityMentions({
        db,
        kind: "thread_reply",
        actorUserId: userId,
        actorName: authorName,
        contentPreview: comment.content,
        recipientIds: threadReplyIds,
      }).catch((err) => {
        console.error("[email] community thread reply notify failed:", err);
      }),
    );
  }

  return NextResponse.json({
    comment: {
      id: result.insertedId.toString(),
      content: comment.content,
      createdAt: comment.createdAt,
      authorId: userId,
      authorName:
        [author?.firstname, author?.lastname].filter(Boolean).join(" ") ||
        author?.name ||
        (author?.username ? `@${author.username}` : null) ||
        "Refocus member",
      authorUsername: author?.username || null,
      authorAvatarUrl: resolveAvatarUrl(author),
      authorInitials: `${(author?.firstname?.[0] || author?.name?.[0] || author?.username?.[0] || "U").toUpperCase()}${(author?.lastname?.[0] || "").toUpperCase()}`,
      authorIsAdmin: author?.role === ADMIN_ROLE,
    },
  });
}
