/*
 * The DB wrapper functions in `./logs.ts` (`toggleHabitLog`, `skipHabitLog`,
 * `setHabitQuantity`) compose pure decisions with Prisma calls. The pure
 * decisions are unit-tested in `src/lib/log-actions.test.ts`. The wrappers
 * themselves get integration coverage when the broader test suite lands
 * in Phase 3.12 — for now they're smoke-verified against the seeded DB
 * and proven by the `/api/habits/[id]/*` route handlers in production.
 *
 * Re-export check: confirm the back-compat re-exports from `./logs.ts`
 * still resolve so callers that haven't migrated to `@/lib/log-actions`
 * keep working.
 */
import { describe, expect, it } from "vitest";
import { decideQuantityAction, decideToggleAction } from "./logs";

describe("re-exports from src/lib/log-actions", () => {
  it("exposes decideToggleAction", () => {
    expect(decideToggleAction(null)).toEqual({ kind: "complete" });
  });

  it("exposes decideQuantityAction", () => {
    expect(decideQuantityAction(0)).toEqual({ kind: "delete" });
  });
});
