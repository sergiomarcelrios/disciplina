/*
 * Date helpers — verify timezone correctness across the cases the prototype
 * silently mishandled. The whole point of D13 is that these tests pass.
 */
import { describe, expect, it } from "vitest";
import {
  currentHHMM,
  dateKeyFor,
  daysAgoIn,
  fmtDuration,
  fmtTime,
  formatWeekLabel,
  hhmmMinutes,
  isDateKey,
  thisWeekKeyFor,
  todayKeyFor,
  weekDateKeys,
  weekKeyFor,
} from "./dates";

describe("dateKeyFor", () => {
  it("returns YYYY-MM-DD in the user's TZ", () => {
    // 23:30 UTC = 16:30 LA on the same day = 23:30 London = 09:30 +1 in Tokyo
    const ts = new Date("2026-04-17T23:30:00Z");
    expect(dateKeyFor(ts, "America/Los_Angeles")).toBe("2026-04-17");
    expect(dateKeyFor(ts, "Europe/London")).toBe("2026-04-18"); // BST = UTC+1
    expect(dateKeyFor(ts, "Asia/Tokyo")).toBe("2026-04-18");
    expect(dateKeyFor(ts, "UTC")).toBe("2026-04-17");
  });

  it("handles the LA-late-night boundary the prototype miscomputed", () => {
    // User in LA marks habit complete at 23:30 local on 2026-04-17.
    // That's 06:30 UTC on 2026-04-18.
    // The prototype's runtime-local-time dateKey would file under a date
    // that depends on where the server is. Our helper files under the user's
    // calendar day, every time.
    const userClicksAt = new Date("2026-04-18T06:30:00Z");
    expect(dateKeyFor(userClicksAt, "America/Los_Angeles")).toBe("2026-04-17");
  });

  it("handles DST spring-forward cleanly (US 2026)", () => {
    // March 8, 2026 02:00 LA jumps to 03:00. A timestamp at 02:30 UTC on
    // that day lands at 18:30 prev-day in LA — no ambiguity here, but worth
    // confirming that DST math doesn't shift the dateKey.
    const ts = new Date("2026-03-08T10:30:00Z"); // post-spring-forward
    expect(dateKeyFor(ts, "America/Los_Angeles")).toBe("2026-03-08");
  });
});

describe("todayKeyFor", () => {
  it("returns a valid YYYY-MM-DD", () => {
    expect(isDateKey(todayKeyFor("UTC"))).toBe(true);
    expect(isDateKey(todayKeyFor("America/Los_Angeles"))).toBe(true);
  });
});

describe("weekKeyFor (Monday-anchored, ISO 8601 per D6)", () => {
  it("returns Monday of the week containing the timestamp", () => {
    // 2026-04-17 is a Friday. Monday of that week = 2026-04-13.
    const friday = new Date("2026-04-17T12:00:00Z");
    expect(weekKeyFor(friday, "UTC")).toBe("2026-04-13");
  });

  it("treats Sunday as belonging to the prior week's Monday", () => {
    // 2026-04-19 is a Sunday. ISO Monday-start week = the week starting
    // 2026-04-13. (Common bug: Sunday-start gives 2026-04-19 itself.)
    const sunday = new Date("2026-04-19T12:00:00Z");
    expect(weekKeyFor(sunday, "UTC")).toBe("2026-04-13");
  });

  it("respects the user's TZ at week boundaries", () => {
    // Sunday 22:00 LA = Monday 05:00 UTC. In LA this is still last week.
    // In London (UTC+1 BST) it's Monday 06:00, the new week.
    const ts = new Date("2026-04-20T05:00:00Z");
    expect(weekKeyFor(ts, "America/Los_Angeles")).toBe("2026-04-13");
    expect(weekKeyFor(ts, "Europe/London")).toBe("2026-04-20");
  });
});

describe("thisWeekKeyFor", () => {
  it("returns a valid Monday-aligned YYYY-MM-DD", () => {
    const wk = thisWeekKeyFor("UTC");
    expect(isDateKey(wk)).toBe(true);
    // It must be a Monday — round-trip through weekKeyFor on the start.
    const dt = new Date(`${wk}T12:00:00Z`);
    expect(weekKeyFor(dt, "UTC")).toBe(wk);
  });
});

