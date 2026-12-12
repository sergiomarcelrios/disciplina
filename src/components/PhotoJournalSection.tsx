"use client";

import { useRef, useState } from "react";
import dynamic from "next/dynamic";

import { colors } from "@/lib/design/colors";
import { usePhotoUpload } from "@/hooks/usePhotoUpload";
import { usePhotos, type PhotoListItem } from "@/hooks/usePhotos";

/*
 * Photo journal (task 6.13). Grid surface + Add-photo affordance.
 * Opens PhotoLightbox on cell click; lightbox handles note edit +
 * delete via usePhotoMutations.
 *
 * Grid sizing: 3 per row at desktop, 2 at tablet, 1 at phone — CSS
 * grid with `repeat(auto-fill, minmax(140px, 1fr))`. Each cell is a
 * square aspect-ratio, object-fit cover — same rhythm as the
 * prototype.
 *
 * Empty state: "No photos yet" copy + the same Add-photo button —
 * gives the surface a single, unambiguous call to action whether the
 * grid is populated or not.
 */

const PhotoLightbox = dynamic(() => import("./PhotoLightbox").then((m) => m.PhotoLightbox), {
  ssr: false,
});

export function PhotoJournalSection() {
  const photos = usePhotos();
  const upload = usePhotoUpload();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [openPhoto, setOpenPhoto] = useState<PhotoListItem | null>(null);

  const items = photos.data?.data.photos ?? [];

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Clear the input so picking the same file twice in a row re-fires.
    e.target.value = "";
    try {
      await upload.upload({ file });
    } catch {
      // The hook already set status="error" + error message.
    }
  };

  return (
    <section
      style={{
        marginBottom: 48,
        paddingBottom: 40,
        borderBottom: `1px solid ${colors.rule}`,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          marginBottom: 24,
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <div>
          <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 4 }}>
            Photo journal
          </div>
          <div
            className="serif"
            style={{ fontStyle: "italic", fontSize: 14, color: colors.textMuted }}
          >
            the body of the practice, in images
          </div>
        </div>
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={upload.isUploading}
          type="button"
          className="mono-label"
          style={{
            background: "transparent",
            border: `1px solid ${items.length === 0 ? colors.accent : colors.rule}`,
            color: items.length === 0 ? colors.accent : colors.text,
            padding: "10px 18px",
            cursor: upload.isUploading ? "wait" : "pointer",
          }}
        >
          {upload.isUploading ? labelFor(upload.status, upload.progress) : "Add a photo →"}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={onPick}
          style={{ display: "none" }}
        />
      </div>

      {upload.error && (
        <div
          className="serif"
          style={{
            fontStyle: "italic",
            fontSize: 14,
            color: colors.danger,
            padding: "12px 0",
          }}
        >
          {upload.error}
        </div>
      )}

      {items.length === 0 ? (
        <div
          className="serif"
          style={{
            fontStyle: "italic",
            fontSize: 15,
            color: colors.textFaint,
            padding: "12px 0",
            lineHeight: 1.5,
          }}
        >
          No photos yet. The journal keeps what the data doesn&apos;t — a rep hit, a trail run, a
          meal cooked, a page filled.
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
            gap: 8,
          }}
        >
          {items.map((photo) => (
            <button
              key={photo.id}
              onClick={() => setOpenPhoto(photo)}
              type="button"
              aria-label={photo.note || `Photo taken ${photo.dateKey}`}
              style={{
                position: "relative",
                aspectRatio: "1 / 1",
                background: colors.surface,
                border: "none",
                padding: 0,
                cursor: "pointer",
                overflow: "hidden",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element --
                   see PhotoLightbox for the presigned-URL rationale.
                   Thumbnails here are also pre-sized via aspect-ratio
                   CSS + object-fit, so next/image's optimizer adds
                   little value for the rotation cost. */}
              <img
                src={photo.thumbnailUrl ?? photo.displayUrl}
                alt={photo.note || ""}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  display: "block",
                }}
              />
            </button>
          ))}
        </div>
      )}

      {openPhoto && (
        <PhotoLightbox key={openPhoto.id} photo={openPhoto} onClose={() => setOpenPhoto(null)} />
      )}
    </section>
  );
}

function labelFor(status: ReturnType<typeof usePhotoUpload>["status"], progress: number): string {
  switch (status) {
    case "stripping":
      return "Stripping EXIF…";
    case "requesting":
      return "Requesting URL…";
    case "uploading":
      return `Uploading ${progress}%…`;
    case "registering":
      return "Saving…";
    default:
      return "Add a photo →";
  }
}
