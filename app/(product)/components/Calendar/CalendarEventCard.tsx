"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { profileHref } from "@/lib/dashboardTabs";
import { useTheme } from "next-themes";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import type { CalendarEvent } from "@/types/calendar";
import { getResolvedSessionColor } from "@/constants/calendar";
import { getLocalSessionColor } from "@/lib/sessionColors";
import { isCallJoinable, hasSessionStarted } from "@/lib/sessionWindow";
import { formatLocalTime } from "@/lib/localTime";
import { VerifiedName } from "@/components/verified-tag";
import { AttendanceHighlight } from "@/components/attendance-highlight";
import type { PublicAttendance } from "@/lib/sessionAttendanceStats";

function hasSessionEnded(endTime: Date | string, now = new Date()): boolean {
  return new Date(endTime).getTime() < now.getTime();
}

const COMPACT_PASTEL_COLORS_LIGHT = [
  { bg: "#FCE7F3", border: "#F9A8D4" }, // pink
  { bg: "#EDE9FE", border: "#C4B5FD" }, // lavender
  { bg: "#DCFCE7", border: "#86EFAC" }, // green
  { bg: "#FEF3C7", border: "#FCD34D" }, // amber
  { bg: "#F3E8FF", border: "#D8B4FE" }, // violet
  { bg: "#CCFBF1", border: "#5EEAD4" }, // teal
];

const COMPACT_PASTEL_COLORS_DARK = [
  { bg: "#4C1D95AA", border: "#A78BFA" }, // violet
  { bg: "#581C87AA", border: "#C4B5FD" }, // lavender
  { bg: "#14532DAA", border: "#4ADE80" }, // green
  { bg: "#78350FAA", border: "#FBBF24" }, // amber
  { bg: "#831843AA", border: "#F472B6" }, // pink
  { bg: "#134E4AAA", border: "#2DD4BF" }, // teal
];

/** Check if the session is joinable right now — matches API-enforced window. */
function isJoinable(startTime: Date | string, endTime?: Date | string): boolean {
  const start = new Date(startTime);
  const end = endTime ? new Date(endTime) : new Date(start.getTime() + 60 * 60 * 1000);
  return isCallJoinable(start, end);
}

interface CalendarEventCardProps {
  event: CalendarEvent;
  isBooked: boolean;
  isOwner: boolean;
  otherQuiet: boolean;
  tooltip: { label: string; email?: string } | null;
  top: number;
  height: number;
  /** When true, show as small box (available slot not created by me); when false, full-width card */
  isCompact: boolean;
  /** Horizontal stack index for overlapping compact slots */
  compactStackIndex?: number;
  /** Total overlapping compact slots in this stack group */
  compactStackTotal?: number;
  onBook: (e: React.MouseEvent) => void;
  onDetails: (e: React.MouseEvent) => void;
  onDelete: (e: React.MouseEvent) => void;
  /** When provided and user is participant (booked, not owner), shows Leave button */
  onLeave?: () => void;
  /** Open the partner preview in dashboard sidebar instead of navigating away */
  onPreviewProfile?: (profile: {
    username: string;
    name: string;
    about?: string | null;
    avatarUrl?: string | null;
    emailVerified?: boolean;
    attendance?: PublicAttendance | null;
  }) => void;
}