describe("daysAgoIn", () => {
  it("walks back day-precision in the user's TZ", () => {
    const from = new Date("2026-04-17T20:00:00Z"); // Apr 17 in UTC, Apr 17 13:00 in LA
    const sevenAgo = daysAgoIn(7, "America/Los_Angeles", from);
    expect(dateKeyFor(sevenAgo, "America/Los_Angeles")).toBe("2026-04-10");
  });

  it("crosses month boundaries", () => {
    const from = new Date("2026-04-03T20:00:00Z");
    const fiveAgo = daysAgoIn(5, "UTC", from);
    expect(dateKeyFor(fiveAgo, "UTC")).toBe("2026-03-29");
  });
});

describe("hhmmMinutes + fmtTime", () => {
  it("parses valid HH:MM", () => {
    expect(hhmmMinutes("09:30")).toBe(570);
    expect(hhmmMinutes("00:00")).toBe(0);
    expect(hhmmMinutes("23:59")).toBe(1439);
  });

  it("returns -1 for malformed input", () => {
    expect(hhmmMinutes("9:30")).toBe(-1); // missing leading zero
    expect(hhmmMinutes("24:00")).toBe(-1);
    expect(hhmmMinutes("")).toBe(-1);
    expect(hhmmMinutes(null)).toBe(-1);
  });

  it("formats time in 12-hour with am/pm", () => {
    expect(fmtTime("09:30")).toBe("9:30 am");
    expect(fmtTime("00:00")).toBe("12:00 am");
    expect(fmtTime("12:00")).toBe("12:00 pm");
    expect(fmtTime("13:45")).toBe("1:45 pm");
    expect(fmtTime("23:00")).toBe("11:00 pm");
  });
});

describe("currentHHMM", () => {
  it("returns HH:MM in the user's TZ", () => {
    const ts = new Date("2026-04-17T15:30:00Z");
    expect(currentHHMM("UTC", ts)).toBe("15:30");
    expect(currentHHMM("America/Los_Angeles", ts)).toBe("08:30");
  });
});

describe("fmtDuration", () => {
  it("formats minutes with hour rollover", () => {
    expect(fmtDuration(30)).toBe("30m");
    expect(fmtDuration(60)).toBe("1h");
    expect(fmtDuration(90)).toBe("1h 30m");
    expect(fmtDuration(125)).toBe("2h 5m");
    expect(fmtDuration(0)).toBe("");
    expect(fmtDuration(null)).toBe("");
  });
});

describe("formatWeekLabel", () => {
  it("formats a weekKey as 'Week of Month Day'", () => {
    expect(formatWeekLabel("2026-04-13")).toBe("Week of April 13");
    expect(formatWeekLabel("2026-12-29")).toBe("Week of December 29");
  });
});

describe("weekDateKeys", () => {
  it("returns Mon..Sun dateKeys for the ISO week containing refDate", () => {
    // Friday 2026-04-17 → week Mon 13 .. Sun 19.
    const friday = new Date("2026-04-17T12:00:00Z");
    expect(weekDateKeys(friday, "UTC")).toEqual([
      "2026-04-13",
      "2026-04-14",
      "2026-04-15",
      "2026-04-16",
      "2026-04-17",
      "2026-04-18",
      "2026-04-19",
    ]);
  });

  it("treats Sunday as end-of-week, not start", () => {
    // Sunday 2026-04-19 still belongs to the Mon 13 .. Sun 19 week.
    const sunday = new Date("2026-04-19T12:00:00Z");
    expect(weekDateKeys(sunday, "UTC")[0]).toBe("2026-04-13");
    expect(weekDateKeys(sunday, "UTC")[6]).toBe("2026-04-19");
  });

  it("respects the user's TZ at week boundaries", () => {
    // Mon 05:00 UTC = Sun 22:00 LA. LA stays in prior week; UTC rolls forward.
    const mondayEarlyUtc = new Date("2026-04-20T05:00:00Z");
    expect(weekDateKeys(mondayEarlyUtc, "UTC")[0]).toBe("2026-04-20");
    expect(weekDateKeys(mondayEarlyUtc, "America/Los_Angeles")[0]).toBe("2026-04-13");
  });
});
