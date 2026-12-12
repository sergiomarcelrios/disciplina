/*
 * API envelope type — shared between server route handlers and client hooks.
 *
 * Per D14, every response carries BOTH forms of date:
 *   - `generatedAt` — ISO 8601 UTC timestamp ("2026-04-17T22:30:15.123Z")
 *   - `todayKey` / `weekKey` — "YYYY-MM-DD" strings already user-timezone-
 *     normalized server-side. Clients never compute dateKey themselves.
 *   - `timezone` — IANA tz string ("America/Los_Angeles"). Surfaced so client
 *     surfaces that need to call tz-aware helpers (`isScheduledForDate`,
 *     `dateKeyFor`, `currentHHMM`) don't have to invent their own source.
 *
 * This file is client-safe (no prisma, no auth, no server-only imports).
 * The server helpers that build envelopes live in `./server.ts`.
 */

export type ApiEnvelope<TData> = {
  generatedAt: string;
  todayKey: string;
  weekKey: string;
  timezone: string;
  data: TData;
};

export type ApiError = {
  error: string;
  message?: string;
};
