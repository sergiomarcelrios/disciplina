/*
 * Time-limited tokens for confirming account deletion.
 *
 * Flow:
 *   1. POST /api/account/delete-request → createDeleteToken(userId) → email link
 *   2. User clicks link → GET /api/account/delete-confirm?token=...
 *   3. consumeDeleteToken() validates + marks used; caller cascades the delete.
 *
 * Tokens are 32 bytes of crypto-random base64url, single-use, 30-min TTL.
 */
import { randomBytes } from "node:crypto";
import { prisma } from "./prisma";

const TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const TOKEN_BYTES = 32;

function newToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

export async function createDeleteToken(userId: string): Promise<string> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);
  await prisma.deleteToken.create({ data: { userId, token, expiresAt } });
  return token;
}

/**
 * Validates and consumes a token in one transaction. Returns the userId on
 * success, null on any failure (expired, used, unknown). Caller cascades.
 */
export async function consumeDeleteToken(token: string): Promise<string | null> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.deleteToken.findUnique({ where: { token } });
    if (!row) return null;
    if (row.usedAt) return null;
    if (row.expiresAt.getTime() < Date.now()) return null;
    await tx.deleteToken.update({
      where: { token },
      data: { usedAt: new Date() },
    });
    return row.userId;
  });
}
