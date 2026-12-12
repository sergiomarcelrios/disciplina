"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { ApiEnvelope } from "@/lib/api/envelope";

export interface PhotoListItem {
  id: string;
  note: string;
  /** ISO string. */
  takenAt: string;
  dateKey: string;
  /** Presigned R2 GET URL for the full-size image (~5 min TTL). */
  displayUrl: string;
  /** Presigned R2 GET URL for the 400px thumbnail; null until the job lands. */
  thumbnailUrl: string | null;
}

/*
 * Photo CRUD hooks.
 *
 * `usePhotos` — GET /api/photos. Fresh presigned URLs expire ~5min
 * after the query landed, so the refetchOnWindowFocus default keeps
 * thumbnails alive for long sessions.
 *
 * `usePhotoMutations` — PATCH (note edit) + DELETE. Both invalidate
 * the photos query so the grid re-reads canonical state. DELETE also
 * optimistically filters the cached list so the UI is responsive
 * before the round-trip lands.
 */

async function fetchPhotos(): Promise<ApiEnvelope<{ photos: PhotoListItem[] }>> {
  const res = await fetch("/api/photos");
  if (!res.ok) throw new Error(`GET /api/photos failed (${res.status})`);
  return res.json();
}

export function usePhotos() {
  return useQuery({
    queryKey: ["photos"],
    queryFn: fetchPhotos,
  });
}

export function usePhotoMutations() {
  const qc = useQueryClient();

  const updateNote = useMutation({
    mutationFn: async ({ id, note }: { id: string; note: string }) => {
      const res = await fetch(`/api/photos/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ note }),
      });
      if (!res.ok) throw new Error(`PATCH failed (${res.status})`);
      return res.json();
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["photos"] });
    },
  });

  const deletePhoto = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/photos/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`DELETE failed (${res.status})`);
      return res.json();
    },
    onMutate: async (id) => {
      // Optimistic: drop the photo from the cached list instantly.
      await qc.cancelQueries({ queryKey: ["photos"] });
      const prev = qc.getQueryData<ApiEnvelope<{ photos: PhotoListItem[] }>>(["photos"]);
      if (prev) {
        qc.setQueryData<ApiEnvelope<{ photos: PhotoListItem[] }>>(["photos"], {
          ...prev,
          data: { photos: prev.data.photos.filter((p) => p.id !== id) },
        });
      }
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(["photos"], ctx.prev);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["photos"] });
    },
  });

  return { updateNote, deletePhoto };
}
