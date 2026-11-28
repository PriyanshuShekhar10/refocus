"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useSessionStats, type TrendDay } from "@/hooks/useSessionStats";
import { attendanceOf, type Attendance, type PastSession } from "./PastSessionsList";
import {
  dayKey,
  formatClock,
  formatMinutes,
  initialsOf,
  participantName,
  pastDayLabel,
  tintFor,
} from "./sessionDisplay";

export type HistoryFilter = "all" | Attendance;

export const HISTORY_FILTERS: Array<{ key: HistoryFilter; label: string }> = [
  { key: "all", label: "All" },
  { key: "completed", label: "Completed" },
  { key: "left-early", label: "Left early" },
  { key: "missed", label: "Missed" },
  { key: "unmatched", label: "Unmatched" },
];

const PILL: Record<Attendance, { label: string; cls: string }> = {
  completed: { label: "Completed", cls: "bg-rf-sess-done-bg text-rf-sess-done-ink" },
  missed: { label: "Missed", cls: "bg-rf-sess-miss-bg text-rf-sess-miss-ink" },
  "left-early": { label: "Left early", cls: "bg-rf-amber-bg text-rf-amber-ink" },
  unmatched: { label: "Unmatched", cls: "bg-rf-line-soft text-rf-ink-mute" },
};

/** Attendance of the viewer in a past session. */
export function attendanceFor(s: PastSession, currentUserId: string): Attendance {
  const me = s.participants.find((p) => p.userId === currentUserId);
  return attendanceOf(me, s.participants.length < 2);
}

