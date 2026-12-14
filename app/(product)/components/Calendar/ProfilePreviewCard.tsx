"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import useSWR, { mutate as globalMutate } from "swr";
import { Calendar, Link2, MapPin, Maximize2, X } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { VerifiedName } from "@/components/verified-tag";
import * as sessionsApi from "@/lib/api/sessionsApi";
import { swrKeys } from "@/lib/swr/keys";
import { attendanceLevel } from "@/lib/sessionAttendanceStats";
import { profileHref } from "@/lib/dashboardTabs";
import { formatLocalTimeRange } from "@/lib/localTime";
import type { CalendarEvent, FetchedSession } from "@/types/calendar";
import { BookingModal } from "./Modals/BookingModal";

type Attendance = { percent: number; booked: number; attended: number };

export type ProfilePreviewInput = {
  username: string;
  name: string;
  about?: string | null;
  avatarUrl?: string | null;
  emailVerified?: boolean;
  attendance?: Attendance | null;
};

type DetailedProfile = {
  id?: string;
  username: string;
  name: string | null;
  firstname: string | null;
  lastname: string | null;
  avatarUrl: string | null;
  about: string | null;
  interests: string[];
  location: string | null;
  website: string | null;
  createdAt: string | null;
  emailVerified?: boolean;
  attendance?: Attendance | null;
};

const ATTENDANCE_COLORS = {
  good: { text: "text-rf-ink", bar: "bg-rf-primary" },
  caution: { text: "text-rf-caution", bar: "bg-rf-caution" },
  warning: { text: "text-rf-warn", bar: "bg-rf-warn" },
  critical: { text: "text-rf-danger", bar: "bg-rf-danger" },
} as const;

const chunkyBtn =
  "h-[38px] rounded-xl border-2 border-b-4 border-rf-chunk bg-rf-card text-[13px] font-bold text-rf-ink-soft transition-[transform,background-color] duration-150 hover:bg-rf-chunk-hover active:translate-y-0.5 active:border-b-2 disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-y-0 disabled:active:border-b-4";

const SLOT_LOOKAHEAD_DAYS = 7;
const MAX_SLOTS = 4;

