"use client";

import { useEffect, useMemo, useReducer, useCallback, useState } from "react";
import type { CalendarEvent } from "@/types/calendar";
import {
  addMinutes,
  formatHour,
} from "@/lib/utils";
import { formatLocalDate, formatLocalTimeRange } from "@/lib/localTime";
import {
  addDaysInTimeZone,
  minutesOfDayInTimeZone,
  startOfDayInTimeZone,
  wallMinutesOnDayToUtc,
  ymdInTimeZone,
} from "@/lib/zonedTime";
import { useUserTimezone } from "@/components/user-timezone-provider";
import {
  CALENDAR_LAYOUT,
  DEFAULT_DURATION,
  DEFAULT_DURATION_FILTER,
  BOOKING_DAY_OVERFLOW_MINUTES,
  isValidDuration,
  type DurationMin,
} from "@/constants/calendar";
import { useCalendarSessions } from "@/hooks/useCalendarSessions";
import { useCalendarGrid } from "@/hooks/useCalendarGrid";
import { useCommunityModeration } from "@/hooks/useCommunityModeration";
import { buildEventsByDay } from "@/lib/calendarDayEvents";
import { BookingModal } from "./Calendar/Modals/BookingModal";
import { AvailablePeopleModal, type AvailablePerson } from "./Calendar/Modals/AvailablePeopleModal";
import { Toast } from "./Calendar/Modals/Toast";
import { ConfirmModal, partnerNoteField } from "./Calendar/Modals/ConfirmModal";
import { SessionDetailsModal } from "./Calendar/Modals/SessionDetailsModal";
import { CalendarHeader } from "./Calendar/CalendarHeader";
import { CalendarDayHeader } from "./Calendar/CalendarDayHeader";
import { CalendarEventCard } from "./Calendar/CalendarEventCard";
import { HourOccupancyChip } from "./Calendar/HourOccupancyChip";
import { hasSessionStarted } from "@/lib/sessionWindow";
import {
  aggregateHourOccupancy,
  hoursWithMyPastMatchedSessions,
  isPastUnmatchedSession,
  occupancyKey,
} from "@/lib/calendarOccupancy";

// ============================================
// Types
// ============================================

interface CalendarProps {
  startHour?: number;
  endHour?: number;
  stepMinutes?: 30;
  startDate?: Date;
  events?: CalendarEvent[];
  locale?: string;
  onEventsChange?: (next: CalendarEvent[]) => void;
  className?: string;
  /** Show someone's profile in the page's right sidebar (owned by the dashboard shell). */
  onPreviewProfile?: (profile: SidebarProfilePreview) => void;
}

/** Ask the calendar (always mounted on the dashboard) to open a session's details. */
export const OPEN_SESSION_EVENT = "refocus:open-session";

export type SidebarProfilePreview = {
  username: string;
  name: string;
  about?: string | null;
  avatarUrl?: string | null;
  emailVerified?: boolean;
  attendance?: {
    percent: number;
    booked: number;
    attended: number;
  } | null;
};

// ============================================
// UI State Machine (useReducer)
// ============================================

/** Modal state – discriminated union ensures only one modal open at a time */
type ModalState =
  | { type: "none" }
  | { type: "booking"; event: CalendarEvent; quiet: boolean }
  | { type: "details"; event: CalendarEvent }
  | {
      type: "confirm-create";
      start: Date;
      preferred: DurationMin;
      whenLabel: string;
      quiet: boolean;
    }
  | {
      type: "available-people";
      start: Date;
      preferred: DurationMin;
      whenLabel: string;
      quiet: boolean;
      people: AvailablePerson[];
    }
  | { type: "confirm-delete"; event: CalendarEvent }
  | { type: "confirm-leave"; event: CalendarEvent };

/** Available view options for number of days */
type ViewDays = 3 | 5 | 7;

interface UIState {
  /** Currently visible date */
  startDate: Date;
  /** Number of days to show */
  visibleDays: ViewDays;
  /** Duration filter for sidebar */
  durationFilter: DurationMin[];
  /** Duration for creating new sessions */
  createDuration: DurationMin;
  /** Modal state (only one modal can be open) */
  modal: ModalState;
  /** Toast message (shown briefly) */
  toast: string | null;
}

