/*
 * Prisma client singleton (Prisma 7).
 *
 * Prisma 7 requires a driver adapter on PrismaClient — we use @prisma/adapter-pg
 * over the connection string. The pooled DATABASE_URL is what hits at runtime
 * (Neon transaction pooler per D4); migrations use DIRECT_URL via prisma.config.ts.
 *
 * In dev, Next.js HMR re-imports modules constantly. Without the global cache
 * we'd open a new connection per HMR cycle and exhaust the pool fast.
 * In prod the module loads once per server instance — global cache is a no-op.
 */
import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function makeClient(): PrismaClient {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({ adapter, log: ["warn", "error"] });
}

export const prisma = globalForPrisma.prisma ?? makeClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
