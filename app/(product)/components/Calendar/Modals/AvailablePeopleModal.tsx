"use client";

import { useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ModalWrapper } from "./ModalWrapper";

export type AvailablePerson = {
  sessionId: string;
  name: string;
  username?: string | null;
  avatarUrl?: string | null;
  attendance?: { percent: number; booked: number; attended: number } | null;
};

interface AvailablePeopleModalProps {
  whenLabel: string;
  timeRangeLabel: string;
  durationMin: number;
  people: AvailablePerson[];
  quiet: boolean;
  onChangeQuiet: (quiet: boolean) => void;
  /** Join this person's open slot. Throwing leaves the modal open so the error can be shown/retried. */
  onBook: (sessionId: string) => Promise<void>;
  onCreateInstead: () => void;
  onClose: () => void;
}

const TINTS = [
  "var(--rf-tint-blush)",
  "var(--rf-tint-sage)",
  "var(--rf-tint-lavender)",
  "var(--rf-tint-butter)",
  "var(--rf-tint-sky)",
  "var(--rf-tint-clay)",
];

function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function initialsFor(name: string): string {
  return (
    name
      .split(/\s+/)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?"
  );
}

/**
 * Shown before creating a brand-new session, when other people already have
 * an open slot at the exact same start+duration — lets you book with one of
 * them instead of starting a new, separate open slot. "Create a new session
 * instead" falls through to the normal create flow.
 */
export function AvailablePeopleModal({
  whenLabel,
  timeRangeLabel,
  durationMin,
  people,
  quiet,
  onChangeQuiet,
  onBook,
  onCreateInstead,
  onClose,
}: AvailablePeopleModalProps) {
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = bookingId !== null;

  const handleBook = async (sessionId: string) => {
    setError(null);
    setBookingId(sessionId);
    try {
      await onBook(sessionId);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBookingId(null);
    }
  };

  return (
    <ModalWrapper onClose={onClose}>
      <div className="w-full max-w-md rounded-[20px] border-2 border-b-[5px] border-rf-chunk bg-rf-card p-6 text-rf-ink shadow-[0_30px_80px_-20px_rgba(0,0,0,.4)]">
        <h2 className="text-lg font-semibold text-rf-ink">These people are available</h2>
        <p className="mt-2 text-sm text-rf-ink-soft">
          For the <strong className="text-rf-plum-ink">{durationMin}-minute</strong> slot on{" "}
          <strong>{whenLabel}</strong> at <strong>{timeRangeLabel}</strong>, book with one of them
          instead of starting your own.
        </p>

        <div className="mt-4 max-h-64 space-y-0 overflow-y-auto">
          {people.map((person) => (
            <div
              key={person.sessionId}
              className="-mx-2 flex items-center gap-3 border-b px-2 py-3 last:border-b-0"
              style={{ borderColor: "var(--line-soft)" }}
            >
              <Avatar className="h-9 w-9 shrink-0">
                {person.avatarUrl ? <AvatarImage src={person.avatarUrl} alt={person.name} /> : null}
                <AvatarFallback
                  className="text-sm font-medium text-rf-ink"
                  style={{ background: TINTS[hashId(person.sessionId) % TINTS.length] }}
                >
                  {initialsFor(person.name)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-rf-ink">{person.name}</p>
                {person.username ? (
                  <p className="truncate text-xs text-rf-ink-mute">@{person.username}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => handleBook(person.sessionId)}
                disabled={busy}
                className="rf-btn-primary h-8 shrink-0 px-3 text-[12.5px]"
              >
                {bookingId === person.sessionId ? "Booking…" : "Book"}
              </button>
            </div>
          ))}
        </div>

        <label className="mt-4 flex cursor-pointer items-center gap-3 text-sm text-rf-ink-soft">
          <input
            type="checkbox"
            className="h-4 w-4 accent-rf-primary"
            checked={quiet}
            onChange={(e) => onChangeQuiet(e.target.checked)}
            disabled={busy}
          />
          Quiet session (start muted for you)
        </label>

        {error ? <p className="mt-3 text-sm text-red-500">{error}</p> : null}

        <div className="mt-6 flex justify-end gap-3">
          <button className="rf-btn rounded-xl px-4 py-2 text-sm" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            className="rf-btn-primary rounded-xl px-4 py-2 text-sm"
            onClick={onCreateInstead}
            disabled={busy}
          >
            Create a new session instead
          </button>
        </div>
      </div>
    </ModalWrapper>
  );
}
