"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { Calendar, ChevronDown, Clock, MessageCircle, MoreHorizontal, Search } from "lucide-react";
import FriendChat from "../FriendChat";
import BookSessionModal from "../BookSessionModal";
import type { FriendData, FriendRequestData, SessionRequestData } from "./types";
import { ensureAblyAccess, getAblyClient, safeChannelSubscribe } from "@/lib/ably-client";
import { userChannel } from "@/lib/realtimeChannels";
import { useIsMobileShell } from "@/hooks/useIsMobileShell";
import { useFriendsData } from "@/hooks/useFriendsData";
import { useHasMounted } from "@/hooks/useHasMounted";
import { Shell } from "@/components/design";
import { useWallpaperSurface } from "@/hooks/useWallpaperSurface";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { RoleTag } from "@/components/founder-tag";
import {
  FIRST_SESSION_REQUIRED_CODE,
  FIRST_SESSION_REQUIRED_MESSAGE,
} from "@/lib/sessionAttendanceMessages";

type ProfilePreviewPayload = {
  username: string;
  name: string;
  about?: string | null;
  avatarUrl?: string | null;
};

interface FriendsProps {
  onPreviewProfile?: (profile: ProfilePreviewPayload) => void;
}

type ListMode = "all" | "recent";

const card = "rounded-[18px] border-2 border-b-4 border-rf-chunk bg-rf-card";
const sectionTitle = "text-[15px] font-extrabold tracking-[-0.01em] text-rf-ink";
const TINTS = [
  "bg-rf-tint-sage",
  "bg-rf-tint-blush",
  "bg-rf-tint-butter",
  "bg-rf-tint-lavender",
  "bg-rf-tint-clay",
  "bg-rf-tint-sky",
];

function tintFor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?"
  );
}

