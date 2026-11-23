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
import { X } from "lucide-react";

const BOOKABLE_DURATION: DurationMin = DEFAULT_DURATION;
const DURATION_UNAVAILABLE_HINT =
  "50-minute sessions only for now. We're keeping everyone on the same schedule to make matching easier. More durations are coming.";

/** Chunky press-down: the thick bottom edge collapses on click. */
const PRESS =
  "transition-[transform,background-color] duration-75 active:translate-y-0.5 active:border-b-2";

const SESSION_TYPES = [
  { value: "focus", selectedClass: "border-rf-sess-booked-border bg-rf-sess-booked-bg text-rf-sess-booked-ink" },
  { value: "deep-work", selectedClass: "border-rf-pink bg-rf-pink-soft text-rf-pink-ink" },
  { value: "learning", selectedClass: "border-rf-sess-open-border bg-rf-sess-open-bg text-rf-sess-open-ink" },
] as const;

function formatHourMinute(hour: number, minute: number) {
  const h12 = hour % 12 || 12;
  return `${h12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

function StepLabel({ n, children }: { n: number; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="grid h-[22px] w-[22px] place-items-center rounded-full bg-rf-primary text-xs font-extrabold text-white">
        {n}
      </span>
      <span className="text-xs font-extrabold uppercase tracking-[0.06em] text-rf-ink-soft">{children}</span>
    </div>
  );
}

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
    const options: { top: string; date: Date }[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      const top = i === 0 ? "Today" : i === 1 ? "Tmrw" : dayNames[d.getDay()];
      options.push({ top, date: d });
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
  const slotIsPast =
    !!srDate && srHour !== null && isTimeSlotPast(srDate, srHour, srMinute);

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
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-in fade-in duration-200"
          onClick={() => !busy && setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="book-session-title"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-[540px] flex-col overflow-hidden rounded-3xl border-2 border-b-[5px] border-rf-chunk bg-rf-card shadow-[0_30px_80px_-20px_rgba(0,0,0,.4)]"
          >
            <div className="flex items-start justify-between gap-3 border-b-2 border-rf-next-soft bg-rf-next-bg px-5 pb-4 pt-5">
              <div>
                <h2 id="book-session-title" className="text-[22px] font-extrabold tracking-[-0.02em] text-rf-ink">
                  Book a session
                </h2>
                <p className="mt-0.5 text-[13px] text-rf-ink-soft">
                  Pick a slot and we&apos;ll match you with a focus partner.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setOpen(false)}
                disabled={busy}
                className={`grid h-[34px] w-[34px] shrink-0 place-items-center rounded-xl border-2 border-b-4 border-rf-chunk bg-rf-card text-rf-ink-soft hover:bg-rf-chunk-hover ${PRESS}`}
              >
                <X className="h-4 w-4" strokeWidth={2.4} aria-hidden />
              </button>
            </div>

            <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-[18px]">
              {/* 1 · Day */}
              <div className="flex flex-col gap-2.5">
                <StepLabel n={1}>Pick a day</StepLabel>
                <div className="grid grid-cols-7 gap-1.5">
                  {dateOptions.map((opt, i) => {
                    const selected = srDate?.toDateString() === opt.date.toDateString();
                    return (
                      <button
                        key={i}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setError(null);
                          setSrDate(opt.date);
                          if (
                            srHour !== null &&
                            isTimeSlotPast(opt.date, srHour, lastMinuteOption)
                          ) {
                            setSrHour(null);
                          }
                        }}
                        className={`flex flex-col items-center gap-0.5 rounded-[14px] border-2 border-b-4 px-0.5 pb-1.5 pt-2 ${PRESS} ${
                          selected
                            ? "border-rf-primary-shadow bg-rf-primary text-white"
                            : "border-rf-chunk bg-rf-card text-rf-ink hover:bg-rf-chunk-hover"
                        }`}
                      >
                        <span className="whitespace-nowrap text-[10.5px] font-bold uppercase tracking-[0.04em] opacity-85">
                          {opt.top}
                        </span>
                        <span className="text-lg font-extrabold leading-[1.1] tabular-nums">
                          {opt.date.getDate()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2 · Time */}
              {srDate && (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <StepLabel n={2}>Pick a time</StepLabel>
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-rf-ink-mute">
                      {loadingBusy ? (
                        "Checking availability…"
                      ) : (
                        <>
                          <span className="h-2.5 w-2.5 rounded border-[1.5px] border-dashed border-rf-sess-miss-border bg-rf-sess-miss-bg" />
                          You&apos;re busy
                        </>
                      )}
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1.5">
                    {timeSlots.map((slot) => {
                      const isPastSlot = isTimeSlotPast(srDate, slot.hour, lastMinuteOption);
                      const conflict = !isPastSlot && getSlotConflict(srDate, slot.hour, 0, duration);
                      const isDisabled = isPastSlot || conflict;
                      const selected = srHour === slot.hour;
                      return (
                        <button
                          key={slot.hour}
                          type="button"
                          onClick={() => {
                            if (isDisabled) return;
                            setError(null);
                            setSrHour(slot.hour);
                          }}
                          disabled={isDisabled}
                          aria-pressed={selected}
                          title={conflict ? "You have a session during this time" : undefined}
                          className={`h-[34px] whitespace-nowrap rounded-[10px] border-2 text-xs font-bold ${
                            isPastSlot
                              ? "cursor-not-allowed border-transparent bg-rf-line-soft text-rf-ink-mute line-through opacity-55"
                              : conflict
                                ? "cursor-not-allowed border-dashed border-rf-sess-miss-border bg-rf-sess-miss-bg text-rf-sess-miss-ink"
                                : selected
                                  ? `border-b-4 border-rf-primary-shadow bg-rf-primary text-white ${PRESS}`
                                  : `border-b-4 border-rf-chunk bg-rf-card text-rf-ink-soft hover:bg-rf-chunk-hover ${PRESS}`
                          }`}
                        >
                          {slot.label}
                        </button>
                      );
                    })}
                  </div>
                  {srHour !== null && (
                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-bold text-rf-ink-mute">Start at</span>
                      <div className="grid grid-cols-2 gap-0.5 rounded-xl bg-rf-line-soft p-[3px]">
                        {BOOKING_MINUTE_OPTIONS.map((m) => {
                          const minuteDisabled =
                            getSlotConflict(srDate, srHour, m, duration) ||
                            isTimeSlotPast(srDate, srHour, m);
                          const selected = srMinute === m;
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => !minuteDisabled && setSrMinute(m)}
                              disabled={minuteDisabled}
                              aria-pressed={selected}
                              className={`h-[30px] min-w-[72px] rounded-[9px] px-2.5 text-[13px] font-extrabold tabular-nums transition-colors ${
                                minuteDisabled
                                  ? "cursor-not-allowed text-rf-ink-mute opacity-50"
                                  : selected
                                    ? "bg-rf-card text-rf-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                                    : "text-rf-ink-mute hover:text-rf-ink"
                              }`}
                            >
                              {formatHourMinute(srHour, m)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 3 · Details */}
              {srDate && srHour !== null && (
                <div className="flex flex-col gap-3.5">
                  <StepLabel n={3}>Make it yours</StepLabel>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="w-16 text-xs font-bold text-rf-ink-mute">Length</span>
                    <div className="grid grid-cols-3 gap-0.5 rounded-xl bg-rf-line-soft p-[3px]">
                      {([25, 50, 75] as const).map((d) => {
                        const unavailable = d !== BOOKABLE_DURATION;
                        const selected = !unavailable && duration === d;
                        return (
                          <button
                            key={d}
                            type="button"
                            disabled={unavailable}
                            onClick={() => !unavailable && setDuration(d)}
                            title={unavailable ? DURATION_UNAVAILABLE_HINT : undefined}
                            aria-pressed={selected}
                            className={`flex h-[30px] items-center justify-center gap-1 whitespace-nowrap rounded-[9px] px-2.5 text-[13px] font-extrabold ${
                              unavailable
                                ? "cursor-not-allowed text-rf-ink-mute"
                                : selected
                                  ? "bg-rf-card text-rf-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                                  : "text-rf-ink-mute"
                            }`}
                          >
                            {d} min
                            {unavailable ? (
                              <span className="rounded-full bg-rf-card px-[5px] text-[9.5px] font-bold text-rf-ink-mute">
                                soon
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="w-16 text-xs font-bold text-rf-ink-mute">Type</span>
                    <div className="flex flex-wrap gap-1.5">
                      {SESSION_TYPES.map(({ value, selectedClass }) => {
                        const selected = sessionType === value;
                        return (
                          <button
                            key={value}
                            type="button"
                            onClick={() => setSessionType(value)}
                            disabled={busy}
                            aria-pressed={selected}
                            className={`h-[34px] rounded-full border-2 border-b-4 px-3.5 text-[13px] font-extrabold capitalize ${PRESS} ${
                              selected
                                ? selectedClass
                                : "border-rf-chunk bg-rf-card text-rf-ink-soft hover:bg-rf-chunk-hover"
                            }`}
                          >
                            {value.replace("-", " ")}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={quietOwner}
                    onClick={() => setQuietOwner((q) => !q)}
                    disabled={busy}
                    className="flex items-center justify-between gap-3 rounded-2xl border-2 border-b-4 border-rf-chunk px-3 py-2.5 text-left hover:bg-rf-chunk-hover"
                  >
                    <span className="flex flex-col">
                      <span className="text-sm font-extrabold text-rf-ink">Quiet session</span>
                      <span className="text-xs text-rf-ink-mute">Start muted for you</span>
                    </span>
                    <span
                      className={`relative h-6 w-[42px] shrink-0 rounded-full transition-colors ${
                        quietOwner ? "bg-rf-primary" : "bg-rf-line"
                      }`}
                    >
                      <span
                        className={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,.25)] transition-[left] ${
                          quietOwner ? "left-[21px]" : "left-[3px]"
                        }`}
                      />
                    </span>
                  </button>
                  <p className="text-[11.5px] leading-[1.45] text-rf-ink-mute">{DURATION_UNAVAILABLE_HINT}</p>
                </div>
              )}
            </div>

            {/* Footer: summary ticket + actions */}
            <div className="flex flex-col gap-3 border-t-2 border-rf-divider px-5 pb-[18px] pt-3.5">
              {srDate && srHour !== null && (() => {
                const when = (() => {
                  const d = new Date(srDate);
                  d.setHours(srHour, srMinute, 0, 0);
                  return d.toLocaleString(undefined, {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  });
                })();
                const ticket = success
                  ? {
                      icon: "✓",
                      title: success,
                      line: `${when} · ${BOOKABLE_DURATION} min`,
                      box: "border-solid border-rf-sess-done-border bg-rf-sess-done-bg",
                      ink: "text-rf-sess-done-ink",
                      sub: "text-rf-sess-done-sub",
                    }
                  : hasConflict
                    ? {
                        icon: "!",
                        title: "You already have a session during this time",
                        line: when,
                        box: "border-dashed border-rf-sess-miss-border bg-rf-sess-miss-bg",
                        ink: "text-rf-sess-miss-ink",
                        sub: "text-rf-sess-miss-ink",
                      }
                    : {
                        icon: "✓",
                        title: "Available",
                        line: `${when} · ${BOOKABLE_DURATION} min · ${sessionType.replace("-", " ")}`,
                        box: "border-solid border-rf-sess-booked-border bg-rf-sess-booked-bg",
                        ink: "text-rf-sess-booked-ink",
                        sub: "text-rf-sess-booked-sub",
                      };
                return (
                  <div className={`flex items-center gap-2.5 rounded-[14px] border-2 px-3 py-2.5 ${ticket.box}`}>
                    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full bg-rf-card text-sm font-extrabold ${ticket.ink}`}>
                      {ticket.icon}
                    </span>
                    <span className="flex min-w-0 flex-col leading-[1.3]">
                      <span className={`text-sm font-extrabold ${ticket.ink}`}>{ticket.title}</span>
                      <span className={`text-xs font-semibold ${ticket.sub}`}>{ticket.line}</span>
                    </span>
                  </div>
                );
              })()}
              {error && (
                <div className="rounded-xl bg-rf-sess-miss-bg px-3 py-2 text-[13px] font-semibold text-rf-sess-miss-ink">
                  {error}
                </div>
              )}
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  className="rf-btn h-11 rounded-[14px] px-[18px] text-sm"
                  onClick={() => setOpen(false)}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={`h-11 rounded-[14px] px-[22px] text-sm font-extrabold text-white shadow-[0_4px_0_var(--rf-primary-shadow)] transition-[transform,background-color] duration-75 active:translate-y-1 active:shadow-none disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0 disabled:active:shadow-[0_4px_0_var(--rf-primary-shadow)] ${
                    success ? "bg-rf-success" : "bg-rf-primary hover:bg-rf-primary-hover"
                  }`}
                  onClick={handleCreate}
                  disabled={busy || checkingAvailability || !!success || !srDate || srHour === null || !!hasConflict || slotIsPast}
                >
                  {success
                    ? "Created!"
                    : busy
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
        </div>
      )}
    </>
  );
}
