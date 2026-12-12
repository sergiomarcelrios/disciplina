import { randomBytes } from "node:crypto";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "./prisma";

/*
 * Witness invite persistence (task 11e.1).
 *
 * Flow:
 *   1. User A POST /api/witness/invite → `createInvite` writes a row
 *      with a single-use crypto-random token and 24h expiry.
 *   2. A shares `/witness/accept/<token>` with B.
 *   3. B signs in (middleware + accept-page auth-gate), POSTs to
 *      /api/witness/accept which calls `acceptInvite` in a single
 *      Prisma transaction: validate token (exists, not expired, not
 *      already accepted, not revoked, not self), mark accepted, AND
 *      upsert two Witness rows pointing at each other.
 *
 * Single-use by construction: `acceptedAt IS NULL` is the gate, and
 * the transaction sets acceptedAt + creates the Witness pair atomically
 * so a concurrent accept loses the race cleanly.
 *
 * Self-invite guard: acceptInvite throws when the accepter is the
 * same as the inviter. Prevents a user from clicking their own link
 * and ending up witnessing themselves.
 */

const INVITE_TTL_MS = 24 * 60 * 60 * 1000;
const TOKEN_BYTES = 32; // 43 base64url chars — ample entropy

function generateToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

export interface InviteRow {
  id: string;
  token: string;
  inviterUserId: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  expiresAt: string;
  createdAt: string;
}

function toRow(row: {
  id: string;
  token: string;
  inviterUserId: string;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  expiresAt: Date;
  createdAt: Date;
}): InviteRow {
  return {
    id: row.id,
    token: row.token,
    inviterUserId: row.inviterUserId,
    acceptedAt: row.acceptedAt ? row.acceptedAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createInvite(inviterUserId: string): Promise<InviteRow> {
  const now = new Date();
  const token = generateToken();
  const row = await prisma.witnessInvite.create({
    data: {
      token,
      inviterUserId,
      expiresAt: new Date(now.getTime() + INVITE_TTL_MS),
    },
  });
  return toRow(row);
}

export async function revokeInvite(inviterUserId: string, inviteId: string): Promise<void> {
  await prisma.witnessInvite.updateMany({
    where: { id: inviteId, inviterUserId, revokedAt: null, acceptedAt: null },
    data: { revokedAt: new Date() },
  });
}

/**
 * Pending + active invites for a user. Used to render "share this link"
 * state. Returns at most 10; stale rows are ignored on the read side.
 */
export async function listActiveInvites(inviterUserId: string): Promise<InviteRow[]> {
  const rows = await prisma.witnessInvite.findMany({
    where: {
      inviterUserId,
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
    take: 10,
  });
  return rows.map(toRow);
}

export type AcceptOutcome =
  | { ok: true }
  | { ok: false; reason: "not_found" | "expired" | "already_accepted" | "revoked" | "self" };

/**
 * Redeem a token. Transactional: checks the invite is still redeemable,
 * stamps it, and writes the mutual Witness pair. Throws on infra error;
 * returns AcceptOutcome for all business outcomes so the route can map
 * them to specific HTTP codes + messages.
 */
export async function acceptInvite(token: string, accepterUserId: string): Promise<AcceptOutcome> {
  return prisma.$transaction(async (tx) => {
    const invite = await tx.witnessInvite.findUnique({ where: { token } });
    if (!invite) return { ok: false, reason: "not_found" };
    if (invite.acceptedAt) return { ok: false, reason: "already_accepted" };
    if (invite.revokedAt) return { ok: false, reason: "revoked" };
    if (invite.expiresAt.getTime() < Date.now()) return { ok: false, reason: "expired" };
    if (invite.inviterUserId === accepterUserId) return { ok: false, reason: "self" };

    await tx.witnessInvite.update({
      where: { id: invite.id },
      data: { acceptedAt: new Date(), accepterUserId },
    });

    const now = new Date();

    const [inviter, accepter] = await Promise.all([
      tx.user.findUnique({
        where: { id: invite.inviterUserId },
        select: { id: true, email: true, profile: { select: { name: true } } },
      }),
      tx.user.findUnique({
        where: { id: accepterUserId },
        select: { id: true, email: true, profile: { select: { name: true } } },
      }),
    ]);
    if (!inviter || !accepter) return { ok: false, reason: "not_found" };

    const inviterDisplay = displayName(inviter);
    const accepterDisplay = displayName(accepter);

    // Mutual upsert. Either side may already have a mock witness or
    // a prior connection — upsert replaces it, preserving the one-
    // witness-per-user invariant.
    await Promise.all([
      tx.witness.upsert({
        where: { userId: invite.inviterUserId },
        update: {
          presetId: null,
          connectedUserId: accepterUserId,
          name: accepterDisplay.name,
          handle: accepterDisplay.handle,
          lastSeenAt: now,
          mock: Prisma.JsonNull,
        },
        create: {
          userId: invite.inviterUserId,
          presetId: null,
          connectedUserId: accepterUserId,
          name: accepterDisplay.name,
          handle: accepterDisplay.handle,
          connectedAt: now,
          lastSeenAt: now,
          mock: Prisma.JsonNull,
        },
      }),
      tx.witness.upsert({
        where: { userId: accepterUserId },
        update: {
          presetId: null,
          connectedUserId: invite.inviterUserId,
          name: inviterDisplay.name,
          handle: inviterDisplay.handle,
          lastSeenAt: now,
          mock: Prisma.JsonNull,
        },
        create: {
          userId: accepterUserId,
          presetId: null,
          connectedUserId: invite.inviterUserId,
          name: inviterDisplay.name,
          handle: inviterDisplay.handle,
          connectedAt: now,
          lastSeenAt: now,
          mock: Prisma.JsonNull,
        },
      }),
    ]);

    return { ok: true };
  });
}

function displayName(user: {
  id: string;
  email: string | null;
  profile: { name: string | null } | null;
}): { name: string; handle: string } {
  const name = user.profile?.name?.trim() || user.email?.split("@")[0] || "Someone";
  const handle = user.email ? `@${user.email.split("@")[0]}` : "";
  return { name, handle };
}
