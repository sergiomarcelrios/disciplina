/*
 * Prisma 7 config.
 *
 * Prisma CLI runs outside Next.js, so it doesn't auto-load .env.local.
 * We load .env.local first (override=true) and fall back to .env.
 *
 * DATABASE_URL = Neon pooled connection, used by PrismaClient at runtime.
 * DIRECT_URL   = Neon direct (unpooled) connection, used by the CLI for
 *                `prisma migrate` and `db push` DDL that pgbouncer
 *                transaction mode can't execute.
 *
 * In Prisma 7, schema.prisma's datasource holds only `provider`. Connection
 * URLs live here. The runtime PrismaClient picks up DATABASE_URL from env
 * automatically. CLI operations use the `url` below — set to DIRECT_URL if
 * present, otherwise fall back to DATABASE_URL (fine for non-pooled setups).
 */
import { config as loadEnv } from "dotenv";
import { defineConfig } from "prisma/config";

loadEnv({ path: ".env.local", override: true });
loadEnv({ path: ".env" });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"],
  },
});
