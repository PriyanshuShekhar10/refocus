"use client";

import { useEffect, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Calendar, Check, Globe, MapPin, MessageCircle, MoreHorizontal, UserPlus } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { PublicAttendance } from "@/lib/sessionAttendanceStats";
import { swrKeys } from "@/lib/swr/keys";
import { useIsMobileShell } from "@/hooks/useIsMobileShell";
import { useHasMounted } from "@/hooks/useHasMounted";
import FriendChat from "./FriendChat";
import BookSessionModal from "./BookSessionModal";
import ReportDialog from "./ReportDialog";
import ProfileSessionHistory from "./ProfileSessionHistory";

type PublicProfile = {
  id: string;
  username: string;
  name: string | null;
  firstname: string | null;
  lastname: string | null;
  avatarUrl: string | null;
  about: string | null;
  aboutMe: Record<string, string>;
  interests: string[];
  location: string | null;
  website: string | null;
  createdAt: string | null;
  emailVerified: boolean;
  attendance: PublicAttendance | null;
};

type ProfileResponse = { user: PublicProfile };

type Viewer = {
  isMe: boolean;
  viewerId?: string;
  relationship: "friend" | "pending_out" | "pending_in" | "none";
  requestId?: string | null;
  blocked?: boolean;
  myInterests: string[];
  sharedCount?: number;
  lastTogether?: string | null;
  nextTogether?: { start: string; durationMin: number } | null;
};

class ProfileError extends Error {
  constructor(public status: number) {
    super(`Profile request failed (${status})`);
  }
}

const fetchJson = async <T,>(url: string): Promise<T> => {
  const res = await fetch(url);
  if (!res.ok) throw new ProfileError(res.status);
  return (await res.json()) as T;
};

const card = "rounded-[18px] border-2 border-b-4 border-rf-chunk bg-rf-card";
const sectionTitle = "text-[15px] font-extrabold tracking-[-0.01em] text-rf-ink";
const eyebrow = "text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-rf-ink-mute";
const TINTS = ["bg-rf-tint-sage", "bg-rf-tint-blush", "bg-rf-tint-butter", "bg-rf-tint-lavender", "bg-rf-tint-clay", "bg-rf-tint-sky"];

function tintFor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

function displayName(p: PublicProfile) {
  return [p.firstname, p.lastname].filter(Boolean).join(" ").trim() || p.name || `@${p.username}`;
}

