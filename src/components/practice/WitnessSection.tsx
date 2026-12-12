"use client";

import { useId, useState } from "react";

import {
  EmptyNote,
  FooterBtns,
  LabeledTextarea,
  ModalBtn,
  ModalShell,
} from "@/components/primitives";
import { WITNESS_PRESETS, type WitnessPresetId } from "@/lib/constants/witness";
import { colors } from "@/lib/design/colors";
import {
  useConnectWitness,
  useDisconnectWitness,
  useNudges,
  useSendNudge,
  useWitness,
  useWitnessView,
} from "@/hooks/useWitness";
import { useCreateWitnessInvite } from "@/hooks/useWitnessInvite";
import { useNudgeStream } from "@/hooks/useNudgeStream";

/*
 * WitnessSection (task 9.7).
 *
 * Empty state invites the user to pick a mock witness. Connected
 * state shows the active witness card + a "Send a nudge" link that
 * opens the exchange modal (inbound + outbound). The four privacy-
 * safe view fields are rendered on the connected card so the user
 * can audit-by-eye exactly what the witness sees.
 */

type ModalKind = "connect" | "view" | null;

export function WitnessSection() {
  const [modal, setModal] = useState<ModalKind>(null);
  const witnessQ = useWitness();
  const viewQ = useWitnessView();
  const witness = witnessQ.data?.data.witness ?? null;
  const view = viewQ.data?.data.view ?? null;

  return (
    <section
      style={{
        marginBottom: 56,
        paddingBottom: 40,
        borderBottom: `1px solid ${colors.rule}`,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          marginBottom: 12,
          gap: 16,
        }}
      >
        <div>
          <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 4 }}>
            Witness
          </div>
          <div
            className="serif"
            style={{ fontSize: 14, fontStyle: "italic", color: colors.textMuted }}
          >
            {witness ? `connected · ${witness.name} ${witness.handle}` : "nobody watching"}
          </div>
        </div>
        {witness ? (
          <button
            type="button"
            onClick={() => setModal("view")}
            className="mono-label"
            style={{
              background: "transparent",
              border: "none",
              color: colors.textMuted,
              cursor: "pointer",
              padding: 0,
            }}
          >
            Open exchange
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setModal("connect")}
            className="mono-label"
            style={{
              background: "transparent",
              border: "none",
              color: colors.accent,
              cursor: "pointer",
              padding: 0,
            }}
          >
            Connect a witness →
          </button>
        )}
      </div>

      {!witness ? (
        <EmptyNote text="One person who can see the shape of your practice — four numbers, no content. The witness is the quiet asymmetric pressure that makes consistency easier. Connect a stand-in while we build the real handshake." />
      ) : (
        <div
          style={{
            padding: 16,
            border: `1px solid ${colors.rule}`,
            background: colors.surface,
          }}
        >
          {witness.currentSignal ? (
            <div
              className="serif"
              style={{
                fontSize: 14,
                fontStyle: "italic",
                color: colors.textMuted,
                marginBottom: 12,
              }}
            >
              {witness.currentSignal}
            </div>
          ) : null}
          {view ? <ViewFields view={view} /> : null}
        </div>
      )}

      {modal === "connect" ? (
        <ConnectWitnessModal onClose={() => setModal(null)} onConnected={() => setModal("view")} />
      ) : null}
      {modal === "view" && witness ? <WitnessExchangeModal onClose={() => setModal(null)} /> : null}
    </section>
  );
}

function ViewFields({
  view,
}: {
  view: {
    identities: string[];
    consistency7d: number;
    reviewedToday: boolean;
    lastWeeklyReviewExists: boolean;
  };
}) {
  return (
    <dl
      style={{
        display: "grid",
        gridTemplateColumns: "auto 1fr",
        gap: "8px 16px",
        margin: 0,
      }}
    >
      <Term>Identities</Term>
      <Detail>{view.identities.join(" · ")}</Detail>
      <Term>Consistency · 7d</Term>
      <Detail>{view.consistency7d}%</Detail>
      <Term>Reviewed today</Term>
      <Detail>{view.reviewedToday ? "yes" : "no"}</Detail>
      <Term>Weekly review on file</Term>
      <Detail>{view.lastWeeklyReviewExists ? "yes" : "no"}</Detail>
    </dl>
  );
}

