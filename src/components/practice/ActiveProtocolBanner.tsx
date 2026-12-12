"use client";

import { colors } from "@/lib/design/colors";
import type { ProtocolRow } from "@/hooks/useProtocol";
import { getProtocolStatus } from "@/lib/helpers/protocol-status";

/*
 * ActiveProtocolBanner (task 9.6).
 *
 * Two renderings:
 *   complete — "X days done, close out or begin another."
 *   active   — day N of M, current phase practices, things to avoid.
 *
 * The `onEnd` handler is how a user closes the protocol (either from
 * Today's banner or from ProtocolSection on Practice). Calling the
 * DELETE /api/protocol endpoint completes the active row.
 */

interface Props {
  protocol: ProtocolRow;
  onEnd?: () => void;
  ending?: boolean;
}

export function ActiveProtocolBanner({ protocol, onEnd, ending }: Props) {
  const status = getProtocolStatus({
    id: protocol.id,
    type: protocol.type,
    title: protocol.title,
    startedAt: protocol.startedAt,
    completedAt: protocol.completedAt,
    archivedAt: protocol.archivedAt,
    durationDays: protocol.durationDays,
    content: protocol.content,
  });

  if (status.complete) {
    return (
      <div
        style={{
          marginBottom: 48,
          padding: 24,
          border: `1px solid ${colors.rule}`,
          background: colors.surface,
        }}
      >
        <div className="mono-label" style={{ color: colors.accent, marginBottom: 8 }}>
          Protocol complete
        </div>
        <div
          className="serif"
          style={{ fontSize: 20, margin: 0, fontStyle: "italic", color: colors.text }}
        >
          {protocol.title}
        </div>
        <div
          className="serif"
          style={{
            fontSize: 14,
            color: colors.textMuted,
            fontStyle: "italic",
            marginTop: 8,
          }}
        >
          {protocol.durationDays} days of intention. Return to baseline, or begin another.
        </div>
        {onEnd ? (
          <button
            type="button"
            onClick={onEnd}
            disabled={ending}
            className="mono-label"
            style={{
              marginTop: 16,
              background: "transparent",
              border: `1px solid ${colors.rule}`,
              color: colors.text,
              padding: "10px 18px",
              cursor: ending ? "wait" : "pointer",
            }}
          >
            Close out
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <section
      style={{
        marginBottom: 48,
        padding: 24,
        border: `1px solid ${colors.ruleLight}`,
        background: colors.surface,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <div className="mono-label" style={{ color: colors.accent }}>
          Protocol · day {status.dayNum} of {protocol.durationDays}
        </div>
        {onEnd ? (
          <button
            type="button"
            onClick={onEnd}
            disabled={ending}
            className="mono-label"
            style={{
              background: "none",
              border: "none",
              color: colors.textFaint,
              cursor: ending ? "wait" : "pointer",
              padding: 0,
              textDecoration: "underline",
              textUnderlineOffset: 4,
            }}
          >
            End protocol
          </button>
        ) : null}
      </div>

      <h2
        className="serif"
        style={{
          fontSize: 22,
          fontWeight: 400,
          margin: "6px 0 0",
          fontStyle: "italic",
          color: colors.text,
        }}
      >
        {protocol.title}
      </h2>

      {status.phase ? (
        <>
          <div
            className="mono-label"
            style={{ color: colors.accentMuted, marginTop: 20, marginBottom: 10 }}
          >
            Phase · {status.phase.name} ({status.phase.days})
          </div>
          {status.phase.practices.length > 0 ? (
            <div style={{ marginTop: 12 }}>
              {status.phase.practices.map((p, i) => (
                <div
                  key={i}
                  className="serif"
                  style={{
                    fontSize: 15,
                    color: colors.text,
                    lineHeight: 1.6,
                    padding: "6px 0",
                    display: "flex",
                    gap: 10,
                  }}
                >
                  <span style={{ color: colors.accentMuted, flexShrink: 0 }}>·</span>
                  <span>{p}</span>
                </div>
              ))}
            </div>
          ) : null}
          {status.phase.avoid.length > 0 ? (
            <div style={{ marginTop: 16 }}>
              <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 6 }}>
                Avoid
              </div>
              {status.phase.avoid.map((a, i) => (
                <div
                  key={i}
                  className="serif"
                  style={{
                    fontSize: 14,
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
        </>
      ) : null}
    </section>
  );
}
