"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { mutate as globalMutate } from "swr";
import { CalendarDays, Plus, Video } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { hasSessionStarted, isCallJoinable } from "@/lib/sessionWindow";
import * as sessionsApi from "@/lib/api/sessionsApi";
import { swrKeys } from "@/lib/swr/keys";
import type { PastSession } from "./PastSessionsList";
import { RowMenu, type RowMenuItem } from "./RowMenu";
import {
  dayKey,
  formatClock,
  initialsOf,
  participantName,
  sessionTypeLabel,
  timeUntil,
  tintFor,
  upcomingDayLabel,
} from "./sessionDisplay";

const ConfirmModal = dynamic(
  () =>
    import("@/app/(product)/components/Calendar/Modals/ConfirmModal").then(
      (m) => m.ConfirmModal,
    ),
  { ssr: false },
);

export const BOOK_SESSION_HREF = "/dashboard?tab=dashboard";

interface UpcomingSessionsProps {
  sessions: PastSession[];
  currentUserId: string;
  onNotify: (message: string) => void;
}

export function UpcomingSessions({ sessions, currentUserId, onNotify }: UpcomingSessionsProps) {
  const router = useRouter();
  const [now, setNow] = useState(() => new Date());
  const [visible, setVisible] = useState(sessions);
  const [leaveTarget, setLeaveTarget] = useState<PastSession | null>(null);

  useEffect(() => setVisible(sessions), [sessions]);

  // Refresh "in 2h 24m" and joinability once a minute.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const leavePartner = leaveTarget?.participants.find((p) => p.userId !== currentUserId);
  const leavePartnerName = leavePartner ? participantName(leavePartner) : null;

  const handleLeave = async (message?: string) => {
    if (!leaveTarget) return;
    const result = await sessionsApi.leave(leaveTarget.id, message);
    if (!result.ok) throw new Error(result.error);
    setVisible((prev) => prev.filter((s) => s.id !== leaveTarget.id));
    setLeaveTarget(null);
    onNotify(
      leavePartnerName ? `You left the session with ${leavePartnerName}` : "You left the session",
    );
    void globalMutate(swrKeys.sessionsMineUpcoming);
    void globalMutate(swrKeys.sessionsMine);
    router.refresh();
  };

  const copyLink = async (id: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/sessions/${id}`);
      onNotify("Session link copied");
    } catch {
      onNotify("Couldn't copy the link");
    }
  };

  if (visible.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-[18px] border-2 border-dashed border-rf-chunk px-6 py-14 text-center">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-rf-line-soft text-rf-ink-mute">
          <CalendarDays className="h-6 w-6" />
        </span>
        <p className="mt-3 text-[15px] font-bold text-rf-ink">No upcoming sessions</p>
        <p className="mt-1 text-[13px] text-rf-ink-mute">Book a slot and we&apos;ll match you with a partner.</p>
        <Link href={BOOK_SESSION_HREF} className="rf-btn-primary mt-4 h-10 px-[18px] text-sm no-underline">
          <Plus className="h-4 w-4" strokeWidth={2.5} />
          Book a session
        </Link>
      </div>
    );
  }

  const groups: Array<{ key: string; rel: string; date: string; items: PastSession[] }> = [];
  for (const s of visible) {
    const key = dayKey(s.start);
    let group = groups.find((g) => g.key === key);
    if (!group) {
      group = { key, ...upcomingDayLabel(s.start, now), items: [] };
      groups.push(group);
    }
    group.items.push(s);
  }

  return (
    <div className="flex flex-col gap-6">
      {groups.map((g) => (
        <section key={g.key} className="flex flex-col gap-2.5">
          <div className="flex items-baseline gap-2.5 px-1">
            <h2 className="text-[15px] font-extrabold tracking-[-0.01em] text-rf-ink">{g.rel}</h2>
            <span className="text-[13px] text-rf-ink-mute">{g.date}</span>
            <span className="ml-auto font-rf-mono text-[11.5px] text-rf-ink-mute">
              {g.items.length} session{g.items.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="rounded-[18px] border-2 border-b-4 border-rf-chunk bg-rf-card">
            {g.items.map((s, i) => {
              const partner = s.participants.find((p) => p.userId !== currentUserId);
              const name = partner ? participantName(partner) : null;
              const booked = s.participants.length >= 2;
              const live = booked && isCallJoinable(s.start, s.end, now);
              const canLeave = !s.isOwner && !hasSessionStarted(s.start, now);
              const role = s.isOwner ? "You’re hosting" : "You’re joining";
              const sub = partner
                ? [role, sessionTypeLabel(s.sessionType), partner.quiet ? "Quiet mode" : null]
                    .filter(Boolean)
                    .join(" · ")
                : `We’ll match someone before it starts · ${role}`;
              const pill = live
                ? { label: "Live", cls: "bg-rf-sess-live-bg text-rf-sess-live-ink" }
                : booked
                  ? { label: "Booked", cls: "bg-rf-sess-booked-bg text-rf-sess-booked-ink" }
                  : { label: "Matching", cls: "bg-rf-sess-open-bg text-rf-sess-open-ink" };
              const radius =
                g.items.length === 1
                  ? "rounded-[16px]"
                  : i === 0
                    ? "rounded-t-[16px]"
                    : i === g.items.length - 1
                      ? "rounded-b-[16px]"
                      : "";
              const menu: RowMenuItem[] = [
                { label: "View details", href: `/sessions/${s.id}` },
                { label: "Copy session link", onSelect: () => void copyLink(s.id) },
              ];
              if (canLeave) {
                menu.push({ kind: "divider" }, { label: "Leave session", tone: "warn", onSelect: () => setLeaveTarget(s) });
              }

              return (
                <div
                  key={s.id}
                  className={`flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5 ${radius} ${
                    i > 0 ? "border-t-2 border-rf-divider" : ""
                  } ${live ? "bg-rf-sess-live-bg" : ""}`}
                >
                  <div className="flex w-[76px] shrink-0 flex-col gap-px">
                    <span className="whitespace-nowrap font-rf-mono text-[15px] font-medium tracking-[-0.02em] text-rf-ink">
                      {formatClock(s.start)}
                    </span>
                    <span className="text-xs text-rf-ink-mute">{s.durationMin} min</span>
                  </div>

                  <div className="flex min-w-0 flex-[1_1_240px] items-center gap-3">
                    {partner && name ? (
                      <Avatar className="h-9 w-9 shrink-0">
                        {partner.avatarUrl ? <AvatarImage src={partner.avatarUrl} alt={name} /> : null}
                        <AvatarFallback className={`${tintFor(partner.userId)} text-xs font-extrabold text-rf-ink`}>
                          {initialsOf(name)}
                        </AvatarFallback>
                      </Avatar>
                    ) : (
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 border-dashed border-rf-sess-open-border bg-rf-sess-open-bg text-sm font-extrabold text-rf-sess-open-sub">
                        ?
                      </span>
                    )}
                    <div className="flex min-w-0 flex-col">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[14.5px] font-bold text-rf-ink">
                          {name ?? "Finding you a partner"}
                        </span>
                        <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${pill.cls}`}>
                          {pill.label}
                        </span>
                      </div>
                      <span className="text-[12.5px] text-rf-ink-mute">{sub}</span>
                    </div>
                  </div>

                  <div className="ml-auto flex items-center justify-end gap-2">
                    {live ? (
                      <>
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-rf-mono text-[11.5px] text-rf-sess-live-ink">
                          <span className="h-[7px] w-[7px] rounded-full bg-rf-pink" />
                          Ends {formatClock(s.end)}
                        </span>
                        <Link
                          href={`/sessions/${s.id}`}
                          className="rf-btn-primary h-9 whitespace-nowrap px-4 text-[13px] no-underline"
                        >
                          <Video className="h-3.5 w-3.5" aria-hidden />
                          Join now
                        </Link>
                      </>
                    ) : (
                      <span className="whitespace-nowrap font-rf-mono text-xs text-rf-ink-mute">
                        {timeUntil(s.start, now)}
                      </span>
                    )}
                    <RowMenu items={menu} label="Session options" />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {leaveTarget ? (
        <ConfirmModal
          title="Leave session"
          description="Leave this session? The slot will be available for someone else."
          confirmText="Leave session"
          cancelText="Cancel"
          confirmVariant="danger"
          messageField={
            leavePartnerName
              ? {
                  label: `Leave a note for ${leavePartnerName} (optional, emailed)`,
                  placeholder: "Something came up — sorry!",
                }
              : false
          }
          onCancel={() => setLeaveTarget(null)}
          onConfirm={handleLeave}
        />
      ) : null}
    </div>
  );
}