export function CalendarEventCard({
  event,
  isBooked,
  isOwner,
  otherQuiet,
  tooltip,
  top,
  height,
  isCompact,
  compactStackIndex = 0,
  compactStackTotal = 1,
  onBook,
  onDetails,
  onDelete,
  onLeave,
  onPreviewProfile,
}: CalendarEventCardProps) {
  const router = useRouter();
  const s = new Date(event.start);
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const localColor = getLocalSessionColor(event.id);
  const storedColor =
    localColor !== undefined ? (localColor || null) : (event.color || null);
  const resolvedColor = getResolvedSessionColor(storedColor, isDark);
  const hasCustomColor = Boolean(resolvedColor);

  // Track if session is joinable (within 1 hour of start or in progress)
  const [canJoin, setCanJoin] = useState(() => isJoinable(event.start, event.end));
  const [isPast, setIsPast] = useState(() => hasSessionEnded(event.end));
  const [showCompactPartnerCard, setShowCompactPartnerCard] = useState(false);
  const [hoverAttendance, setHoverAttendance] = useState<PublicAttendance | null>(
    null,
  );
  const hidePartnerCardTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  useEffect(() => {
    // Re-check joinability / past every 30 seconds
    const check = () => {
      setCanJoin(isJoinable(event.start, event.end));
      setIsPast(hasSessionEnded(event.end));
    };
    check();
    const interval = setInterval(check, 30000);
    return () => clearInterval(interval);
  }, [event.start, event.end]);

  useEffect(() => {
    return () => {
      if (hidePartnerCardTimeoutRef.current) {
        clearTimeout(hidePartnerCardTimeoutRef.current);
      }
    };
  }, []);

  const timeLabel = formatLocalTime(s, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const compactPartner = (() => {
    const fromUser = (
      user:
        | CalendarEvent["owner"]
        | NonNullable<CalendarEvent["participants"]>[number]
        | null
        | undefined,
      fallbackName: string,
    ) => {
      if (!user) return null;
      const named = "firstname" in user || "lastname" in user
        ? [user.firstname, user.lastname].filter(Boolean).join(" ").trim()
        : "";
      return {
        name: named || fallbackName,
        username: user.username ?? null,
        about: user.about ?? null,
        avatar_url: user.avatar_url ?? null,
        emailVerified: user.emailVerified,
        attendance: user.attendance ?? null,
      };
    };

    if (event.owner) {
      return fromUser(
        event.owner,
        event.owner.username?.trim() || "Partner",
      );
    }

    const firstParticipant = event.participants?.[0];
    return fromUser(firstParticipant, "Partner");
  })();

  const compactPartnerInitials = compactPartner?.name
    ? compactPartner.name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .substring(0, 2)
        .toUpperCase()
    : "P";

  useEffect(() => {
    if (compactPartner?.attendance) {
      setHoverAttendance(compactPartner.attendance);
    }
  }, [compactPartner?.attendance]);

  useEffect(() => {
    if (!showCompactPartnerCard) return;
    if (compactPartner?.attendance) {
      setHoverAttendance(compactPartner.attendance);
      return;
    }
    const username = compactPartner?.username;
    if (!username) return;
    let cancelled = false;
    fetch(`/api/profile/${encodeURIComponent(username)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const next = data?.user?.attendance ?? null;
        if (next && typeof next.percent === "number") {
          setHoverAttendance(next);
        }
      })
      .catch(() => {
        // Keep any attendance already shown from the session payload.
      });
    return () => {
      cancelled = true;
    };
  }, [
    showCompactPartnerCard,
    compactPartner?.username,
    compactPartner?.attendance,
  ]);

  const compactPalette = isDark
    ? COMPACT_PASTEL_COLORS_DARK
    : COMPACT_PASTEL_COLORS_LIGHT;
  const compactColorIndex = Math.abs(
    Array.from(event.id).reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
  ) % compactPalette.length;
  const compactColor = compactPalette[compactColorIndex];

  const openCompactPartnerCard = () => {
    if (hidePartnerCardTimeoutRef.current) {
      clearTimeout(hidePartnerCardTimeoutRef.current);
      hidePartnerCardTimeoutRef.current = null;
    }
    setShowCompactPartnerCard(true);
  };

  const hideCompactPartnerCard = () => {
    if (hidePartnerCardTimeoutRef.current) {
      clearTimeout(hidePartnerCardTimeoutRef.current);
    }
    hidePartnerCardTimeoutRef.current = setTimeout(() => {
      setShowCompactPartnerCard(false);
    }, 120);
  };

  if (isCompact) {
    if (hasSessionStarted(event.start)) {
      return null;
    }
    // Cap visible side-by-side lanes; never clamp a higher index into a lower
    // lane (that stacks cards on top of each other). Hide overflow instead.
    const MAX_COMPACT_LANES = 3;
    if (compactStackIndex >= MAX_COMPACT_LANES) {
      return null;
    }
    const stackTotal = Math.max(
      1,
      Math.min(Math.max(compactStackTotal, compactStackIndex + 1), MAX_COMPACT_LANES),
    );
    const stackIndex = compactStackIndex;
    const laneWidthPx =
      stackTotal === 1 ? 44 : stackTotal === 2 ? 84 : 126;
    const gapPx = 4;
    const compactWidthPx = Math.max(
      28,
      Math.floor((laneWidthPx - gapPx * (stackTotal - 1)) / stackTotal),
    );
    const compactLeftPx = 2 + stackIndex * (compactWidthPx + gapPx);

    return (
      <div
        className={`absolute rounded-md border cursor-pointer flex flex-col items-center justify-center gap-0.5 transition-all duration-150 hover:brightness-95 overflow-visible shadow-sm ${
          showCompactPartnerCard ? "z-[120]" : "z-20"
        }`}
        style={{
          top,
          height,
          left: compactLeftPx,
          width: compactWidthPx,
          backgroundColor: compactColor.bg,
          borderColor: compactColor.border,
          zIndex: showCompactPartnerCard ? 120 : 20 + stackIndex,
        }}
        title={`${timeLabel} • ${event.durationMin} min • Click to book`}
        onMouseEnter={openCompactPartnerCard}
        onMouseLeave={hideCompactPartnerCard}
        onClick={(evt) => {
          evt.stopPropagation();
          onBook(evt);
        }}
      >
        <div className="flex min-h-0 w-full flex-col items-center justify-center gap-0.5 overflow-hidden px-0.5">
        <Avatar className="h-4 w-4 border border-rf-card shrink-0">
          {compactPartner?.avatar_url ? (
            <AvatarImage src={compactPartner.avatar_url} alt={compactPartner.name} />
          ) : null}
          <AvatarFallback className="text-[8px] font-medium bg-rf-cream-bg text-rf-plum-ink">
            {compactPartnerInitials}
          </AvatarFallback>
        </Avatar>
        <span className="max-w-full truncate text-[10px] font-medium text-rf-ink-mute tabular-nums">
          {timeLabel}
        </span>
        </div>

        {compactPartner && (
          <div
            className={`pointer-events-auto absolute left-[calc(100%+10px)] top-1/2 z-[130] w-64 -translate-y-1/2 rounded-xl border border-rf-peach/80 bg-rf-card/95 p-3 shadow-2xl backdrop-blur-sm transition-all duration-150 ${
              showCompactPartnerCard
                ? "opacity-100 translate-x-0 visible"
                : "opacity-0 -translate-x-1 invisible"
            }`}
            onMouseEnter={openCompactPartnerCard}
            onMouseLeave={hideCompactPartnerCard}
            onMouseDown={(evt) => evt.stopPropagation()}
            onClick={(evt) => evt.stopPropagation()}
          >
            <div className="flex items-center gap-2">
              <Avatar className="h-8 w-8 border border-rf-peach/70">
                {compactPartner.avatar_url ? (
                  <AvatarImage
                    src={compactPartner.avatar_url}
                    alt={compactPartner.name}
                  />
                ) : null}
                <AvatarFallback className="text-[10px] font-semibold bg-rf-cream-bg text-rf-plum-ink">
                  {compactPartnerInitials}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-rf-ink">
                  <VerifiedName
                    name={compactPartner.name}
                    username={compactPartner.username}
                    verified={compactPartner.emailVerified}
                  />
                </p>
                <p className="text-[10px] text-rf-ink-mute">
                  Potential focus partner
                </p>
              </div>
            </div>
            {hoverAttendance ? (
              <div className="mt-2">
                <AttendanceHighlight attendance={hoverAttendance} variant="app" />
              </div>
            ) : null}
            <p className="mt-2 line-clamp-3 text-[11px] leading-relaxed text-rf-ink-soft">
              {compactPartner.about?.trim() ||
                "Focused member. Open profile to learn more."}
            </p>
            {compactPartner.username ? (
              <button
                type="button"
                className="pointer-events-auto mt-2 inline-flex w-full justify-center rounded-lg bg-rf-primary px-2.5 py-1.5 text-[11px] font-medium text-rf-on-primary hover:bg-rf-primary-hover"
                onMouseDown={(evt) => evt.stopPropagation()}
                onClick={(evt) => {
                  evt.stopPropagation();
                  if (!compactPartner.username) return;
                  if (onPreviewProfile) {
                    onPreviewProfile({
                      username: compactPartner.username,
                      name: compactPartner.name,
                      about: compactPartner.about,
                      avatarUrl: compactPartner.avatar_url,
                      emailVerified: compactPartner.emailVerified,
                      attendance: compactPartner.attendance ?? hoverAttendance,
                    });
                    return;
                  }
                  router.push(profileHref(compactPartner.username));
                }}
              >
                View profile
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="mt-2 inline-flex w-full cursor-not-allowed justify-center rounded-lg bg-rf-line px-2.5 py-1.5 text-[11px] font-medium text-rf-ink-soft"
                onMouseDown={(evt) => evt.stopPropagation()}
                onClick={(evt) => evt.stopPropagation()}
              >
                Profile unavailable
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // Determine if this is a short card (25 min = ~46px height)
  const isShortCard = height < 70;

  const isJoinableNow = isBooked && canJoin && !isPast;
  const canBookSlot = !isBooked && !isOwner && !hasSessionStarted(event.start);

  // Past unmatched open slots are filtered from the grid; never render here.
  if (isPast && isOwner && !isBooked) {
    return null;
  }

  // Only the current user's own participant entry carries `attended`.
  const myAttended = event.participants?.find((p) => p.attended !== undefined)?.attended;
  const isMissed = isPast && isBooked && myAttended === false;
  const pastPrimaryLabel = isBooked
    ? isMissed
      ? "Missed"
      : "Completed"
    : isOwner
      ? "Unmatched"
      : "Past session";

  // Prototype colours per state: completed / missed / joinable now / booked / waiting for a partner.
  const tone = isPast
    ? isMissed
      ? { box: "border-dashed border-rf-sess-miss-border bg-rf-sess-miss-bg", time: "text-rf-sess-miss-ink", sub: "text-rf-sess-miss-ink", label: "text-rf-sess-miss-ink" }
      : { box: "border-rf-sess-done-border bg-rf-sess-done-bg", time: "text-rf-sess-done-ink", sub: "text-rf-sess-done-sub", label: "text-rf-sess-done-sub" }
    : hasCustomColor
      ? { box: "border-black/10 dark:border-white/10", time: "text-rf-ink", sub: "text-rf-ink-soft", label: "text-rf-ink" }
      : isJoinableNow
        ? { box: "border-rf-sess-live-border bg-rf-sess-live-bg shadow-[inset_0_0_0_1px_var(--rf-sess-live-border)]", time: "text-rf-sess-live-ink", sub: "text-rf-sess-live-sub", label: "text-rf-sess-live-ink" }
        : isBooked
          ? { box: "border-rf-sess-booked-border bg-rf-sess-booked-bg shadow-[0_1px_0_rgba(0,0,0,.04)]", time: "text-rf-sess-booked-ink", sub: "text-rf-sess-booked-sub", label: "text-rf-sess-booked-ink" }
          : { box: "border-dashed border-rf-sess-open-border bg-rf-sess-open-bg", time: "text-rf-sess-open-ink", sub: "text-rf-sess-open-sub", label: "text-rf-sess-open-ink" };

  return (
    <div className="absolute inset-x-2 z-20" style={{ top }}>
      <div
        style={{
          height,
          ...(hasCustomColor && !isPast
            ? { backgroundColor: resolvedColor! }
            : {}),
        }}
        className={`relative group flex cursor-pointer flex-col justify-between overflow-hidden rounded-lg border p-2 transition-[filter] hover:brightness-[.97] ${tone.box}`}
        title={
          isPast
            ? `${pastPrimaryLabel} · ${event.durationMin} min`
            : tooltip
              ? `${tooltip.label}${tooltip.email ? `\n${tooltip.email}` : ""}`
              : undefined
        }
        onClick={(evt) => {
          evt.stopPropagation();
          if (canBookSlot) onBook(evt);
          else onDetails(evt);
        }}
      >
        {/* Action button - top right corner (no deleting a started session that has a partner) */}
        {isOwner && (!hasSessionStarted(event.start) || !isBooked) ? (
          <button
            className="absolute top-1 right-1 p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/30 text-red-500 dark:text-red-400 transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(e);
            }}
            title="Delete session"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-3.5 w-3.5"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fillRule="evenodd"
                d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z"
                clipRule="evenodd"
              />
            </svg>
          </button>
        ) : canBookSlot ? (
          <button
            className="absolute top-1 right-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rf-primary text-rf-on-primary hover:bg-rf-primary-hover transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              onBook(e);
            }}
          >
            Book
          </button>
        ) : onLeave && !canJoin && !isPast ? (
          <button
            className="absolute top-1 right-1 p-1 rounded hover:bg-amber-100 dark:hover:bg-amber-900/30 text-amber-600 dark:text-amber-400 transition-colors"
            onClick={(e) => {
              e.stopPropagation();
              onLeave();
            }}
            title="Leave session"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-3.5 w-3.5"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fillRule="evenodd"
                d="M3 3a1 1 0 00-1 1v12a1 1 0 102 0V4a1 1 0 00-1-1zm10.293 9.293a1 1 0 001.414 1.414l3-3a1 1 0 000-1.414l-3-3a1 1 0 10-1.414 1.414L14.586 9H7a1 1 0 100 2h7.586l-1.293 1.293z"
                clipRule="evenodd"
              />
            </svg>
          </button>
        ) : null}

        <div className="pr-8">
          <p
            className={`font-semibold text-sm leading-tight ${tone.time}`}
          >
            {formatLocalTime(s, {
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            })}
          </p>
          <p
            className={`font-semibold leading-tight ${
              isShortCard ? "text-[10px]" : "text-xs"
            } ${tone.sub}`}
          >
            {(() => {
              if (isPast) {
                return `${event.durationMin} min · ${pastPrimaryLabel}`;
              }
              const primaryLabel = isOwner
                ? "Your session"
                : event.name || (isBooked ? "Session" : "Partner needed");
              return `${event.durationMin} min • ${primaryLabel}`;
            })()}
          </p>
        </div>

        {!isShortCard && (
          <div className="mt-1 flex items-center justify-between">
            <span
              className={`text-xs font-medium ${tone.label}`}
            >
              {isPast
                ? pastPrimaryLabel
                : event.name || (isBooked ? "Session" : "Partner needed")}
            </span>
            {event.participants && event.participants.length > 0 && (
              <div
                className="ml-1 flex -space-x-1"
              >
                {event.participants.slice(0, 2).map((participant, idx) => {
                  const displayName =
                    [participant.firstname, participant.lastname]
                      .filter(Boolean)
                      .join(" ") ||
                    (participant.username ? `@${participant.username}` : "") ||
                    "Partner";
                  const initials = displayName
                    .split(" ")
                    .map((n) => n[0])
                    .join("")
                    .substring(0, 2)
                    .toUpperCase();

                  return (
                    <Avatar
                      key={participant.user_id || idx}
                      className="h-4 w-4 border border-rf-card"
                    >
                      {participant.avatar_url ? (
                        <AvatarImage
                          src={participant.avatar_url}
                          alt={displayName}
                        />
                      ) : null}
                      <AvatarFallback className="bg-rf-cream-bg text-[8px] font-medium text-rf-plum-ink">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                  );
                })}
                {event.participants.length > 2 && (
                  <div className="flex h-4 w-4 items-center justify-center rounded-full border border-white bg-rf-line">
                    <span className="text-[6px] font-medium text-rf-ink-soft">
                      +{event.participants.length - 2}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {!isShortCard && isBooked && otherQuiet && !isPast && (
          <span className="mt-1 inline-flex w-fit items-center rounded bg-rf-line px-1.5 py-0.5 text-[10px] font-medium text-rf-ink-soft">
            Quiet
          </span>
        )}
      </div>
    </div>
  );
}
