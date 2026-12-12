"use client";

import { useId, useMemo, useState } from "react";

import { FooterBtns, Generating, ModalShell } from "@/components/primitives";
import { useCreateHabit } from "@/hooks/useHabitMutations";
import {
  useCreateIdentity,
  useNewIdentityHabits,
  type HabitSuggestion,
} from "@/hooks/useIdentityMutations";
import { colors } from "@/lib/design/colors";
import { describeFrequency } from "@/lib/helpers/frequency";

/*
 * NewIdentityModal (task 5.4) — multi-step flow:
 *
 *   1. input      — user types the identity name → "Shape the path →" CTA
 *   2. generating — calling Claude (suggest_habits tool, D8)
 *   3. review     — checkbox list of 3-5 suggested habits + How details
 *   4. error      — anything goes wrong → Retry / Close
 *
 * Commit on "Adopt N habits →":
 *   - createIdentity (POST /api/identities)
 *   - for each chosen habit: createHabit with identityIds=[newId]
 *
 * Habit creation uses Promise.allSettled instead of Promise.all so a single
 * failed habit doesn't abort the batch — the identity + the rest survive,
 * the BecomingPage shows partial success on next render, and the user can
 * recover via the inline edit flow rather than re-running the AI call.
 *
 * The two writes are NOT a transaction. There's no /api/identities-with-
 * habits endpoint (deferred — would couple identity to habit creation).
 * Worst-case partial state: identity exists, no habits — user sees an
 * empty identity in Becoming, manually adds via Edit. Acceptable for v1.
 */

type Step = "input" | "generating" | "review" | "error";

export function NewIdentityModal({ onClose }: { onClose: () => void }) {
  const titleId = useId();
  const [step, setStep] = useState<Step>("input");
  const [identityName, setIdentityName] = useState("");
  const [suggestions, setSuggestions] = useState<HabitSuggestion[]>([]);
  const [selected, setSelected] = useState<boolean[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const suggest = useNewIdentityHabits();
  const createIdentity = useCreateIdentity();
  const createHabit = useCreateHabit();

  const trimmedName = identityName.trim();
  const chosenCount = useMemo(() => selected.filter(Boolean).length, [selected]);

  const startGenerate = async () => {
    if (!trimmedName) return;
    setStep("generating");
    setErrorMsg(null);
    try {
      const env = await suggest.mutateAsync({ identityName: trimmedName });
      const habits = env.data.habits;
      setSuggestions(habits);
      // Default everything selected — fewer clicks for the common path.
      setSelected(habits.map(() => true));
      setStep("review");
    } catch (err) {
      setErrorMsg(humanizeError(err));
      setStep("error");
    }
  };

  const commit = async () => {
    const chosen = suggestions.filter((_, i) => selected[i]);
    if (chosen.length === 0) return;

    try {
      const idEnvelope = await createIdentity.mutateAsync({ name: trimmedName });
      const identityId = idEnvelope.data.identity.id;

      const results = await Promise.allSettled(
        chosen.map((h) =>
          createHabit.mutateAsync({
            name: h.name,
            identityIds: [identityId],
            type: h.type,
            unit: h.unit ?? null,
            target: h.target ?? null,
            frequency: h.frequency,
            why: h.why,
            howToStart: h.howToStart,
            keepGoing: h.keepGoing,
            durationMinutes: h.durationMinutes ?? null,
          }),
        ),
      );

      const failed = results.filter((r) => r.status === "rejected").length;
      if (failed > 0 && failed < results.length) {
        // Partial success: identity created, some habits created, some
        // failed. Surface but still close — the Becoming view will show
        // the partial result and the user can add the missing ones.
        setErrorMsg(
          `Saved ${results.length - failed} of ${results.length} habits — the others can be added from the Becoming view.`,
        );
        setStep("error");
        return;
      }
      if (failed === results.length) {
        setErrorMsg(
          `Identity "${trimmedName}" was created but no habits were saved. Add them manually from the Becoming view.`,
        );
        setStep("error");
        return;
      }
      onClose();
    } catch (err) {
      setErrorMsg(humanizeError(err));
      setStep("error");
    }
  };

  const toggle = (i: number) => {
    setSelected((s) => s.map((v, idx) => (idx === i ? !v : v)));
  };

  return (
    <ModalShell onClose={onClose} wide labelledBy={titleId}>
      {step === "input" && (
        <div className="fade-in">
          <div className="mono-label" style={{ color: colors.accent, marginBottom: 16 }}>
            An identity
          </div>
          <h2
            id={titleId}
            className="serif"
            style={{
              fontSize: 30,
              fontWeight: 300,
              margin: 0,
              letterSpacing: "-0.02em",
              lineHeight: 1.2,
              color: colors.text,
            }}
          >
            You are what you repeatedly do,
            <br />
            <span style={{ fontStyle: "italic" }}>become who you want to be</span>
          </h2>
          <p
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 15,
              color: colors.textMuted,
              marginTop: 12,
              lineHeight: 1.5,
            }}
          >
            Write it plainly. &ldquo;Someone who reads.&rdquo; &ldquo;A person with a strong
            body.&rdquo; &ldquo;Calm in the mornings.&rdquo;
          </p>
          <input
            autoFocus
            value={identityName}
            onChange={(e) => setIdentityName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") startGenerate();
            }}
            placeholder="someone who…"
            aria-label="Identity name"
            className="serif"
            style={{
              width: "100%",
              background: "transparent",
              border: "none",
              borderBottom: `1px solid ${colors.rule}`,
              color: colors.text,
              fontSize: 22,
              fontStyle: "italic",
              padding: "16px 0",
              marginTop: 32,
              outline: "none",
            }}
          />
          <FooterBtns
            onCancel={onClose}
            onSubmit={startGenerate}
            submitLabel="Shape the path →"
            submitDisabled={!trimmedName}
          />
        </div>
      )}

      {step === "generating" && (
        <Generating
          label={`shaping the path to "${trimmedName}"…`}
          sub="drawing from habit science and classical wisdom"
        />
      )}

      {step === "review" && (
        <div className="fade-in">
          <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
            The path to becoming
          </div>
          <h2
            id={titleId}
            className="serif"
            style={{
              fontSize: 32,
              fontWeight: 300,
              margin: 0,
              letterSpacing: "-0.01em",
              fontStyle: "italic",
              color: colors.text,
            }}
          >
            {trimmedName}
          </h2>
          <p
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 14,
              color: colors.textMuted,
              marginTop: 12,
            }}
          >
            Choose which to adopt. You can edit, pause, or expand their tagging later.
          </p>
          <div style={{ marginTop: 32 }}>
            {suggestions.map((h, i) => (
              <SuggestionRow
                key={i}
                habit={h}
                checked={selected[i] ?? false}
                onToggle={() => toggle(i)}
              />
            ))}
          </div>
          <FooterBtns
            onCancel={onClose}
            onSubmit={commit}
            submitLabel={`Adopt ${chosenCount} habit${chosenCount === 1 ? "" : "s"} →`}
            submitDisabled={chosenCount === 0 || createIdentity.isPending || createHabit.isPending}
          />
        </div>
      )}

      {step === "error" && (
        <div className="fade-in">
          <div
            className="mono-label"
            style={{ color: colors.accentMuted, marginBottom: 16 }}
            id={titleId}
          >
            Something went wrong
          </div>
          <p
            className="serif"
            style={{
              fontSize: 16,
              color: colors.text,
              fontStyle: "italic",
              lineHeight: 1.5,
            }}
          >
            {errorMsg ?? "Unknown error."}
          </p>
          <FooterBtns
            onCancel={onClose}
            cancelLabel="Close"
            onSubmit={() => {
              setStep("input");
              setErrorMsg(null);
            }}
            submitLabel="Try again"
          />
        </div>
      )}
    </ModalShell>
  );
}