function timeAgo(iso: string | undefined): string {
  if (!iso) return "";
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  const days = Math.floor(diff / 86400);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function friendsFor(iso?: string): string {
  if (!iso) return "friends";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return "friends since today";
  if (days < 30) return `friends · ${days} day${days === 1 ? "" : "s"}`;
  const months = Math.floor(days / 30);
  if (months < 12) return `friends · ${months} month${months === 1 ? "" : "s"}`;
  const years = Math.floor(months / 12);
  return `friends · ${years} year${years === 1 ? "" : "s"}`;
}

function sessionWhen(r: SessionRequestData): string {
  const when = new Date(r.start).toLocaleString(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  return `${when} · ${r.durationMin} min`;
}

function PersonAvatar({
  id,
  name,
  src,
  size = 40,
}: {
  id: string;
  name: string;
  src?: string | null;
  size?: number;
}) {
  return (
    <Avatar className="shrink-0" style={{ width: size, height: size }}>
      {src ? <AvatarImage src={src} alt={name} /> : null}
      <AvatarFallback
        className={`${tintFor(id)} font-extrabold text-rf-ink`}
        style={{ fontSize: size >= 40 ? 13 : 11 }}
      >
        {initialsOf(name)}
      </AvatarFallback>
    </Avatar>
  );
}

type Incoming =
  | { kind: "session"; at: number; r: SessionRequestData }
  | { kind: "friend"; at: number; r: FriendRequestData };

type Sent =
  | { kind: "session"; at: number; r: SessionRequestData }
  | { kind: "friend"; at: number; r: FriendRequestData };

export default function Friends({ onPreviewProfile }: FriendsProps) {
  const { data: session } = useSession();
  const { isMobile } = useIsMobileShell();
  const { wallpaperActive } = useWallpaperSurface();
  const mounted = useHasMounted();
  const currentUserId = (session?.user as { id?: string } | undefined)?.id;
  const {
    incoming,
    outgoing,
    friends,
    sessIncoming,
    sessOutgoing,
    unreadCounts,
    setUnreadCounts,
    loading,
    error,
    refresh,
    mutateFriends,
  } = useFriendsData();
  const [respondNoteById, setRespondNoteById] = useState<Record<string, string>>({});
  const [noteOpenId, setNoteOpenId] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [openChatFriendId, setOpenChatFriendId] = useState<string | null>(null);
  const [openChatFriendLabel, setOpenChatFriendLabel] = useState<string>("");
  const [openChatFriendAvatarUrl, setOpenChatFriendAvatarUrl] = useState<string | null>(null);
  const [bookFriend, setBookFriend] = useState<FriendData | null>(null);
  const [unfriendingIds, setUnfriendingIds] = useState<Record<string, boolean>>({});
  const [menuId, setMenuId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [listMode, setListMode] = useState<ListMode>("all");
  const [sentOpen, setSentOpen] = useState(true);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!currentUserId) return;
    let cancelled = false;
    const client = getAblyClient();
    const channel = client.channels.get(userChannel(currentUserId));
    const onEvent = (message: { data?: unknown }) => {
      try {
        const d = message.data as
          | { type?: string; payload?: { friendId?: string; count?: number; delta?: number } }
          | undefined;
        if (!d?.type || !d.payload?.friendId) return;
        if (d.type === "unread:update") {
          setUnreadCounts((prev) => ({ ...prev, [d.payload!.friendId!]: d.payload!.count ?? 0 }));
        } else if (d.type === "unread:inc") {
          setUnreadCounts((prev) => {
            const curr = prev[d.payload!.friendId!] || 0;
            return { ...prev, [d.payload!.friendId!]: curr + (d.payload!.delta || 1) };
          });
        }
      } catch {}
    };
    void ensureAblyAccess(userChannel(currentUserId)).then(() => {
      if (!cancelled) safeChannelSubscribe(channel, "event", onEvent);
    });
    return () => {
      cancelled = true;
      channel.unsubscribe("event", onEvent);
    };
  }, [currentUserId, setUnreadCounts]);

  // Close the row menu on outside click / Escape.
  useEffect(() => {
    if (!menuId) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuId(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuId(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuId]);

  const withBusy = async (id: string, fn: () => Promise<void>) => {
    if (busyIds[id]) return;
    setBusyIds((p) => ({ ...p, [id]: true }));
    try {
      await fn();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusyIds((p) => {
        const n = { ...p };
        delete n[id];
        return n;
      });
    }
  };

  const respondFriendRequest = (id: string, action: "accept" | "decline") =>
    withBusy(id, async () => {
      const res = await fetch(`/api/friends/requests/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed");
      await refresh();
    });

  const respondSessionRequest = (id: string, action: "accept" | "decline") =>
    withBusy(id, async () => {
      const note = respondNoteById[id] || undefined;
      const res = await fetch(`/api/session-requests/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, message: note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.code === FIRST_SESSION_REQUIRED_CODE
            ? FIRST_SESSION_REQUIRED_MESSAGE
            : data.error || "Failed to respond",
        );
      }
      setRespondNoteById((prev) => ({ ...prev, [id]: "" }));
      setNoteOpenId(null);
      await refresh();
    });

  const deleteSessionRequest = (id: string) =>
    withBusy(id, async () => {
      const res = await fetch(`/api/session-requests/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to cancel request");
      await refresh();
    });

  const filteredFriends = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, "");
    let list = friends;
    if (q) {
      list = list.filter((f) =>
        [f.name, f.username, f.email].filter(Boolean).join(" ").toLowerCase().includes(q),
      );
    }
    if (listMode === "recent") {
      list = [...list].sort((a, b) => {
        const ta = a.since ? new Date(a.since).getTime() : 0;
        const tb = b.since ? new Date(b.since).getTime() : 0;
        return tb - ta;
      });
    }
    return list;
  }, [friends, listMode, query]);

  const incomingAll = useMemo<Incoming[]>(
    () =>
      [
        ...sessIncoming.map((r) => ({ kind: "session" as const, at: new Date(r.created_at ?? r.start).getTime(), r })),
        ...incoming.map((r) => ({ kind: "friend" as const, at: new Date(r.created_at).getTime(), r })),
      ].sort((a, b) => b.at - a.at),
    [incoming, sessIncoming],
  );

  const sentAll = useMemo<Sent[]>(
    () =>
      [
        ...sessOutgoing.map((r) => ({ kind: "session" as const, at: new Date(r.created_at ?? r.start).getTime(), r })),
        ...outgoing.map((r) => ({ kind: "friend" as const, at: new Date(r.created_at).getTime(), r })),
      ].sort((a, b) => b.at - a.at),
    [outgoing, sessOutgoing],
  );

  const unfriend = async (f: FriendData) => {
    setMenuId(null);
    const label = f.name || f.email || f.username || "this friend";
    const ok = window.confirm(
      `Unfriend ${label}? You won't be able to chat or book sessions until they're added again. Existing booked sessions will remain.`,
    );
    if (!ok || unfriendingIds[f.user_id]) return;
    setUnfriendingIds((prev) => ({ ...prev, [f.user_id]: true }));
    const snapshot = friends;
    void mutateFriends(
      (current) => ({ friends: (current?.friends ?? []).filter((x) => x.user_id !== f.user_id) }),
      { revalidate: false },
    );
    try {
      const res = await fetch(`/api/friends/${encodeURIComponent(f.user_id)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && res.status !== 404) throw new Error(data.error || "Failed to unfriend");
      if (openChatFriendId === f.user_id) setOpenChatFriendId(null);
      if (bookFriend?.user_id === f.user_id) setBookFriend(null);
      setUnreadCounts((prev) => {
        if (!(f.user_id in prev)) return prev;
        const next = { ...prev };
        delete next[f.user_id];
        return next;
      });
      await refresh();
    } catch (e) {
      void mutateFriends({ friends: snapshot }, { revalidate: false });
      alert((e as Error).message);
    } finally {
      setUnfriendingIds((prev) => {
        const next = { ...prev };
        delete next[f.user_id];
        return next;
      });
    }
  };

  const openChat = (f: FriendData) => {
    setMenuId(null);
    setOpenChatFriendId(f.user_id);
    setOpenChatFriendLabel(f.email || f.user_id);
    setOpenChatFriendAvatarUrl(f.avatarUrl ?? null);
  };

  const openProfile =
    onPreviewProfile &&
    ((f: FriendData) => {
      setMenuId(null);
      if (!f.username) return;
      onPreviewProfile({ username: f.username, name: f.name || f.email || f.user_id, avatarUrl: f.avatarUrl ?? null });
    });

  const q = query.trim();

  return (
    <Shell transparent={wallpaperActive}>
      <div className="mx-auto flex max-w-[980px] flex-col gap-7" style={{ padding: isMobile ? "8px 4px" : 0 }}>
        <header className="flex flex-col gap-1.5">
          <h1 className="text-[clamp(24px,4vw,32px)] font-semibold leading-[1.05] tracking-[-0.04em] text-rf-ink">
            Friends
          </h1>
          <p className="text-sm text-rf-ink-soft">
            Chat with accountability partners, respond to requests, and book focus sessions together.
          </p>
        </header>

        {error ? (
          <div className="rounded-[14px] border-2 border-rf-danger/35 bg-rf-danger-soft px-4 py-3 text-sm text-rf-danger">
            {error}
          </div>
        ) : null}

        {incomingAll.length > 0 ? (
          <section className="flex flex-col gap-2.5">
            <div className="flex items-baseline gap-2.5 px-1">
              <h2 className={sectionTitle}>Needs your reply</h2>
              <span className="inline-flex min-w-5 justify-center rounded-full bg-rf-primary px-[7px] font-rf-mono text-[11px] font-medium leading-[18px] text-white">
                {incomingAll.length}
              </span>
            </div>
            <div className="rounded-[18px] border-2 border-b-4 border-rf-primary/40 bg-rf-card">
              {incomingAll.map((item, i) => {
                const r = item.r;
                const isSession = item.kind === "session";
                const name = r.from_user_name || "A Refocus member";
                const busy = !!busyIds[r.id];
                const noteOpen = noteOpenId === r.id;
                const message = isSession ? (r as SessionRequestData).message : null;
                return (
                  <div
                    key={`${item.kind}-${r.id}`}
                    className={`flex flex-col gap-2.5 px-4 py-3.5 ${i > 0 ? "border-t-2 border-rf-line-soft" : ""}`}
                  >
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                      <div className="flex min-w-0 flex-[1_1_260px] items-center gap-3">
                        <PersonAvatar id={r.from_user_id} name={name} src={r.from_user_avatar_url} />
                        <div className="flex min-w-0 flex-col">
                          <span className="text-sm leading-[1.35] text-rf-ink">
                            <span className="font-extrabold">{name}</span>{" "}
                            {isSession ? "wants to focus with you" : "sent you a friend request"}
                          </span>
                          <span className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-rf-ink-mute">
                            {isSession ? <Clock className="h-3 w-3" /> : null}
                            {mounted
                              ? isSession
                                ? sessionWhen(r as SessionRequestData)
                                : timeAgo((r as FriendRequestData).created_at)
                              : " "}
                          </span>
                        </div>
                      </div>
                      <div className="ml-auto flex items-center gap-2">
                        {isSession ? (
                          <button
                            type="button"
                            onClick={() => setNoteOpenId(noteOpen ? null : r.id)}
                            className="h-[34px] rounded-[10px] px-3 text-[12.5px] font-bold text-rf-ink-soft hover:bg-rf-line-soft"
                          >
                            {noteOpen ? "Hide note" : "Add note"}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            isSession ? respondSessionRequest(r.id, "decline") : respondFriendRequest(r.id, "decline")
                          }
                          className="rf-btn h-[34px] rounded-xl px-3.5 text-[13px]"
                        >
                          Decline
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            isSession ? respondSessionRequest(r.id, "accept") : respondFriendRequest(r.id, "accept")
                          }
                          className="rf-btn-primary h-[34px] rounded-xl px-4 text-[13px]"
                        >
                          Accept
                        </button>
                      </div>
                    </div>
                    {message ? (
                      <p className="ml-[52px] border-l-2 border-rf-chunk pl-2.5 text-[13px] italic text-rf-ink-soft">
                        “{message}”
                      </p>
                    ) : null}
                    {noteOpen ? (
                      <input
                        autoFocus
                        value={respondNoteById[r.id] || ""}
                        onChange={(e) => setRespondNoteById((prev) => ({ ...prev, [r.id]: e.target.value }))}
                        placeholder="Optional note with your reply"
                        className="ml-[52px] h-9 rounded-[10px] border-2 border-rf-chunk bg-rf-card px-3 text-[13px] text-rf-ink outline-none focus:border-rf-primary/50"
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        <section className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <div className="flex items-baseline gap-2.5">
              <h2 className={sectionTitle}>Your circle</h2>
              <span className="font-rf-mono text-[11.5px] text-rf-ink-mute">
                {friends.length} friend{friends.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label
                role="search"
                className="flex h-9 w-[220px] max-w-full items-center gap-2 rounded-xl border-2 border-rf-chunk bg-rf-card px-3 text-rf-ink-mute focus-within:border-rf-primary/50"
              >
                <Search className="h-[15px] w-[15px] shrink-0" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search friends"
                  aria-label="Search friends"
                  className="min-w-0 flex-1 border-0 bg-transparent text-[13px] text-rf-ink outline-none"
                />
              </label>
              <div className="inline-flex gap-0.5 rounded-xl bg-rf-line-soft p-[3px]">
                {(
                  [
                    ["all", "All", String(friends.length)],
                    ["recent", "Recent", ""],
                  ] as const
                ).map(([key, label, count]) => {
                  const on = listMode === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setListMode(key)}
                      aria-pressed={on}
                      className={`inline-flex h-[30px] items-center gap-1.5 rounded-[9px] px-3 text-[12.5px] font-bold ${
                        on ? "bg-rf-card text-rf-ink shadow-[0_2px_0_var(--rf-chunk)]" : "text-rf-ink-soft"
                      }`}
                    >
                      {label}
                      {count ? <span className="font-rf-mono text-[10.5px] text-rf-ink-mute">{count}</span> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className={card}>
            {loading && friends.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-rf-ink-mute">Loading your circle…</p>
            ) : filteredFriends.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-bold text-rf-ink">{q ? "No friends match that search" : "No friends yet"}</p>
                <p className="mt-1 text-[13px] text-rf-ink-mute">
                  {q ? "Try a different name or handle." : "Send a friend request from a profile to start your circle."}
                </p>
              </div>
            ) : (
              filteredFriends.map((f, i) => {
                const name = f.name || f.email || f.user_id;
                const unread = unreadCounts[f.user_id] || 0;
                const handle = f.username ? `@${f.username}` : f.email ?? null;
                const meta = [handle, mounted ? friendsFor(f.since) : null].filter(Boolean).join(" · ");
                const first = i === 0;
                const last = i === filteredFriends.length - 1;
                return (
                  <div
                    key={f.user_id}
                    className={`relative flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 transition-colors hover:bg-rf-bg/60 ${
                      first ? "rounded-t-[16px]" : "border-t-2 border-rf-line-soft"
                    } ${last ? "rounded-b-[14px]" : ""}`}
                  >
                    <button
                      type="button"
                      onClick={() => openProfile?.(f)}
                      disabled={!openProfile || !f.username}
                      className="flex min-w-0 flex-[1_1_240px] items-center gap-3 text-left disabled:cursor-default"
                    >
                      <PersonAvatar id={f.user_id} name={name} src={f.avatarUrl} />
                      <div className="flex min-w-0 flex-col">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[14.5px] font-bold text-rf-ink">{name}</span>
                          <RoleTag userId={f.user_id} isAdmin={f.isAdmin} />
                          {unread > 0 ? (
                            <span className="rounded-full bg-rf-primary px-[7px] font-rf-mono text-[10.5px] font-medium leading-[18px] text-white">
                              {unread} new
                            </span>
                          ) : null}
                        </div>
                        {meta ? <span className="truncate text-[12.5px] text-rf-ink-mute">{meta}</span> : null}
                      </div>
                    </button>
                    <div className="ml-auto flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openChat(f)}
                        className="rf-btn h-[34px] rounded-xl px-3 text-[13px]"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Chat
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuId(null);
                          setBookFriend(f);
                        }}
                        className="rf-btn-primary h-[34px] rounded-xl px-3.5 text-[13px]"
                      >
                        <Calendar className="h-3.5 w-3.5" />
                        Book session
                      </button>
                      <div ref={menuId === f.user_id ? menuRef : undefined} className="relative">
                        <button
                          type="button"
                          onClick={() => setMenuId(menuId === f.user_id ? null : f.user_id)}
                          title="More"
                          aria-label={`More actions for ${name}`}
                          aria-expanded={menuId === f.user_id}
                          className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-[10px] text-rf-ink-mute hover:bg-rf-line-soft hover:text-rf-ink"
                        >
                          <MoreHorizontal className="h-[18px] w-[18px]" />
                        </button>
                        {menuId === f.user_id ? (
                          <div className="absolute right-0 top-[40px] z-20 flex min-w-[180px] flex-col rounded-[14px] border-2 border-b-4 border-rf-chunk bg-rf-card p-1.5 shadow-[0_10px_24px_rgba(0,0,0,.08)]">
                            {openProfile && f.username ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openProfile(f)}
                                  className="rounded-lg px-2.5 py-2 text-left text-[13px] font-bold text-rf-ink hover:bg-rf-bg"
                                >
                                  View profile
                                </button>
                                <div className="mx-1.5 my-1 h-px bg-rf-line-soft" />
                              </>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => void unfriend(f)}
                              disabled={!!unfriendingIds[f.user_id]}
                              className="rounded-lg px-2.5 py-2 text-left text-[13px] font-bold text-rf-warn hover:bg-rf-warn-soft disabled:opacity-60"
                            >
                              Unfriend
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {sentAll.length > 0 ? (
          <section className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => setSentOpen((v) => !v)}
              aria-expanded={sentOpen}
              className="flex items-center gap-2.5 px-1 text-left text-rf-ink"
            >
              <h2 className={sectionTitle}>Sent requests</h2>
              <span className="font-rf-mono text-[11.5px] text-rf-ink-mute">{sentAll.length} waiting</span>
              <ChevronDown
                className={`h-4 w-4 text-rf-ink-mute transition-transform ${sentOpen ? "rotate-180" : ""}`}
              />
            </button>
            {sentOpen ? (
              <div className={card}>
                {sentAll.map((item, i) => {
                  const r = item.r;
                  const isSession = item.kind === "session";
                  const name = r.to_user_name || "A Refocus member";
                  return (
                    <div
                      key={`${item.kind}-${r.id}`}
                      className={`flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 ${
                        i > 0 ? "border-t-2 border-rf-line-soft" : ""
                      }`}
                    >
                      <div className="flex min-w-0 flex-[1_1_240px] items-center gap-3">
                        <PersonAvatar id={r.to_user_id} name={name} src={r.to_user_avatar_url} size={34} />
                        <div className="flex min-w-0 flex-col">
                          <span className="text-[13.5px] text-rf-ink">
                            {isSession ? "Session invite to" : "Friend request to"}{" "}
                            <span className="font-extrabold">{name}</span>
                          </span>
                          <span className="text-xs text-rf-ink-mute">
                            {mounted
                              ? isSession
                                ? sessionWhen(r as SessionRequestData)
                                : `Sent ${timeAgo((r as FriendRequestData).created_at)}`
                              : " "}
                          </span>
                        </div>
                      </div>
                      <div className="ml-auto flex items-center gap-2">
                        <span className="rounded-full bg-rf-amber-bg px-[9px] py-0.5 text-[11px] font-bold text-rf-amber-ink">
                          {isSession ? "Awaiting reply" : "Pending"}
                        </span>
                        {isSession ? (
                          <button
                            type="button"
                            disabled={!!busyIds[r.id]}
                            onClick={() => void deleteSessionRequest(r.id)}
                            className="h-[30px] rounded-[10px] px-3 text-[12.5px] font-bold text-rf-warn hover:bg-rf-warn-soft disabled:opacity-60"
                          >
                            Cancel
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>
        ) : null}
      </div>

      {openChatFriendId &&
        (isMobile ? (
          <div className="fixed inset-0 z-[55] flex flex-col bg-rf-card pb-16 lg:static lg:pb-0">
            <FriendChat
              friendId={openChatFriendId}
              friendLabel={openChatFriendLabel}
              friendAvatarUrl={openChatFriendAvatarUrl}
              friendIsAdmin={friends.find((f) => f.user_id === openChatFriendId)?.isAdmin}
              onClose={() => setOpenChatFriendId(null)}
              layout="fullscreen"
            />
          </div>
        ) : (
          <FriendChat
            friendId={openChatFriendId}
            friendLabel={openChatFriendLabel}
            friendAvatarUrl={openChatFriendAvatarUrl}
            friendIsAdmin={friends.find((f) => f.user_id === openChatFriendId)?.isAdmin}
            onClose={() => setOpenChatFriendId(null)}
          />
        ))}
      {bookFriend && (
        <BookSessionModal
          friendId={bookFriend.user_id}
          friendLabel={bookFriend.name || bookFriend.email || bookFriend.user_id}
          friendAvatarUrl={bookFriend.avatarUrl ?? null}
          onClose={() => setBookFriend(null)}
          onSuccess={() => refresh()}
        />
      )}
    </Shell>
  );
}