type UIAction =
  | { type: "SET_START_DATE"; date: Date }
  | { type: "SHIFT_RANGE"; delta: number; timeZone: string }
  | { type: "GO_TODAY"; timeZone: string }
  | { type: "SET_VISIBLE_DAYS"; days: ViewDays }
  | { type: "TOGGLE_DURATION_FILTER"; duration: DurationMin }
  | { type: "SET_CREATE_DURATION"; duration: DurationMin }
  | { type: "OPEN_BOOKING_MODAL"; event: CalendarEvent }
  | { type: "SET_BOOKING_QUIET"; quiet: boolean }
  | { type: "OPEN_DETAILS_MODAL"; event: CalendarEvent }
  | {
      type: "OPEN_CREATE_CONFIRM";
      start: Date;
      preferred: DurationMin;
      whenLabel: string;
    }
  | { type: "SET_CREATE_QUIET"; quiet: boolean }
  | {
      type: "OPEN_AVAILABLE_PEOPLE";
      start: Date;
      preferred: DurationMin;
      whenLabel: string;
      people: AvailablePerson[];
    }
  | { type: "SET_AVAILABLE_QUIET"; quiet: boolean }
  | { type: "OPEN_DELETE_CONFIRM"; event: CalendarEvent }
  | { type: "OPEN_LEAVE_CONFIRM"; event: CalendarEvent }
  | { type: "CLOSE_MODAL" }
  | { type: "SHOW_TOAST"; message: string }
  | { type: "CLEAR_TOAST" };

function uiReducer(state: UIState, action: UIAction): UIState {
  switch (action.type) {
    case "SET_START_DATE":
      return { ...state, startDate: action.date };
    case "SHIFT_RANGE":
      return {
        ...state,
        startDate: addDaysInTimeZone(
          state.startDate,
          action.delta * state.visibleDays,
          action.timeZone,
        ),
      };
    case "GO_TODAY":
      return {
        ...state,
        startDate: startOfDayInTimeZone(new Date(), action.timeZone),
      };
    case "SET_VISIBLE_DAYS":
      return { ...state, visibleDays: action.days };
    case "TOGGLE_DURATION_FILTER":
      return {
        ...state,
        durationFilter: state.durationFilter.includes(action.duration)
          ? state.durationFilter.filter((d) => d !== action.duration)
          : [...state.durationFilter, action.duration],
      };
    case "SET_CREATE_DURATION":
      return { ...state, createDuration: action.duration };
    case "OPEN_BOOKING_MODAL":
      return {
        ...state,
        modal: { type: "booking", event: action.event, quiet: false },
      };
    case "SET_BOOKING_QUIET":
      if (state.modal.type !== "booking") return state;
      return { ...state, modal: { ...state.modal, quiet: action.quiet } };
    case "OPEN_DETAILS_MODAL":
      return { ...state, modal: { type: "details", event: action.event } };
    case "OPEN_CREATE_CONFIRM":
      return {
        ...state,
        modal: {
          type: "confirm-create",
          start: action.start,
          preferred: action.preferred,
          whenLabel: action.whenLabel,
          quiet: false,
        },
      };
    case "SET_CREATE_QUIET":
      if (state.modal.type !== "confirm-create") return state;
      return { ...state, modal: { ...state.modal, quiet: action.quiet } };
    case "OPEN_AVAILABLE_PEOPLE":
      return {
        ...state,
        modal: {
          type: "available-people",
          start: action.start,
          preferred: action.preferred,
          whenLabel: action.whenLabel,
          quiet: false,
          people: action.people,
        },
      };
    case "SET_AVAILABLE_QUIET":
      if (state.modal.type !== "available-people") return state;
      return { ...state, modal: { ...state.modal, quiet: action.quiet } };
    case "OPEN_DELETE_CONFIRM":
      return {
        ...state,
        modal: { type: "confirm-delete", event: action.event },
      };
    case "OPEN_LEAVE_CONFIRM":
      return {
        ...state,
        modal: { type: "confirm-leave", event: action.event },
      };
    case "CLOSE_MODAL":
      return { ...state, modal: { type: "none" } };
    case "SHOW_TOAST":
      return { ...state, toast: action.message };
    case "CLEAR_TOAST":
      return { ...state, toast: null };
    default:
      return state;
  }
}

function createInitialState(startDateProp?: Date): UIState {
  // Browser-local until UserTimezoneProvider applies preference.
  const tz =
    typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
      : "UTC";
  return {
    startDate: startDateProp
      ? startOfDayInTimeZone(startDateProp, tz)
      : startOfDayInTimeZone(new Date(), tz),
    visibleDays: 3,
    durationFilter: DEFAULT_DURATION_FILTER,
    createDuration: DEFAULT_DURATION,
    modal: { type: "none" },
    toast: null,
  };
}

// ============================================
// Calendar Component
// ============================================

