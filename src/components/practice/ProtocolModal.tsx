"use client";

import { useId, useState } from "react";

import { FooterBtns, Generating, LabeledTextarea, ModalShell } from "@/components/primitives";
import { PROTOCOL_TYPES, type ProtocolTypeDef } from "@/lib/constants/protocol";
import { colors } from "@/lib/design/colors";
import { useDesignProtocol, useSaveProtocol } from "@/hooks/useProtocol";
import type { ProtocolDesignResponse } from "@/lib/prompts/protocol-design";

/*
 * ProtocolModal (task 9.6).
 *
 * Four-step state machine:
 *   select   — pick protocol type (seven canonical kinds).
 *   input    — tune duration + optional context.
 *   generating — Claude designs.
 *   review   — accept (saves) or redesign (back to input).
 *
 * Error step reuses the shared ErrorStep shape for parity with
 * SupplementModal.
 */

type Step = "select" | "input" | "generating" | "review" | "error";

interface Props {
  onClose: () => void;
  onSaved?: () => void;
}

export function ProtocolModal({ onClose, onSaved }: Props) {
  const titleId = useId();
  const [step, setStep] = useState<Step>("select");
  const [selected, setSelected] = useState<ProtocolTypeDef | null>(null);
  const [durationDays, setDurationDays] = useState<number>(7);
  const [situation, setSituation] = useState("");
  const [design, setDesign] = useState<ProtocolDesignResponse | null>(null);

  const design$ = useDesignProtocol();
  const save$ = useSaveProtocol();

  function pickType(t: ProtocolTypeDef) {
    setSelected(t);
    setDurationDays(t.defaultDays);
    setStep("input");
  }

  async function generate() {
    if (!selected) return;
    setStep("generating");
    try {
      const envelope = await design$.mutateAsync({
        typeId: selected.id,
        durationDays,
        situation,
      });
      setDesign(envelope.data.design);
      setStep("review");
    } catch {
      setStep("error");
    }
  }

  async function adopt() {
    if (!selected || !design) return;
    try {
      await save$.mutateAsync({
        typeId: selected.id,
        durationDays,
        design,
        situation,
      });
      onSaved?.();
      onClose();
    } catch {
      // save$.isError renders the banner below.
    }
  }

  return (
    <ModalShell onClose={onClose} labelledBy={titleId} wide>
      {step === "select" ? (
        <SelectStep titleId={titleId} onPick={pickType} onCancel={onClose} />
      ) : step === "input" && selected ? (
        <InputStep
          titleId={titleId}
          selected={selected}
          durationDays={durationDays}
          setDurationDays={setDurationDays}
          situation={situation}
          setSituation={setSituation}
          onBack={() => setStep("select")}
          onSubmit={generate}
        />
      ) : step === "generating" ? (
        <Generating label="designing the protocol…" sub="phasing the days" />
      ) : step === "review" && design && selected ? (
        <ReviewStep
          titleId={titleId}
          selected={selected}
          durationDays={durationDays}
          design={design}
          saving={save$.isPending}
          saveError={save$.isError}
          onRedesign={() => setStep("input")}
          onAdopt={adopt}
        />
      ) : (
        <ErrorStep onRetry={() => setStep("input")} onClose={onClose} />
      )}
    </ModalShell>
  );
}

function SelectStep({
  titleId,
  onPick,
  onCancel,
}: {
  titleId: string;
  onPick: (t: ProtocolTypeDef) => void;
  onCancel: () => void;
}) {
  return (
    <div className="fade-in">
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
        Protocol
      </div>
      <h2
        id={titleId}
        className="serif"
        style={{ fontSize: 30, fontWeight: 300, margin: 0, letterSpacing: "-0.01em" }}
      >
        What are you doing?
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
        A protocol is time-bound. Deliberate, intense, finite.
      </p>
      <div style={{ marginTop: 28 }}>
        {PROTOCOL_TYPES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onPick(t)}
            style={{
              display: "block",
              width: "100%",
              background: "transparent",
              border: `1px solid ${colors.rule}`,
              padding: "16px 20px",
              marginBottom: 10,
              cursor: "pointer",
              textAlign: "left",
              transition: "all 0.15s",
            }}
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
                {t.label}
              </div>
              <div className="mono-label" style={{ color: colors.textFaint }}>
                default · {t.defaultDays} days
              </div>
            </div>
            <div
              className="serif"
              style={{
                fontSize: 13,
                color: colors.textMuted,
                fontStyle: "italic",
                marginTop: 4,
              }}
            >
              {t.desc}
            </div>
          </button>
        ))}
      </div>
      <FooterBtns onCancel={onCancel} />
    </div>
  );
}