function Term({ children }: { children: React.ReactNode }) {
  return (
    <dt className="mono-label" style={{ color: colors.textFaint }}>
      {children}
    </dt>
  );
}

function Detail({ children }: { children: React.ReactNode }) {
  return (
    <dd
      className="serif"
      style={{ margin: 0, color: colors.text, fontStyle: "italic", fontSize: 14 }}
    >
      {children}
    </dd>
  );
}

function ConnectWitnessModal({
  onClose,
  onConnected,
}: {
  onClose: () => void;
  onConnected: () => void;
}) {
  const titleId = useId();
  const connect$ = useConnectWitness();

  async function pick(presetId: WitnessPresetId) {
    await connect$.mutateAsync({ presetId });
    onConnected();
  }

  return (
    <ModalShell onClose={onClose} labelledBy={titleId} wide>
      <div className="fade-in">
        <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
          Witness
        </div>
        <h2
          id={titleId}
          className="serif"
          style={{ fontSize: 26, fontWeight: 300, margin: 0, letterSpacing: "-0.01em" }}
        >
          Who&rsquo;s watching?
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
          Invite a real person, or pick a stand-in. Either way they see the same four numbers —
          nothing else.
        </p>
        <InvitePanel />
        <div
          className="mono-label"
          style={{
            color: colors.textFaint,
            marginTop: 28,
            marginBottom: 10,
            fontSize: 9,
          }}
        >
          Or pick a stand-in
        </div>
        <div>
          {WITNESS_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={connect$.isPending}
              onClick={() => pick(p.id)}
              style={{
                display: "block",
                width: "100%",
                background: "transparent",
                border: `1px solid ${colors.rule}`,
                padding: "16px 20px",
                marginBottom: 10,
                cursor: connect$.isPending ? "wait" : "pointer",
                textAlign: "left",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  gap: 12,
                }}
              >
                <div className="serif" style={{ fontSize: 17, color: colors.text }}>
                  {p.name}{" "}
                  <span className="mono-label" style={{ color: colors.textFaint }}>
                    {p.handle}
                  </span>
                </div>
                <div className="mono-label" style={{ color: colors.textFaint }}>
                  {p.consistency7d}% · 7d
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
                {p.identities.join(" · ")}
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
                {p.currentSignal}
              </div>
            </button>
          ))}
        </div>
        <FooterBtns onCancel={onClose} />
      </div>
    </ModalShell>
  );
}

