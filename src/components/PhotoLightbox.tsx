"use client";

import { useState } from "react";

import { ModalShell } from "@/components/primitives";
import { colors } from "@/lib/design/colors";
import { usePhotoMutations, type PhotoListItem } from "@/hooks/usePhotos";

/*
 * PhotoLightbox (task 6.13). Full-size view + note edit on blur +
 * delete. Mirrors the prototype's lightbox shape (the original prototype
 * disciplina.tsx — photo viewing surface).
 *
 * Note editing is deliberately eager — no explicit Save. The caller
 * PATCHes when the user blurs the textarea or presses Cmd+Enter,
 * keeping the flow calm: type, leave, it's saved. Matches the app's
 * review-modal pattern.
 *
 * Delete requires confirmation since it's destructive (row + R2
 * object both gone). Two-step confirm mirrors ProfileSection's redo.
 *
 * Parents must pass `key={photo.id}` so switching photos remounts —
 * we don't sync draftNote from props via useEffect because that's
 * an eslint-flagged setState-in-effect anti-pattern.
 */

interface PhotoLightboxProps {
  photo: PhotoListItem;
  onClose: () => void;
}

export function PhotoLightbox({ photo, onClose }: PhotoLightboxProps) {
  const { updateNote, deletePhoto } = usePhotoMutations();
  const [draftNote, setDraftNote] = useState(photo.note);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const commitNote = () => {
    const trimmed = draftNote.trim();
    if (trimmed === photo.note) return;
    updateNote.mutate({ id: photo.id, note: trimmed });
  };

  const handleDelete = () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    deletePhoto.mutate(photo.id, {
      onSuccess: () => onClose(),
    });
  };

  return (
    <ModalShell onClose={onClose} labelledBy={`photo-${photo.id}-title`} wide>
      <div style={{ padding: "16px 0" }}>
        <div
          id={`photo-${photo.id}-title`}
          className="mono-label"
          style={{ color: colors.accent, marginBottom: 12 }}
        >
          Photo · {photo.dateKey}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element --
             next/image doesn't fit cleanly here: R2 presigned URLs
             rotate every 5min so the Image optimizer's URL-keyed cache
             thrashes, and the images are already client-re-encoded
             to 1200px at q=0.85. Plain <img> is the right tool for
             this one-off lightbox. */}
        <img
          src={photo.displayUrl}
          alt={photo.note || "Photo"}
          style={{
            display: "block",
            maxWidth: "100%",
            maxHeight: "70vh",
            margin: "0 auto",
          }}
        />
        <div style={{ marginTop: 20 }}>
          <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 6 }}>
            Note
          </div>
          <textarea
            value={draftNote}
            onChange={(e) => setDraftNote(e.target.value)}
            onBlur={commitNote}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                commitNote();
                e.currentTarget.blur();
              }
            }}
            placeholder="Add a note…"
            rows={3}
            className="serif"
            style={{
              width: "100%",
              background: colors.surface,
              border: `1px solid ${colors.rule}`,
              color: colors.text,
              padding: "10px 12px",
              fontSize: 15,
              fontStyle: "italic",
              lineHeight: 1.5,
              resize: "vertical",
            }}
          />
        </div>

        <div
          style={{
            marginTop: 20,
            paddingTop: 16,
            borderTop: `1px solid ${colors.rule}`,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          {confirmDelete ? (
            <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <span className="mono-label" style={{ color: colors.danger }}>
                Delete this photo?
              </span>
              <button
                onClick={handleDelete}
                type="button"
                className="mono-label"
                disabled={deletePhoto.isPending}
                style={{
                  background: colors.danger,
                  border: `1px solid ${colors.danger}`,
                  color: colors.bg,
                  padding: "6px 12px",
                  cursor: deletePhoto.isPending ? "wait" : "pointer",
                }}
              >
                {deletePhoto.isPending ? "Deleting…" : "Yes, delete"}
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                type="button"
                className="mono-label"
                style={{
                  background: "transparent",
                  border: "none",
                  color: colors.textMuted,
                  cursor: "pointer",
                }}
              >
                cancel
              </button>
            </div>
          ) : (
            <button
              onClick={handleDelete}
              type="button"
              className="mono-label"
              style={{
                background: "none",
                border: "none",
                color: colors.textFaint,
                cursor: "pointer",
                padding: 0,
                textDecoration: "underline",
                textDecorationColor: colors.ruleLight,
                textUnderlineOffset: 4,
              }}
            >
              Delete photo
            </button>
          )}
          <button
            onClick={onClose}
            type="button"
            className="mono-label"
            style={{
              background: "transparent",
              border: `1px solid ${colors.rule}`,
              color: colors.text,
              padding: "10px 18px",
              cursor: "pointer",
            }}
          >
            Close
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
