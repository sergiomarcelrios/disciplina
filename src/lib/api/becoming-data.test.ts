/*
 * Pure-helper tests for becoming-data.ts. `getBecomingData` itself hits
 * Prisma — covered by the deployment smoke (see docs/ops/deployment.md)
 * + the IdentitiesView render tests against fixture envelopes.
 */
import { describe, expect, it } from "vitest";

import { LOG_WINDOW_DAYS, logWindowDateKeys } from "./becoming-data";

describe("logWindowDateKeys", () => {
  it("returns LOG_WINDOW_DAYS keys, oldest to newest, anchored at today in TZ", () => {
    const now = new Date("2026-04-19T12:00:00Z"); // Sunday in UTC
    const keys = logWindowDateKeys(now, "UTC");

    expect(keys).toHaveLength(LOG_WINDOW_DAYS);
    expect(keys[keys.length - 1]).toBe("2026-04-19");
    // 30 days back from 2026-04-19 (inclusive) → 2026-03-21.
    expect(keys[0]).toBe("2026-03-21");
  });

  it("anchors on the user's local calendar day (not UTC) when TZ shifts the date", () => {
    // 2026-04-19 23:00 UTC = 2026-04-20 09:00 in Tokyo (UTC+9). The window
    // should anchor on 2026-04-20, not 2026-04-19, so a habit completed
    // on the user's "today" shows up in the window.
    const now = new Date("2026-04-19T23:00:00Z");
    const keys = logWindowDateKeys(now, "Asia/Tokyo");

    expect(keys[keys.length - 1]).toBe("2026-04-20");
  });

  it("produces dateKeys in monotonically increasing order", () => {
    const now = new Date("2026-04-19T12:00:00Z");
    const keys = logWindowDateKeys(now, "UTC");
    for (let i = 1; i < keys.length; i++) {
      expect(keys[i] > keys[i - 1]).toBe(true);
    }
  });
});
