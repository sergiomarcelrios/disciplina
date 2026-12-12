"use client";

import { useId, useState } from "react";

import { FooterBtns, Generating, ModalShell } from "@/components/primitives";
import { STACK_GOALS } from "@/lib/constants/stack";
import { colors } from "@/lib/design/colors";
import { useDesignStack, useSaveStack, type StackDesign } from "@/hooks/useStack";

/*
 * SupplementModal (task 9.4).
 *
 * Three-step flow:
 *   input     — pick 1+ goals.
 *   generating — streaming-ish spinner while Claude's tool-use returns.
 *   review    — show disclaimer + supplements list; Redesign or Save stack.
 *
 * Bloodwork is pulled server-side for the prompt — the modal doesn't
 * need to know about it beyond showing a hint that it'll be factored
 * when the design comes back with bloodworkUsed=true.
 */

type Step = "input" | "generating" | "review" | "error";

interface Props {
  onClose: () => void;
  onSaved?: () => void;
}

export function SupplementModal({ onClose, onSaved }: Props) {
  const titleId = useId();
  const [step, setStep] = useState<Step>("input");
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [design, setDesign] = useState<StackDesign | null>(null);

  const design$ = useDesignStack();
  const save$ = useSaveStack();

  const selectedGoals = Object.keys(selected).filter((k) => selected[k]);

  async function generate() {
    if (selectedGoals.length === 0) return;
    setStep("generating");
    try {
      const envelope = await design$.mutateAsync({ goals: selectedGoals });
      setDesign(envelope.data);
      setStep("review");
    } catch {
      setStep("error");
    }
  }

  async function adopt() {
    if (!design) return;
    try {
      await save$.mutateAsync({
        goals: design.goals,
        disclaimer: design.disclaimer,
        supplements: design.supplements,
      });
      onSaved?.();
      onClose();
    } catch {
      // Error banner covered by save$.isError below.
    }
  }

  return (
    <ModalShell onClose={onClose} labelledBy={titleId} wide>
      {step === "input" ? (
        <InputStep
          titleId={titleId}
          selected={selected}
          setSelected={setSelected}
          onCancel={onClose}
          onSubmit={generate}
          disabled={selectedGoals.length === 0}
        />
      ) : step === "generating" ? (
        <Generating label="assembling your stack…" sub="weighing evidence" />
      ) : step === "review" && design ? (
        <ReviewStep
          titleId={titleId}
          design={design}
          saving={save$.isPending}
          saveError={save$.isError}
          onRedesign={() => {
            setDesign(null);
            setStep("input");
          }}
          onAdopt={adopt}
        />
      ) : (
        <ErrorStep onRetry={() => setStep("input")} onClose={onClose} />
      )}
    </ModalShell>
  );
}

function InputStep({
  titleId,
  selected,
  setSelected,
  onCancel,
  onSubmit,
  disabled,
}: {
  titleId: string;
  selected: Record<string, boolean>;
  setSelected: (next: Record<string, boolean>) => void;
  onCancel: () => void;
  onSubmit: () => void;
  disabled: boolean;
}) {
  return (
    <div className="fade-in">
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
        Supplement stack
      </div>
      <h2
        id={titleId}
        className="serif"
        style={{ fontSize: 30, fontWeight: 300, margin: 0, letterSpacing: "-0.01em" }}
      >
        What are you optimizing for?
      </h2>
      <p
        className="serif"
        style={{ fontStyle: "italic", fontSize: 14, color: colors.textMuted, marginTop: 8 }}
      >
        Pick one to three. Bloodwork on file is factored in automatically.
      </p>

      <div style={{ marginTop: 28 }}>
        {STACK_GOALS.map((g) => {
          const isOn = !!selected[g.id];
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => setSelected({ ...selected, [g.id]: !isOn })}
              aria-pressed={isOn}
              style={{
                display: "block",
                width: "100%",
                background: "transparent",
                border: `1px solid ${isOn ? colors.accent : colors.rule}`,
                padding: "14px 18px",
                marginBottom: 10,
                cursor: "pointer",
                textAlign: "left",
                transition: "all 0.15s",
              }}
            >
              <div className="serif" style={{ fontSize: 16, color: colors.text }}>
                {g.label}
              </div>
              <div
                className="serif"
                style={{
                  fontSize: 13,
                  fontStyle: "italic",
                  color: colors.textMuted,
                  marginTop: 4,
                }}
              >
                {g.desc}
              </div>
            </button>
          );
        })}
      </div>

      <div
        style={{
          marginTop: 24,
          padding: 14,
          border: `1px solid ${colors.rule}`,
          background: colors.surface,
        }}
      >
        <div className="mono-label" style={{ color: colors.danger, marginBottom: 6 }}>
          Important
        </div>
        <div
          className="serif"
          style={{
            fontStyle: "italic",
            fontSize: 13,
            color: colors.textMuted,
            lineHeight: 1.5,
          }}
        >
          Educational only. Consult a physician before starting or changing any supplement.
        </div>
      </div>

      <FooterBtns
        onCancel={onCancel}
        onSubmit={onSubmit}
        submitLabel="Build stack →"
        submitDisabled={disabled}
      />
    </div>
  );
}