function SuggestionRow({
  habit,
  checked,
  onToggle,
}: {
  habit: HabitSuggestion;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <div style={{ padding: "20px 0", borderTop: `1px solid ${colors.rule}` }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          aria-label={`Adopt ${habit.name}`}
          style={{ marginTop: 6, accentColor: colors.accent }}
        />
        <div style={{ flex: 1 }}>
          <div className="serif" style={{ fontSize: 18, color: colors.text }}>
            {habit.name}
            {habit.type === "quantitative" && habit.target && (
              <span className="mono-label" style={{ marginLeft: 12, color: colors.textFaint }}>
                target · {habit.target}
                {habit.unit ? ` ${habit.unit}` : ""}
              </span>
            )}
            <span className="mono-label" style={{ marginLeft: 12, color: colors.accentMuted }}>
              {describeFrequency(habit.frequency)}
            </span>
          </div>
          <div
            className="serif"
            style={{
              fontStyle: "italic",
              fontSize: 14,
              color: colors.textMuted,
              marginTop: 8,
              lineHeight: 1.5,
            }}
          >
            {habit.why}
          </div>
          <details style={{ marginTop: 12 }}>
            <summary
              className="mono-label"
              style={{ color: colors.accentMuted, cursor: "pointer" }}
            >
              How to begin →
            </summary>
            <div style={{ marginTop: 12, paddingLeft: 12, borderLeft: `1px solid ${colors.rule}` }}>
              <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 6 }}>
                The first weeks
              </div>
              <div className="serif" style={{ fontSize: 14, color: colors.text, lineHeight: 1.6 }}>
                {habit.howToStart}
              </div>
              <div
                className="mono-label"
                style={{ color: colors.textFaint, marginTop: 14, marginBottom: 6 }}
              >
                Keeping it alive
              </div>
              <div className="serif" style={{ fontSize: 14, color: colors.text, lineHeight: 1.6 }}>
                {habit.keepGoing}
              </div>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}

function humanizeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  // The HttpError carried by useIdentityMutations exposes .status — give a
  // more specific message for the few cases the UI can recover from.
  const e = err as Error & { status?: number };
  if (e.status === 429) {
    return "You've used your hourly allowance for AI suggestions. Wait a few minutes and try again.";
  }
  if (e.status === 503) {
    return "Disciplina's AI service isn't reachable right now. Try again shortly.";
  }
  if (e.status === 502) {
    return "The model returned an unexpected shape. Try again — usually a one-shot.";
  }
  return e.message;
}
