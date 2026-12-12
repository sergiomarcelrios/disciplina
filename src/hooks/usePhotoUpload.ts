"use client";

import { useCallback, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

/*
 * usePhotoUpload (task 6.12). Three-step client flow:
 *
 *   1. Re-encode the picked image to JPEG on a <canvas> at max 1200px
 *      and quality 0.85. Side effect: EXIF metadata (GPS, camera,
 *      timestamp) is dropped — canvas compositing produces a fresh
 *      buffer with no metadata.
 *   2. POST /api/photos/upload-url → {uploadUrl, photoId}. Client PUTs
 *      the JPEG bytes straight to R2 — bytes never touch our functions.
 *   3. POST /api/photos {photoId, note, takenAt}. Server HEADs R2 to
 *      confirm + writes the Photo row.
 *
 * Status state machine:
 *   idle → stripping → requesting → uploading → registering → done
 *   (or → error on any step)
 *
 * Thumbnail generation intentionally deferred to Session D's Inngest
 * job (needs an account). Photos render at display size until then;
 * the PhotoJournalSection just uses `displayUrl` as the <img src>.
 */

export type PhotoUploadStatus =
  | "idle"
  | "stripping"
  | "requesting"
  | "uploading"
  | "registering"
  | "done"
  | "error";

export interface PhotoUploadInput {
  file: File;
  note?: string;
  /** Defaults to now. Overridden when the picker reads EXIF dateTaken. */
  takenAt?: Date;
}

export interface PhotoUploadResult {
  photoId: string;
}

const MAX_DIMENSION = 1200;
const JPEG_QUALITY = 0.85;

export function usePhotoUpload() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<PhotoUploadStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number>(0);

  const reset = useCallback(() => {
    setStatus("idle");
    setError(null);
    setProgress(0);
  }, []);

  const mutation = useMutation({
    mutationFn: async (input: PhotoUploadInput): Promise<PhotoUploadResult> => {
      setError(null);
      setProgress(0);

      // ── 1. Re-encode on canvas (strips EXIF) ──────────────────────
      setStatus("stripping");
      const jpegBlob = await reencodeAsJpeg(input.file);

      // ── 2. Presigned URL ──────────────────────────────────────────
      setStatus("requesting");
      const urlRes = await fetch("/api/photos/upload-url", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!urlRes.ok) throw new Error(`upload-url failed (${urlRes.status})`);
      const urlEnvelope = (await urlRes.json()) as {
        data: { photoId: string; uploadUrl: string; contentType: string };
      };
      const { photoId, uploadUrl, contentType } = urlEnvelope.data;

      // ── 3. Direct PUT to R2 ───────────────────────────────────────
      setStatus("uploading");
      await putWithProgress(uploadUrl, jpegBlob, contentType, setProgress);

      // ── 4. Register the metadata row ──────────────────────────────
      setStatus("registering");
      const takenAt = (input.takenAt ?? new Date()).toISOString();
      const regRes = await fetch("/api/photos", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          photoId,
          note: input.note ?? "",
          takenAt,
        }),
      });
      if (!regRes.ok) throw new Error(`register failed (${regRes.status})`);

      setStatus("done");
      return { photoId };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["photos"] });
    },
    onError: (err) => {
      setStatus("error");
      setError(err instanceof Error ? err.message : "upload failed");
    },
  });

  return {
    upload: mutation.mutateAsync,
    status,
    error,
    progress,
    reset,
    isUploading:
      status === "stripping" ||
      status === "requesting" ||
      status === "uploading" ||
      status === "registering",
  };
}

// ── Canvas re-encode ─────────────────────────────────────────────────

async function reencodeAsJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("cannot decode image");
  });

  const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_DIMENSION);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d context unavailable");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("canvas.toBlob returned null"))),
      "image/jpeg",
      JPEG_QUALITY,
    );
  });
}

function fitWithin(
  sourceW: number,
  sourceH: number,
  maxDim: number,
): { width: number; height: number } {
  if (sourceW <= maxDim && sourceH <= maxDim) {
    return { width: sourceW, height: sourceH };
  }
  const ratio = sourceW > sourceH ? maxDim / sourceW : maxDim / sourceH;
  return {
    width: Math.round(sourceW * ratio),
    height: Math.round(sourceH * ratio),
  };
}

// ── PUT with progress ────────────────────────────────────────────────

/**
 * fetch() doesn't expose upload progress; XHR does. Small shim so the
 * UI can show an upload bar. Falls back to a 0/100 binary if xhr.upload
 * doesn't fire (older browsers).
 */
function putWithProgress(
  url: string,
  body: Blob,
  contentType: string,
  onProgress: (pct: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    });
    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`R2 PUT failed (${xhr.status})`));
      }
    });
    xhr.addEventListener("error", () => reject(new Error("R2 PUT network error")));
    xhr.addEventListener("abort", () => reject(new Error("R2 PUT aborted")));
    xhr.send(body);
  });
}
