import { ObjectId, type Db } from "mongodb";
import { resolveAvatarUrl } from "@/lib/userAvatar";

/**
 * A past session as a timeline of who was in the call and when. Members are
 * ordered host first, then by booking order, so every member of the session
 * sees exactly the same view.
 */

export type TimelineStatus = "completed" | "left-early" | "missed";

export type TimelineMember = {
  userId: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
  isHost: boolean;
  status: TimelineStatus;
  /** When they entered the call (clamped to the session window), or null if they never joined. */
  joinedAt: string | null;
  /** When they left the call (clamped to the session window). */
  leftAt: string | null;
  /** False when the leave time wasn't recorded and is assumed to be the end. */
  leftKnown: boolean;
  /** Minutes in the call within the session window. */
  minutes: number;
};

export type SessionTimeline = {
  id: string;
  name: string | null;
  sessionType: string;
  start: string;
  end: string;
  durationMin: number;
  members: TimelineMember[];
  /** Minutes everyone who joined was in the call at the same time. */
  togetherMin: number;
};

type RawParticipant = {
  user_id: string | ObjectId;
  joined_at?: Date | string;
  call_joined_at?: Date | string | null;
  call_left_at?: Date | string | null;
  call_completed?: boolean;
};

export type TimelineSessionDoc = {
  _id: ObjectId;
  owner_id: string | ObjectId;
  start_time: Date | string;
  end_time: Date | string;
  session_type?: string;
  name?: string | null;
  session_participants?: RawParticipant[];
};

type UserDoc = {
  _id: ObjectId;
  name?: string | null;
  firstname?: string | null;
  lastname?: string | null;
  username?: string | null;
  avatar_url?: string | null;
  image?: string | null;
};

export const TIMELINE_SESSION_PROJECTION = {
  owner_id: 1,
  start_time: 1,
  end_time: 1,
  session_type: 1,
  name: 1,
  session_participants: 1,
} as const;

function toMs(v: Date | string | null | undefined): number | null {
  if (!v) return null;
  const ms = new Date(v).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function userName(u: UserDoc | undefined): string {
  if (!u) return "Former member";
  return (
    [u.firstname, u.lastname].filter(Boolean).join(" ").trim() ||
    u.name?.trim() ||
    (u.username ? `@${u.username}` : "Member")
  );
}

function buildOne(doc: TimelineSessionDoc, users: Map<string, UserDoc>): SessionTimeline {
  const startMs = toMs(doc.start_time) ?? 0;
  const endMs = toMs(doc.end_time) ?? startMs;
  const clamp = (ms: number) => Math.min(endMs, Math.max(startMs, ms));
  const ownerId = String(doc.owner_id);

  const parts = [...(doc.session_participants ?? [])].sort((a, b) => {
    const aHost = String(a.user_id) === ownerId ? 0 : 1;
    const bHost = String(b.user_id) === ownerId ? 0 : 1;
    if (aHost !== bHost) return aHost - bHost;
    return (toMs(a.joined_at) ?? 0) - (toMs(b.joined_at) ?? 0);
  });

  const spans: Array<[number, number] | null> = [];
  const members: TimelineMember[] = parts.map((p) => {
    const uid = String(p.user_id);
    const u = users.get(uid);
    const joinedRaw = toMs(p.call_joined_at);
    const leftRaw = toMs(p.call_left_at);

    let status: TimelineStatus = "missed";
    let joinedAt: number | null = null;
    let leftAt: number | null = null;
    let leftKnown = true;
    if (joinedRaw !== null) {
      joinedAt = clamp(joinedRaw);
      if (leftRaw !== null && leftRaw >= joinedRaw) {
        leftAt = clamp(leftRaw);
      } else {
        leftAt = endMs;
        leftKnown = Boolean(p.call_completed);
      }
      status = p.call_completed ? "completed" : "left-early";
    }
    spans.push(joinedAt !== null && leftAt !== null ? [joinedAt, leftAt] : null);

    return {
      userId: uid,
      name: userName(u),
      username: u?.username ?? null,
      avatarUrl: u ? resolveAvatarUrl(u) ?? null : null,
      isHost: uid === ownerId,
      status,
      joinedAt: joinedAt !== null ? new Date(joinedAt).toISOString() : null,
      leftAt: leftAt !== null ? new Date(leftAt).toISOString() : null,
      leftKnown,
      minutes: joinedAt !== null && leftAt !== null ? Math.round((leftAt - joinedAt) / 60_000) : 0,
    };
  });

  // Overlap of everyone who joined; zero if fewer than two people joined.
  const joined = spans.filter((s): s is [number, number] => s !== null);
  let togetherMin = 0;
  if (joined.length >= 2) {
    const from = Math.max(...joined.map((s) => s[0]));
    const to = Math.min(...joined.map((s) => s[1]));
    togetherMin = to > from ? Math.round((to - from) / 60_000) : 0;
  }

  return {
    id: String(doc._id),
    name: doc.name?.trim() || null,
    sessionType: doc.session_type ?? "focus",
    start: new Date(startMs).toISOString(),
    end: new Date(endMs).toISOString(),
    durationMin: Math.round((endMs - startMs) / 60_000),
    members,
    togetherMin,
  };
}

/** Hydrate sessions with participant profiles and build their timelines. */
export async function buildSessionTimelines(
  db: Db,
  docs: TimelineSessionDoc[],
): Promise<SessionTimeline[]> {
  const ids = new Set<string>();
  for (const d of docs) for (const p of d.session_participants ?? []) ids.add(String(p.user_id));
  const oids = [...ids].filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
  const userDocs = oids.length
    ? await db
        .collection<UserDoc>("users")
        .find(
          { _id: { $in: oids } },
          { projection: { name: 1, firstname: 1, lastname: 1, username: 1, avatar_url: 1, image: 1 } },
        )
        .toArray()
    : [];
  const users = new Map(userDocs.map((u) => [String(u._id), u]));
  return docs.map((d) => buildOne(d, users));
}