function InvitePanel() {
  const create$ = useCreateWitnessInvite();
  const [acceptUrl, setAcceptUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function generate() {
    const envelope = await create$.mutateAsync();
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    setAcceptUrl(`${origin}${envelope.data.acceptPath}`);
    setCopied(false);
  }

  async function copy() {
    if (!acceptUrl) return;
    try {
      await navigator.clipboard.writeText(acceptUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API blocked — user can still select-copy from the
      // read-only input shown below.
    }
  }

  return (
    <div
      style={{
        marginTop: 20,
        padding: 14,
        border: `1px solid ${colors.ruleLight}`,
        background: colors.surface,
      }}
    >
      <div className="mono-label" style={{ color: colors.accent, marginBottom: 6 }}>
        Invite a real person
      </div>
      <p
        className="serif"
        style={{
          fontStyle: "italic",
          fontSize: 13,
          color: colors.textMuted,
          lineHeight: 1.5,
          marginTop: 0,
        }}
      >
        Generate a single-use link. They sign in with their own email and you both see only the four
        privacy-safe fields about each other.
      </p>
      {!acceptUrl ? (
        <button
          type="button"
          onClick={generate}
          disabled={create$.isPending}
          className="mono-label"
          style={{
            background: "transparent",
            border: `1px solid ${colors.accent}`,
            color: colors.accent,
            padding: "8px 14px",
            marginTop: 12,
            cursor: create$.isPending ? "wait" : "pointer",
          }}
        >
          {create$.isPending ? "Generating…" : "Generate invite link"}
        </button>
      ) : (
        <div style={{ marginTop: 12 }}>
          <input
            readOnly
            value={acceptUrl}
            aria-label="Invite link"
            style={{
              width: "100%",
              background: "transparent",
              border: `1px solid ${colors.rule}`,
              color: colors.text,
              padding: "8px 10px",
              fontSize: 12,
              fontFamily: "Menlo, Monaco, monospace",
            }}
            onFocus={(e) => e.currentTarget.select()}
          />
          <div style={{ display: "flex", gap: 10, marginTop: 10, alignItems: "center" }}>
            <button
              type="button"
              onClick={copy}
              className="mono-label"
              style={{
                background: "transparent",
                border: `1px solid ${colors.rule}`,
                color: colors.textMuted,
                padding: "6px 12px",
                cursor: "pointer",
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              onClick={() => {
                setAcceptUrl(null);
                setCopied(false);
              }}
              className="mono-label"
              style={{
                background: "transparent",
                border: "none",
                color: colors.textFaint,
                padding: 0,
                cursor: "pointer",
                textDecoration: "underline",
              }}
            >
              Generate another
            </button>
            <div className="mono-label" style={{ color: colors.textFaint, fontSize: 9 }}>
              expires in 24h
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function WitnessExchangeModal({ onClose }: { onClose: () => void }) {
  const titleId = useId();
  const witnessQ = useWitness();
  const nudgesQ = useNudges();
  const send$ = useSendNudge();
  const disconnect$ = useDisconnectWitness();
  const [draft, setDraft] = useState("");

  // Open the SSE channel only while the exchange modal is on-screen —
  // the hook no-ops otherwise so tabs that aren't looking at nudges
  // don't hold a connection open.
  useNudgeStream({ enabled: true });

  const witness = witnessQ.data?.data.witness;
  const nudges = nudgesQ.data?.data.nudges ?? [];

  async function send() {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    await send$.mutateAsync({ text });
  }

  async function disconnect() {
    await disconnect$.mutateAsync();
    onClose();
  }

  return (
    <ModalShell onClose={onClose} labelledBy={titleId} wide>
      <div className="fade-in">
        <div className="mono-label" style={{ color: colors.accent, marginBottom: 12 }}>
          Witness
        </div>
        <h2
          id={titleId}
          className="serif"
          style={{ fontSize: 26, fontWeight: 300, margin: 0, letterSpacing: "-0.01em" }}
        >
          {witness?.name ?? "Witness"}
        </h2>
        {witness?.currentSignal ? (
          <div
            className="serif"
            style={{
              fontSize: 13,
              fontStyle: "italic",
              color: colors.textFaint,
              marginTop: 6,
            }}
          >
            {witness.currentSignal}
          </div>
        ) : null}

        <div
          style={{
            marginTop: 24,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            maxHeight: 320,
            overflowY: "auto",
            padding: "4px 2px",
          }}
        >
          {nudges.length === 0 ? (
            <EmptyNote text="Quiet so far. Send a line." />
          ) : (
            [...nudges].reverse().map((n) => (
              <div
                key={n.id}
                style={{
                  display: "flex",
                  flexDirection: n.direction === "to_them" ? "row-reverse" : "row",
                }}
              >
                <div
                  className="serif"
                  style={{
                    maxWidth: "85%",
                    padding: "10px 14px",
                    border: `1px solid ${colors.rule}`,
                    background: n.direction === "to_them" ? "transparent" : colors.surface,
                    color: colors.text,
                    fontSize: 14,
                    fontStyle: "italic",
                  }}
                >
                  {n.text}
                </div>
              </div>
            ))
          )}
        </div>

        <div style={{ marginTop: 18 }}>
          <LabeledTextarea label="Send a line" value={draft} onChange={setDraft} rows={2} />
        </div>

        <div
          style={{
            marginTop: 16,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <button
            type="button"
            onClick={disconnect}
            disabled={disconnect$.isPending}
            className="mono-label"
            style={{
              background: "transparent",
              border: "none",
              color: colors.textFaint,
              cursor: disconnect$.isPending ? "wait" : "pointer",
              padding: 0,
              textDecoration: "underline",
            }}
          >
            Disconnect
          </button>
          <div style={{ display: "flex", gap: 12 }}>
            <ModalBtn onClick={onClose} subdued>
              Close
            </ModalBtn>
            <ModalBtn onClick={send} primary disabled={!draft.trim() || send$.isPending}>
              {send$.isPending ? "Sending…" : "Send"}
            </ModalBtn>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
