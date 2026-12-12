/*
 * Barrel — single import point for all DB helpers.
 *
 * Per-model CRUD helpers live alongside this file (`habits.ts`, `identities.ts`,
 * etc.) and are added in later phases as the routes that need them ship.
 * Phase 1 ships the minimum needed for auth + export + account deletion.
 */
export { prisma } from "./prisma";
export * from "./audit";
export * from "./delete-tokens";
export * from "./logs";
export * from "./users";
export * from "./export";
