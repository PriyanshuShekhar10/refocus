import { describe, it, expect } from "vitest";
import {
  computeStreaksFromCompletedDays,
  resolveStreakTimeZone,
} from "@/lib/sessionStreaks";

describe("resolveStreakTimeZone", () => {
  it("uses the timezone the person picked", () => {
    expect(
      resolveStreakTimeZone({ timezone: "Europe/Berlin", detected_timezone: "America/New_York" }),
    ).toBe("Europe/Berlin");
  });

  it("falls back to the device timezone on auto or unset", () => {
    expect(resolveStreakTimeZone({ timezone: "auto", detected_timezone: "America/New_York" })).toBe(
      "America/New_York",
    );
    expect(resolveStreakTimeZone({ detected_timezone: "America/Chicago" })).toBe("America/Chicago");
  });

  it("falls back to IST when nothing valid is known", () => {
    expect(resolveStreakTimeZone(null)).toBe("Asia/Kolkata");
    expect(resolveStreakTimeZone({ timezone: "auto", detected_timezone: "Not/AZone" })).toBe(
      "Asia/Kolkata",
    );
  });
});

describe("computeStreaksFromCompletedDays in the person's timezone", () => {
  // 23:00 on Dec 13 in New York is 09:30 on Dec 14 in India.
  const sessionStarts = [
    new Date("2026-12-12T04:00:00Z"), // Dec 11 23:00 New York
    new Date("2026-12-13T04:00:00Z"), // Dec 12 23:00 New York
    new Date("2026-12-14T04:00:00Z"), // Dec 13 23:00 New York
  ];
  const now = new Date("2026-12-14T15:00:00Z"); // Dec 14 10:00 New York

  const daysIn = (tz: string) =>
    new Set(
      sessionStarts.map((d) =>
        new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d),
      ),
    );

  it("keeps a late-evening streak intact in the person's own timezone", () => {
    expect(
      computeStreaksFromCompletedDays(daysIn("America/New_York"), now, "America/New_York").currentStreak,
    ).toBe(3);
  });
});
