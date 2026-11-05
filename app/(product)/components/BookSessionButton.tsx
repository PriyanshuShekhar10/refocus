"use client";
import { useState, useMemo, useEffect, useCallback } from "react";
import type { ReactNode } from "react";
import {
  DEFAULT_DURATION,
  isValidDuration,
  type DurationMin,
  BOOKING_MINUTE_OPTIONS,
} from "@/constants/calendar";
import { useEmailVerified } from "@/hooks/useEmailVerified";
import { useCommunityModeration } from "@/hooks/useCommunityModeration";
import {
  FIRST_SESSION_REQUIRED_CODE,
  FIRST_SESSION_REQUIRED_MESSAGE,
} from "@/lib/sessionAttendanceMessages";
import * as sessionsApi from "@/lib/api/sessionsApi";
import type { OpenSlotPerson } from "@/lib/api/sessionsApi";
import { AvailablePeopleModal } from "./Calendar/Modals/AvailablePeopleModal";

const BOOKABLE_DURATION: DurationMin = DEFAULT_DURATION;
const DURATION_UNAVAILABLE_HINT =
  "50-minute sessions only for now. We're keeping everyone on the same schedule to make matching easier. More durations are coming.";

export type CreatedSession = {
  id: string;
  start: string;
  end: string;
  durationMin: DurationMin;
  sessionType: "focus" | "deep-work" | "learning";
  status: "available" | "booked" | "in-progress" | "completed";
};

type Props = {
  label?: ReactNode;
  ariaLabel?: string;
  className?: string;
  defaultDuration?: DurationMin;
  defaultSessionType?: "focus" | "deep-work" | "learning";
  onCreated?: (session: CreatedSession) => void;
};