function relDay(d: Date) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const day = new Date(d);
  day.setHours(0, 0, 0, 0);
  const diff = Math.round((day.getTime() - today.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function toEvent(s: FetchedSession): CalendarEvent {
  return {
    id: s.id,
    start: s.start,
    end: s.end,
    durationMin: s.durationMin,
    sessionType: s.sessionType,
    status: s.status,
    name: s.name ?? null,
    color: s.color ?? null,
    owner_id: s.owner_id,
    owner: s.owner,
    participants: s.participants,
  };
}

export function ProfilePreviewCard({
  profile,
  onClose,
}: {
  profile: ProfilePreviewInput;
  onClose?: () => void;
}) {
  const username = profile.username;
  const [detailed, setDetailed] = useState<DetailedProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [friendState, setFriendState] = useState<"unknown" | "friend" | "none" | "sent">("unknown");
  const [friendError, setFriendError] = useState<string | null>(null);
  const [booking, setBooking] = useState<{ event: CalendarEvent; quiet: boolean } | null>(null);
  const [bookError, setBookError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setDetailed(null);
    setLoading(true);
    setFailed(false);
    setFriendState("unknown");
    setFriendError(null);
    setBookError(null);
    (async () => {
      try {
        const res = await fetch(`/api/profile/${encodeURIComponent(username)}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Unable to load profile");
        if (!cancelled) setDetailed((data.user as DetailedProfile) ?? null);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [username]);

  // Friend status — matched by username against the caller's friends list.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/friends?limit=200");
        if (!res.ok) return;
        const data = await res.json();
        const list: Array<{ username?: string }> = data.friends || [];
        if (!cancelled) {
          setFriendState(
            list.some((f) => f.username?.toLowerCase() === username.toLowerCase())
              ? "friend"
              : "none",
          );
        }
      } catch {
        if (!cancelled) setFriendState("none");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [username]);

  // Their upcoming open slots over the next week.
  const range = useMemo(() => {
    const from = new Date();
    const to = new Date(from.getTime() + SLOT_LOOKAHEAD_DAYS * 86_400_000);
    return { from: from.toISOString(), to: to.toISOString() };
    // Recompute when the previewed person changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);
  const { data: rangeData, isLoading: slotsLoading } = useSWR(
    ["profile-preview-slots", range.from, range.to],
    () =>
      sessionsApi.list(range.from, range.to).then((r) => {
        if (!r.ok) throw new Error(r.error);
        return r.data;
      }),
    { revalidateOnFocus: false },
  );
  const { data: mineData } = useSWR(swrKeys.sessionsMineUpcoming, () =>
    sessionsApi.listMineUpcoming().then((r) => {
      if (!r.ok) throw new Error(r.error);
      return r.data;
    }),
  );

  const slots = useMemo(() => {
    const now = Date.now();
    const uid = rangeData?.currentUserId ?? null;
    const mine = mineData?.sessions ?? [];
    return (rangeData?.sessions ?? [])
      .filter(
        (s) =>
          s.owner?.username?.toLowerCase() === username.toLowerCase() &&
          (s.participants?.length ?? 0) < 2 &&
          !(s.participants ?? []).some((p) => p.user_id === uid) &&
          new Date(s.start).getTime() > now,
      )
      .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
      .slice(0, MAX_SLOTS)
      .map((s) => {
        const st = new Date(s.start).getTime();
        const en = new Date(s.end).getTime();
        const blocked = mine.some(
          (m) => m.id !== s.id && st < new Date(m.end).getTime() && en > new Date(m.start).getTime(),
        );
        return { session: s, blocked };
      });
  }, [rangeData, mineData, username]);

  const name =
    [detailed?.firstname?.trim() || "", detailed?.lastname?.trim() || ""].filter(Boolean).join(" ") ||
    detailed?.name ||
    profile.name ||
    "User";
  const initials = name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .substring(0, 2)
    .toUpperCase();
  const avatarUrl = detailed?.avatarUrl || profile.avatarUrl || null;
  const about = detailed?.about?.trim() || profile.about?.trim() || "No bio added yet.";
  const attendance = detailed?.attendance ?? profile.attendance ?? null;
  const level = attendance ? ATTENDANCE_COLORS[attendanceLevel(attendance.percent)] : null;
  const joinedDate = detailed?.createdAt
    ? new Date(detailed.createdAt).toLocaleDateString("en-US", { month: "long", year: "numeric" })
    : null;
  const websiteHref = detailed?.website
    ? detailed.website.startsWith("http")
      ? detailed.website
      : `https://${detailed.website}`
    : null;
  const interests = detailed?.interests ?? [];
  const isFriend = friendState === "friend";

  const sendFriendRequest = async () => {
    if (!detailed?.id || friendState !== "none") return;
    setFriendError(null);
    try {
      const res = await fetch("/api/friends/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to_user_id: detailed.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to send request");
      setFriendState("sent");
    } catch (e) {
      setFriendError((e as Error).message);
    }
  };

  const openMessage = () => {
    if (!isFriend || !detailed?.id) return;
    window.dispatchEvent(
      new CustomEvent("chatdock:open", {
        detail: { friendId: detailed.id, friendLabel: name, friendAvatarUrl: avatarUrl },
      }),
    );
  };

  const confirmBooking = async () => {
    if (!booking) return;
    const result = await sessionsApi.join(booking.event.id, booking.quiet);
    if (!result.ok) {
      setBookError(result.error);
      throw new Error(result.error);
    }
    setBookError(null);
    void globalMutate(
      (key) =>
        (typeof key === "string" && key.startsWith("/api/sessions")) ||
        (Array.isArray(key) && key[0] === "profile-preview-slots"),
    );
  };

  return (
    <div className="flex shrink-0 flex-col gap-3.5 rounded-[20px] border-2 border-b-[5px] border-rf-chunk bg-rf-card p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-rf-ink-mute">Profile</p>
        <div className="flex items-center gap-0.5">
          <Link
            href={profileHref(username)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-rf-ink-mute hover:bg-rf-line-soft hover:text-rf-ink"
            title="Open full profile"
            aria-label="Open full profile"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden />
          </Link>
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-rf-ink-mute hover:bg-rf-line-soft hover:text-rf-ink"
              title="Close preview"
              aria-label="Close preview"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden />
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-3.5">
        <Avatar className="h-16 w-16 shrink-0 border-[3px] border-rf-card shadow-[0_0_0_2px_var(--rf-chunk)]">
          {avatarUrl ? <AvatarImage src={avatarUrl} alt={name} className="object-cover" /> : null}
          <AvatarFallback className="bg-rf-cream-bg text-xl font-extrabold text-rf-plum-ink">{initials}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate text-xl font-extrabold leading-tight tracking-[-0.02em] text-rf-ink">
            <VerifiedName name={name} userId={detailed?.id} username={username} verified={detailed?.emailVerified ?? profile.emailVerified} />
          </p>
          <p className="mt-0.5 truncate text-[13px] text-rf-ink-mute">@{username}</p>
          {isFriend ? (
            <span className="mt-1.5 inline-flex items-center rounded-full bg-rf-pink-soft px-2 py-px text-[11.5px] font-bold text-rf-pink-ink">
              Friend
            </span>
          ) : null}
        </div>
      </div>

      {attendance && level ? (
        <div className="flex flex-col gap-2.5 rounded-[14px] bg-rf-bg p-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-extrabold text-rf-ink-mute">Attendance</span>
            <span className="text-[11.5px] text-rf-ink-mute">
              {attendance.attended} of {attendance.booked} showed up
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className={`text-2xl font-extrabold leading-none tracking-[-0.03em] tabular-nums ${level.text}`}>
              {attendance.percent}%
            </span>
            <span className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-rf-line-soft">
              <span
                className={`absolute inset-y-0 left-0 rounded-full ${level.bar}`}
                style={{ width: `${Math.max(0, Math.min(100, attendance.percent))}%` }}
              />
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 border-t border-rf-line-soft pt-2.5">
            <div className="flex flex-col">
              <span className="text-lg font-extrabold leading-tight tabular-nums text-rf-ink">{attendance.attended}</span>
              <span className="text-[11.5px] text-rf-ink-mute">Sessions attended</span>
            </div>
            <div className="flex flex-col">
              <span className="text-lg font-extrabold leading-tight tabular-nums text-rf-ink">{attendance.booked}</span>
              <span className="text-[11.5px] text-rf-ink-mute">Sessions booked</span>
            </div>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <span className="text-[11.5px] font-semibold tracking-[0.02em] text-rf-ink-mute">About</span>
        <p className="whitespace-pre-wrap text-[13px] leading-[1.55] text-rf-ink-soft [text-wrap:pretty]">{about}</p>
      </div>

      {loading ? (
        <p className="text-xs text-rf-ink-mute">Loading profile details…</p>
      ) : failed ? null : (
        <>
          {detailed?.location || joinedDate || websiteHref ? (
            <div className="flex flex-col gap-1.5 text-[12.5px] text-rf-ink-soft">
              {detailed?.location ? (
                <div className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-rf-ink-mute" aria-hidden />
                  <span className="min-w-0 truncate">{detailed.location}</span>
                </div>
              ) : null}
              {joinedDate ? (
                <div className="flex items-center gap-2">
                  <Calendar className="h-3.5 w-3.5 shrink-0 text-rf-ink-mute" aria-hidden />
                  <span className="min-w-0 truncate">Joined {joinedDate}</span>
                </div>
              ) : null}
              {websiteHref ? (
                <div className="flex items-center gap-2">
                  <Link2 className="h-3.5 w-3.5 shrink-0 text-rf-ink-mute" aria-hidden />
                  <a
                    href={websiteHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 truncate text-rf-plum-ink underline"
                  >
                    {detailed?.website}
                  </a>
                </div>
              ) : null}
            </div>
          ) : null}

          {interests.length ? (
            <div className="flex flex-wrap gap-1.5">
              {interests.map((interest) => (
                <span
                  key={interest}
                  className="whitespace-nowrap rounded-full border border-rf-line px-[9px] py-0.5 text-[11.5px] font-medium text-rf-ink-soft"
                >
                  {interest}
                </span>
              ))}
            </div>
          ) : null}
        </>
      )}

      <div className="flex flex-col gap-1 border-t-2 border-rf-divider pt-3">
        <span className="pb-0.5 text-[11.5px] font-semibold tracking-[0.02em] text-rf-ink-mute">Open slots</span>
        {slots.map(({ session: s, blocked }) => (
          <div key={s.id} className="flex items-center justify-between gap-2.5 rounded-lg px-1 py-1.5">
            <span className="flex min-w-0 flex-col leading-[1.35]">
              <span className="text-[13px] font-semibold text-rf-ink">
                {relDay(new Date(s.start))} ·{" "}
                {formatLocalTimeRange(new Date(s.start), new Date(s.end), {
                  hour: "numeric",
                  minute: "2-digit",
                  hour12: true,
                })}
              </span>
              <span className="text-[11.5px] capitalize text-rf-ink-mute">
                {s.durationMin} min · {blocked ? "Overlaps your session" : s.sessionType.replace("-", " ")}
              </span>
            </span>
            <button
              type="button"
              disabled={blocked}
              title={blocked ? "You already have a session at this time" : undefined}
              onClick={() => {
                setBookError(null);
                setBooking({ event: toEvent(s), quiet: false });
              }}
              className="rf-btn-primary shrink-0 rounded-lg px-3 py-[5px] text-xs"
            >
              Book
            </button>
          </div>
        ))}
        {!slots.length ? (
          <p className="px-1 pb-1 pt-0.5 text-[12.5px] text-rf-ink-mute">
            {slotsLoading ? "Checking their calendar…" : "No open slots this week."}
          </p>
        ) : null}
        {bookError ? <p className="px-1 text-xs font-semibold text-rf-danger">{bookError}</p> : null}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={sendFriendRequest}
          disabled={friendState !== "none" || !detailed?.id}
          className={chunkyBtn}
        >
          {isFriend ? "Friends" : friendState === "sent" ? "Request sent" : "Add friend"}
        </button>
        <button
          type="button"
          onClick={openMessage}
          disabled={!isFriend || !detailed?.id}
          title={!isFriend ? "Add them as a friend to message" : undefined}
          className={chunkyBtn}
        >
          Message
        </button>
      </div>
      {friendError ? <p className="-mt-1.5 text-xs font-semibold text-rf-danger">{friendError}</p> : null}

      {booking ? (
        <BookingModal
          event={booking.event}
          quiet={booking.quiet}
          onChangeQuiet={(quiet) => setBooking((b) => (b ? { ...b, quiet } : b))}
          onClose={() => setBooking(null)}
          onConfirm={confirmBooking}
        />
      ) : null}
    </div>
  );
}
