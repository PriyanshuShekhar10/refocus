import { formatLocalDate, formatLocalTime, getDisplayTimeZone } from "@/lib/localTime";
import { ymdInTimeZone } from "@/lib/zonedTime";
import type { PastParticipant } from "./PastSessionsList";

export function participantName(p: PastParticipant): string {
  if (p.firstname || p.lastname) {
    return [p.firstname, p.lastname].filter(Boolean).join(" ");
  }
  if (p.name) return p.name;
  if (p.username) return `@${p.username}`;
  if (p.email) return p.email.split("@")[0];
  return "Unknown";
}

export function initialsOf(name: string): string {
  return (
    name
      .replace(/^@/, "")
      .split(" ")
      .map((n) => n[0])
      .join("")
      .substring(0, 2)
      .toUpperCase() || "?"
  );
}

const TINTS = [
  "bg-rf-tint-blush",
  "bg-rf-tint-lavender",
  "bg-rf-tint-butter",
  "bg-rf-tint-sky",
  "bg-rf-tint-clay",
  "bg-rf-tint-sage",
] as const;

/** Stable avatar background for a user, so the same person keeps one colour. */
export function tintFor(userId: string): string {
  let h = 0;
  for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) | 0;
  return TINTS[Math.abs(h) % TINTS.length];
}

const SESSION_TYPE_LABELS: Record<string, string> = {
  focus: "Focus",
  "deep-work": "Deep work",
  learning: "Learning",
};

export function sessionTypeLabel(type: string): string {
  return SESSION_TYPE_LABELS[type] ?? type;
}

export function formatClock(iso: string): string {
  return formatLocalTime(iso, { hour: "numeric", minute: "2-digit", hour12: true });
}

export function formatMinutes(total: number): string {
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

/** Calendar day (YYYY-MM-DD) in the user's display time zone. */
export function dayKey(date: Date | string): string {
  return ymdInTimeZone(new Date(date), getDisplayTimeZone());
}

/** Whole calendar days from `a` to `b` (positive when `b` is later). */
function dayDiff(a: string, b: string): number {
  const toUtc = (k: string) => {
    const [y, m, d] = k.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

/** Heading for a day of upcoming sessions: "Today" / "Tomorrow" / weekday, plus a date. */
export function upcomingDayLabel(iso: string, now = new Date()): { rel: string; date: string } {
  const diff = dayDiff(dayKey(now), dayKey(iso));
  if (diff <= 0) {
    return { rel: "Today", date: formatLocalDate(iso, { weekday: "long", month: "short", day: "numeric" }) };
  }
  if (diff === 1) {
    return { rel: "Tomorrow", date: formatLocalDate(iso, { weekday: "long", month: "short", day: "numeric" }) };
  }
  return {
    rel: formatLocalDate(iso, { weekday: "long" }),
    date: formatLocalDate(iso, { month: "short", day: "numeric" }),
  };
}

/** Heading for a day of past sessions: "Today" / "Yesterday" / weekday, plus a date. */
export function pastDayLabel(iso: string, now = new Date()): { rel: string; date: string } {
  const diff = dayDiff(dayKey(iso), dayKey(now));
  const short = formatLocalDate(iso, { weekday: "short", month: "short", day: "numeric" });
  if (diff <= 0) return { rel: "Today", date: short };
  if (diff === 1) return { rel: "Yesterday", date: short };
  if (diff < 7) {
    return {
      rel: formatLocalDate(iso, { weekday: "long" }),
      date: formatLocalDate(iso, { month: "short", day: "numeric" }),
    };
  }
  const sameYear = new Date(iso).getFullYear() === now.getFullYear();
  return {
    rel: formatLocalDate(iso, { month: "short", day: "numeric", year: sameYear ? undefined : "numeric" }),
    date: formatLocalDate(iso, { weekday: "long" }),
  };
}

/** "in 2h 24m" / "in 3 days" until a start time. */
export function timeUntil(iso: string, now = new Date()): string {
  const diff = new Date(iso).getTime() - now.getTime();
  if (diff <= 0) return "Now";
  const hours = Math.floor(diff / 3_600_000);
  const minutes = Math.floor((diff % 3_600_000) / 60_000);
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `in ${days} day${days > 1 ? "s" : ""}`;
  }
  if (hours > 0) return `in ${hours}h ${minutes}m`;
  return `in ${minutes}m`;
}
