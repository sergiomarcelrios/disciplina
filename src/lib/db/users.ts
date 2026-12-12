/*
 * User-level operations.
 *
 * `deleteUserCascade` triggers schema-level ON DELETE CASCADE on the User row,
 * which propagates through every model that references userId. This intentionally
 * does NOT touch object storage (R2 photo blobs); the deletion endpoint runs an
 * R2 cleanup pass before calling this so we never orphan blobs.
 */
import { prisma } from "./prisma";

export async function getUserById(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true },
  });
}

export async function getUserByEmail(email: string) {
  return prisma.user.findUnique({ where: { email } });
}

export async function deleteUserCascade(userId: string): Promise<void> {
  await prisma.user.delete({ where: { id: userId } });
}
