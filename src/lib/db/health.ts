import { Prisma } from "@/generated/prisma/client";
import {
  HEALTH_PROVIDERS,
  type HealthProviderId,
  type NormalizedMetricKey,
} from "@/lib/constants/health";
import {
  generateMockProviderMetrics,
  mergeProviderMetrics,
  stripProviderFromMetrics,
  type DayMetrics,
  type MetricsMap,
} from "@/lib/health/mock";
import { dateKeyFor, daysAgoIn } from "@/lib/helpers/dates";
import { prisma } from "./prisma";

/*
 * Health provider + DailyMetric persistence (task 9.3).
 *
 * The mock path writes real DailyMetric rows so everything downstream
 * (coach context, vitals sparkline, witness privacy projection) reads
 * from a single source of truth and doesn't have to know whether the
 * data came from a real OAuth adapter or a seeded PRNG. When phase
 * 11b/c lands, the adapter functions replace `generateMockProviderMetrics`
 * but the row shape here doesn't change.
 *
 * Connect flow:
 *   1. Upsert HealthProvider with connected=true and fresh timestamps.
 *   2. Compute 14 days of mock metrics (deterministic per dateKey +
 *      provider).
 *   3. For each of those 14 dateKeys, upsert the DailyMetric row by
 *      merging the incoming provider's values against whatever already
 *      exists (respecting HEALTH_METRIC_PRIORITY).
 * All three steps live inside one Prisma transaction so a failure mid-
 * connect doesn't leave a provider marked "connected" with no data.
 *
 * Disconnect flow:
 *   1. Mark HealthProvider as disconnected (connected=false) so the
 *      providers list still reflects UI history — we don't need to
 *      hard-delete for privacy since it's the user's own row.
 *   2. For every DailyMetric row owned by this user, strip the
 *      disconnecting provider's contributions; delete the row when it
 *      has no remaining sources.
 */

const BACKFILL_DAYS = 14;

export interface HealthProviderView {
  id: string;
  providerId: HealthProviderId;
  name: string;
  blurb: string;
  metrics: readonly NormalizedMetricKey[];
  connected: boolean;
  connectedAt: string;
  lastSyncAt: string;
}

export interface HealthState {
  providers: HealthProviderView[];
  metrics: MetricsMap;
}

// ── Reads ────────────────────────────────────────────────────────────────

export async function getHealthState(userId: string, tz: string): Promise<HealthState> {
  const [providerRows, metricRows] = await Promise.all([
    prisma.healthProvider.findMany({ where: { userId } }),
    prisma.dailyMetric.findMany({
      where: { userId },
      orderBy: { dateKey: "desc" },
      take: BACKFILL_DAYS * 3, // plenty of headroom for multi-provider merges
    }),
  ]);

  const providers: HealthProviderView[] = providerRows
    .map((row) => {
      const def = HEALTH_PROVIDERS.find((p) => p.id === row.providerId);
      if (!def) return null;
      return {
        id: row.id,
        providerId: def.id,
        name: def.name,
        blurb: def.blurb,
        metrics: def.metrics,
        connected: row.connected,
        connectedAt: row.connectedAt.toISOString(),
        lastSyncAt: row.lastSyncAt.toISOString(),
      } satisfies HealthProviderView;
    })
    .filter((p): p is HealthProviderView => p !== null);

  const metrics: MetricsMap = {};
  for (const row of metricRows) {
    const value = row.metrics as unknown as DayMetrics;
    metrics[row.dateKey] = value;
  }

  // Keep references to `tz` argument typed even though getHealthState
  // itself doesn't need to recompute dateKeys — the callers pass tz so
  // the shape matches the mutating helpers and future real-sync code
  // can use tz without a signature change.
  void tz;

  return { providers, metrics };
}

// ── Connect ──────────────────────────────────────────────────────────────

export async function connectMockProvider(
  userId: string,
  providerId: HealthProviderId,
  tz: string,
): Promise<HealthState> {
  const now = new Date();
  const todayKey = dateKeyFor(now, tz);

  // The 14 dateKeys we'll be writing metrics for.
  const dateKeys: string[] = [];
  for (let i = 0; i < BACKFILL_DAYS; i++) {
    dateKeys.push(dateKeyFor(daysAgoIn(i, tz, now), tz));
  }

  const generated = generateMockProviderMetrics(providerId, todayKey, tz, BACKFILL_DAYS);

  await prisma.$transaction(async (tx) => {
    await tx.healthProvider.upsert({
      where: { userId_providerId: { userId, providerId } },
      update: { connected: true, lastSyncAt: now },
      create: {
        userId,
        providerId,
        connected: true,
        connectedAt: now,
        lastSyncAt: now,
      },
    });

    // Pull the existing per-day rows for these keys so we can merge.
    const existingRows = await tx.dailyMetric.findMany({
      where: { userId, dateKey: { in: dateKeys } },
    });
    const existingMap: MetricsMap = {};
    for (const r of existingRows) {
      existingMap[r.dateKey] = r.metrics as unknown as DayMetrics;
    }
    const merged = mergeProviderMetrics(existingMap, providerId, generated);

    for (const dk of dateKeys) {
      const payload = merged[dk];
      if (!payload) continue;
      await tx.dailyMetric.upsert({
        where: { userId_dateKey: { userId, dateKey: dk } },
        update: { metrics: payload as unknown as Prisma.InputJsonValue },
        create: {
          userId,
          dateKey: dk,
          metrics: payload as unknown as Prisma.InputJsonValue,
        },
      });
    }
  });

  return getHealthState(userId, tz);
}

// ── Disconnect ───────────────────────────────────────────────────────────

export async function disconnectProvider(
  userId: string,
  providerId: HealthProviderId,
  tz: string,
): Promise<HealthState> {
  await prisma.$transaction(async (tx) => {
    await tx.healthProvider.updateMany({
      where: { userId, providerId },
      data: { connected: false, lastSyncAt: new Date() },
    });

    const rows = await tx.dailyMetric.findMany({ where: { userId } });
    const currentMap: MetricsMap = {};
    for (const r of rows) currentMap[r.dateKey] = r.metrics as unknown as DayMetrics;
    const next = stripProviderFromMetrics(currentMap, providerId);

    for (const r of rows) {
      const nextRow = next[r.dateKey];
      if (!nextRow) {
        await tx.dailyMetric.delete({ where: { id: r.id } });
      } else {
        await tx.dailyMetric.update({
          where: { id: r.id },
          data: { metrics: nextRow as unknown as Prisma.InputJsonValue },
        });
      }
    }
  });

  return getHealthState(userId, tz);
}
