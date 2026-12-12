-- Belt-and-suspenders invariant for quantitative habits. The route-layer Zod
-- schema (`setQuantitySchema` → `.min(0)`) already rejects negative quantities,
-- but a direct Prisma call from an admin script, seed refactor, or future code
-- path could write a negative value and silently corrupt consistency stats
-- (a negative quantity would evaluate `quantity >= target` as false regardless
-- of intent, indistinguishable from a genuine target miss). This CHECK pins
-- the invariant at the DB layer where application logic can't bypass it.
--
-- Null is preserved as a valid state: quantitative habits can have a log with
-- `completed: true, quantity: null` meaning "engaged but not tracked" (see
-- `src/lib/helpers/completion.ts` for the CHECK-constraint semantics and the
-- `touched` vs `done` split in HabitRow).

ALTER TABLE "HabitLog"
  ADD CONSTRAINT "habit_log_quantity_non_negative"
  CHECK ("quantity" IS NULL OR "quantity" >= 0);
