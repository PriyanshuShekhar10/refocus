"use client";

import { useEffect, useMemo, useState } from "react";
import type { PastSession } from "./PastSessionsList";
import { UpcomingSessions } from "./UpcomingSessions";
import { RecentPartners } from "./RecentPartners";
import {
  HISTORY_FILTERS,
  HistoryFilters,
  SessionHistoryTab,
  attendanceFor,
  type HistoryFilter,
} from "./SessionHistoryTab";

type TabKey = "upcoming" | "history";

interface SessionsTabsProps {
  upcoming: PastSession[];
  past: PastSession[];
  currentUserId: string;
  /** Show the "Recent partners" list under upcoming sessions. */
  showPartners?: boolean;
}

export function SessionsTabs({ upcoming, past, currentUserId, showPartners = true }: SessionsTabsProps) {
  const [tab, setTab] = useState<TabKey>("upcoming");
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(id);
  }, [toast]);

  const mine = useMemo(
    () => past.filter((s) => s.participants.some((p) => p.userId === currentUserId)),
    [past, currentUserId],
  );

  const counts = useMemo(() => {
    const c = Object.fromEntries(HISTORY_FILTERS.map((f) => [f.key, 0])) as Record<HistoryFilter, number>;
    c.all = mine.length;
    for (const s of mine) c[attendanceFor(s, currentUserId)] += 1;
    return c;
  }, [mine, currentUserId]);

  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex gap-0.5 rounded-xl border border-rf-line bg-rf-line-soft p-[3px]">
          <TabButton active={tab === "upcoming"} onClick={() => setTab("upcoming")} label="Upcoming" count={upcoming.length} />
          <TabButton active={tab === "history"} onClick={() => setTab("history")} label="History" count={mine.length} />
        </div>
        {tab === "history" ? <HistoryFilters value={filter} counts={counts} onChange={setFilter} /> : null}
      </div>

      {tab === "upcoming" ? (
        <div className="flex flex-col gap-6">
          <UpcomingSessions sessions={upcoming} currentUserId={currentUserId} onNotify={setToast} />
          {showPartners ? <RecentPartners past={mine} onNotify={setToast} /> : null}
        </div>
      ) : (
        <SessionHistoryTab sessions={mine} currentUserId={currentUserId} filter={filter} />
      )}

      {toast ? (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-[14px] bg-rf-ink px-4 py-2.5 text-[13px] text-rf-card shadow-[0_10px_30px_rgba(0,0,0,.2)]"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-[9px] px-4 text-[13px] font-bold transition-colors ${
        active ? "bg-rf-card text-rf-ink shadow-[0_2px_0_var(--rf-chunk)]" : "text-rf-ink-soft hover:text-rf-ink"
      }`}
    >
      {label}
      <span className="font-rf-mono text-[11px] text-rf-ink-mute">{count}</span>
    </button>
  );
}
