"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Clock, Crown, Flame, Hourglass, Loader2 } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import {
  useCommunityLeaderboard,
  type LeaderboardMember,
} from "@/hooks/useCommunityLeaderboard";
import { FounderTag } from "@/components/founder-tag";
import { isFounder } from "@/constants/founder";

export type Metric = "sessions" | "hours" | "streaks";
type SessionRange = "7d" | "30d" | "all";
type StreakRange = "current" | "best";
type RankedMember = LeaderboardMember & { value: number; display: string; rank: number };

const RANKED_LIMIT = 10;

/** Where clicking a member goes: your own profile tab, or their profile in place. */
function profileHref(m: { isMe: boolean; username: string | null }): string | null {
  if (m.isMe) return "/dashboard?tab=profile";
  return m.username ? `/dashboard?tab=user&u=${encodeURIComponent(m.username)}` : null;
}

/** Wraps children in a link to the member's profile when they have one. */
function ProfileLink({
  href,
  label,
  className,
  children,
}: {
  href: string | null;
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  if (!href) return <div className={className}>{children}</div>;
  return (
    <Link
      href={href}
      scroll={false}
      aria-label={`View ${label}'s profile`}
      className={cn("text-inherit no-underline hover:no-underline", className)}
    >
      {children}
    </Link>
  );
}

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
  if (metric === "hours") {
    if (sessionRange === "30d") return m.m30;
    if (sessionRange === "all") return m.mAll;
    return m.m7;
  }
  if (sessionRange === "30d") return m.s30;
  if (sessionRange === "all") return m.sAll;
  return m.s7;
}

function prevValueFor(m: LeaderboardMember, metric: Metric, sessionRange: SessionRange): number {
  if (metric === "hours") return sessionRange === "30d" ? m.pm30 : m.pm7;
  return sessionRange === "30d" ? m.p30 : m.p7;
}

/** Minutes as hours: "12.5" for the big numbers, under an hour as "0.4". */
function hoursOf(minutes: number): string {
  const h = minutes / 60;
  return h >= 100 ? String(Math.round(h)) : (Math.round(h * 10) / 10).toFixed(1).replace(/\.0$/, "");
}

function displayFor(value: number, metric: Metric): string {
  return metric === "hours" ? hoursOf(value) : String(value);
}