export default function BookSessionButton({
  label = "Book a session",
  ariaLabel,
  className = "",
  defaultDuration,
  defaultSessionType = "focus",
  onCreated,
}: Props) {
  const { canInteract, message: verifyMessage } = useEmailVerified();
  const { canBookSessions, bannedMessage } = useCommunityModeration();
  const canBook = canInteract && canBookSessions;
  const blockMessage = !canBookSessions ? bannedMessage : verifyMessage;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [srDate, setSrDate] = useState<Date | null>(null);
  const [srHour, setSrHour] = useState<number | null>(null);
  const [srMinute, setSrMinute] = useState<number>(0);
  const [duration, setDuration] = useState<DurationMin>(
    defaultDuration ?? DEFAULT_DURATION
  );
  const [sessionType, setSessionType] = useState<
    "focus" | "deep-work" | "learning"
  >(defaultSessionType);
  const [quietOwner, setQuietOwner] = useState(false);

  const [myBusySlots, setMyBusySlots] = useState<
    Array<{ start: string; end: string }>
  >([]);
  const [loadingBusy, setLoadingBusy] = useState(false);
  const [availablePeople, setAvailablePeople] = useState<OpenSlotPerson[] | null>(null);
  const [checkingAvailability, setCheckingAvailability] = useState(false);

  // Keep modal duration aligned with sidebar selection when provided.
  useEffect(() => {
    if (defaultDuration === undefined) return;
    setDuration(defaultDuration);
  }, [defaultDuration]);

  // Pull saved duration only when caller did not pass an explicit override.
  useEffect(() => {
    if (defaultDuration !== undefined) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/users/preferences");
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        const preferred = data?.preferences?.defaultSessionLength;
        if (
          !cancelled &&
          preferred === BOOKABLE_DURATION &&
          isValidDuration(preferred)
        ) {
          setDuration(preferred);
        }
      } catch {
        // Keep fallback default when preferences cannot be loaded.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [defaultDuration]);

  // When opening from the sidebar CTA, re-apply the selected duration.
  useEffect(() => {
    if (!open) return;
    if (defaultDuration !== undefined) {
      setDuration(defaultDuration);
    }
  }, [open, defaultDuration]);

  // Fetch my busy slots when modal opens
  useEffect(() => {
    if (!open) return;
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    const to = new Date(from);
    to.setDate(to.getDate() + 8);
    setLoadingBusy(true);
    fetch(
      `/api/sessions/busy?from=${from.toISOString()}&to=${to.toISOString()}`
    )
      .then((res) => (res.ok ? res.json() : { myBusySlots: [] }))
      .then((data) => setMyBusySlots(data.myBusySlots ?? []))
      .catch(() => setMyBusySlots([]))
      .finally(() => setLoadingBusy(false));
  }, [open]);

  const getSlotConflict = useCallback(
    (
      date: Date | null,
      hour: number,
      minute: number,
      durationMin: number
    ): boolean => {
      if (!date) return false;
      const slotStart = new Date(date);
      slotStart.setHours(hour, minute, 0, 0);
      const slotEnd = new Date(
        slotStart.getTime() + durationMin * 60_000
      );
      const slotStartMs = slotStart.getTime();
      const slotEndMs = slotEnd.getTime();
      for (const slot of myBusySlots) {
        const busyStart = new Date(slot.start).getTime();
        const busyEnd = new Date(slot.end).getTime();
        if (slotStartMs < busyEnd && slotEndMs > busyStart) return true;
      }
      return false;
    },
    [myBusySlots]
  );

  const isTimeSlotPast = useCallback(
    (date: Date | null, hour: number, minute = 0) => {
      if (!date) return false;
      const now = new Date();
      const slotTime = new Date(date);
      slotTime.setHours(hour, minute, 0, 0);
      return slotTime <= now;
    },
    []
  );

  const lastMinuteOption =
    BOOKING_MINUTE_OPTIONS[BOOKING_MINUTE_OPTIONS.length - 1];

  const dateOptions = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const options: { label: string; date: Date }[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      const label =
        i === 0 ? "Today" : i === 1 ? "Tomorrow" : `${dayNames[d.getDay()]} ${d.getDate()}`;
      options.push({ label, date: d });
    }
    return options;
  }, []);

  const timeSlots = useMemo(() => {
    const slots: { hour: number; label: string }[] = [];
    for (let h = 0; h <= 23; h++) {
      const ampm = h >= 12 ? "PM" : "AM";
      const hour12 = h % 12 || 12;
      slots.push({ hour: h, label: `${hour12} ${ampm}` });
    }
    return slots;
  }, []);

  const doCreate = async () => {
    if (!srDate || srHour === null) return;
    const startTime = new Date(srDate);
    startTime.setHours(srHour, srMinute, 0, 0);
    const isoStart = startTime.toISOString();
    const durationMin = BOOKABLE_DURATION;
    const isoEnd = new Date(
      startTime.getTime() + durationMin * 60_000
    ).toISOString();

    setBusy(true);
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          start: isoStart,
          durationMin,
          sessionType,
          quietOwner,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data?.code === FIRST_SESSION_REQUIRED_CODE
            ? FIRST_SESSION_REQUIRED_MESSAGE
            : data?.error || "Failed to create session",
        );
      }

      onCreated?.({
        id: data?.id ?? "",
        start: isoStart,
        end: isoEnd,
        durationMin,
        sessionType,
        status: "available",
      });

      setSuccess("Session created!");
      setTimeout(() => {
        setOpen(false);
        setSuccess(null);
        setAvailablePeople(null);
        setSrDate(null);
        setSrHour(null);
        setSrMinute(0);
      }, 700);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleBookExisting = async (sessionId: string) => {
    if (!srDate || srHour === null) return;
    const startTime = new Date(srDate);
    startTime.setHours(srHour, srMinute, 0, 0);
    const isoStart = startTime.toISOString();
    const durationMin = BOOKABLE_DURATION;
    const isoEnd = new Date(startTime.getTime() + durationMin * 60_000).toISOString();

    const result = await sessionsApi.join(sessionId, quietOwner);
    if (!result.ok) throw new Error(result.error);

    onCreated?.({
      id: sessionId,
      start: isoStart,
      end: isoEnd,
      durationMin,
      sessionType,
      status: "booked",
    });

    setSuccess("Booked!");
    setTimeout(() => {
      setOpen(false);
      setSuccess(null);
      setAvailablePeople(null);
      setSrDate(null);
      setSrHour(null);
      setSrMinute(0);
    }, 700);
  };

  const handleCreateInstead = () => {
    setAvailablePeople(null);
    void doCreate();
  };

  const handleCreate = async () => {
    setError(null);
    setSuccess(null);
    if (!srDate || srHour === null) {
      setError("Pick date & time.");
      return;
    }
    const startTime = new Date(srDate);
    startTime.setHours(srHour, srMinute, 0, 0);
    if (startTime <= new Date()) {
      setError("Cannot create a session in the past.");
      return;
    }
    if (getSlotConflict(srDate, srHour, srMinute, BOOKABLE_DURATION)) {
      setError("You already have a session during this time.");
      return;
    }

    // Check if anyone else is already open at this exact slot before
    // creating a brand-new one — let the user book with them instead.
    setCheckingAvailability(true);
    try {
      const result = await sessionsApi.listOpenSlots(
        startTime.toISOString(),
        BOOKABLE_DURATION,
      );
      if (result.ok && result.data.people.length > 0) {
        setAvailablePeople(result.data.people);
        return;
      }
    } catch {
      // Don't block booking on this secondary check failing.
    } finally {
      setCheckingAvailability(false);
    }
    await doCreate();
  };

  const hasConflict =
    srDate &&
    srHour !== null &&
    getSlotConflict(srDate, srHour, srMinute, BOOKABLE_DURATION);

  return (
    <>
      <button
        data-book-session-trigger
        className={`flex w-full items-center justify-center rounded-md bg-rf-primary px-3 py-2 text-sm font-medium text-rf-on-primary transition-colors hover:bg-rf-primary-hover disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
        aria-label={ariaLabel}
        onClick={() => canBook && setOpen(true)}
        disabled={!canBook}
        title={!canBook ? blockMessage : undefined}
      >
        {label}
      </button>

      {open && availablePeople !== null && srDate && srHour !== null && (
        <AvailablePeopleModal
          whenLabel={srDate.toLocaleDateString(undefined, {
            weekday: "short",
            month: "short",
            day: "numeric",
          })}
          timeRangeLabel={(() => {
            const start = new Date(srDate);
            start.setHours(srHour, srMinute, 0, 0);
            const end = new Date(start.getTime() + BOOKABLE_DURATION * 60_000);
            const fmt = (d: Date) =>
              d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
            return `${fmt(start)}–${fmt(end)}`;
          })()}
          durationMin={BOOKABLE_DURATION}
          people={availablePeople}
          quiet={quietOwner}
          onChangeQuiet={setQuietOwner}
          onBook={handleBookExisting}
          onCreateInstead={handleCreateInstead}
          onClose={() => setAvailablePeople(null)}
        />
      )}

      {open && availablePeople === null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-full max-w-lg max-h-[90vh] overflow-hidden flex flex-col rounded-lg bg-rf-card shadow-xl border border-rf-line">
            <div className="flex items-start justify-between p-4 border-b border-rf-line">
              <h2 className="text-lg font-semibold text-rf-ink">
                Book a session
              </h2>
              <button
                className="text-sm text-rf-ink-mute hover:text-rf-ink"
                onClick={() => setOpen(false)}
                disabled={busy}
              >
                Close
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Quick date selection (same as friends chat) */}
              <div>
                <label className="text-[10px] font-medium text-rf-ink-mute uppercase tracking-wide mb-1.5 block">
                  Pick a day
                </label>
                <div className="flex gap-1 overflow-x-auto pb-1">
                  {dateOptions.map((opt, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        setSrDate(opt.date);
                        if (
                          srHour !== null &&
                          isTimeSlotPast(opt.date, srHour, lastMinuteOption)
                        ) {
                          setSrHour(null);
                        }
                      }}
                      className={`shrink-0 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                        srDate?.toDateString() === opt.date.toDateString()
                          ? "bg-rf-primary text-rf-on-primary"
                          : "bg-rf-card text-rf-ink-soft hover:bg-rf-line-soft border border-rf-line"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Time selection with conflict highlighting */}
              {srDate && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[10px] font-medium text-rf-ink-mute uppercase tracking-wide">
                      Pick a time
                    </label>
                    {loadingBusy && (
                      <span className="text-[10px] text-rf-ink-mute">
                        Checking availability…
                      </span>
                    )}
                  </div>
                  <div className="flex gap-1 mb-2 text-[10px]">
                    <span className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-red-400" />
                      <span className="text-rf-ink-mute">
                        You&apos;re busy
                      </span>
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {timeSlots.map((slot) => {
                      const isPastSlot = isTimeSlotPast(
                        srDate,
                        slot.hour,
                        lastMinuteOption
                      );
                      const conflict = getSlotConflict(
                        srDate,
                        slot.hour,
                        0,
                        duration
                      );
                      const isDisabled = isPastSlot || conflict;
                      return (
                        <button
                          key={slot.hour}
                          type="button"
                          onClick={() =>
                            !isDisabled && setSrHour(slot.hour)
                          }
                          disabled={isDisabled}
                          title={
                            conflict
                              ? "You have a session during this time"
                              : undefined
                          }
                          className={`rounded px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                            isPastSlot
                              ? "bg-rf-line-soft text-rf-ink-mute cursor-not-allowed"
                              : conflict
                                ? "bg-red-100 dark:bg-red-900/30 text-red-400 dark:text-red-400 cursor-not-allowed border border-red-200 dark:border-red-800"
                                : srHour === slot.hour
                                  ? "bg-rf-primary text-rf-on-primary"
                                  : "bg-rf-card text-rf-ink-soft hover:bg-rf-line-soft border border-rf-line"
                          }`}
                        >
                          {slot.label}
                        </button>
                      );
                    })}
                  </div>
                  {srHour !== null && (
                    <div className="flex items-center gap-2 mt-2">
                      <span className="text-xs text-rf-ink-mute">
                        Minutes:
                      </span>
                      <div className="flex gap-1">
                        {BOOKING_MINUTE_OPTIONS.map((m) => {
                          const minuteConflict = getSlotConflict(
                            srDate,
                            srHour,
                            m,
                            duration
                          );
                          const minutePast = isTimeSlotPast(
                            srDate,
                            srHour,
                            m
                          );
                          const minuteDisabled = minuteConflict || minutePast;
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() =>
                                !minuteDisabled && setSrMinute(m)
                              }
                              disabled={minuteDisabled}
                              className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                                minutePast
                                  ? "bg-rf-line-soft text-rf-ink-mute cursor-not-allowed"
                                  : minuteConflict
                                  ? "bg-red-100 dark:bg-red-900/30 text-red-400 cursor-not-allowed"
                                  : srMinute === m
                                    ? "bg-rf-primary text-rf-on-primary"
                                    : "bg-rf-card text-rf-ink-soft hover:bg-rf-line-soft border border-rf-line"
                              }`}
                            >
                              :{m.toString().padStart(2, "0")}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Duration */}
              {srDate && srHour !== null && (
                <div>
                  <label className="text-[10px] font-medium text-rf-ink-mute uppercase tracking-wide mb-1.5 block">
                    Duration
                  </label>
                  <div className="flex gap-1">
                    {([25, 50, 75] as const).map((d) => {
                      const unavailable = d !== BOOKABLE_DURATION;
                      const durationConflict =
                        !unavailable &&
                        getSlotConflict(srDate, srHour, srMinute, d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() =>
                            !unavailable && !durationConflict && setDuration(d)
                          }
                          disabled={unavailable || durationConflict}
                          aria-disabled={unavailable || durationConflict || undefined}
                          title={
                            unavailable
                              ? DURATION_UNAVAILABLE_HINT
                              : durationConflict
                                ? `${d} min would overlap with your session`
                                : undefined
                          }
                          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                            unavailable
                              ? "cursor-not-allowed border border-rf-line bg-rf-line-soft text-rf-ink-mute opacity-45"
                              : durationConflict
                                ? "bg-red-100 dark:bg-red-900/30 text-red-400 cursor-not-allowed border border-red-200 dark:border-red-800"
                                : duration === d
                                  ? "bg-rf-primary text-rf-on-primary"
                                  : "bg-rf-card text-rf-ink-soft hover:bg-rf-line-soft border border-rf-line"
                          }`}
                        >
                          {d} min
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-rf-ink-mute">
                    {DURATION_UNAVAILABLE_HINT}
                  </p>
                </div>
              )}

              {/* Session type */}
              {srDate && srHour !== null && (
                <div>
                  <label className="text-[10px] font-medium text-rf-ink-mute uppercase tracking-wide mb-1.5 block">
                    Session type
                  </label>
                  <div className="flex gap-2 flex-wrap">
                    {(["focus", "deep-work", "learning"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setSessionType(t)}
                        className={`rounded-md border px-3 py-1.5 text-xs font-medium capitalize ${
                          sessionType === t
                            ? "border-rf-rose bg-rf-cream-bg text-rf-plum-ink"
                            : "border-rf-line bg-rf-card text-rf-ink-soft"
                        }`}
                        disabled={busy}
                      >
                        {t.replace("-", " ")}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quiet mode */}
              {srDate && srHour !== null && (
                <label className="flex items-center gap-3 text-sm text-rf-ink-soft">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-gray-700 dark:accent-gray-300"
                    checked={quietOwner}
                    onChange={(e) => setQuietOwner(e.target.checked)}
                    disabled={busy}
                  />
                  Quiet session (start muted for you)
                </label>
              )}

              {/* Availability summary & messages */}
              {srDate && srHour !== null && (
                <div className="space-y-2">
                  {hasConflict ? (
                    <div className="rounded-md bg-red-100 dark:bg-red-900/30 px-3 py-2 text-xs text-red-600 dark:text-red-400">
                      ⚠️ You already have a session during this time
                    </div>
                  ) : (
                    <div className="text-xs text-rf-ink-soft">
                      <span className="text-rf-plum-ink">
                        ✓ Available
                      </span>
                      {" · "}
                      {(() => {
                        const d = new Date(srDate);
                        d.setHours(srHour, srMinute, 0, 0);
                        return d.toLocaleString(undefined, {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        });
                      })()}{" "}
                      · {BOOKABLE_DURATION} min
                    </div>
                  )}
                  {error && (
                    <div className="rounded-md bg-red-100 dark:bg-red-900/40 px-3 py-2 text-sm text-red-700 dark:text-red-300">
                      {error}
                    </div>
                  )}
                  {success && (
                    <div className="rounded-md bg-rf-cream-bg px-3 py-2 text-sm text-rf-plum-ink">
                      {success}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer actions */}
            <div className="p-4 border-t border-rf-line flex justify-end gap-3">
              <button
                type="button"
                className="rounded-md border border-rf-line bg-rf-card text-rf-ink-soft px-4 py-2 text-sm hover:bg-rf-line-soft"
                onClick={() => setOpen(false)}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded-md bg-rf-primary px-4 py-2 text-sm font-medium text-rf-on-primary hover:bg-rf-primary-hover disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={handleCreate}
                disabled={
                  busy ||
                  checkingAvailability ||
                  !srDate ||
                  srHour === null ||
                  !!hasConflict ||
                  (srDate &&
                    srHour !== null &&
                    (() => {
                      const t = new Date(srDate);
                      t.setHours(srHour, srMinute, 0, 0);
                      return t <= new Date();
                    })())
                }
              >
                {busy
                  ? "Creating…"
                  : checkingAvailability
                    ? "Checking…"
                    : hasConflict
                      ? "Slot unavailable"
                      : "Create session"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
