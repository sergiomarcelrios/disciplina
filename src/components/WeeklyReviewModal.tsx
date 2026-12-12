"use client";

import { useId, useMemo, useState } from "react";

import { ReviewPrompt } from "@/components/ReviewPrompt";
import { FooterBtns, ModalShell } from "@/components/primitives";
import { useSaveWeeklyReview } from "@/hooks/useReviewMutations";
import { WEEKLY_PROMPTS } from "@/lib/constants/weekly-prompts";
import { colors } from "@/lib/design/colors";
import { formatWeekLabel } from "@/lib/helpers/dates";

/*
 * Weekly review (task 6.10). One ReviewPrompt per WEEKLY_PROMPTS
 * entry. Validation: at least one prompt has a non-empty answer.
 *
 * Answers are stored in a `Record<string, string>` keyed by the
 * exact prompt strings — never reword in place (see weekly-prompts.ts
 * for the rationale).
 */

interface WeeklyReviewModalProps {
  /** ISO Monday "YYYY-MM-DD" in user's TZ. Parent computes via weekKeyFor. */
  weekKey: string;
  existing?: { answers: Record<string, string> } | null;
  onClose: () => void;
  onSaved?: () => void;
}

export function WeeklyReviewModal({ weekKey, existing, onClose, onSaved }: WeeklyReviewModalProps) {
  const titleId = useId();
  const [answers, setAnswers] = useState<Record<string, string>>(existing?.answers ?? {});
  const save = useSaveWeeklyReview();

  const update = (prompt: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [prompt]: value }));
  };

  const canSubmit = useMemo(
    () => Object.values(answers).some((v) => v.trim().length > 0),
    [answers],
  );

  const handleSubmit = async () => {
    if (!canSubmit) return;
    await save.mutateAsync({ weekKey, answers });
    onSaved?.();
    onClose();
  };

  return (
    <ModalShell onClose={onClose} wide labelledBy={titleId}>
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
        Weekly review · {formatWeekLabel(weekKey)}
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
        Five questions
      </h2>
      <p
        className="serif"
        style={{
          fontStyle: "italic",
          fontSize: 14,
          color: colors.textMuted,
          marginTop: 8,
          lineHeight: 1.5,
        }}
      >
        Fifteen minutes. The compounding loop — longer than nightly, slower than the month. This is
        where the week comes into focus.
      </p>

      {WEEKLY_PROMPTS.map((q, i) => (
        <ReviewPrompt
          key={q}
          label={q}
          value={answers[q] ?? ""}
          onChange={(v) => update(q, v)}
          autoFocus={i === 0}
        />
      ))}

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
        submitLabel={save.isPending ? "Saving…" : "Commit the week →"}
        submitDisabled={!canSubmit || save.isPending}
      />
    </ModalShell>
  );
}
