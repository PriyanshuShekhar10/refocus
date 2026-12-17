"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CalendarEvent } from "@/types/calendar";
import { clamp } from "@/lib/utils";
import { useHasMounted } from "@/hooks/useHasMounted";
import { formatLocalTime } from "@/lib/localTime";
import {
  addDaysInTimeZone,
  minutesOfDayInTimeZone,
  startOfDayInTimeZone,
  wallMinutesOnDayToUtc,
  ymdInTimeZone,
} from "@/lib/zonedTime";
import {
  CALENDAR_LAYOUT,
  TIME_CONFIG,
  BOOKING_DAY_OVERFLOW_MINUTES,
  maxAlignedBookingStartMinutes,
  type DurationMin,
} from "@/constants/calendar";
import type { DayLayoutEvent } from "@/lib/calendarDayEvents";

// ============================================
// Types
// ============================================

export interface HoverState {
  /** Index of the day column being hovered */
  dayIndex: number;
  /** Y position in pixels (snapped to grid) */
  yPx: number;
  /** Start time label (e.g., "3:30 PM") */
  label: string;
  /** End time label (e.g., "4:20 PM") */
  endLabel: string;
  /** Top position for preview slot */
  previewTop: number;
  /** Whether cursor is over an existing event card */
  overEvent: boolean;
  /** Whether a new session can be booked at this snapped time */
  bookable: boolean;
  /** Duration shown in the ghost preview */
  durationMin: DurationMin;
}

interface UseCalendarGridOptions {
  /** Array of visible days */
  days: Date[];
  /** Start hour of the calendar (0-23) */
  startHour: number;
  /** End hour of the calendar (0-24) */
  endHour: number;
  /** Step in minutes for grid snapping */
  stepMinutes: number;
  /** Number of visible days */
  visibleDays: number;
  /** Currently selected duration for creating sessions */
  createDuration: DurationMin;
  /** Events organized by day (for overlap detection) */
  eventsByDay: Record<string, Array<CalendarEvent | DayLayoutEvent>>;
  /** IANA timezone for grid placement and click-to-create */
  timeZone: string;
  /** Current user id — used to hide previews that conflict with own sessions */
  currentUserId?: string | null;
}

interface UseCalendarGridReturn {
  /** Ref to attach to the grid container */
  gridRef: React.RefObject<HTMLDivElement | null>;
  /** Current hover state */
  hoverState: HoverState | null;
  /** Current time for "now" line */
  now: Date;
  /** Y position of the "now" line (null if not visible) */
  nowLine: number | null;
  /** Convert minutes to pixels */
  minuteToPx: (minutes: number) => number;
  /** Total minutes in the visible range */
  totalMinutes: number;
  /** Handler for grid click events */
  handleGridClick: (
    e: React.MouseEvent<HTMLDivElement>,
  ) => { dayDate: Date; start: Date; minutesOfDay: number } | null;
  /** Handler for grid mouse move events */
  handleGridMouseMove: React.MouseEventHandler<HTMLDivElement>;
  /** Handler for grid mouse leave events */
  handleGridMouseLeave: () => void;
  /** Handler for grid scroll events */
  handleGridScroll: React.UIEventHandler<HTMLDivElement>;
}

// ============================================
// Hook Implementation
// ============================================

/**
 * useCalendarGrid - Manages grid calculations, hover state, and scroll behavior.
 *
 * Handles:
 * - Time-to-pixel conversions using centralized layout config
 * - Hover state with snapping to grid intervals
 * - "Now" line positioning
 * - Auto-scroll to current time
 * - Grid click position calculations
 *
 * @example
 * ```tsx
 * const {
 *   gridRef,
 *   hoverState,
 *   nowLine,
 *   handleGridClick,
 *   handleGridMouseMove,
 * } = useCalendarGrid({
 *   days,
 *   startHour: 0,
 *   endHour: 24,
 *   stepMinutes: 30,
 *   visibleDays: 3,
 *   createDuration: 25,
 *   eventsByDay,
 * });
 * ```
 */
