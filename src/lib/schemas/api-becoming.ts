import { z } from "zod";

import { habitDtoSchema, logDtoSchema } from "./api-today";
import { identityRowDtoSchema } from "./api-identity";

/*
 * Wire contract for GET /api/becoming (Phase 5 task 5.2).
 *
 * Mirrors `/api/today`'s "raw data, client computes" architecture:
 *   - `identities` is the authoritative full list (including identities
 *     with no habits — those render as empty groups in IdentitiesView).
 *   - `habits` and `logs` reuse the same DTO shapes Today uses, so
 *     `consistency`, `frictionSummary`, `shouldShowOnDate`, etc. all
 *     work without per-view forks.
 *   - `logs` carries 30 days back from `generatedAt` so 30d consistency
 *     is computable client-side (the TASKS spec calls out 30d explicitly,
 *     but the window is the API's choice; if Becoming ever wants 7d/90d
 *     toggles the same payload accommodates both without server changes).
 */

export const becomingDataSchema = z.object({
  identities: z.array(identityRowDtoSchema),
  habits: z.array(habitDtoSchema),
  logs: z.array(logDtoSchema),
});

export type BecomingData = z.infer<typeof becomingDataSchema>;
