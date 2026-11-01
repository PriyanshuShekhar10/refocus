"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Clock, Crown, Flame, Loader2, Search, X } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import {
  useCommunityLeaderboard,
  type LeaderboardMember,
} from "@/hooks/useCommunityLeaderboard";

type Metric = "sessions" | "streaks";
type SessionRange = "7d" | "30d" | "all";
type StreakRange = "current" | "best";
type RankedMember = LeaderboardMember & { value: number; rank: number };

const RANKED_LIMIT = 10;

/** Same palette the design used for initials-avatar backgrounds, picked deterministically per member so colors stay stable across reloads. */
const TINTS = ["#DCE6DE", "#C8DFDB", "#ECE3CB", "#E0D9EC", "#EAD7CB", "#d6e5ee"];

function tintForId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return TINTS[hash % TINTS.length];
}

function initialsFor(name: string): string {
  return name
    .replace(/\(.*?\)/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

function valueFor(
  m: LeaderboardMember,
  metric: Metric,
  sessionRange: SessionRange,
  streakRange: StreakRange,
): number {
  if (metric === "streaks") return streakRange === "best" ? m.bestStreak : m.currentStreak;
  if (sessionRange === "30d") return m.s30;
  if (sessionRange === "all") return m.sAll;
  return m.s7;
}

function prevValueFor(m: LeaderboardMember, sessionRange: SessionRange): number {
  return sessionRange === "30d" ? m.p30 : m.p7;
}

export default function Leaderboard() {
  const { members, loading, error } = useCommunityLeaderboard();
  const [metric, setMetric] = useState<Metric>("sessions");
  const [sessionRange, setSessionRange] = useState<SessionRange>("7d");
  const [streakRange, setStreakRange] = useState<StreakRange>("current");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  const sorted = useMemo<RankedMember[]>(() => {
    if (!members) return [];
    return members
      .map((m) => ({ ...m, value: valueFor(m, metric, sessionRange, streakRange) }))
      .filter((m) => m.value > 0)
      .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
      .map((m, i) => ({ ...m, rank: i + 1 }));
  }, [members, metric, sessionRange, streakRange]);

  const q = query.trim().toLowerCase();
  const showPodium = !q;
  // Default view only ever ranks 1–10 total — the podium is the top 3 of
  // those 10, and the table below is the rest (ranks 4–10). Search instead
  // shows every match, unranked-cap.
  const top10 = sorted.slice(0, RANKED_LIMIT);
  const listSrc = q
    ? sorted.filter((m) => m.name.toLowerCase().includes(q))
    : top10.slice(showPodium ? 3 : 0);
  const noMatches = !!q && listSrc.length === 0;

  // Your own row always appears somewhere — pinned to the bottom of the
  // table only if you don't already place within the top 10 (podium included).
  const mine = sorted.find((m) => m.isMe) ?? null;
  const mineAlreadyShown =
    !mine || (showPodium && mine.rank <= 3) || listSrc.some((m) => m.id === mine.id);
  const displayRows = !q && mine && !mineAlreadyShown ? [...listSrc, mine] : listSrc;

  const unit = metric === "sessions" ? "sessions" : "day streak";
  const colLabel = metric === "sessions" ? "Sessions" : "Day streak";
  const subtitle =
    metric === "sessions" ? "See who's showing up most" : "Who's kept their focus streak alive";

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4 rounded-[14px] border border-rf-line bg-rf-card p-6">
        <div>
          <h1 className="text-[clamp(24px,4vw,32px)] font-medium leading-[1.05] tracking-[-0.04em] text-rf-ink">
            Leaderboard
          </h1>
          <p className="mt-2.5 text-sm text-rf-ink-soft">{subtitle}</p>
        </div>
      </header>

      <section className="overflow-clip rounded-[20px] border-2 border-b-[5px] border-rf-line bg-rf-card">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 px-5">
          <div className="flex gap-2">
            <MetricTab
              active={metric === "sessions"}
              onClick={() => setMetric("sessions")}
              icon={<Clock className="h-3.5 w-3.5" strokeWidth={2.2} />}
              label="Sessions"
            />
            <MetricTab
              active={metric === "streaks"}
              onClick={() => setMetric("streaks")}
              icon={<Flame className="h-3.5 w-3.5" fill="currentColor" strokeWidth={0} />}
              label="Streaks"
            />
          </div>

          <div className="flex items-center gap-2.5">
            {searchOpen ? (
              <label className="flex h-[34px] w-[210px] items-center gap-2 rounded-full border border-rf-line bg-rf-card px-3 text-rf-ink-mute">
                <Search className="h-[15px] w-[15px] shrink-0" strokeWidth={2} />
                <input
                  ref={searchInputRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find a member"
                  className="min-w-0 flex-1 border-0 bg-transparent text-[13px] text-rf-ink outline-none placeholder:text-rf-ink-mute"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setQuery("");
                  }}
                  aria-label="Close search"
                  className="grid h-5 w-5 place-items-center rounded-full text-rf-ink-mute hover:bg-rf-line-soft hover:text-rf-ink"
                >
                  <X className="h-3 w-3" strokeWidth={2.4} />
                </button>
              </label>
            ) : (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Search members"
                className="grid h-[34px] w-[34px] place-items-center rounded-full text-rf-ink-soft hover:bg-rf-line-soft hover:text-rf-ink"
              >
                <Search className="h-[17px] w-[17px]" strokeWidth={2} />
              </button>
            )}

            <div className="flex rounded-lg bg-rf-line-soft p-1">
              {metric === "sessions"
                ? (["7d", "30d", "all"] as const).map((k) => (
                    <RangePill
                      key={k}
                      active={sessionRange === k}
                      onClick={() => setSessionRange(k)}
                      label={k === "7d" ? "7 days" : k === "30d" ? "30 days" : "All time"}
                    />
                  ))
                : (["current", "best"] as const).map((k) => (
                    <RangePill
                      key={k}
                      active={streakRange === k}
                      onClick={() => setStreakRange(k)}
                      label={k === "current" ? "Current" : "Best ever"}
                    />
                  ))}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 border-t-2 border-rf-line-soft py-16 text-sm text-rf-ink-mute">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading leaderboard…
          </div>
        ) : error ? (
          <p className="border-t-2 border-rf-line-soft px-5 py-16 text-center text-sm text-rf-ink-mute">
            Couldn&rsquo;t load the leaderboard. Try again shortly.
          </p>
        ) : (
          <>
            {showPodium ? (
              <Podium p1={sorted[0]} p2={sorted[1]} p3={sorted[2]} unit={unit} />
            ) : null}

            <div className="border-t-2 border-rf-line-soft">
              <div className="flex justify-between px-5 py-3 text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-rf-ink-mute">
                <span>Member</span>
                <span>{colLabel}</span>
              </div>

              {displayRows.map((row, i) => (
                <Row
                  key={row.id}
                  member={row}
                  metric={metric}
                  sessionRange={sessionRange}
                  detached={!q && row.isMe && i === displayRows.length - 1 && !mineAlreadyShown}
                />
              ))}

              {noMatches ? (
                <p className="border-t border-rf-line-soft px-5 py-7 text-center text-[13.5px] text-rf-ink-mute">
                  No members match “{query}”.
                </p>
              ) : null}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function MetricTab({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex h-[34px] items-center gap-1.5 rounded-full border-2 px-3.5 text-[13.5px] font-bold transition-colors",
        active
          ? "border-rf-primary bg-rf-primary/10 text-rf-primary-shadow"
          : "border-rf-line bg-rf-card text-rf-ink-soft",
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function RangePill({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors",
        active ? "bg-rf-card text-rf-ink shadow-sm" : "text-rf-ink-mute hover:text-rf-ink",
      )}
    >
      {label}
    </button>
  );
}

type PodiumCard = {
  id: string;
  name: string;
  avatarUrl: string | null;
  initials: string;
  tint: string;
  value: number;
};

function toPodiumCard(m?: RankedMember): PodiumCard {
  if (!m) return { id: "—", name: "—", avatarUrl: null, initials: "", tint: "#ebe7dd", value: 0 };
  return {
    id: m.id,
    name: m.name,
    avatarUrl: m.avatarUrl,
    initials: initialsFor(m.name),
    tint: tintForId(m.id),
    value: m.value,
  };
}

function Podium({
  p1,
  p2,
  p3,
  unit,
}: {
  p1?: RankedMember;
  p2?: RankedMember;
  p3?: RankedMember;
  unit: string;
}) {
  const a = toPodiumCard(p1);
  const b = toPodiumCard(p2);
  const c = toPodiumCard(p3);
  return (
    <div className="mx-auto grid max-w-[640px] grid-cols-3 items-end gap-2 px-5 pb-8 pt-5">
      <PodiumSpot
        card={b}
        unit={unit}
        rank={2}
        size={80}
        nameSize="text-[15px]"
        valueSize="text-[34px]"
        ringClassName="border-[#A9B4C2]"
        badgeClassName="border-[#A9B4C2] bg-rf-card text-[#5E6673]"
      />
      <div className="flex flex-col items-center pb-3.5 text-center">
        <Crown className="mb-1.5 h-[26px] w-[26px] fill-[#E5B93C] text-[#E5B93C]" strokeWidth={1.5} />
        <PodiumAvatar
          card={a}
          size={108}
          ringClassName="border-[#E5B93C] shadow-[0_0_0_6px_#FFF9E6] dark:shadow-[0_0_0_6px_#2B2410]"
          badgeClassName="border-[#E5B93C] bg-[#FFF9E6] text-[#8A5A00] dark:bg-[#2B2410] dark:text-[#E8C765]"
          rank={1}
        />
        <p className="mt-6 max-w-full truncate text-[16px] font-semibold text-rf-ink">{a.name}</p>
        <p className="mt-1 text-[46px] font-bold leading-none tracking-[-0.03em] text-rf-ink [font-variant-numeric:tabular-nums]">
          {a.value}
        </p>
        <p className="mt-1 text-[12.5px] text-rf-ink-mute">{unit}</p>
      </div>
      <PodiumSpot
        card={c}
        unit={unit}
        rank={3}
        size={80}
        nameSize="text-[15px]"
        valueSize="text-[34px]"
        ringClassName="border-rf-streak"
        badgeClassName="border-rf-streak bg-rf-streak-bg text-rf-streak-ink"
      />
    </div>
  );
}

function PodiumAvatar({
  card,
  size,
  ringClassName,
  badgeClassName,
  rank,
}: {
  card: PodiumCard;
  size: number;
  ringClassName: string;
  badgeClassName: string;
  rank: number;
}) {
  return (
    <div
      className={cn("relative rounded-full border-4 bg-rf-card", ringClassName)}
      style={{ height: size, width: size }}
    >
      <Avatar className="h-full w-full" style={{ background: card.avatarUrl ? undefined : card.tint }}>
        {card.avatarUrl ? <AvatarImage src={card.avatarUrl} alt={card.name} /> : null}
        <AvatarFallback
          className="bg-transparent text-[22px] font-semibold text-rf-ink"
          style={{ background: card.tint }}
        >
          {card.initials}
        </AvatarFallback>
      </Avatar>
      <span
        className={cn(
          "absolute -bottom-3.5 left-1/2 grid h-7 w-7 -translate-x-1/2 place-items-center rounded-full border-2 text-[13px] font-bold",
          badgeClassName,
        )}
      >
        {rank}
      </span>
    </div>
  );
}

function PodiumSpot({
  card,
  unit,
  rank,
  size,
  nameSize,
  valueSize,
  ringClassName,
  badgeClassName,
}: {
  card: PodiumCard;
  unit: string;
  rank: number;
  size: number;
  nameSize: string;
  valueSize: string;
  ringClassName: string;
  badgeClassName: string;
}) {
  return (
    <div className="flex min-w-0 flex-col items-center text-center">
      <PodiumAvatar card={card} size={size} ringClassName={ringClassName} badgeClassName={badgeClassName} rank={rank} />
      <p className={cn("mt-5 max-w-full truncate font-semibold text-rf-ink", nameSize)}>{card.name}</p>
      <p className={cn("mt-1 font-bold leading-none tracking-[-0.03em] text-rf-ink [font-variant-numeric:tabular-nums]", valueSize)}>
        {card.value}
      </p>
      <p className="mt-1 text-[12.5px] text-rf-ink-mute">{unit}</p>
    </div>
  );
}

function MemberAvatar({ member, size = 40 }: { member: { name: string; avatarUrl: string | null; id: string }; size?: number }) {
  const initials = initialsFor(member.name);
  const tint = tintForId(member.id);
  return (
    <Avatar className="shrink-0 overflow-hidden rounded-full" style={{ height: size, width: size }}>
      {member.avatarUrl ? <AvatarImage src={member.avatarUrl} alt={member.name} /> : null}
      <AvatarFallback className="bg-transparent text-[13px] font-medium text-rf-ink" style={{ background: tint }}>
        {initials}
      </AvatarFallback>
    </Avatar>
  );
}

function Row({
  member,
  metric,
  sessionRange,
  detached = false,
}: {
  member: RankedMember;
  metric: Metric;
  sessionRange: SessionRange;
  /** This row's rank isn't contiguous with the one above it (your own row, pinned below the top 10). */
  detached?: boolean;
}) {
  const showSub = metric === "sessions";
  const prev = prevValueFor(member, sessionRange);
  const delta = member.value - prev;
  const deltaText =
    sessionRange === "all"
      ? `${member.bestStreak}d best streak`
      : delta > 0
        ? `+${delta} sessions`
        : delta < 0
          ? `−${Math.abs(delta)} sessions`
          : "no change";
  const deltaClassName =
    sessionRange === "all"
      ? "text-rf-ink-mute"
      : delta > 0
        ? "text-emerald-600 dark:text-emerald-400"
        : delta < 0
          ? "text-red-500 dark:text-red-400"
          : "text-rf-ink-mute";

  return (
    <div
      className={cn(
        "grid grid-cols-[28px_40px_minmax(0,1fr)_auto] items-center gap-3 border-t border-rf-line-soft px-5 py-3 hover:bg-rf-line-soft/60",
        member.isMe && "bg-rf-primary/5",
        detached && "border-t-2 border-rf-line",
      )}
    >
      <span className="text-[13px] font-semibold text-rf-ink-mute [font-variant-numeric:tabular-nums]">{member.rank}</span>
      <MemberAvatar member={member} />
      <div className="min-w-0">
        <p className="truncate text-[14.5px] font-medium text-rf-ink">
          {member.name}
          {member.isMe ? " (you)" : ""}
        </p>
        {showSub ? (
          <p className="mt-0.5 flex items-center gap-2.5 text-[12.5px]">
            <span className="inline-flex items-center gap-[3px] font-semibold text-rf-streak-ink">
              <Flame className="h-3 w-3 fill-rf-streak text-rf-streak" strokeWidth={0} />
              {member.currentStreak}d
            </span>
            <span className={cn("font-semibold", deltaClassName)}>{deltaText}</span>
          </p>
        ) : null}
      </div>
      <span className="text-[16px] font-bold [font-variant-numeric:tabular-nums]">{member.value}</span>
    </div>
  );
}
