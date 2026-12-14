"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useCommunityLeaderboard, type LeaderboardMember } from "@/hooks/useCommunityLeaderboard";
import { communityHref } from "@/lib/dashboardTabs";
import { cn } from "@/lib/utils";
import { FounderTag } from "@/components/founder-tag";
import { isFounder } from "@/constants/founder";

type Ranked = LeaderboardMember & { rank: number };

/** Medal ring/badge colours for ranks 1–3 (same as the leaderboard podium). */
const MEDALS: Record<number, string> = {
  1: "border-[#E5B93C] bg-[#FFF9E6] text-[#8A5A00] dark:bg-[#2B2410] dark:text-[#E8C765]",
  2: "border-[#A9B4C2] bg-rf-card text-[#5E6673]",
  3: "border-rf-streak bg-rf-streak-bg text-rf-streak-ink",
};

const TINTS = [
  "bg-rf-tint-sage",
  "bg-rf-tint-blush",
  "bg-rf-tint-butter",
  "bg-rf-tint-lavender",
  "bg-rf-tint-clay",
  "bg-rf-tint-sky",
];

function tintFor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

/** Your 7-day rank plus the top of the board; ranked by sessions in the last 7 days. */
export function useWeeklyRank() {
  const { members, loading } = useCommunityLeaderboard();
  return useMemo(() => {
    const ranked: Ranked[] = (members ?? [])
      .filter((m) => m.s7 > 0)
      .sort((a, b) => b.s7 - a.s7 || a.name.localeCompare(b.name))
      .map((m, i) => ({ ...m, rank: i + 1 }));
    const me = ranked.find((m) => m.isMe) ?? null;
    const meRaw = (members ?? []).find((m) => m.isMe) ?? null;
    const delta = meRaw ? meRaw.s7 - meRaw.p7 : 0;
    return { loading: loading || !members, ranked, me, meRaw, delta };
  }, [members, loading]);
}

export function LeaderboardMiniCard() {
  const { loading, ranked, me, meRaw, delta } = useWeeklyRank();
  if (loading || ranked.length === 0) return null;

  const top = ranked.slice(0, me && me.rank <= 3 ? 4 : 3);
  const rows = me && me.rank > top.length ? [...top, me] : top;

  return (
    <Link
      href={communityHref("leaderboard")}
      className="mt-3 flex flex-col gap-2.5 rounded-[20px] border-2 border-b-[5px] border-rf-chunk bg-rf-card p-3.5 text-left text-rf-ink no-underline transition-colors hover:border-rf-primary/50 hover:no-underline"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-extrabold text-rf-ink-mute">Leaderboard</span>
        <span className="text-[11.5px] text-rf-ink-mute">Last 7 days</span>
      </div>

      <div className="flex items-center gap-3">
        <span className="text-[26px] font-extrabold leading-none tracking-[-0.03em] tabular-nums">
          {me ? `#${me.rank}` : "—"}
        </span>
        <div className="flex flex-col leading-[1.3]">
          <span className="text-[12.5px] font-bold">
            {me ? `${me.s7} session${me.s7 === 1 ? "" : "s"} · of ${ranked.length}` : "Not ranked yet"}
          </span>
          <span
            className={cn(
              "text-xs font-semibold",
              !meRaw || delta === 0
                ? "text-rf-ink-mute"
                : delta > 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-red-500 dark:text-red-400",
            )}
          >
            {!me
              ? "Finish a session to get on the board"
              : delta > 0
                ? `+${delta} vs previous week`
                : delta < 0
                  ? `−${Math.abs(delta)} vs previous week`
                  : "Same as previous week"}
          </span>
        </div>
      </div>

      <div className="flex flex-col border-t border-rf-line-soft pt-1.5">
        {rows.map((m) => (
          <div
            key={m.id}
            className={cn(
              "-mx-1.5 grid grid-cols-[22px_26px_minmax(0,1fr)_auto] items-center gap-2 rounded-lg px-1.5 py-[5px]",
              m.isMe && "bg-rf-primary/[.07]",
            )}
          >
            <span
              className={cn(
                "grid h-5 w-5 place-items-center rounded-full border-2 text-[10.5px] font-extrabold",
                MEDALS[m.rank] ?? "border-transparent text-rf-ink-mute",
              )}
            >
              {m.rank}
            </span>
            <Avatar className="h-[26px] w-[26px]">
              {m.avatarUrl ? <AvatarImage src={m.avatarUrl} alt={m.name} /> : null}
              <AvatarFallback className={cn(tintFor(m.id), "text-[10px] font-semibold text-rf-ink")}>
                {initialsOf(m.name)}
              </AvatarFallback>
            </Avatar>
            <span className={cn("truncate text-[13px]", m.isMe ? "font-bold" : "font-medium")}>
              {m.name}
              {m.isMe ? " (you)" : ""}
              {isFounder(m) ? <FounderTag size="xs" className="ml-1 align-middle" /> : null}
            </span>
            <span className="text-[13px] font-bold tabular-nums">{m.s7}</span>
          </div>
        ))}
      </div>

      <span className="text-xs font-medium text-rf-plum-ink">View leaderboard →</span>
    </Link>
  );
}