function InputStep({
  titleId,
  selected,
  durationDays,
  setDurationDays,
  situation,
  setSituation,
  onBack,
  onSubmit,
}: {
  titleId: string;
  selected: ProtocolTypeDef;
  durationDays: number;
  setDurationDays: (n: number) => void;
  situation: string;
  setSituation: (s: string) => void;
  onBack: () => void;
  onSubmit: () => void;
}) {
  return (
    <div className="fade-in">
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
        Protocol · {selected.label}
      </div>
      <h2
        id={titleId}
        className="serif"
        style={{ fontSize: 26, fontWeight: 300, margin: 0, letterSpacing: "-0.01em" }}
      >
        Tune the shape.
      </h2>
      <div style={{ marginTop: 24, display: "flex", gap: 24, flexWrap: "wrap" }}>
        <div>
          <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 8 }}>
            Duration (days)
          </div>
          <input
            type="number"
            min={1}
            max={365}
            value={durationDays}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v) && v > 0) setDurationDays(Math.min(v, 365));
            }}
            aria-label="Duration in days"
            style={{
              background: "transparent",
              border: `1px solid ${colors.rule}`,
              color: colors.text,
              padding: "10px 14px",
              fontSize: 16,
              width: 100,
            }}
          />
        </div>
      </div>
      <div style={{ marginTop: 24 }}>
        <LabeledTextarea
          label="Context (optional)"
          value={situation}
          onChange={setSituation}
          rows={3}
        />
      </div>
      <FooterBtns onCancel={onBack} cancelLabel="Back" onSubmit={onSubmit} submitLabel="Design →" />
    </div>
  );
}

function ReviewStep({
  titleId,
  selected,
  durationDays,
  design,
  saving,
  saveError,
  onRedesign,
  onAdopt,
}: {
  titleId: string;
  selected: ProtocolTypeDef;
  durationDays: number;
  design: ProtocolDesignResponse;
  saving: boolean;
  saveError: boolean;
  onRedesign: () => void;
  onAdopt: () => void;
}) {
  return (
    <div className="fade-in">
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
        Protocol · {selected.label}
      </div>
      <h2
        id={titleId}
        className="serif"
        style={{
          fontSize: 26,
          fontWeight: 300,
          margin: 0,
          letterSpacing: "-0.01em",
          fontStyle: "italic",
        }}
      >
        {design.title}
      </h2>
      <div className="mono-label" style={{ color: colors.textFaint, marginTop: 12 }}>
        {durationDays} days · {design.phases.length} phase{design.phases.length === 1 ? "" : "s"}
      </div>

      <Block title="Principles">
        {design.principles.map((p, i) => (
          <Bullet key={i}>{p}</Bullet>
        ))}
      </Block>

      <Block title="Phases">
        {design.phases.map((p, i) => (
          <div key={i} style={{ marginBottom: 14 }}>
            <div className="mono-label" style={{ color: colors.accentMuted }}>
              {p.name} ({p.days})
            </div>
            <div style={{ marginTop: 6 }}>
              {p.practices.map((pr, j) => (
                <Bullet key={j}>{pr}</Bullet>
              ))}
            </div>
            {p.avoid.length > 0 ? (
              <div style={{ marginTop: 8 }}>
                <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 4 }}>
                  Avoid
                </div>
                {p.avoid.map((a, j) => (
                  <div
                    key={j}
                    className="serif"
                    style={{
                      fontSize: 13,
                      color: colors.textMuted,
                      fontStyle: "italic",
                      lineHeight: 1.5,
                      padding: "2px 0",
                    }}
                  >
                    {a}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </Block>

      <Block title="Success signals">
        {design.successSignals.map((s, i) => (
          <Bullet key={i}>{s}</Bullet>
        ))}
      </Block>

      {design.supplementAdditions.length > 0 ? (
        <Block title="Supplement additions">
          {design.supplementAdditions.map((s, i) => (
            <div
              key={i}
              style={{
                padding: "10px 0",
                borderBottom: `1px solid ${colors.rule}`,
              }}
            >
              <div className="serif" style={{ fontSize: 15, color: colors.text }}>
                {s.name}
                <span
                  className="serif"
                  style={{
                    fontStyle: "italic",
                    fontSize: 13,
                    color: colors.textMuted,
                    marginLeft: 10,
                  }}
                >
                  {s.dose}
                </span>
                <span className="mono-label" style={{ color: colors.textFaint, marginLeft: 10 }}>
                  {s.timing}
                </span>
              </div>
              <div
                className="serif"
                style={{
                  fontSize: 13,
                  color: colors.textFaint,
                  fontStyle: "italic",
                  marginTop: 4,
                }}
              >
                {s.purpose}
              </div>
            </div>
          ))}
        </Block>
      ) : null}

      {saveError ? (
        <p
          role="alert"
          className="serif"
          style={{ color: colors.danger, fontStyle: "italic", fontSize: 14, marginTop: 16 }}
        >
          Couldn&rsquo;t adopt the protocol. Try again in a moment.
        </p>
      ) : null}

      <FooterBtns
        onCancel={onRedesign}
        cancelLabel="Redesign"
        onSubmit={onAdopt}
        submitLabel={saving ? "Adopting…" : "Adopt protocol →"}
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
        Claude didn&rsquo;t return a valid protocol. Try again — it usually settles on a second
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

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 24 }}>
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 10 }}>
        {title}
      </div>
      <div>{children}</div>
    </div>
  );
}

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="serif"
      style={{
        fontSize: 14,
        color: colors.text,
        lineHeight: 1.6,
        padding: "4px 0",
        display: "flex",
        gap: 10,
      }}
    >
      <span style={{ color: colors.accentMuted, flexShrink: 0 }}>·</span>
      <span>{children}</span>
    </div>
  );
}