/** Someone's profile, shown inside the dashboard's section box. */
export default function PublicProfilePanel({ username }: { username: string }) {
  const { isMobile } = useIsMobileShell();
  const mounted = useHasMounted();
  const { mutate: globalMutate } = useSWRConfig();
  const profileKey = username ? `/api/profile/${encodeURIComponent(username)}` : null;
  const viewerKey = username ? `/api/profile/${encodeURIComponent(username)}/viewer` : null;
  const { data, error, isLoading } = useSWR<ProfileResponse, ProfileError>(profileKey, fetchJson, {
    revalidateOnFocus: false,
  });
  const { data: viewer, mutate: mutateViewer } = useSWR<Viewer>(viewerKey, fetchJson, {
    revalidateOnFocus: false,
  });

  const [menuOpen, setMenuOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const flash = (msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  };

  if (isLoading || (!data && !error)) {
    return (
      <div className="flex flex-col gap-5" aria-busy="true">
        <div className={`${card} h-[220px] animate-pulse`} />
        <div className={`${card} h-[160px] animate-pulse`} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <section className={`${card} p-6`}>
        <p className="text-sm text-rf-ink-soft">
          {error?.status === 404
            ? "This profile doesn't exist or isn't public."
            : "Couldn't load this profile. Please try again."}
        </p>
      </section>
    );
  }

  const p = data.user;
  const name = displayName(p);
  const first = (p.firstname || name).replace(/^@/, "").split(/\s+/)[0];
  const initials = name.replace(/^@/, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const aboutMe = Object.entries(p.aboutMe ?? {}).filter(([, v]) => typeof v === "string" && v.trim());
  const joined =
    mounted && p.createdAt
      ? new Date(p.createdAt).toLocaleDateString(undefined, { month: "long", year: "numeric" })
      : null;
  const website = p.website?.trim() || null;
  const rel = viewer?.relationship ?? "none";
  const isMe = !!viewer?.isMe;
  const myInterests = new Set((viewer?.myInterests ?? []).map((i) => i.toLowerCase()));
  const common = (p.interests ?? []).filter((i) => myInterests.has(i.toLowerCase()));

  const refreshFriends = () => {
    void mutateViewer();
    void globalMutate(swrKeys.friends);
    void globalMutate(swrKeys.friendsOutgoing);
    void globalMutate(swrKeys.friendsIncoming);
  };

  const act = async (fn: () => Promise<Response>, ok: string, fail: string) => {
    if (busy) return;
    setBusy(true);
    setMenuOpen(false);
    try {
      const res = await fn();
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || fail);
      refreshFriends();
      flash(ok);
    } catch (e) {
      flash((e as Error).message || fail);
    } finally {
      setBusy(false);
    }
  };

  const json = (method: string, body?: unknown): RequestInit => ({
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

  const addFriend = () =>
    act(() => fetch("/api/friends/requests", json("POST", { to_user_id: p.id })), `Friend request sent to ${first}`, "Couldn't send request");
  const cancelRequest = () =>
    viewer?.requestId &&
    act(() => fetch(`/api/friends/requests/${viewer.requestId}`, { method: "DELETE" }), "Request cancelled", "Couldn't cancel request");
  const acceptRequest = () =>
    viewer?.requestId &&
    act(
      () => fetch(`/api/friends/requests/${viewer.requestId}`, json("POST", { action: "accept" })),
      `You and ${first} are now friends`,
      "Couldn't accept request",
    );
  const unfriend = () => {
    setMenuOpen(false);
    if (!window.confirm(`Unfriend ${name}? You won't be able to chat or book sessions until you're friends again.`)) return;
    void act(() => fetch(`/api/friends/${encodeURIComponent(p.id)}`, { method: "DELETE" }), `Unfriended ${first}`, "Couldn't unfriend");
  };
  const block = () => {
    setMenuOpen(false);
    if (!window.confirm(`Block ${name}? You won't be matched, and they can't message you or send requests.`)) return;
    void act(() => fetch("/api/users/blocks", json("POST", { blocked_user_id: p.id })), `${first} won't be matched with you again`, "Couldn't block");
  };
  const unblock = () =>
    act(() => fetch(`/api/users/blocks/${p.id}`, { method: "DELETE" }), `Unblocked ${first}`, "Couldn't unblock");
  const copyLink = () => {
    setMenuOpen(false);
    void navigator.clipboard?.writeText(`${window.location.origin}/u/${p.username}`);
    flash("Profile link copied");
  };

  const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const fmtNext = (iso: string) =>
    new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

  const showShared = !isMe && mounted && (viewer?.sharedCount ?? 0) > 0;
  const showNext = !isMe && mounted && rel === "friend";

  return (
    <div className="flex flex-col gap-5">
      <header className={`${card} p-[22px]`}>
        <div className="flex flex-wrap items-center gap-5">
          <Avatar className="h-24 w-24 flex-none border-4 border-rf-card shadow-[0_0_0_2px_var(--rf-chunk)]">
            {p.avatarUrl ? <AvatarImage src={p.avatarUrl} alt={name} /> : null}
            <AvatarFallback className={`${tintFor(p.id)} text-[32px] font-extrabold text-rf-ink`}>{initials}</AvatarFallback>
          </Avatar>

          <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-2">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
              <h1 className="text-[clamp(24px,4vw,32px)] font-semibold leading-[1.05] tracking-[-0.04em] text-rf-ink">
                {name}
              </h1>
              {p.emailVerified ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-rf-primary/10 py-0.5 pl-[7px] pr-[9px] text-[11.5px] font-extrabold text-rf-primary">
                  <Check className="h-[11px] w-[11px]" strokeWidth={3} />
                  Verified
                </span>
              ) : null}
              {rel === "friend" ? (
                <span className="rounded-full bg-rf-bg px-[9px] py-0.5 text-[11.5px] font-bold text-rf-ink-soft">Friend</span>
              ) : null}
              {viewer?.blocked ? (
                <span className="rounded-full bg-rf-danger-soft px-[9px] py-0.5 text-[11.5px] font-bold text-rf-danger">
                  Blocked
                </span>
              ) : null}
            </div>
            <span className="text-sm text-rf-ink-mute">@{p.username}</span>
            {p.location || website || joined ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-rf-ink-soft">
                {p.location ? (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-[13px] w-[13px]" aria-hidden /> {p.location}
                  </span>
                ) : null}
                {website ? (
                  <a
                    href={website.startsWith("http") ? website : `https://${website}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-rf-primary"
                  >
                    <Globe className="h-[13px] w-[13px]" aria-hidden /> {website.replace(/^https?:\/\//, "")}
                  </a>
                ) : null}
                {joined ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-[13px] w-[13px]" aria-hidden /> Joined {joined}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          {viewer && !isMe ? (
            <div ref={menuRef} className="relative ml-auto flex flex-wrap items-center gap-2">
              {viewer.blocked ? (
                <button type="button" disabled={busy} onClick={() => void unblock()} className="rf-btn h-[38px] rounded-xl px-3.5 text-[13px]">
                  Unblock
                </button>
              ) : rel === "friend" ? (
                <>
                  <button type="button" onClick={() => setChatOpen(true)} className="rf-btn h-[38px] rounded-xl px-3.5 text-[13px]">
                    <MessageCircle className="h-3.5 w-3.5" />
                    Message
                  </button>
                  <button type="button" onClick={() => setBookOpen(true)} className="rf-btn-primary h-[38px] rounded-xl px-4 text-[13px]">
                    <Calendar className="h-3.5 w-3.5" />
                    Book session
                  </button>
                </>
              ) : rel === "pending_out" ? (
                <>
                  <span className="inline-flex h-[38px] items-center gap-1.5 rounded-xl bg-rf-bg px-3.5 text-[13px] font-bold text-rf-ink-mute">
                    <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                    Request sent
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void cancelRequest()}
                    className="h-[38px] rounded-[10px] px-3 text-[13px] font-bold text-rf-warn hover:bg-rf-warn-soft disabled:opacity-60"
                  >
                    Cancel
                  </button>
                </>
              ) : rel === "pending_in" ? (
                <button type="button" disabled={busy} onClick={() => void acceptRequest()} className="rf-btn-primary h-[38px] rounded-xl px-4 text-[13px]">
                  <UserPlus className="h-3.5 w-3.5" />
                  Accept request
                </button>
              ) : (
                <button type="button" disabled={busy} onClick={() => void addFriend()} className="rf-btn-primary h-[38px] rounded-xl px-4 text-[13px]">
                  <UserPlus className="h-3.5 w-3.5" />
                  Add friend
                </button>
              )}
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                title="More"
                aria-label="More actions"
                aria-expanded={menuOpen}
                className="rf-btn h-[38px] w-[38px] rounded-xl px-0"
              >
                <MoreHorizontal className="h-[18px] w-[18px]" />
              </button>
              {menuOpen ? (
                <div className="absolute right-0 top-[46px] z-20 flex min-w-[190px] flex-col rounded-[14px] border-2 border-b-4 border-rf-chunk bg-rf-card p-1.5 shadow-[0_10px_24px_rgba(0,0,0,.08)]">
                  <button type="button" onClick={copyLink} className="rounded-lg px-2.5 py-2 text-left text-[13px] font-bold text-rf-ink hover:bg-rf-bg">
                    Copy profile link
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setReportOpen(true);
                    }}
                    className="rounded-lg px-2.5 py-2 text-left text-[13px] font-bold text-rf-ink hover:bg-rf-bg"
                  >
                    Report
                  </button>
                  {rel === "friend" ? (
                    <button type="button" onClick={unfriend} className="rounded-lg px-2.5 py-2 text-left text-[13px] font-bold text-rf-warn hover:bg-rf-warn-soft">
                      Unfriend
                    </button>
                  ) : null}
                  <div className="mx-1.5 my-1 h-px bg-rf-line-soft" />
                  {viewer.blocked ? (
                    <button type="button" onClick={() => void unblock()} className="rounded-lg px-2.5 py-2 text-left text-[13px] font-bold text-rf-ink hover:bg-rf-bg">
                      Unblock
                    </button>
                  ) : (
                    <button type="button" onClick={block} className="rounded-lg px-2.5 py-2 text-left text-[13px] font-bold text-rf-danger hover:bg-rf-danger-soft">
                      Block from matching
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {p.attendance || showShared || showNext ? (
          <div className="mt-[18px] grid gap-4 border-t-2 border-rf-line-soft pt-4 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
            {p.attendance ? (
              <div className="flex flex-col gap-1.5">
                <span className={eyebrow}>Attendance</span>
                <div className="flex items-center gap-2.5">
                  <span className="text-[22px] font-extrabold leading-none tracking-[-0.03em] text-rf-ink">
                    {p.attendance.percent}%
                  </span>
                  <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-rf-line-soft">
                    <span
                      className="absolute inset-y-0 left-0 rounded-full bg-rf-primary"
                      style={{ width: `${Math.min(100, Math.max(0, p.attendance.percent))}%` }}
                    />
                  </span>
                </div>
                <span className="text-xs text-rf-ink-mute">
                  Showed up to {p.attendance.attended} of {p.attendance.booked} booked
                </span>
              </div>
            ) : null}
            {showShared ? (
              <div className="flex flex-col gap-1.5">
                <span className={eyebrow}>With you</span>
                <span className="text-[22px] font-extrabold leading-none tracking-[-0.03em] text-rf-ink">
                  {viewer!.sharedCount}
                  <span className="ml-1 text-[13px] font-semibold text-rf-ink-mute">
                    session{viewer!.sharedCount === 1 ? "" : "s"}
                  </span>
                </span>
                {viewer!.lastTogether ? (
                  <span className="text-xs text-rf-ink-mute">Last together {fmtDay(viewer!.lastTogether)}</span>
                ) : null}
              </div>
            ) : null}
            {showNext ? (
              <div className="flex flex-col gap-1.5">
                <span className={eyebrow}>Next together</span>
                <span className="text-base font-extrabold leading-[1.2] text-rf-ink">
                  {viewer!.nextTogether ? fmtNext(viewer!.nextTogether.start) : "Nothing booked"}
                </span>
                <span className="text-xs text-rf-ink-mute">
                  {viewer!.nextTogether ? `${viewer!.nextTogether.durationMin} min` : "Book a session to plan one"}
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
      </header>

      {viewer?.viewerId ? (
        <ProfileSessionHistory username={p.username} targetId={p.id} viewerId={viewer.viewerId} firstName={first} />
      ) : null}

      {p.about || p.interests?.length || aboutMe.length ? (
        <div className="grid items-start gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
          {p.about || p.interests?.length ? (
            <section className={`${card} flex flex-col gap-3 px-[22px] py-5`}>
              {p.about ? (
                <>
                  <h2 className={sectionTitle}>About</h2>
                  <p className="whitespace-pre-wrap text-[14.5px] leading-[1.6] text-rf-ink [text-wrap:pretty]">{p.about}</p>
                </>
              ) : null}
              {p.about && p.interests?.length ? <div className="my-1 h-0.5 bg-rf-line-soft" /> : null}
              {p.interests?.length ? (
                <>
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className={sectionTitle}>Interests</h2>
                    {!isMe && common.length ? (
                      <span className="text-xs font-bold text-rf-primary">{common.length} in common with you</span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {p.interests.map((interest) => {
                      const shared = !isMe && myInterests.has(interest.toLowerCase());
                      return (
                        <span
                          key={interest}
                          className={`inline-flex items-center gap-1 rounded-full border-2 px-2.5 py-[3px] text-[12.5px] font-bold ${
                            shared
                              ? "border-rf-primary/40 bg-rf-primary/[.06] text-rf-primary"
                              : "border-transparent bg-rf-bg text-rf-ink-soft"
                          }`}
                        >
                          {shared ? <Check className="h-[11px] w-[11px]" strokeWidth={3} /> : null}
                          {interest}
                        </span>
                      );
                    })}
                  </div>
                </>
              ) : null}
            </section>
          ) : null}

          {aboutMe.length ? (
            <section className={`${card} flex flex-col gap-3 px-[22px] py-5`}>
              <div>
                <h2 className={sectionTitle}>About me</h2>
                <p className="mt-0.5 text-[13px] text-rf-ink-mute">How {first} works, focuses, and partners.</p>
              </div>
              {aboutMe.map(([prompt, answer]) => (
                <div key={prompt} className="rounded-xl bg-rf-bg px-3.5 py-3">
                  <div className="text-xs font-bold text-rf-ink-mute">{prompt}</div>
                  <div className="mt-1 whitespace-pre-wrap text-sm leading-normal text-rf-ink">{answer}</div>
                </div>
              ))}
            </section>
          ) : null}
        </div>
      ) : null}

      {chatOpen &&
        (isMobile ? (
          <div className="fixed inset-0 z-[55] flex flex-col bg-rf-card pb-16">
            <FriendChat
              friendId={p.id}
              friendLabel={name}
              friendAvatarUrl={p.avatarUrl}
              onClose={() => setChatOpen(false)}
              layout="fullscreen"
            />
          </div>
        ) : (
          <FriendChat friendId={p.id} friendLabel={name} friendAvatarUrl={p.avatarUrl} onClose={() => setChatOpen(false)} />
        ))}
      {bookOpen ? (
        <BookSessionModal
          friendId={p.id}
          friendLabel={name}
          friendAvatarUrl={p.avatarUrl}
          onClose={() => setBookOpen(false)}
          onSuccess={() => {
            void mutateViewer();
            flash(`Session request sent to ${first}`);
          }}
        />
      ) : null}
      {reportOpen ? (
        <ReportDialog
          open
          onClose={() => setReportOpen(false)}
          targetType="user"
          targetId={p.id}
          reportedUserId={p.id}
          reportedLabel={name}
        />
      ) : null}

      {toast ? (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-[95] -translate-x-1/2 rounded-[14px] bg-[#0a0a0a] px-4 py-2.5 text-[13px] text-white shadow-[0_10px_30px_rgba(0,0,0,.2)] lg:bottom-6"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}