export function useCalendarGrid({
  days,
  startHour,
  endHour,
  stepMinutes,
  visibleDays,
  createDuration,
  eventsByDay,
  timeZone,
  currentUserId = null,
}: UseCalendarGridOptions): UseCalendarGridReturn {
  const { rowPx, gutterWidth } = CALENDAR_LAYOUT;
  // Extra hour past midnight so overnight tails remain visible on the start day.
  const totalMinutes =
    (endHour - startHour) * 60 + BOOKING_DAY_OVERFLOW_MINUTES;

  // Current time state (updates every minute)
  const [now, setNow] = useState<Date>(new Date());
  const lastTickAtRef = useRef<number>(Date.now());
  // Above this, assume the interval missed its schedule (backgrounded tab,
  // sleep, bfcache) rather than that it's merely due for its next regular
  // tick — worth a bit more than STALE_RESYNC_MS below once per 60s ticks
  // are accounted for.
  const STALE_RESYNC_MS = 90_000;

  const resyncIfStale = useCallback(() => {
    if (Date.now() - lastTickAtRef.current > STALE_RESYNC_MS) {
      lastTickAtRef.current = Date.now();
      setNow(new Date());
    }
  }, []);

  useEffect(() => {
    const tick = () => {
      lastTickAtRef.current = Date.now();
      setNow(new Date());
    };
    const id = setInterval(tick, 60_000);
    // setInterval is throttled (or fully paused) while the tab is backgrounded
    // or the machine sleeps, so `now` can go stale and then jump once it
    // catches up. Force a resync as soon as the tab is visible/focused again,
    // or the page is restored from the back/forward cache.
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", tick);
    window.addEventListener("pageshow", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", tick);
      window.removeEventListener("pageshow", tick);
    };
  }, []);

  // Grid container ref
  const gridRef = useRef<HTMLDivElement | null>(null);

  // Track last mouse position for scroll-based hover updates
  const lastMousePos = useRef<{ x: number; y: number } | null>(null);

  // Track which date range we've auto-scrolled for
  const autoScrolledKeyRef = useRef<string | null>(null);

  // Hover state
  const [hoverState, setHoverState] = useState<HoverState | null>(null);

  // Convert minutes to pixels
  const minuteToPx = useCallback(
    (m: number) => (m / stepMinutes) * rowPx,
    [stepMinutes, rowPx],
  );

  // The server renders in UTC, and React doesn't correct mismatched inline
  // styles while hydrating, so a server-rendered line stays at the GMT position
  // until the next minute tick. Only place it once we're in the browser.
  const mounted = useHasMounted();

  // Calculate "now" line position
  const nowLine = useMemo(() => {
    if (!mounted) return null;
    const day0 = days[0];
    const dayLast = days[days.length - 1];
    if (!day0 || !dayLast) return null;

    const n = now;
    const rangeStart = startOfDayInTimeZone(day0, timeZone);
    const rangeEnd = addDaysInTimeZone(dayLast, 1, timeZone);
    if (n < rangeStart || n >= rangeEnd) {
      return null;
    }

    const m = minutesOfDayInTimeZone(n, timeZone) - startHour * 60;
    return clamp(minuteToPx(m), 0, minuteToPx(totalMinutes));
  }, [mounted, days, now, startHour, totalMinutes, minuteToPx, timeZone]);

  // Auto-scroll to current time once per visible range
  useEffect(() => {
    if (!gridRef.current) return;

    const day0 = days[0];
    const dayLast = days[days.length - 1];
    if (!day0 || !dayLast) return;

    const start = startOfDayInTimeZone(day0, timeZone).getTime();
    const end = addDaysInTimeZone(dayLast, 1, timeZone).getTime();
    const nowMs = now.getTime();
    const todayVisible = nowMs >= start && nowMs <= end;

    if (!todayVisible) return;
    if (nowLine == null) return;

    const key = `${ymdInTimeZone(day0, timeZone)}-${ymdInTimeZone(dayLast, timeZone)}`;
    if (autoScrolledKeyRef.current === key) return;

    const scroller = gridRef.current;
    const target = Math.max(0, nowLine - scroller.clientHeight / 2);
    scroller.scrollTop = target;
    autoScrolledKeyRef.current = key;
  }, [days, nowLine, now, timeZone]);

  // Compute hover state from client coordinates
  const computeHoverFromClient = useCallback(
    (clientX: number, clientY: number) => {
      if (!gridRef.current) return;

      const rect = gridRef.current.getBoundingClientRect();
      const scroller = gridRef.current;
      const x = clientX - rect.left;
      const y = clientY - rect.top;

      // Ignore the time gutter
      if (x < gutterWidth) {
        setHoverState(null);
        return;
      }

      const contentWidth = Math.max(0, rect.width - gutterWidth);
      const xAdjusted = Math.max(0, x - gutterWidth);
      const dayWidth = contentWidth / visibleDays;
      const dayIndex = clamp(
        Math.floor(xAdjusted / dayWidth),
        0,
        visibleDays - 1,
      );

      const yContent = y + (scroller?.scrollTop ?? 0);
      const minutesFromTopRaw = (yContent / rowPx) * stepMinutes;
      const minutesFromTop =
        Math.round(minutesFromTopRaw / stepMinutes) * stepMinutes;
      const maxStart = maxAlignedBookingStartMinutes(
        endHour * 60,
        createDuration,
        stepMinutes,
      );
      const minutesOfDay = clamp(
        minutesFromTop + startHour * 60,
        startHour * 60,
        maxStart,
      );

      const d = days[dayIndex];
      if (!d) return;

      const when = wallMinutesOnDayToUtc(d, minutesOfDay, timeZone);
      const endWhen = new Date(when.getTime() + createDuration * 60_000);
      const label = formatLocalTime(when, TIME_CONFIG.timeFormatOptions);
      const endLabel = formatLocalTime(endWhen, TIME_CONFIG.timeFormatOptions);

      const dayKey = ymdInTimeZone(d, timeZone);
      const dayEvents = eventsByDay[dayKey] ?? [];

      // Cursor resting on an existing event card
      const overEvent = dayEvents.some((ev) => {
        const layout = ev as DayLayoutEvent;
        const startMin =
          typeof layout.startMinutes === "number"
            ? layout.startMinutes
            : minutesOfDayInTimeZone(new Date(ev.start), timeZone);
        const span =
          typeof layout.layoutDurationMin === "number"
            ? layout.layoutDurationMin
            : ev.durationMin;
        return minutesOfDay >= startMin && minutesOfDay < startMin + span;
      });

      const topPx = minuteToPx(minutesOfDay - startHour * 60);
      const nowMinutes = minutesOfDayInTimeZone(now, timeZone);
      const dayYmd = ymdInTimeZone(d, timeZone);
      const todayYmd = ymdInTimeZone(now, timeZone);
      const isPast =
        dayYmd < todayYmd ||
        (dayYmd === todayYmd && minutesOfDay < nowMinutes);

      // Proposed block overlaps one of the user's own sessions (any loaded day)
      const startMs = when.getTime();
      const endMs = startMs + createDuration * 60_000;
      const overlapsMine = Object.values(eventsByDay).some((list) =>
        list.some((ev) => {
          const mine =
            (ev.owner_id && currentUserId && ev.owner_id === currentUserId) ||
            (ev.participants ?? []).some((p) => p.user_id === currentUserId);
          if (!mine) return false;
          const evStart = new Date(ev.start).getTime();
          const evEnd = new Date(ev.end).getTime();
          return startMs < evEnd && endMs > evStart;
        }),
      );

      const bookable = !isPast && !overEvent && !overlapsMine;

      if (isPast) {
        setHoverState(null);
        return;
      }

      setHoverState({
        dayIndex,
        yPx: topPx,
        label,
        endLabel,
        previewTop: topPx,
        overEvent,
        bookable,
        durationMin: createDuration,
      });
    },
    [
      days,
      startHour,
      endHour,
      stepMinutes,
      visibleDays,
      createDuration,
      eventsByDay,
      now,
      gutterWidth,
      rowPx,
      minuteToPx,
      timeZone,
      currentUserId,
    ],
  );

  // Calculate click position and return day/time info
  const handleGridClick = useCallback(
    (
      e: React.MouseEvent<HTMLDivElement>,
    ): { dayDate: Date; start: Date; minutesOfDay: number } | null => {
      if (!gridRef.current) return null;

      const rect = gridRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const contentWidth = Math.max(0, rect.width - gutterWidth);
      const xAdjusted = Math.max(0, x - gutterWidth);
      const dayWidth = contentWidth / visibleDays;
      const dayIndex = clamp(
        Math.floor(xAdjusted / dayWidth),
        0,
        visibleDays - 1,
      );
      const dayDate = days[dayIndex];

      if (!dayDate) return null;

      const scroller = gridRef.current;
      const y = e.clientY - rect.top;
      const yContent = y + (scroller?.scrollTop ?? 0);
      const minutesFromTop = Math.round(yContent / rowPx) * stepMinutes;
      const maxStart = maxAlignedBookingStartMinutes(
        endHour * 60,
        createDuration,
        stepMinutes,
      );
      const minutesOfDay = clamp(
        minutesFromTop + startHour * 60,
        startHour * 60,
        maxStart,
      );

      const start = wallMinutesOnDayToUtc(dayDate, minutesOfDay, timeZone);

      return { dayDate, start, minutesOfDay };
    },
    [
      days,
      startHour,
      endHour,
      stepMinutes,
      visibleDays,
      createDuration,
      gutterWidth,
      rowPx,
      timeZone,
    ],
  );

  const handleGridMouseMove: React.MouseEventHandler<HTMLDivElement> =
    useCallback(
      (e) => {
        // The periodic tick can miss its schedule (sleep, deep background
        // throttling) with no visibility/focus transition to catch it —
        // e.g. this tab was already the sole frontmost one through a laptop
        // sleep. Any real interaction with the grid is exactly the moment
        // accuracy matters, so piggyback a cheap staleness check here.
        resyncIfStale();
        lastMousePos.current = { x: e.clientX, y: e.clientY };
        computeHoverFromClient(e.clientX, e.clientY);
      },
      [computeHoverFromClient, resyncIfStale],
    );

  const handleGridMouseLeave = useCallback(() => {
    setHoverState(null);
    lastMousePos.current = null;
  }, []);

  const handleGridScroll: React.UIEventHandler<HTMLDivElement> =
    useCallback(() => {
      resyncIfStale();
      if (!lastMousePos.current) {
        setHoverState(null);
        return;
      }
      computeHoverFromClient(lastMousePos.current.x, lastMousePos.current.y);
    }, [computeHoverFromClient, resyncIfStale]);

  return {
    gridRef,
    hoverState,
    now,
    nowLine,
    minuteToPx,
    totalMinutes,
    handleGridClick,
    handleGridMouseMove,
    handleGridMouseLeave,
    handleGridScroll,
  };
}

export default useCalendarGrid;
