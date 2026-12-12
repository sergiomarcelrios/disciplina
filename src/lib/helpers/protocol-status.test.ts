import { describe, expect, it } from "vitest";

import { getProtocolStatus, type ProtocolRowForStatus as ProtocolRow } from "./protocol-status";

const BASE: ProtocolRow = {
  id: "p1",
  type: "sleep_debt",
  title: "Rebuild the sleep floor",
  startedAt: "2026-04-15T00:00:00.000Z",
  completedAt: null,
  archivedAt: null,
  durationDays: 7,
  content: {
    principles: ["Reset circadian."],
    phases: [
      {
        name: "Reset",
        days: "1-3",
        practices: ["Outdoor light within 30 min of waking."],
        avoid: [],
      },
      {
        name: "Reinforce",
        days: "4-7",
        practices: ["Hold the bedtime."],
        avoid: [],
      },
    ],
    successSignals: ["Natural wake by day 5."],
    supplementAdditions: [],
    situation: "",
  },
};

describe("getProtocolStatus", () => {
  it("returns day 1 + first phase on the start date", () => {
    const s = getProtocolStatus(BASE, new Date("2026-04-15T12:00:00.000Z"));
    expect(s.dayNum).toBe(1);
    expect(s.complete).toBe(false);
    expect(s.phase?.name).toBe("Reset");
  });

  it("advances into the second phase during days 4-7", () => {
    const s = getProtocolStatus(BASE, new Date("2026-04-19T00:00:00.000Z"));
    expect(s.dayNum).toBe(5);
    expect(s.phase?.name).toBe("Reinforce");
    expect(s.complete).toBe(false);
  });

  it("marks the protocol complete past its durationDays", () => {
    const s = getProtocolStatus(BASE, new Date("2026-04-23T00:00:00.000Z"));
    expect(s.dayNum).toBe(9);
    expect(s.complete).toBe(true);
    expect(s.phase).toBeNull();
  });

  it("falls back to the first phase when day ranges don't cover the day", () => {
    const gaps: ProtocolRow = {
      ...BASE,
      content: {
        ...BASE.content,
        phases: [{ name: "Only", days: "2-3", practices: ["x"], avoid: [] }],
      },
    };
    const s = getProtocolStatus(gaps, new Date("2026-04-15T00:00:00.000Z"));
    // dayNum 1 isn't in "2-3"; we fall back to the first phase.
    expect(s.phase?.name).toBe("Only");
  });
});