export default function Leaderboard({
  embedded = false,
  onMetricChange,
}: {
  /** Rendered inside Community: skip the page header (Community owns it). */
  embedded?: boolean;
  onMetricChange?: (metric: Metric) => void;
} = {}) {
  const { members, loading, error } = useCommunityLeaderboard();
  const [metric, setMetricState] = useState<Metric>("sessions");
  const setMetric = (m: Metric) => {
    setMetricState(m);
    onMetricChange?.(m);
  };
  const [sessionRange, setSessionRange] = useState<SessionRange>("7d");
  const [streakRange, setStreakRange] = useState<StreakRange>("current");

  const sorted = useMemo<RankedMember[]>(() => {
    if (!members) return [];
    return members
      .map((m) => {
        const value = valueFor(m, metric, sessionRange, streakRange);
        return { ...m, value, display: displayFor(value, metric) };
      })
      .filter((m) => m.value > 0)
      .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
      .map((m, i) => ({ ...m, rank: i + 1 }));
  }, [members, metric, sessionRange, streakRange]);

  // Only ranks 1–10 are shown: the podium is the top 3, the table below is ranks 4–10.
  const top10 = sorted.slice(0, RANKED_LIMIT);
  const listSrc = top10.slice(3);

  // Your own row always appears somewhere — pinned to the bottom of the
  // table only if you don't already place within the top 10 (podium included).
  const mine = sorted.find((m) => m.isMe) ?? null;
  const mineAlreadyShown = !mine || mine.rank <= 3 || listSrc.some((m) => m.id === mine.id);
  const displayRows = mine && !mineAlreadyShown ? [...listSrc, mine] : listSrc;

  const unit = metric === "sessions" ? "sessions" : metric === "hours" ? "hours" : "day streak";
  const colLabel = metric === "sessions" ? "Sessions" : metric === "hours" ? "Hours" : "Day streak";
  const subtitle =
    metric === "sessions"
      ? "See who's showing up most"
      : metric === "hours"
        ? "Total time spent focusing in sessions"
        : "Who's kept their focus streak alive";

  return (
    <div className="flex flex-col gap-5">
      {embedded ? null : (
        <header className="flex flex-wrap items-end justify-between gap-4 rounded-[14px] border border-rf-line bg-rf-card p-6">
          <div>
            <h1 className="text-[clamp(24px,4vw,32px)] font-medium leading-[1.05] tracking-[-0.04em] text-rf-ink">
              Leaderboard
            </h1>
            <p className="mt-2.5 text-sm text-rf-ink-soft">{subtitle}</p>
          </div>
        </header>
      )}

      <section className="overflow-clip rounded-[20px] border-2 border-b-[5px] border-rf-line bg-rf-card">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
          <div className="flex gap-2">
            <MetricTab
              active={metric === "sessions"}
              onClick={() => setMetric("sessions")}
              icon={<Clock className="h-3.5 w-3.5" strokeWidth={2.2} />}
              label="Sessions"
            />
            <MetricTab
              active={metric === "hours"}
              onClick={() => setMetric("hours")}
              icon={<Hourglass className="h-3.5 w-3.5" strokeWidth={2.2} />}
              label="Hours"
            />
            <MetricTab
              active={metric === "streaks"}
              onClick={() => setMetric("streaks")}
              icon={<Flame className="h-3.5 w-3.5" fill="currentColor" strokeWidth={0} />}
              label="Streaks"
            />
          </div>

          <div className="flex w-full items-center gap-2.5 sm:w-auto">
            <div className="flex flex-1 rounded-lg bg-rf-line-soft p-1 sm:flex-none">
              {metric !== "streaks"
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
            <Podium p1={sorted[0]} p2={sorted[1]} p3={sorted[2]} unit={unit} />

            <div className="border-t-2 border-rf-line-soft">
              <div className="flex justify-between px-4 py-3 text-[11.5px] sm:px-5 font-extrabold uppercase tracking-[0.06em] text-rf-ink-mute">
                <span>Member</span>
                <span>{colLabel}</span>
              </div>

              {displayRows.map((row, i) => (
                <Row
                  key={row.id}
                  member={row}
                  metric={metric}
                  sessionRange={sessionRange}
                  detached={row.isMe && i === displayRows.length - 1 && !mineAlreadyShown}
                />
              ))}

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
        "flex-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors sm:flex-none sm:px-3",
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
  value: string;
  href: string | null;
  founder?: boolean;
};

function toPodiumCard(m?: RankedMember): PodiumCard {
  if (!m) return { id: "—", name: "—", avatarUrl: null, initials: "", tint: "#ebe7dd", value: "0", href: null };
  return {
    id: m.id,
    name: m.name,
    avatarUrl: m.avatarUrl,
    initials: initialsFor(m.name),
    tint: tintForId(m.id),
    value: m.display,
    href: profileHref(m),
    founder: isFounder(m),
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
    <div className="mx-auto grid max-w-[640px] grid-cols-3 items-end gap-2 px-3 pb-8 pt-5 sm:px-5">
      <PodiumSpot
        card={b}
        unit={unit}
        rank={2}
        size="clamp(60px, 17vw, 80px)"
        nameSize="text-[13.5px] sm:text-[15px]"
        valueSize="text-[clamp(24px,7vw,34px)]"
        ringClassName="border-[#A9B4C2]"
        badgeClassName="border-[#A9B4C2] bg-rf-card text-[#5E6673]"
      />
      <ProfileLink
        href={a.href}
        label={a.name}
        className="group flex flex-col items-center rounded-2xl pb-3.5 text-center"
      >
        <Crown className="mb-1.5 h-[26px] w-[26px] fill-[#E5B93C] text-[#E5B93C]" strokeWidth={1.5} />
        <PodiumAvatar
          card={a}
          size="clamp(80px, 23vw, 108px)"
          ringClassName="border-[#E5B93C] shadow-[0_0_0_6px_#FFF9E6] dark:shadow-[0_0_0_6px_#2B2410]"
          badgeClassName="border-[#E5B93C] bg-[#FFF9E6] text-[#8A5A00] dark:bg-[#2B2410] dark:text-[#E8C765]"
          rank={1}
        />
        <p className="mt-6 max-w-full truncate text-[14.5px] font-semibold text-rf-ink group-hover:underline sm:text-[16px]">
          {a.name}
          {a.founder ? <FounderTag size="xs" className="ml-1 align-middle" /> : null}
        </p>
        <p className="mt-1 text-[clamp(32px,10vw,46px)] font-bold leading-none tracking-[-0.03em] text-rf-ink [font-variant-numeric:tabular-nums]">
          {a.value}
        </p>
        <p className="mt-1 text-[12.5px] text-rf-ink-mute">{unit}</p>
      </ProfileLink>
      <PodiumSpot
        card={c}
        unit={unit}
        rank={3}
        size="clamp(60px, 17vw, 80px)"
        nameSize="text-[13.5px] sm:text-[15px]"
        valueSize="text-[clamp(24px,7vw,34px)]"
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
  /** Any CSS length, so the podium can shrink on phones. */
  size: number | string;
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
          className="bg-transparent text-[clamp(17px,5vw,22px)] font-semibold text-rf-ink"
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
  size: number | string;
  nameSize: string;
  valueSize: string;
  ringClassName: string;
  badgeClassName: string;
}) {
  return (
    <ProfileLink
      href={card.href}
      label={card.name}
      className="group flex min-w-0 flex-col items-center rounded-2xl text-center"
    >
      <PodiumAvatar card={card} size={size} ringClassName={ringClassName} badgeClassName={badgeClassName} rank={rank} />
      <p className={cn("mt-5 max-w-full truncate font-semibold text-rf-ink group-hover:underline", nameSize)}>
        {card.name}
        {card.founder ? <FounderTag size="xs" className="ml-1 align-middle" /> : null}
      </p>
      <p className={cn("mt-1 font-bold leading-none tracking-[-0.03em] text-rf-ink [font-variant-numeric:tabular-nums]", valueSize)}>
        {card.value}
      </p>
      <p className="mt-1 text-[12.5px] text-rf-ink-mute">{unit}</p>
    </ProfileLink>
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
  const showSub = metric !== "streaks";
  const prev = prevValueFor(member, metric, sessionRange);
  const delta = member.value - prev;
  const deltaAmount = metric === "hours" ? `${hoursOf(Math.abs(delta))}h` : `${Math.abs(delta)} sessions`;
  const deltaText =
    sessionRange === "all"
      ? `${member.bestStreak}d best streak`
      : delta > 0
        ? `+${deltaAmount}`
        : delta < 0
          ? `−${deltaAmount}`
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
    <ProfileLink
      href={profileHref(member)}
      label={member.name}
      className={cn(
        "grid grid-cols-[22px_36px_minmax(0,1fr)_auto] items-center gap-2.5 border-t border-rf-line-soft px-4 py-3 text-rf-ink hover:bg-rf-line-soft/60 sm:grid-cols-[28px_40px_minmax(0,1fr)_auto] sm:gap-3 sm:px-5",
        member.isMe && "bg-rf-primary/5",
        detached && "border-t-2 border-rf-line",
      )}
    >
      <span className="text-[13px] font-semibold text-rf-ink-mute [font-variant-numeric:tabular-nums]">{member.rank}</span>
      <MemberAvatar member={member} size={36} />
      <div className="min-w-0">
        <p className="truncate text-[14.5px] font-medium text-rf-ink">
          {member.name}
          {member.isMe ? " (you)" : ""}
          {isFounder(member) ? <FounderTag size="xs" className="ml-1 align-middle" /> : null}
        </p>
        {showSub ? (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-[12.5px]">
            <span className="inline-flex items-center gap-[3px] font-semibold text-rf-streak-ink">
              <Flame className="h-3 w-3 fill-rf-streak text-rf-streak" strokeWidth={0} />
              {member.currentStreak}d
            </span>
            <span className={cn("font-semibold", deltaClassName)}>{deltaText}</span>
          </p>
        ) : null}
      </div>
      <span className="text-[16px] font-bold [font-variant-numeric:tabular-nums]">
        {member.display}
        {metric === "hours" ? <span className="ml-0.5 text-[12px] font-semibold text-rf-ink-mute">h</span> : null}
      </span>
    </ProfileLink>
  );
}
