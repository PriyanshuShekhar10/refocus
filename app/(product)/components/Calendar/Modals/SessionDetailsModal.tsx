"use client";

import { useState, useEffect, useCallback } from "react";
import { useTheme } from "next-themes";
import { Check, Clock, Video, X } from "lucide-react";
import type { CalendarEvent } from "@/types/calendar";
import { ModalWrapper } from "./ModalWrapper";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  SESSION_COLOR_PRESETS,
  getSessionColorPresetIndex,
} from "@/constants/calendar";
import { getLocalSessionColor, setLocalSessionColor } from "@/lib/sessionColors";
import { formatLocalDate, formatLocalTimeRange } from "@/lib/localTime";
import { isCallJoinable } from "@/lib/sessionWindow";

type Participant = NonNullable<CalendarEvent["participants"]>[number];

type Status = "completed" | "live" | "matched" | "waiting";

const STATUS_STYLE: Record<
  Status,
  { label: string; head: string; ink: string; sub: string; dot: string; pillShadow: string }
> = {
  completed: {
    label: "Completed",
    head: "bg-rf-sess-done-bg border-rf-sess-done-border",
    ink: "text-rf-sess-done-ink",
    sub: "text-rf-sess-done-sub",
    dot: "bg-rf-success",
    pillShadow: "shadow-[0_2px_0_var(--rf-sess-done-border)]",
  },
  live: {
    label: "Live now",
    head: "bg-rf-sess-live-bg border-rf-sess-live-border",
    ink: "text-rf-sess-live-ink",
    sub: "text-rf-sess-live-sub",
    dot: "bg-rf-pink",
    pillShadow: "shadow-[0_2px_0_var(--rf-sess-live-border)]",
  },
  matched: {
    label: "Matched",
    head: "bg-rf-sess-booked-bg border-rf-sess-booked-border",
    ink: "text-rf-sess-booked-ink",
    sub: "text-rf-sess-booked-sub",
    dot: "bg-rf-primary",
    pillShadow: "shadow-[0_2px_0_var(--rf-sess-booked-border)]",
  },
  waiting: {
    label: "Waiting for match",
    head: "bg-rf-sess-open-bg border-rf-sess-open-border",
    ink: "text-rf-sess-open-ink",
    sub: "text-rf-sess-open-sub",
    dot: "bg-rf-sess-open-border",
    pillShadow: "shadow-[0_2px_0_var(--rf-sess-open-border)]",
  },
};

const chunky =
  "transition-[transform,background-color] duration-150 active:translate-y-0.5 active:border-b-2";

