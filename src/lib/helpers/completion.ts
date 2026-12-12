/*
 * Single source of truth for "did the user complete this habit on this day?"
 *
 * Boolean habits: `log.completed` is the answer.
 *
 * Quantitative habits: `log.completed` is NOT the answer. The DB's CHECK
 * constraint `habit_log_skip_requires_reason` forces us to write
 * `completed: true` for any positive-quantity log (otherwise a partial log
 * would violate the constraint without a friction reason). So the real
 * completion criterion is `quantity >= target` — computed here, not in
 * downstream stats helpers.
 */

export interface HabitForCompletion {
  type: "boolean" | "quantitative";
  target: number | null;
}

export interface LogForCompletion {
  completed: boolean;
  quantity: number | null;
}

export function isHabitDone(habit: HabitForCompletion, log: LogForCompletion): boolean {
  if (habit.type === "quantitative") {
    if (habit.target == null || log.quantity == null) return false;
    return log.quantity >= habit.target;
  }
  return log.completed;
}
