"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import type { ApiEnvelope } from "@/lib/api/envelope";

export const WITNESS_INVITE_QUERY_KEY = ["witness", "invites"] as const;

const inviteSchema = z.object({
  id: z.string(),
  token: z.string(),
  inviterUserId: z.string(),
  acceptedAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  expiresAt: z.string(),
  createdAt: z.string(),
});

const listSchema = z.object({ invites: z.array(inviteSchema) });
const createSchema = z.object({ invite: inviteSchema, acceptPath: z.string() });

export type InviteRow = z.infer<typeof inviteSchema>;
export type CreateInviteResponse = z.infer<typeof createSchema>;

export function useWitnessInvites() {
  return useQuery<ApiEnvelope<{ invites: InviteRow[] }>>({
    queryKey: WITNESS_INVITE_QUERY_KEY,
    queryFn: async () => {
      const res = await fetch("/api/witness/invite");
      if (!res.ok) throw new Error(`GET /api/witness/invite failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: listSchema.parse(envelope.data) };
    },
  });
}

export function useCreateWitnessInvite() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<CreateInviteResponse>, Error, void>({
    mutationFn: async () => {
      const res = await fetch("/api/witness/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
      });
      if (!res.ok) throw new Error(`POST /api/witness/invite failed: ${res.status}`);
      const envelope = (await res.json()) as ApiEnvelope<unknown>;
      return { ...envelope, data: createSchema.parse(envelope.data) };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: WITNESS_INVITE_QUERY_KEY });
    },
  });
}

export function useRevokeWitnessInvite() {
  const qc = useQueryClient();
  return useMutation<ApiEnvelope<{ ok: boolean }>, Error, { id: string }>({
    mutationFn: async ({ id }) => {
      const res = await fetch(`/api/witness/invite?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error(`DELETE /api/witness/invite failed: ${res.status}`);
      return (await res.json()) as ApiEnvelope<{ ok: boolean }>;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: WITNESS_INVITE_QUERY_KEY });
    },
  });
}