function ReviewStep({
  titleId,
  design,
  saving,
  saveError,
  onRedesign,
  onAdopt,
}: {
  titleId: string;
  design: StackDesign;
  saving: boolean;
  saveError: boolean;
  onRedesign: () => void;
  onAdopt: () => void;
}) {
  const goalLabels = design.goals
    .map((id) => STACK_GOALS.find((g) => g.id === id)?.label)
    .filter(Boolean);

  return (
    <div className="fade-in">
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
        Supplement stack
      </div>
      <h2
        id={titleId}
        className="serif"
        style={{ fontSize: 26, fontWeight: 300, margin: 0, letterSpacing: "-0.01em" }}
      >
        Your protocol
      </h2>
      <div
        className="mono-label"
        style={{ color: colors.textFaint, marginTop: 12, marginBottom: 16 }}
      >
        For · {goalLabels.join(" · ")}
        {design.bloodworkUsed ? " · factored with bloodwork" : ""}
      </div>

      <div
        style={{
          padding: 14,
          border: `1px solid ${colors.rule}`,
          background: colors.surface,
          marginBottom: 24,
        }}
      >
        <div className="mono-label" style={{ color: colors.danger, marginBottom: 6 }}>
          Not medical advice
        </div>
        <div
          className="serif"
          style={{
            fontStyle: "italic",
            fontSize: 13,
            color: colors.textMuted,
            lineHeight: 1.5,
          }}
        >
          {design.disclaimer}
        </div>
      </div>

      <div>
        {design.supplements.map((s, i) => {
          const ec =
            s.evidence === "strong"
              ? colors.accent
              : s.evidence === "moderate"
                ? colors.accentMuted
                : colors.textFaint;
          const evidenceLabel =
            s.evidence === "strong"
              ? "Strong"
              : s.evidence === "moderate"
                ? "Moderate"
                : "Emerging";
          return (
            <div
              key={`${s.name}-${i}`}
              style={{ padding: "16px 0", borderBottom: `1px solid ${colors.rule}` }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div className="serif" style={{ fontSize: 17, color: colors.text }}>
                  {s.name}
                  <span
                    className="serif"
                    style={{
                      fontStyle: "italic",
                      fontSize: 14,
                      color: colors.textMuted,
                      marginLeft: 12,
                    }}
                  >
                    {s.dose}
                  </span>
                  <span className="mono-label" style={{ color: colors.textFaint, marginLeft: 12 }}>
                    {s.timing}
                  </span>
                  {s.bloodworkDriven ? (
                    <span className="mono-label" style={{ color: colors.accent, marginLeft: 10 }}>
                      · lab-driven
                    </span>
                  ) : null}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span
                    style={{
                      display: "inline-block",
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      background: ec,
                    }}
                  />
                  <span className="mono-label" style={{ color: ec, fontSize: 9 }}>
                    {evidenceLabel}
                  </span>
                </div>
              </div>
              <div
                className="serif"
                style={{
                  fontStyle: "italic",
                  fontSize: 14,
                  color: colors.textMuted,
                  marginTop: 6,
                  lineHeight: 1.5,
                }}
              >
                {s.purpose}
              </div>
              {s.notes ? (
                <div
                  className="serif"
                  style={{
                    fontSize: 13,
                    color: colors.textFaint,
                    marginTop: 4,
                    lineHeight: 1.5,
                  }}
                >
                  {s.notes}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {saveError ? (
        <p
          role="alert"
          className="serif"
          style={{
            marginTop: 16,
            color: colors.danger,
            fontStyle: "italic",
            fontSize: 14,
          }}
        >
          Couldn&rsquo;t save the stack. Try again in a moment.
        </p>
      ) : null}

      <FooterBtns
        onCancel={onRedesign}
        cancelLabel="Redesign"
        onSubmit={onAdopt}
        submitLabel={saving ? "Saving…" : "Save stack →"}
        submitDisabled={saving}
      />
    </div>
  );
}

function ErrorStep({ onRetry, onClose }: { onRetry: () => void; onClose: () => void }) {
  return (
    <div className="fade-in">
      <div className="mono-label" style={{ color: colors.danger, marginBottom: 10 }}>
        Something went wrong
      </div>
      <p className="serif" style={{ fontSize: 14, color: colors.textMuted, fontStyle: "italic" }}>
        Claude didn&rsquo;t return a valid stack. Try again — usually it settles on a second
        attempt.
      </p>
      <FooterBtns
        onCancel={onClose}
        cancelLabel="Close"
        onSubmit={onRetry}
        submitLabel="Try again"
      />
    </div>
  );
}
