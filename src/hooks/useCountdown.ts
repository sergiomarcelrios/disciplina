"use client";

import { useCallback, useEffect, useState } from "react";

/*
 * Simple seconds-based countdown for the session timer (task 4.12).
 * Hook owns the interval lifecycle so the modal stays declarative.
 *
 * State:
 *   - secondsLeft: monotonic, never goes below 0
 *   - running: ticks only when true; consumers call start/pause
 *   - complete: true once secondsLeft reaches 0 (after at least one tick)
 *
 * Pause + resume preserve elapsed time. Reset returns to the initial
 * (or a new) duration and stops ticking — caller decides when to start
 * again.
 */

export interface UseCountdownReturn {
  secondsLeft: number;
  running: boolean;
  complete: boolean;
  start: () => void;
  pause: () => void;
  reset: (next?: number) => void;
}

export function useCountdown(initialSeconds: number): UseCountdownReturn {
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);
  const [running, setRunning] = useState(false);
  // Track whether the timer ever started so we don't report "complete"
  // for the initial state where secondsLeft happens to equal 0. Stored
  // as state (not ref) so reading it during render is lint-safe — the
  // extra render on `start()` is harmless.
  const [hasStarted, setHasStarted] = useState(false);

  useEffect(() => {
    if (!running || secondsLeft <= 0) return;
    const id = setInterval(() => {
      setSecondsLeft((s) => {
        const next = Math.max(0, s - 1);
        // Stop running on the same tick that hits zero. setRunning here
        // fires from the setInterval callback (event handler context),
        // not the effect body — passes the `set-state-in-effect` rule.
        if (next === 0) setRunning(false);
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, secondsLeft]);

  const start = useCallback(() => {
    setHasStarted(true);
    setRunning(true);
  }, []);

  const pause = useCallback(() => {
    setRunning(false);
  }, []);

  const reset = useCallback(
    (next?: number) => {
      setRunning(false);
      setHasStarted(false);
      setSecondsLeft(next ?? initialSeconds);
    },
    [initialSeconds],
  );

  return {
    secondsLeft,
    running,
    complete: hasStarted && secondsLeft === 0,
    start,
    pause,
    reset,
  };
}
