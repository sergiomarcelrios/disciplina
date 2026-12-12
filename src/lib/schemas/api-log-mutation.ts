/*
 * Shared response shape for /api/habits/[id]/{toggle,skip,quantity}.
 *
 * All three mutations return the canonical new log (or null when the action
 * deleted the log, e.g. toggle-off or quantity=0). Parsing on BOTH sides —
 * server builds + parses before sending, client parses on receive — catches
 * schema drift at the wire, not inside downstream UI code.
 */
import { z } from "zod";
import { logDtoSchema } from "./api-today";

export const logMutationResponseSchema = z.object({
  log: logDtoSchema.nullable(),
});

export type LogMutationResponse = z.infer<typeof logMutationResponseSchema>;
