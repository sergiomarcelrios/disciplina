"use client";

import { useId, useMemo, useState } from "react";

import { ReviewPrompt } from "@/components/ReviewPrompt";
import { FooterBtns, ModalShell } from "@/components/primitives";
import { useSaveDailyReview } from "@/hooks/useReviewMutations";
import { colors } from "@/lib/design/colors";

/*
 * Daily evening review (task 6.10). Three free-text prompts.
 *
 * Validation: at least one field must be non-empty (matches the
 * server's refine). Editable after save — the parent passes the
 * existing review as `existing`, and the upsert API handles the
 * "now we're updating, not creating" path transparently.
 */

interface ExistingDailyReview {
  didWell: string | null;
  fellShort: string | null;
  tomorrow: string | null;
}

interface ReviewModalProps {
  /** YYYY-MM-DD in user's TZ. Parent computes via dateKeyFor. */
  dateKey: string;
  existing?: ExistingDailyReview | null;
  onClose: () => void;
  /** Optional success callback — fires after save resolves. */
  onSaved?: () => void;
}

export function ReviewModal({ dateKey, existing, onClose, onSaved }: ReviewModalProps) {
  const titleId = useId();
  const [didWell, setDidWell] = useState(existing?.didWell ?? "");
  const [fellShort, setFellShort] = useState(existing?.fellShort ?? "");
  const [tomorrow, setTomorrow] = useState(existing?.tomorrow ?? "");
  const save = useSaveDailyReview();

  const canSubmit = useMemo(
    () => [didWell, fellShort, tomorrow].some((v) => v.trim().length > 0),
    [didWell, fellShort, tomorrow],
  );

  const handleSubmit = async () => {
    if (!canSubmit) return;
    await save.mutateAsync({ dateKey, didWell, fellShort, tomorrow });
    onSaved?.();
    onClose();
  };

  return (
    <ModalShell onClose={onClose} wide labelledBy={titleId}>
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
        Evening review
      </div>
      <h2
        id={titleId}
        className="serif"
        style={{
          fontSize: 30,
          fontWeight: 300,
          margin: 0,
          letterSpacing: "-0.01em",
          color: colors.text,
        }}
      >
        Three questions
      </h2>
      <p
        className="serif"
        style={{
          fontStyle: "italic",
          fontSize: 14,
          color: colors.textMuted,
          marginTop: 8,
        }}
      >
        A minute, no more. The point is the ritual.
      </p>

      <ReviewPrompt
        label="What did I do well today?"
        value={didWell}
        onChange={setDidWell}
        autoFocus
      />
      <ReviewPrompt label="Where did I fall short?" value={fellShort} onChange={setFellShort} />
      <ReviewPrompt
        label="What will I do better tomorrow?"
        value={tomorrow}
        onChange={setTomorrow}
      />

      {save.isError && (
        <p
          className="serif"
          style={{
            marginTop: 16,
            fontSize: 13,
            color: colors.danger,
            fontStyle: "italic",
          }}
        >
          Save failed: {save.error.message}
        </p>
      )}

      <FooterBtns
        onCancel={onClose}
        onSubmit={handleSubmit}
        submitLabel={save.isPending ? "Saving…" : "Commit"}
        submitDisabled={!canSubmit || save.isPending}
      />
    </ModalShell>
  );
}
