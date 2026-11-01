/**
 * Streak math shared between a user's own profile stats and the community
 * leaderboard, so the two never disagree on the same person's streak.
 */

import { ymdInTimeZone, startOfDayInTimeZone, addDaysInTimeZone } from "@/lib/zonedTime";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export type StreakTotals = {
  currentStreak: number;
  longestStreak: number;
};

/**
 * `completedDays` are the user's own calendar-day keys (`timeZone`) on which
 * they completed at least one session.
 */
export function computeStreaksFromCompletedDays(
  completedDays: Set<string>,
  now: Date,
  timeZone: string,
): StreakTotals {
  const todayKey = ymdInTimeZone(now, timeZone);
  const yesterdayKey = ymdInTimeZone(addDaysInTimeZone(now, -1, timeZone), timeZone);

  let currentStreak = 0;
  let cursor = startOfDayInTimeZone(now, timeZone);
  // If no session today, start counting from yesterday (so today not yet
  // counted doesn't break the streak before evening).
  if (!completedDays.has(todayKey) && completedDays.has(yesterdayKey)) {
    cursor = addDaysInTimeZone(cursor, -1, timeZone);
  }
  while (completedDays.has(ymdInTimeZone(cursor, timeZone))) {
    currentStreak += 1;
    cursor = addDaysInTimeZone(cursor, -1, timeZone);
  }

  let longestStreak = 0;
  const sortedDays = Array.from(completedDays).sort();
  let runLength = 0;
  let prevDayMs: number | null = null;
  for (const day of sortedDays) {
    const currentMs = Date.parse(`${day}T00:00:00.000Z`);
    runLength = prevDayMs !== null && currentMs - prevDayMs === ONE_DAY_MS ? runLength + 1 : 1;
    if (runLength > longestStreak) longestStreak = runLength;
    prevDayMs = currentMs;
  }

  return { currentStreak, longestStreak };
}
