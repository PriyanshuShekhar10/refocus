"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from "lucide-react";
import { useHasMounted } from "@/hooks/useHasMounted";
import {
  SessionTimelineChart,
  SessionTimelineDetails,
  TIMELINE_STATUS,
} from "@/components/session-timeline";
import type { SessionTimeline } from "@/lib/sessionTimeline";
import {
  formatClock,
  formatMinutes,
  pastDayLabel,
} from "../sessions/sessionDisplay";
import { Legend } from "../sessions/[id]/SessionRecap";

type Page = {
  sessions: SessionTimeline[];
  total: number;
  hasMore: boolean;
  totals: {
    sessions: number;
    attended: number;
    completed: number;
    minutes: number;
    withYou: number;
  };
};

const card = "rounded-[18px] border-2 border-b-4 border-rf-chunk bg-rf-card";
const eyebrow =
  "text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-rf-ink-mute";
const PAGE_SIZE = 10;

const fetchPage = async (url: string): Promise<Page> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return (await res.json()) as Page;
};

/**
 * Someone's past sessions, newest first. Each row shows a timeline of every
 * member in the call; opening a row shows the full timeline with join and
 * leave times.
 */
export default function ProfileSessionHistory({
  username,
  targetId,
  viewerId,
  firstName,
}: {
  username: string;
  targetId: string;
  viewerId: string;
  firstName: string;
}) {
  const mounted = useHasMounted();
  const [filter, setFilter] = useState<"all" | "me">("all");
  const [open, setOpen] = useState<string | null>(null);
  const [showSection, setShowSection] = useState(false);
  const isMe = viewerId === targetId;
  const base = `/api/profile/${encodeURIComponent(username)}/sessions`;
  const [page, setPage] = useState(0);
  const { data, isValidating } = useSWR<Page>(
    `${base}?offset=${page * PAGE_SIZE}${filter === "me" ? "&with=me" : ""}`,
    fetchPage,
    { revalidateOnFocus: false, keepPreviousData: true },
  );

  if (!data)
    return (
      <section className={`${card} h-[88px] animate-pulse`} aria-busy="true" />
    );
  if (data.totals.sessions === 0) return null;
  const sessions = data.sessions;
  const pageCount = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const t = data.totals;
  const goTo = (n: number) => {
    setPage(Math.min(pageCount - 1, Math.max(0, n)));
    setOpen(null);
  };

  const stats = [
    {
      label: "Sessions",
      value: String(t.sessions),
      hint: `${t.attended} attended`,
    },
    {
      label: "Completed",
      value: String(t.completed),
      hint: t.attended ? `of ${t.attended} attended` : "None yet",
    },
    {
      label: "Time in calls",
      value: formatMinutes(t.minutes),
      hint: t.attended ? `${Math.round(t.minutes / t.attended)} min avg` : "—",
    },
  ];

  return (
    <section className={`${card} flex flex-col gap-4 px-[22px] py-5`}>
      <button
        type="button"
        aria-expanded={showSection}
        aria-controls="profile-session-history"
        onClick={() => setShowSection((v) => !v)}
        className="-my-1 flex w-full items-center justify-between gap-3 py-1 text-left"
      >
        <div>
          <h2 className="text-[15px] font-extrabold tracking-[-0.01em] text-rf-ink">
            Session history
          </h2>
          <p className="mt-0.5 text-[13px] text-rf-ink-mute">
            {showSection
              ? `${isMe ? "Your" : `${firstName}’s`} past sessions and when each person was in the call.`
              : `${t.sessions} session${t.sessions === 1 ? "" : "s"} · ${formatMinutes(t.minutes)} in calls`}
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-bold text-rf-ink-soft">
          {showSection ? "Hide" : "Show"}
          <ChevronDown
            className={`h-4 w-4 transition-transform ${showSection ? "rotate-180" : ""}`}
            strokeWidth={2.4}
          />
        </span>
      </button>

      {showSection ? (
        <div id="profile-session-history" className="flex flex-col gap-4">
          <Legend />

          <div className="grid gap-4 rounded-xl bg-rf-bg px-4 py-3 [grid-template-columns:repeat(auto-fit,minmax(110px,1fr))]">
            {stats.map((s) => (
              <div key={s.label} className="flex flex-col gap-0.5">
                <span className={eyebrow}>{s.label}</span>
                <span className="font-rf-mono text-[20px] font-medium leading-[1.15] tracking-[-0.03em] text-rf-ink">
                  {s.value}
                </span>
                <span className="text-xs text-rf-ink-mute">{s.hint}</span>
              </div>
            ))}
          </div>

          {!isMe && t.withYou > 0 ? (
            <div className="flex gap-1.5">
              {(
                [
                  ["all", "All", t.sessions],
                  ["me", "With you", t.withYou],
                ] as const
              ).map(([key, label, n]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  onClick={() => {
                    setFilter(key);
                    setPage(0);
                    setOpen(null);
                  }}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border-[1.5px] px-3 text-[12.5px] font-semibold transition-colors ${
                    filter === key
                      ? "border-rf-ink bg-rf-ink text-rf-card"
                      : "border-rf-chunk bg-rf-card text-rf-ink-soft hover:bg-rf-chunk-hover"
                  }`}
                >
                  {label}
                  <span className="font-rf-mono text-[11px] opacity-70">
                    {n}
                  </span>
                </button>
              ))}
            </div>
          ) : null}

          <div className="-mx-[22px] flex flex-col">
            {sessions.map((s) => {
              const day = mounted ? pastDayLabel(s.start) : null;
              const subject = s.members.find((m) => m.userId === targetId);
              const others = s.members.filter((m) => m.userId !== targetId);
              const status = subject ? TIMELINE_STATUS[subject.status] : null;
              const title =
                s.name ||
                (others.length
                  ? `Focus with ${others.map((m) => (m.userId === viewerId ? "you" : m.name.split(" ")[0])).join(" & ")}`
                  : "Solo focus");
              const expanded = open === s.id;
              const viewerWasIn = s.members.some((m) => m.userId === viewerId);
              return (
                <div key={s.id} className="border-t-2 border-rf-line-soft">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setOpen(expanded ? null : s.id)}
                    className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-[22px] py-3 text-left text-rf-ink transition-colors hover:bg-rf-chunk-hover"
                  >
                    <div className="flex w-[118px] shrink-0 flex-col gap-px">
                      <span className="text-[13px] font-bold">
                        {day ? day.rel : " "}
                      </span>
                      <span className="font-rf-mono text-[11.5px] text-rf-ink-mute">
                        {mounted
                          ? `${formatClock(s.start)} · ${s.durationMin}m`
                          : " "}
                      </span>
                    </div>
                    <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-1.5">
                      <span className="truncate text-[13px] font-bold">
                        {title}
                      </span>
                      <SessionTimelineChart
                        timeline={s}
                        viewerId={viewerId}
                        compact
                      />
                    </div>
                    <div className="ml-auto flex items-center gap-2">
                      {status ? (
                        <span
                          className={`whitespace-nowrap rounded-full px-2.5 py-[3px] text-[11.5px] font-bold ${status.pill}`}
                        >
                          {status.label}
                        </span>
                      ) : null}
                      <ChevronDown
                        className={`h-4 w-4 text-rf-ink-mute transition-transform ${expanded ? "rotate-180" : ""}`}
                        strokeWidth={2.2}
                      />
                    </div>
                  </button>
                  {expanded ? (
                    <div className="flex flex-col gap-3 bg-rf-bg/60 px-[22px] pb-4 pt-3">
                      <SessionTimelineChart timeline={s} viewerId={viewerId} />
                      <div className="rounded-xl bg-rf-card px-4">
                        <SessionTimelineDetails
                          timeline={s}
                          viewerId={viewerId}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-rf-ink-mute">
                        <span>
                          {s.members.filter((m) => m.joinedAt).length >= 2
                            ? `In the call together for ${formatMinutes(s.togetherMin)}`
                            : "Nobody overlapped in the call"}
                        </span>
                        {viewerWasIn ? (
                          <Link
                            href={`/sessions/${s.id}`}
                            className="inline-flex items-center gap-1 font-bold text-rf-primary no-underline hover:underline"
                          >
                            Open session page{" "}
                            <ExternalLink
                              className="h-3.5 w-3.5"
                              strokeWidth={2.2}
                            />
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {pageCount > 1 ? (
            <Pagination
              page={page}
              pageCount={pageCount}
              total={data.total}
              busy={isValidating}
              onChange={goTo}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** Page numbers with the first, last and neighbours of the current page. */
function pageList(page: number, count: number): Array<number | "gap"> {
  const keep = new Set([0, count - 1, page - 1, page, page + 1]);
  const out: Array<number | "gap"> = [];
  for (let i = 0; i < count; i++) {
    if (keep.has(i)) out.push(i);
    else if (out[out.length - 1] !== "gap") out.push("gap");
  }
  return out;
}

function Pagination({
  page,
  pageCount,
  total,
  busy,
  onChange,
}: {
  page: number;
  pageCount: number;
  total: number;
  busy: boolean;
  onChange: (page: number) => void;
}) {
  const from = page * PAGE_SIZE + 1;
  const to = Math.min(total, (page + 1) * PAGE_SIZE);
  const nav =
    "grid h-8 min-w-8 place-items-center rounded-lg border-2 border-rf-chunk bg-rf-card px-2 text-[12.5px] font-bold text-rf-ink-soft transition-colors hover:bg-rf-chunk-hover disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <nav
      aria-label="Session history pages"
      className={`flex flex-wrap items-center justify-between gap-3 ${busy ? "opacity-70" : ""}`}
    >
      <span className="text-[12.5px] text-rf-ink-mute">
        {from}–{to} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className={nav}
          onClick={() => onChange(page - 1)}
          disabled={page === 0}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={2.4} />
        </button>
        {pageList(page, pageCount).map((n, i) =>
          n === "gap" ? (
            <span
              key={`gap-${i}`}
              className="px-1 text-[12.5px] text-rf-ink-mute"
            >
              …
            </span>
          ) : (
            <button
              key={n}
              type="button"
              onClick={() => onChange(n)}
              aria-current={n === page ? "page" : undefined}
              className={
                n === page
                  ? "grid h-8 min-w-8 place-items-center rounded-lg border-2 border-rf-ink bg-rf-ink px-2 text-[12.5px] font-bold text-rf-card"
                  : nav
              }
            >
              {n + 1}
            </button>
          ),
        )}
        <button
          type="button"
          className={nav}
          onClick={() => onChange(page + 1)}
          disabled={page >= pageCount - 1}
          aria-label="Next page"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={2.4} />
        </button>
      </div>
    </nav>
  );
}
