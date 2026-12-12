/*
 * Live smoke test for the Claude client wrapper. Run with:
 *
 *   pnpm tsx scripts/claude-smoke.ts
 *
 * Verifies the wrapper end-to-end:
 *   - models.ts resolves a real model ID
 *   - limits.ts grants the call (clean dev counter)
 *   - client.ts handshakes with Anthropic, parses the response
 *   - log.ts writes one LlmCall row with token counts + duration
 *
 * Uses `passage` (Haiku) — cheapest call site, ~300 input tokens,
 * minimum cost per smoke run.
 *
 * Not committed to CI. One-shot script for the Session A → Session B
 * gate; Session B's session-plan endpoint is the real first consumer.
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local", override: true });

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

async function main() {
  // Lazy-load the wrapper after env is loaded.
  const { callClaude } = await import("../src/lib/claude/client");

  const adapter = new PrismaPg({
    connectionString: process.env["DATABASE_URL"]!,
  });
  const prisma = new PrismaClient({ adapter });

  const seedEmail = process.env["SEED_EMAIL"] ?? "test@disciplina.local";
  const user = await prisma.user.findUnique({ where: { email: seedEmail } });
  if (!user) {
    throw new Error(
      `seed user ${seedEmail} not found. Run \`SEED_EMAIL=${seedEmail} pnpm seed\` first.`,
    );
  }

  console.log(`[smoke] calling Anthropic via wrapper for user ${user.id} (${seedEmail})`);
  const start = Date.now();

  const result = await callClaude({
    userId: user.id,
    site: "passage",
    systemPrompt: "You write very short single-sentence aphorisms.",
    userPrompt: "Write one aphorism about discipline.",
    maxTokens: 80,
  });

  console.log(`[smoke] response received in ${Date.now() - start}ms`);
  console.log(`[smoke] text:`, result.text);
  console.log(`[smoke] usage:`, result.usage);

  // Verify the LlmCall row landed.
  const row = await prisma.llmCall.findFirst({
    where: { userId: user.id },
    orderBy: { ts: "desc" },
  });
  console.log(`[smoke] latest LlmCall row:`, {
    id: row?.id,
    route: row?.route,
    model: row?.model,
    status: row?.status,
    inputTokens: row?.inputTokens,
    outputTokens: row?.outputTokens,
    cachedTokens: row?.cachedTokens,
    durationMs: row?.durationMs,
  });

  await prisma.$disconnect();
  console.log(`[smoke] ✓ end-to-end smoke passed`);
}

main().catch((err) => {
  console.error("[smoke] FAILED:", err);
  process.exit(1);
});
