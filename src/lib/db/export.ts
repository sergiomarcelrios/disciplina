/*
 * Build the full user-state export blob.
 *
 * Shape mirrors the prototype's `disciplina_state_v5` JSON so the import path
 * (Phase 12a) can round-trip without re-mapping. Pulls every user-owned model
 * via Prisma in parallel.
 *
 * Photos export their R2 storageKey (not the blob). Blob fetching is a
 * separate concern; this is a metadata + JSON dump.
 */
import { prisma } from "./prisma";

export async function buildUserExport(userId: string) {
  const [
    user,
    profile,
    identities,
    habits,
    habitIdentities,
    habitLogs,
    dailyReviews,
    weeklyReviews,
    weeklyEssays,
    routines,
    bloodworks,
    protocols,
    supplementStacks,
    photos,
    focusSessions,
    witnesses,
    nudges,
    healthProviders,
    dailyMetrics,
    notificationPrefs,
    coachConversations,
    coachMessages,
  ] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.userProfile.findUnique({ where: { userId } }),
    prisma.identity.findMany({ where: { userId } }),
    prisma.habit.findMany({ where: { userId } }),
    prisma.habitIdentity.findMany({ where: { habit: { userId } } }),
    prisma.habitLog.findMany({ where: { userId } }),
    prisma.dailyReview.findMany({ where: { userId } }),
    prisma.weeklyReview.findMany({ where: { userId } }),
    prisma.weeklyEssay.findMany({ where: { userId } }),
    prisma.routine.findMany({ where: { userId } }),
    prisma.bloodwork.findMany({ where: { userId } }),
    prisma.protocol.findMany({ where: { userId } }),
    prisma.supplementStack.findMany({ where: { userId } }),
    prisma.photo.findMany({ where: { userId } }),
    prisma.focusSession.findMany({ where: { userId } }),
    prisma.witness.findMany({ where: { userId } }),
    prisma.nudge.findMany({ where: { witness: { userId } } }),
    prisma.healthProvider.findMany({ where: { userId } }),
    prisma.dailyMetric.findMany({ where: { userId } }),
    prisma.notificationPreferences.findUnique({ where: { userId } }),
    prisma.coachConversation.findMany({ where: { userId } }),
    prisma.coachMessage.findMany({
      where: { conversation: { userId } },
    }),
  ]);

  return {
    schemaVersion: "1",
    exportedAt: new Date().toISOString(),
    user,
    profile,
    identities,
    habits,
    habitIdentities,
    habitLogs,
    dailyReviews,
    weeklyReviews,
    weeklyEssays,
    routines,
    bloodworks,
    protocols,
    supplementStacks,
    photos,
    focusSessions,
    witnesses,
    nudges,
    healthProviders,
    dailyMetrics,
    notificationPrefs,
    coachConversations,
    coachMessages,
  };
}