export default function Calendar({
  startHour = 0,
  endHour = 24,
  stepMinutes = 30,
  startDate: startDateProp,
  events: eventsProp,
  locale,
  onEventsChange,
  className = "",
  onPreviewProfile,
}: CalendarProps) {
  const { hourBlockHeight, minorLinePositions } = CALENDAR_LAYOUT;
  const overflowHours = BOOKING_DAY_OVERFLOW_MINUTES / 60;
  const gridHourCount = endHour - startHour + overflowHours;
  const { timeZone } = useUserTimezone();
  const { canBookSessions, bannedMessage } = useCommunityModeration();

  // UI state machine
  const [ui, dispatch] = useReducer(
    uiReducer,
    startDateProp,
    createInitialState,
  );

  useEffect(() => {
    if (ui.createDuration !== DEFAULT_DURATION) {
      dispatch({ type: "SET_CREATE_DURATION", duration: DEFAULT_DURATION });
    }
  }, [ui.createDuration]);

  // Re-anchor "today" when the display timezone preference changes.
  useEffect(() => {
    dispatch({ type: "GO_TODAY", timeZone });
  }, [timeZone]);
  // Open a session's details when another part of the page asks (e.g. the
  // right sidebar's Next up, clicked while another section was showing).
  useEffect(() => {
    const onOpen = (e: Event) => {
      const event = (e as CustomEvent<CalendarEvent>).detail;
      if (event) dispatch({ type: "OPEN_DETAILS_MODAL", event });
    };
    window.addEventListener(OPEN_SESSION_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SESSION_EVENT, onOpen);
  }, []);

  // Sync external startDate prop
  useEffect(() => {
    if (startDateProp) {
      dispatch({ type: "SET_START_DATE", date: startDateProp });
    }
  }, [startDateProp]);

  // Sync create-duration default from saved user preferences.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/users/preferences");
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        const preferred = data?.preferences?.defaultSessionLength;
        if (!cancelled && typeof preferred === "number" && isValidDuration(preferred)) {
          dispatch({ type: "SET_CREATE_DURATION", duration: preferred });
        }
      } catch {
        // Keep fallback defaults when preferences cannot be loaded.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const days = useMemo(
    () =>
      new Array(ui.visibleDays)
        .fill(0)
        .map((_, i) => addDaysInTimeZone(ui.startDate, i, timeZone)),
    [ui.visibleDays, ui.startDate, timeZone],
  );

  // Toast auto-clear
  useEffect(() => {
    if (ui.toast) {
      const timer = setTimeout(() => dispatch({ type: "CLEAR_TOAST" }), 2000);
      return () => clearTimeout(timer);
    }
  }, [ui.toast]);

  // Use the sessions hook for data management
  const {
    events,
    occupied,
    currentUserId,
    createSession,
    deleteSession,
    leaveSession,
    joinSession,
    updateSessionMeta,
  } = useCalendarSessions({
    days,
    onEventsChange,
    eventsProp,
  });

  const hourOccupancy = useMemo(
    () => aggregateHourOccupancy(occupied, timeZone),
    [occupied, timeZone],
  );

  // Filter events by duration and precompute epoch ms for fast overlap checks
  const eventsByDay = useMemo(
    () =>
      buildEventsByDay({
        days,
        events,
        timeZone,
        includeEvent: (ev) => {
          if (!ui.durationFilter.includes(ev.durationMin)) return false;
          if (isPastUnmatchedSession(ev, currentUserId)) return false;
          return true;
        },
      }),
    [days, events, ui.durationFilter, timeZone, currentUserId],
  );

  // Use the grid hook for layout and interactions
  const {
    gridRef,
    hoverState,
    now,
    nowLine,
    minuteToPx,
    handleGridClick: getGridClickInfo,
    handleGridMouseMove,
    handleGridMouseLeave,
    handleGridScroll,
  } = useCalendarGrid({
    days,
    startHour,
    endHour,
    stepMinutes,
    visibleDays: ui.visibleDays,
    createDuration: ui.createDuration,
    eventsByDay,
    timeZone,
    currentUserId,
  });

  // Keep day labels aligned with columns when a classic scrollbar eats grid width.
  const [scrollbarWidth, setScrollbarWidth] = useState(0);
  useEffect(() => {
    const scroller = gridRef.current;
    if (!scroller) return;

    const sync = () => {
      setScrollbarWidth(Math.max(0, scroller.offsetWidth - scroller.clientWidth));
    };
    sync();

    const ro = new ResizeObserver(sync);
    ro.observe(scroller);
    window.addEventListener("resize", sync);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, [gridRef, ui.visibleDays, days, events.length]);

  const myPastMatchedHours = useMemo(
    () => hoursWithMyPastMatchedSessions(events, currentUserId, timeZone, now),
    [events, currentUserId, timeZone, now],
  );

  // Navigation handlers (dispatch actions)
  const goToday = useCallback(
    () => dispatch({ type: "GO_TODAY", timeZone }),
    [timeZone],
  );
  const shiftRange = useCallback(
    (delta: number) => dispatch({ type: "SHIFT_RANGE", delta, timeZone }),
    [timeZone],
  );
  const setVisibleDays = useCallback(
    (days: ViewDays) => dispatch({ type: "SET_VISIBLE_DAYS", days }),
    [],
  );

  // Booking flow
  const handleBookSlot = useCallback((event: CalendarEvent) => {
    if (hasSessionStarted(event.start)) {
      dispatch({
        type: "SHOW_TOAST",
        message: "This session has already started",
      });
      return;
    }
    dispatch({ type: "OPEN_BOOKING_MODAL", event });
  }, []);

  const handleConfirmBooking = useCallback(async () => {
    if (ui.modal.type !== "booking") return;
    const { event, quiet } = ui.modal;
    try {
      await joinSession(event.id, quiet);
    } catch (e) {
      dispatch({ type: "SHOW_TOAST", message: (e as Error).message });
    }
  }, [ui.modal, joinSession]);

  // Session meta update
  const handleUpdateSessionMeta = useCallback(
    async (id: string, patch: { name?: string | null; color?: string | null }) => {
      try {
        await updateSessionMeta(id, patch);
        dispatch({ type: "SHOW_TOAST", message: "Session updated" });
      } catch (e) {
        dispatch({ type: "SHOW_TOAST", message: (e as Error).message });
      }
    },
    [updateSessionMeta],
  );

  // Delete flow
  const handleDeleteSession = useCallback(async (message?: string) => {
    if (ui.modal.type !== "confirm-delete") return;
    const { event } = ui.modal;
    try {
      await deleteSession(event.id, message);
    } catch (e) {
      dispatch({ type: "SHOW_TOAST", message: (e as Error).message });
    }
  }, [ui.modal, deleteSession]);

  const handleLeaveSession = useCallback(async (message?: string) => {
    if (ui.modal.type !== "confirm-leave") return;
    const { event } = ui.modal;
    try {
      await leaveSession(event.id, message);
    } catch (e) {
      dispatch({ type: "SHOW_TOAST", message: (e as Error).message });
    }
  }, [ui.modal, leaveSession]);

  // Create flow
  const handleCreateSession = useCallback(async () => {
    if (ui.modal.type !== "confirm-create") return;
    const { start, preferred, quiet } = ui.modal;
    try {
      await createSession(start, preferred, quiet);
      try {
        localStorage.setItem("refocus.hideCalendarSlotTip", "1");
        window.dispatchEvent(new Event("refocus:calendar-slot-created"));
      } catch {
        // ignore storage / event failures
      }
    } catch (e) {
      dispatch({ type: "SHOW_TOAST", message: (e as Error).message });
    }
  }, [ui.modal, createSession]);

  // From the "available people" modal: book one of them instead of creating a new slot.
  const handleBookAvailablePerson = useCallback(
    async (sessionId: string) => {
      if (ui.modal.type !== "available-people") return;
      await joinSession(sessionId, ui.modal.quiet);
    },
    [ui.modal, joinSession],
  );

  // From the "available people" modal: fall through to the normal create-confirm flow.
  const handleCreateInsteadOfAvailable = useCallback(() => {
    if (ui.modal.type !== "available-people") return;
    const { start, preferred, whenLabel } = ui.modal;
    dispatch({ type: "OPEN_CREATE_CONFIRM", start, preferred, whenLabel });
  }, [ui.modal]);

  // Other people's open slots at the exact same start+duration — shown so a
  // new session isn't created when someone's already free to book with.
  const availablePeopleAt = useCallback(
    (start: Date, durationMin: DurationMin): AvailablePerson[] => {
      const startMs = start.getTime();
      return events
        .filter((ev) => {
          const mine =
            (ev.owner_id && currentUserId && ev.owner_id === currentUserId) ||
            (ev.participants ?? []).some((p) => p.user_id === currentUserId);
          if (mine) return false;
          if ((ev.participants?.length ?? 0) >= 2) return false;
          if (ev.durationMin !== durationMin) return false;
          return new Date(ev.start).getTime() === startMs;
        })
        .map((ev) => {
          const owner = ev.owner;
          const name =
            [owner?.firstname, owner?.lastname].filter(Boolean).join(" ").trim() ||
            owner?.username ||
            "Someone";
          return {
            sessionId: ev.id,
            name,
            username: owner?.username ?? null,
            avatarUrl: owner?.avatar_url ?? null,
            attendance: owner?.attendance ?? null,
          };
        });
    },
    [events, currentUserId],
  );

  // Grid click handler for creating sessions
  const handleGridClick: React.MouseEventHandler<HTMLDivElement> = (e) => {
    const clickInfo = getGridClickInfo(e);
    if (!clickInfo) return;

    if (!canBookSessions) {
      dispatch({ type: "SHOW_TOAST", message: bannedMessage });
      return;
    }

    const { dayDate, start, minutesOfDay } = clickInfo;
    const nowMinutes = minutesOfDayInTimeZone(now, timeZone);

    // Prevent creating sessions in the past
    if (
      ymdInTimeZone(dayDate, timeZone) < ymdInTimeZone(now, timeZone) ||
      (ymdInTimeZone(dayDate, timeZone) === ymdInTimeZone(now, timeZone) &&
        minutesOfDay < nowMinutes)
    ) {
      dispatch({ type: "SHOW_TOAST", message: "Cannot create a session in the past" });
      return;
    }

    // Only block if the overlapping session is one I'm already in (owner or participant).
    // Other people's slots (different duration or same time) don't block me — we just won't match.
    // Check all loaded days: late starts can overlap into the next morning.
    const startMs = start.getTime();
    const newEndMs = addMinutes(start, ui.createDuration).getTime();
    const overlaps = events.some((ev) => {
      const mine =
        (ev.owner_id && currentUserId && ev.owner_id === currentUserId) ||
        (ev.participants ?? []).some((p) => p.user_id === currentUserId);
      if (!mine) return false;
      const evStart = new Date(ev.start).getTime();
      const evEnd = new Date(ev.end).getTime();
      return startMs < evEnd && newEndMs > evStart;
    });

    if (overlaps) {
      dispatch({ type: "SHOW_TOAST", message: "You already have a session at this time" });
      return;
    }

    // Show creation confirmation modal (browser-local wall clock)
    const whenLabel = formatLocalDate(start, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });

    const people = availablePeopleAt(start, ui.createDuration);
    if (people.length > 0) {
      dispatch({
        type: "OPEN_AVAILABLE_PEOPLE",
        start,
        preferred: ui.createDuration,
        whenLabel,
        people,
      });
      return;
    }

    dispatch({
      type: "OPEN_CREATE_CONFIRM",
      start,
      preferred: ui.createDuration,
      whenLabel,
    });
  };

  return (
    <div className={`flex h-full w-full gap-4 ${className}`}>

      {/* Right: Calendar Area */}
      <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[14px] border border-rf-line bg-rf-card">
        <CalendarHeader
          startDate={ui.startDate}
          locale={locale}
          onShiftRange={shiftRange}
          onGoToday={goToday}
          visibleDays={ui.visibleDays}
          onVisibleDaysChange={setVisibleDays}
          durationFilter={ui.durationFilter}
          onToggleDuration={(duration) =>
            dispatch({ type: "TOGGLE_DURATION_FILTER", duration })
          }
        />
        <CalendarDayHeader
          days={days}
          visibleDays={ui.visibleDays}
          timeZone={timeZone}
          endInset={scrollbarWidth}
        />

        <div
          ref={gridRef}
          className={`calendar-scroll relative flex min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable] ${
            hoverState?.bookable ? "cursor-pointer" : ""
          }`}
          onClick={handleGridClick}
          onMouseMove={handleGridMouseMove}
          onMouseLeave={handleGridMouseLeave}
          onScroll={handleGridScroll}
        >
          {/* Time Gutter */}
          <div className="w-16 shrink-0 border-r border-rf-line-soft bg-rf-line-soft/40">
            {Array.from({ length: gridHourCount }).map((_, i) => {
              const hour = startHour + i;
              const isOverflow = hour >= endHour;
              const labelHour = isOverflow ? hour - endHour : hour;
              return (
              <div
                key={i}
                className="relative text-right"
                style={{ height: hourBlockHeight }}
              >
                <span
                  className={`absolute right-2 text-xs ${
                    i === 0
                      ? "top-1.5"
                      : "top-0 -translate-y-1/2"
                  } ${
                    isOverflow ? "text-rf-line" : "text-rf-ink-mute"
                  }`}
                >
                  {formatHour(labelHour)}
                </span>
                {!isOverflow ? (
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-rf-ink-mute">
                    :30
                  </span>
                ) : (
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] text-rf-line">
                    next
                  </span>
                )}
              </div>
              );
            })}
          </div>

          {/* Columns */}
          <div
            className="grid flex-1"
            style={{ gridTemplateColumns: `repeat(${ui.visibleDays}, 1fr)` }}
          >
            {days.map((d, dayIdx) => (
              <div
                key={ymdInTimeZone(d, timeZone)}
                className="relative border-r border-rf-line-soft"
              >
                {/* Horizontal Lines */}
                {Array.from({ length: gridHourCount }).map((_, i) => {
                  const hour = startHour + i;
                  const isOverflow = hour >= endHour;
                  const dayForOcc = isOverflow
                    ? addDaysInTimeZone(d, 1, timeZone)
                    : d;
                  const hourForOcc = isOverflow ? hour - endHour : hour;
                  const dayKey = ymdInTimeZone(dayForOcc, timeZone);
                  const occ = hourOccupancy.get(occupancyKey(dayKey, hourForOcc));
                  const hourEnd = wallMinutesOnDayToUtc(
                    dayForOcc,
                    (hourForOcc + 1) * 60,
                    timeZone,
                  );
                  const tense =
                    hourEnd.getTime() <= now.getTime() ? "attended" : "attending";
                  const hideOccForMyPastMatch = myPastMatchedHours.has(
                    occupancyKey(dayKey, hourForOcc),
                  );
                  return (
                  <div
                    key={i}
                    className={`relative border-t ${
                      isOverflow
                        ? "border-dashed border-rf-line bg-rf-line-soft/40"
                        : "border-rf-line-soft"
                    }`}
                    style={{ height: hourBlockHeight }}
                  >
                    {occ && occ.total > 0 && !hideOccForMyPastMatch ? (
                      <div className="pointer-events-none absolute right-1 top-1 z-[15]">
                        <HourOccupancyChip
                          people={occ.people}
                          total={occ.total}
                          tense={tense}
                        />
                      </div>
                    ) : null}
                    {/* :30 minor line */}
                    {!isOverflow &&
                      minorLinePositions.map((yy, j) => (
                      <div
                        key={j}
                        className="pointer-events-none absolute inset-x-0"
                        style={{ top: yy }}
                      >
                        <div className="border-t border-dashed border-rf-line-soft" />
                      </div>
                    ))}
                  </div>
                  );
                })}
                {/* Past-time hatch */}
                {(() => {
                  const dayYmd = ymdInTimeZone(d, timeZone);
                  const nowYmd = ymdInTimeZone(now, timeZone);
                  const pastHeight =
                    dayYmd < nowYmd
                      ? gridHourCount * hourBlockHeight
                      : dayYmd === nowYmd && nowLine !== null
                        ? nowLine
                        : 0;
                  if (pastHeight <= 0) return null;
                  return (
                    <div
                      className="pointer-events-none absolute inset-x-0 top-0 z-[1]"
                      style={{
                        height: pastHeight,
                        backgroundImage:
                          "repeating-linear-gradient(135deg, var(--rf-hatch) 0 1px, transparent 1px 8px)",
                      }}
                      aria-hidden="true"
                    />
                  );
                })()}
                {/* Now Line */}
                {nowLine !== null &&
                  ymdInTimeZone(now, timeZone) === ymdInTimeZone(d, timeZone) && (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-10"
                    style={{ top: nowLine }}
                  >
                    <div className="h-0.5 w-full bg-red-500" />
                    <div className="absolute -left-1 -top-1.5 h-3 w-3 rounded-full bg-red-500" />
                  </div>
                )}

                {/* Ghost booking preview — empty slot hover */}
                {hoverState &&
                  hoverState.dayIndex === dayIdx &&
                  hoverState.bookable && (
                    <div
                      className="pointer-events-none absolute inset-x-1.5 z-20 opacity-100 transition-opacity duration-100"
                      style={{
                        top: hoverState.previewTop,
                        height: Math.max(
                          minuteToPx(hoverState.durationMin),
                          28,
                        ),
                      }}
                      aria-hidden="true"
                    >
                      <div className="flex h-full flex-col overflow-hidden rounded-lg border border-rf-rose/40 bg-rf-plum-ink/10 px-2 py-1.5">
                        <span className="truncate text-[11px] font-medium leading-tight text-rf-plum-ink">
                          {hoverState.label} – {hoverState.endLabel}
                        </span>
                        <span className="mt-0.5 truncate text-[10px] leading-tight text-rf-plum-ink/75">
                          {hoverState.durationMin} min · Book
                        </span>
                      </div>
                    </div>
                  )}

                {/* Events */}
                <div className="absolute inset-0">
                  {(() => {
                    const dayEvents = eventsByDay[ymdInTimeZone(d, timeZone)] ?? [];
                    const mySessionsOnDay = dayEvents.filter(
                      (e) =>
                        (e.owner_id && currentUserId && e.owner_id === currentUserId) ||
                        (e.participants ?? []).some((p) => p.user_id === currentUserId),
                    );

                    const eligibleCompactEvents = dayEvents.filter((ev) => {
                      const isBooked =
                        ev.status === "booked" ||
                        (ev.participants?.length ?? 0) >= 2;
                      const isOwner =
                        ev.owner_id &&
                        currentUserId &&
                        ev.owner_id === currentUserId;
                      const isCompact = !(isBooked || isOwner);
                      if (!isCompact) return false;

                      const overlapsMine = mySessionsOnDay.some(
                        (e) =>
                          e.id !== ev.id &&
                          ev.startMs < e.endMs &&
                          ev.endMs > e.startMs,
                      );
                      return !overlapsMine;
                    });

                    const compactStackMeta = new Map<
                      string,
                      { index: number; columns: number }
                    >();
                    const activeCompact: Array<{
                      key: string;
                      endMs: number;
                      index: number;
                    }> = [];
                    const compactPackKey = (ev: (typeof eligibleCompactEvents)[number]) =>
                      ev.isContinuation ? `${ev.id}-cont` : ev.id;

                    const sortedCompact = [...eligibleCompactEvents].sort(
                      (a, b) =>
                        a.startMs - b.startMs ||
                        a.endMs - b.endMs ||
                        compactPackKey(a).localeCompare(compactPackKey(b)),
                    );

                    for (const compactEv of sortedCompact) {
                      for (let i = activeCompact.length - 1; i >= 0; i -= 1) {
                        if (activeCompact[i].endMs <= compactEv.startMs) {
                          activeCompact.splice(i, 1);
                        }
                      }

                      const usedIndexes = new Set(activeCompact.map((item) => item.index));
                      let nextIndex = 0;
                      while (usedIndexes.has(nextIndex)) nextIndex += 1;

                      const key = compactPackKey(compactEv);
                      activeCompact.push({
                        key,
                        endMs: compactEv.endMs,
                        index: nextIndex,
                      });

                      const columns =
                        Math.max(...activeCompact.map((item) => item.index)) + 1;

                      for (const item of activeCompact) {
                        const existing = compactStackMeta.get(item.key);
                        compactStackMeta.set(item.key, {
                          index: item.index,
                          // Never store columns < index+1 (avoids later lane clamps)
                          columns: Math.max(
                            existing?.columns ?? 1,
                            columns,
                            item.index + 1,
                          ),
                        });
                      }
                    }

                    return dayEvents.map((ev) => {
                    // Use precomputed startMinutes (no Date allocation)
                    const top = minuteToPx(ev.startMinutes - startHour * 60);
                    const height = minuteToPx(ev.layoutDurationMin);
                    const isBooked =
                      ev.status === "booked" ||
                      (ev.participants?.length ?? 0) >= 2;
                    const isOwner =
                      ev.owner_id &&
                      currentUserId &&
                      ev.owner_id === currentUserId;

                    // Determine tooltip for owner on booked sessions: show other participant's name/email
                    const tooltip = (() => {
                      if (!(isOwner && isBooked)) return null;
                      const others = (ev.participants || []).filter(
                        (p) => p.user_id !== currentUserId,
                      );
                      const other = others[0];
                      if (!other) return null;
                      const name = [other.firstname, other.lastname]
                        .filter(Boolean)
                        .join(" ");
                      const label =
                        name || (other.username ? `@${other.username}` : "Your partner");
                      return { label, email: undefined };
                    })();

                    const otherQuiet = isBooked
                      ? Boolean(
                          (ev.participants || []).find(
                            (p) => p.user_id !== currentUserId,
                          )?.quiet,
                        )
                      : false;

                    const isMySession = isBooked || isOwner;
                    const isCompact = !isMySession;

                    // Don't show other people's available slots if they overlap my session (I'm ineligible)
                    const ineligibleBecauseOverlapsMine =
                      isCompact &&
                      mySessionsOnDay.some(
                        (e) =>
                          e.id !== ev.id &&
                          ev.startMs < e.endMs &&
                          ev.endMs > e.startMs,
                      );
                    if (ineligibleBecauseOverlapsMine) return null;

                    const compactMeta = compactStackMeta.get(
                      ev.isContinuation ? `${ev.id}-cont` : ev.id,
                    );

                    return (
                      <CalendarEventCard
                        key={ev.isContinuation ? `${ev.id}-cont` : ev.id}
                        event={ev}
                        isBooked={isBooked}
                        isOwner={!!isOwner}
                        otherQuiet={otherQuiet}
                        tooltip={tooltip}
                        top={top}
                        height={height}
                        isCompact={isCompact}
                        compactStackIndex={compactMeta?.index ?? 0}
                        compactStackTotal={compactMeta?.columns ?? 1}
                        onBook={() => handleBookSlot(ev)}
                        onDetails={() =>
                          dispatch({ type: "OPEN_DETAILS_MODAL", event: ev })
                        }
                        onDelete={() =>
                          dispatch({ type: "OPEN_DELETE_CONFIRM", event: ev })
                        }
                        onLeave={
                          isBooked && !isOwner
                            ? () =>
                                dispatch({ type: "OPEN_LEAVE_CONFIRM", event: ev })
                            : undefined
                        }
                        onPreviewProfile={(profile) => onPreviewProfile?.(profile)}
                      />
                    );
                  });
                  })()}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Modals – only one can be open at a time (enforced by state machine) */}
      {ui.modal.type === "booking" && (
        <BookingModal
          event={ui.modal.event}
          onClose={() => dispatch({ type: "CLOSE_MODAL" })}
          quiet={ui.modal.quiet}
          onChangeQuiet={(quiet) =>
            dispatch({ type: "SET_BOOKING_QUIET", quiet })
          }
          onConfirm={handleConfirmBooking}
        />
      )}

      {ui.modal.type === "details" && (() => {
        const { event } = ui.modal; // capture for callback
        const isBooked = (event.participants?.length ?? 0) >= 2;
        const isOwner =
          event.owner_id && currentUserId && event.owner_id === currentUserId;
        return (
          <SessionDetailsModal
            event={event}
            onClose={() => dispatch({ type: "CLOSE_MODAL" })}
            currentUserId={currentUserId}
            onUpdate={(patch) => handleUpdateSessionMeta(event.id, patch)}
            onViewProfile={
              onPreviewProfile
                ? (partner) => {
                    if (!partner.username) return;
                    dispatch({ type: "CLOSE_MODAL" });
                    onPreviewProfile({
                      username: partner.username,
                      name:
                        [partner.firstname, partner.lastname].filter(Boolean).join(" ") ||
                        partner.username,
                      about: partner.about,
                      avatarUrl: partner.avatar_url,
                      emailVerified: partner.emailVerified,
                      attendance: partner.attendance,
                    });
                  }
                : undefined
            }
            onLeave={
              isBooked && !isOwner && !hasSessionStarted(event.start)
                ? () => dispatch({ type: "OPEN_LEAVE_CONFIRM", event })
                : undefined
            }
          />
        );
      })()}

      {ui.modal.type === "confirm-create" && (
        <ConfirmModal
          title="Create session"
          description={
            <div className="space-y-4">
              <div>
                Create a <strong>{ui.modal.preferred}-minute</strong> session on{" "}
                <strong>{ui.modal.whenLabel}</strong> from{" "}
                <strong>
                  {formatLocalTimeRange(
                    ui.modal.start,
                    addMinutes(ui.modal.start, ui.modal.preferred),
                    { hour: "numeric", minute: "2-digit", hour12: true },
                  )}
                </strong>
                ?
              </div>
              <label className="flex cursor-pointer items-center gap-3 text-sm text-rf-ink-soft">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-rf-primary"
                  checked={ui.modal.quiet}
                  onChange={(e) =>
                    dispatch({ type: "SET_CREATE_QUIET", quiet: e.target.checked })
                  }
                />
                Quiet session (start muted for you)
              </label>
            </div>
          }
          confirmText="Create"
          cancelText="Cancel"
          confirmVariant="success"
          onCancel={() => dispatch({ type: "CLOSE_MODAL" })}
          onConfirm={handleCreateSession}
        />
      )}

      {ui.modal.type === "available-people" && (
        <AvailablePeopleModal
          whenLabel={ui.modal.whenLabel}
          timeRangeLabel={formatLocalTimeRange(
            ui.modal.start,
            addMinutes(ui.modal.start, ui.modal.preferred),
            { hour: "numeric", minute: "2-digit", hour12: true },
          )}
          durationMin={ui.modal.preferred}
          people={ui.modal.people}
          quiet={ui.modal.quiet}
          onChangeQuiet={(quiet) => dispatch({ type: "SET_AVAILABLE_QUIET", quiet })}
          onBook={handleBookAvailablePerson}
          onCreateInstead={handleCreateInsteadOfAvailable}
          onClose={() => dispatch({ type: "CLOSE_MODAL" })}
        />
      )}

      {ui.modal.type === "confirm-delete" && (
        <ConfirmModal
          title="Delete session"
          description={
            <span>
              This action cannot be undone. Do you want to delete this session?
            </span>
          }
          confirmText="Delete"
          cancelText="Cancel"
          confirmVariant="danger"
          messageField={partnerNoteField(ui.modal.event, currentUserId)}
          onCancel={() => dispatch({ type: "CLOSE_MODAL" })}
          onConfirm={handleDeleteSession}
        />
      )}

      {ui.modal.type === "confirm-leave" && (
        <ConfirmModal
          title="Leave session"
          description={
            <span>
              Leave this session? The time slot will be free for the other person to match with someone else.
            </span>
          }
          confirmText="Leave session"
          cancelText="Cancel"
          confirmVariant="danger"
          messageField={partnerNoteField(ui.modal.event, currentUserId)}
          onCancel={() => dispatch({ type: "CLOSE_MODAL" })}
          onConfirm={handleLeaveSession}
        />
      )}

      {ui.toast && <Toast message={ui.toast} />}
    </div>
  );
}