export function SessionDetailsModal({
  event,
  onClose,
  currentUserId,
  onUpdate,
  onLeave,
  onViewProfile,
}: {
  event: CalendarEvent;
  onClose: () => void;
  currentUserId: string | null;
  onUpdate: (patch: { name?: string | null }) => void;
  /** When provided and user is participant (not owner), shows Leave session button */
  onLeave?: () => void;
  /** Opens the partner's profile (e.g. in the right sidebar). */
  onViewProfile?: (partner: Participant) => void;
}) {
  const participants = event.participants || [];
  const other = participants.find((p) => p.user_id !== currentUserId);
  const self = participants.find((p) => p.user_id === currentUserId);
  const selfQuiet = Boolean(self?.quiet);
  const partnerQuiet = Boolean(other?.quiet);
  const otherName = other
    ? [other.firstname, other.lastname].filter(Boolean).join(" ") ||
      (other.username ? `@${other.username}` : "Your partner")
    : undefined;
  const isOwner =
    event.owner_id && currentUserId && event.owner_id === currentUserId;
  const [name, setName] = useState<string>(event.name || "");
  const [color, setColor] = useState<string>(
    () => getLocalSessionColor(event.id) ?? "",
  );
  const [saving, setSaving] = useState<boolean>(false);
  const [friendReqStatus, setFriendReqStatus] = useState<string | null>(null);
  const [isFriend, setIsFriend] = useState<boolean>(false);
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const selectedColorIndex = getSessionColorPresetIndex(color);

  // Visibility for the "Join" button — mirrors the API window so a click
  // never lands on a 403. Recomputed every 15s while the modal is open.
  const isBooked = (event.participants?.length ?? 0) >= 2;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  const canJoin = isCallJoinable(event.start, event.end, new Date(now));

  const startMs = new Date(event.start).getTime();
  const endMs = new Date(event.end).getTime();
  const status: Status =
    endMs < now
      ? "completed"
      : isBooked && now >= startMs
        ? "live"
        : isBooked
          ? "matched"
          : "waiting";
  const st = STATUS_STYLE[status];

  useEffect(() => {
    let cancelled = false;
    const checkFriend = async () => {
      if (!other?.user_id) {
        if (!cancelled) setIsFriend(false);
        return;
      }
      try {
        const res = await fetch("/api/friends");
        if (!res.ok) return;
        const data = await res.json();
        const list: Array<{ user_id: string }> = data.friends || [];
        if (!cancelled)
          setIsFriend(list.some((f) => f.user_id === other.user_id));
      } catch {
        // ignore — if it fails, we leave button visible
      }
    };
    checkFriend();
    return () => {
      cancelled = true;
    };
  }, [other?.user_id]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onUpdate({ name: name || null });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleColorChange = useCallback(
    (newColor: string) => {
      setColor(newColor);
      setLocalSessionColor(event.id, newColor);
    },
    [event.id],
  );

  const sendFriendRequest = async () => {
    if (!other?.user_id) return;
    try {
      const res = await fetch("/api/friends/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to_user_id: other.user_id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send request");
      setFriendReqStatus("Request sent");
      setTimeout(() => setFriendReqStatus(null), 2000);
    } catch (e) {
      setFriendReqStatus((e as Error).message);
      setTimeout(() => setFriendReqStatus(null), 3000);
    }
  };
  const startDate = new Date(event.start);
  const endDate = new Date(event.end);
  const dateLabel = formatLocalDate(startDate, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const timeRange = formatLocalTimeRange(startDate, endDate, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  return (
    <ModalWrapper onClose={onClose}>
      <div className="w-full max-w-md overflow-hidden rounded-3xl border-2 border-b-[5px] border-rf-chunk bg-rf-card shadow-[0_30px_80px_-20px_rgba(0,0,0,.4)]">
        {/* Header — colour-coded by status */}
        <div className={`flex flex-col gap-2.5 border-b-2 px-5 pb-[18px] pt-5 ${st.head}`}>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full bg-rf-card py-[3px] pl-2 pr-2.5 text-[11.5px] font-extrabold uppercase tracking-[0.06em] ${st.ink} ${st.pillShadow}`}
            >
              <span className={`h-2 w-2 rounded-full ${st.dot}`} />
              {st.label}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className={`grid h-[34px] w-[34px] place-items-center rounded-xl border-2 border-b-4 border-rf-chunk bg-rf-card text-rf-ink-soft hover:bg-rf-chunk-hover ${chunky}`}
            >
              <X className="h-4 w-4" strokeWidth={2.4} aria-hidden />
            </button>
          </div>
          <div>
            <h2 className={`text-[28px] font-extrabold leading-[1.1] tracking-[-0.03em] tabular-nums ${st.ink}`}>
              {timeRange}
            </h2>
            <p className={`mt-1 text-sm font-semibold ${st.sub}`}>{dateLabel}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <span className="rounded-full bg-rf-card px-2.5 py-0.5 text-xs font-bold capitalize text-rf-ink-soft">
              {event.sessionType.replace("-", " ")}
            </span>
            <span className="rounded-full bg-rf-card px-2.5 py-0.5 text-xs font-bold text-rf-ink-soft">
              {event.durationMin} min
            </span>
            {self ? (
              <span className="rounded-full bg-rf-card px-2.5 py-0.5 text-xs font-bold text-rf-ink-soft">
                You: quiet {selfQuiet ? "on" : "off"}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex max-h-[60vh] flex-col gap-[18px] overflow-y-auto px-5 py-[18px]">
          {/* Partner */}
          {other && otherName ? (
            <div className="flex items-center gap-3 rounded-[18px] border-2 border-b-4 border-rf-chunk p-3">
              <Avatar className="h-12 w-12 shrink-0 border-2 border-rf-card shadow-[0_0_0_2px_var(--rf-primary)]">
                {other.avatar_url ? (
                  <AvatarImage src={other.avatar_url} alt={otherName} className="object-cover" />
                ) : null}
                <AvatarFallback className="bg-rf-cream-bg text-base font-extrabold text-rf-plum-ink">
                  {(otherName.replace(/^@/, "")[0] || "?").toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-rf-ink-mute">
                  Focusing with
                </p>
                <p className="truncate text-base font-extrabold leading-tight text-rf-ink">{otherName}</p>
                <p className="truncate text-xs text-rf-ink-mute">
                  {other.username ? `@${other.username} · ` : ""}quiet {partnerQuiet ? "on" : "off"}
                </p>
              </div>
              {onViewProfile && other.username ? (
                <button
                  type="button"
                  onClick={() => onViewProfile(other)}
                  className={`h-[34px] shrink-0 rounded-xl border-2 border-b-4 border-rf-next-soft bg-rf-next-bg px-3 text-[12.5px] font-extrabold text-rf-primary-shadow ${chunky}`}
                >
                  View profile
                </button>
              ) : null}
            </div>
          ) : status !== "completed" ? (
            <div className="flex items-center gap-3 rounded-[18px] border-2 border-dashed border-rf-sess-open-border bg-rf-sess-open-bg p-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full border-2 border-dashed border-rf-sess-open-border bg-rf-card text-lg font-extrabold text-rf-sess-open-sub">
                ?
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-extrabold text-rf-sess-open-ink">Waiting for a partner</p>
                <p className="text-[12.5px] text-rf-sess-open-sub">We&apos;ll match you before it starts.</p>
              </div>
            </div>
          ) : null}

          {/* Join */}
          {isBooked && status !== "completed" ? (
            canJoin ? (
              <a
                href={`/sessions/${event.id}`}
                className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-rf-primary text-sm font-extrabold uppercase tracking-[0.06em] text-white no-underline shadow-[0_4px_0_var(--rf-primary-shadow)] transition-transform duration-75 hover:bg-rf-primary-hover active:translate-y-1 active:shadow-none"
              >
                <Video className="h-[18px] w-[18px]" fill="currentColor" strokeWidth={0} aria-hidden />
                Join session
              </a>
            ) : (
              <div
                title="Join opens 5 minutes before the session starts"
                className="flex h-12 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-rf-line bg-rf-line-soft text-[13px] font-bold text-rf-ink-mute"
              >
                <Clock className="h-4 w-4" aria-hidden />
                Join opens 5 min before start
              </div>
            )
          ) : null}

          {/* Editable: personal session label */}
          {self ? (
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="session-name"
                className="text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-rf-ink-mute"
              >
                Session name
              </label>
              <input
                id="session-name"
                type="text"
                className="h-[42px] w-full rounded-xl border-2 border-rf-chunk bg-rf-card px-3 text-sm font-semibold text-rf-ink outline-none placeholder:text-rf-ink-mute placeholder:font-normal focus:border-rf-primary"
                placeholder="e.g. Morning focus"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <p className="text-[11.5px] text-rf-ink-mute">Only you see this on your calendar</p>
            </div>
          ) : null}

          {/* Color — everyone can set for their own view */}
          <div className="flex flex-col gap-2">
            <span className="text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-rf-ink-mute">Color</span>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleColorChange("")}
                title="Default"
                aria-pressed={!color}
                className={`grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full border-2 bg-rf-line-soft text-[13px] font-bold text-rf-ink-mute transition-transform hover:scale-110 ${
                  !color ? "border-rf-card shadow-[0_0_0_2px_var(--rf-primary)]" : "border-rf-chunk"
                }`}
              >
                —
              </button>
              {SESSION_COLOR_PRESETS.map((preset, index) => {
                const isSelected = selectedColorIndex === index;
                return (
                  <button
                    key={index}
                    type="button"
                    onClick={() => handleColorChange(preset.light)}
                    title={`Color ${index + 1}`}
                    aria-pressed={isSelected}
                    className={`grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full border-2 transition-transform hover:scale-110 ${
                      isSelected ? "border-rf-card shadow-[0_0_0_2px_var(--rf-primary)]" : "border-rf-chunk"
                    }`}
                    style={{ backgroundColor: isDark ? preset.dark : preset.light }}
                  >
                    {isSelected ? <Check className="h-3.5 w-3.5 text-rf-ink" strokeWidth={3} aria-hidden /> : null}
                  </button>
                );
              })}
            </div>
            <p className="text-[11.5px] text-rf-ink-mute">
              Your view only — light and dark variants follow your theme
            </p>
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t-2 border-rf-divider px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            {other && !isFriend ? (
              <button
                type="button"
                onClick={sendFriendRequest}
                className={`h-[38px] rounded-xl border-2 border-b-4 border-rf-pink bg-rf-pink-soft px-3 text-[13px] font-extrabold text-rf-pink-ink ${chunky}`}
              >
                {friendReqStatus ?? "Add friend"}
              </button>
            ) : null}
            {onLeave && !isOwner ? (
              <button
                type="button"
                onClick={onLeave}
                className="rf-btn-warn h-[38px] rounded-xl px-3 text-[13px]"
              >
                Leave
              </button>
            ) : null}
          </div>
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={onClose} className="rf-btn h-[38px] rounded-xl px-3.5 text-[13px]">
              Close
            </button>
            {self ? (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="rf-btn-primary h-[38px] rounded-xl px-4 text-[13px]"
              >
                {saving ? "Saving…" : "Save"}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </ModalWrapper>
  );
}