export function HistoryFilters({
  value,
  counts,
  onChange,
}: {
  value: HistoryFilter;
  counts: Record<HistoryFilter, number>;
  onChange: (f: HistoryFilter) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {HISTORY_FILTERS.map((f) => {
        const on = value === f.key;
        return (
          <button
            key={f.key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(f.key)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full border-[1.5px] px-3 text-[12.5px] font-semibold transition-colors ${
              on
                ? "border-rf-ink bg-rf-ink text-rf-card"
                : "border-rf-chunk bg-rf-card text-rf-ink-soft hover:bg-rf-chunk-hover"
            }`}
          >
            {f.label}
            <span className="font-rf-mono text-[11px] opacity-70">{counts[f.key]}</span>
          </button>
        );
      })}
    </div>
  );
}

export function SessionHistoryTab({
  sessions,
  currentUserId,
  filter,
}: {
  sessions: PastSession[];
  currentUserId: string;
  filter: HistoryFilter;
}) {
  const shown = sessions.filter(
    (s) => filter === "all" || attendanceFor(s, currentUserId) === filter,
  );

  const groups: Array<{ key: string; rel: string; date: string; items: PastSession[]; minutes: number }> = [];
  for (const s of shown) {
    const key = dayKey(s.start);
    let group = groups.find((g) => g.key === key);
    if (!group) {
      group = { key, ...pastDayLabel(s.start), items: [], minutes: 0 };
      groups.push(group);
    }
    group.items.push(s);
    if (attendanceFor(s, currentUserId) === "completed") group.minutes += s.durationMin || 0;
  }

  return (
    <div className="flex flex-col gap-6">
      <HistoryStats />

      {sessions.length === 0 ? (
        <EmptyState title="No focus history yet" body="Finished sessions will show up here." />
      ) : groups.length === 0 ? (
        <EmptyState title="Nothing here" body="No sessions match this filter." />
      ) : (
        groups.map((g) => (
          <section key={g.key} className="flex flex-col gap-2.5">
            <div className="flex items-baseline gap-2.5 px-1">
              <h2 className="text-[15px] font-extrabold tracking-[-0.01em] text-rf-ink">{g.rel}</h2>
              <span className="text-[13px] text-rf-ink-mute">{g.date}</span>
              {g.minutes > 0 ? (
                <span className="ml-auto font-rf-mono text-[11.5px] text-rf-ink-mute">
                  {formatMinutes(g.minutes)} focused
                </span>
              ) : null}
            </div>
            <div className="overflow-hidden rounded-[18px] border-2 border-b-4 border-rf-chunk bg-rf-card">
              {g.items.map((s, i) => {
                const partner = s.participants.find((p) => p.userId !== currentUserId);
                const name = partner ? participantName(partner) : null;
                const me = s.participants.find((p) => p.userId === currentUserId);
                const attendance = attendanceFor(s, currentUserId);
                const title =
                  s.name?.trim() || (name ? `Focus with ${name}` : "Solo focus");
                const sub = [
                  s.isOwner ? "You hosted" : "You joined",
                  me?.quiet ? "Quiet mode" : null,
                  partner ? null : "No partner was matched",
                ]
                  .filter(Boolean)
                  .join(" · ");
                const pill = PILL[attendance];

                return (
                  <Link
                    key={s.id}
                    href={`/sessions/${s.id}`}
                    className={`flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 text-rf-ink no-underline transition-colors hover:bg-rf-chunk-hover hover:no-underline ${
                      i > 0 ? "border-t-2 border-rf-divider" : ""
                    }`}
                  >
                    <div className="flex w-[76px] shrink-0 flex-col gap-px">
                      <span className="whitespace-nowrap font-rf-mono text-[15px] font-medium tracking-[-0.02em]">
                        {formatClock(s.start)}
                      </span>
                      <span className="text-xs text-rf-ink-mute">{s.durationMin} min</span>
                    </div>
                    <div className="flex min-w-0 flex-[1_1_240px] items-center gap-3">
                      {partner && name ? (
                        <Avatar className="h-8 w-8 shrink-0">
                          {partner.avatarUrl ? <AvatarImage src={partner.avatarUrl} alt={name} /> : null}
                          <AvatarFallback className={`${tintFor(partner.userId)} text-[11px] font-extrabold text-rf-ink`}>
                            {initialsOf(name)}
                          </AvatarFallback>
                        </Avatar>
                      ) : (
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-rf-line-soft bg-rf-chunk-hover text-[11px] font-extrabold text-rf-ink-mute">
                          —
                        </span>
                      )}
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-bold">{title}</span>
                        <span className="text-[12.5px] text-rf-ink-mute">{sub}</span>
                      </div>
                    </div>
                    <div className="ml-auto flex items-center gap-3">
                      <span className={`whitespace-nowrap rounded-full px-2.5 py-[3px] text-[11.5px] font-bold ${pill.cls}`}>
                        {pill.label}
                      </span>
                      <ChevronRight className="h-4 w-4 text-rf-ink-mute" strokeWidth={2.2} />
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-[18px] border-2 border-dashed border-rf-chunk py-12 text-center">
      <p className="text-sm font-bold text-rf-ink">{title}</p>
      <p className="mt-1 text-[13px] text-rf-ink-mute">{body}</p>
    </div>
  );
}

const HEAT_CLASSES = ["bg-rf-line-soft", "bg-rf-h1", "bg-rf-h2", "bg-rf-h3", "bg-rf-h4"] as const;

function heatLevel(n: number): number {
  if (n <= 0) return 0;
  if (n === 1) return 2;
  if (n === 2) return 3;
  return 4;
}

/** Stats strip + last-8-weeks heatmap, from the same stats the profile uses. */
function HistoryStats() {
  const { stats, loading } = useSessionStats();

  if (loading || !stats) {
    return (
      <section className="h-[150px] animate-pulse rounded-[18px] border-2 border-b-4 border-rf-chunk bg-rf-card" />
    );
  }

  const attendancePct = stats.booked > 0 ? Math.round(stats.attendanceRate * 100) : null;
  const avg = stats.completed > 0 ? Math.round(stats.totalMinutes / stats.completed) : 0;
  const tiles = [
    { label: "Completed", value: String(stats.completed), hint: `of ${stats.attended} attended`, dot: "bg-rf-h4" },
    {
      label: "Focused",
      value: formatMinutes(stats.totalMinutes),
      hint: avg ? `${avg} min avg` : "No completed sessions yet",
      dot: "bg-rf-h3",
    },
    {
      label: "Attendance",
      value: attendancePct === null ? "—" : `${attendancePct}%`,
      hint: `${stats.attended} of ${stats.booked} booked`,
      dot: "bg-rf-online",
    },
    { label: "Missed", value: String(stats.missed), hint: "booked, didn’t join", dot: "bg-rf-danger" },
  ];

  const weeks: TrendDay[][] = [];
  for (let i = 0; i < stats.trend.length; i += 7) weeks.push(stats.trend.slice(i, i + 7));

  return (
    <section className="flex flex-wrap items-stretch gap-x-8 gap-y-6 rounded-[18px] border-2 border-b-4 border-rf-chunk bg-rf-card px-[22px] py-5">
      <div className="grid flex-[1_1_420px] grid-cols-[repeat(auto-fit,minmax(110px,1fr))] gap-[18px]">
        {tiles.map((t) => (
          <div key={t.label} className="flex flex-col gap-1">
            <span className="flex items-center gap-1.5 text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-rf-ink-mute">
              <span className={`h-[7px] w-[7px] rounded-full ${t.dot}`} />
              {t.label}
            </span>
            <span className="font-rf-mono text-[28px] font-medium leading-[1.1] tracking-[-0.03em] text-rf-ink">
              {t.value}
            </span>
            <span className="text-xs text-rf-ink-mute">{t.hint}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-none flex-col gap-2 border-rf-divider sm:border-l-2 sm:pl-6">
        <span className="text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-rf-ink-mute">
          Last 8 weeks
        </span>
        <div className="flex gap-[3px]">
          {weeks.map((week, wi) => (
            <div key={wi} className="grid grid-rows-[repeat(7,11px)] gap-[3px]">
              {week.map((d) => (
                <div
                  key={d.date}
                  title={`${d.date} · ${d.sessions} session${d.sessions === 1 ? "" : "s"}`}
                  className={`h-[11px] w-[11px] rounded-[2px] ${HEAT_CLASSES[heatLevel(d.sessions)]}`}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-[3px] text-[11px] text-rf-ink-mute">
          <span className="mr-0.5">Less</span>
          {HEAT_CLASSES.map((c) => (
            <span key={c} className={`h-[11px] w-[11px] rounded-[2px] ${c}`} />
          ))}
          <span className="ml-0.5">More</span>
        </div>
      </div>
    </section>
  );
}
