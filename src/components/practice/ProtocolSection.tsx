"use client";

import { useState } from "react";
import dynamic from "next/dynamic";

import { ActiveProtocolBanner } from "./ActiveProtocolBanner";
import { EmptyNote } from "@/components/primitives";
import { colors } from "@/lib/design/colors";
import { useEndProtocol, useProtocol } from "@/hooks/useProtocol";

// Claude protocol-design tool-use — largest modal in the app.
// Defer until the user opens it (Phase 12b.5).
const ProtocolModal = dynamic(() => import("./ProtocolModal").then((m) => m.ProtocolModal), {
  ssr: false,
});

/*
 * ProtocolSection (task 9.6). Hosts the Practice-tab protocol surface.
 * Delegates the "active" rendering to ActiveProtocolBanner so Today can
 * reuse the exact same component. When no protocol is active, shows an
 * invitation + the "Design a protocol" CTA that opens ProtocolModal.
 */

export function ProtocolSection() {
  const [modalOpen, setModalOpen] = useState(false);
  const { data } = useProtocol();
  const end$ = useEndProtocol();
  const active = data?.data.active ?? null;

  return (
    <section style={{ marginBottom: 56 }}>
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
            Protocol
          </div>
          <div
            className="serif"
            style={{ fontSize: 14, fontStyle: "italic", color: colors.textMuted }}
          >
            {active ? "currently running" : "nothing active"}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="mono-label"
          style={{
            background: "transparent",
            border: "none",
            color: active ? colors.textMuted : colors.accent,
            cursor: "pointer",
            padding: 0,
          }}
        >
          {active ? "Start a new protocol" : "Design a protocol →"}
        </button>
      </div>

      {active ? (
        <ActiveProtocolBanner
          protocol={active}
          ending={end$.isPending}
          onEnd={() => end$.mutate()}
        />
      ) : (
        <EmptyNote text="A protocol is finite on purpose. Two weeks of deep work, five days rebuilding sleep, twenty-one days to reset the nervous system. Pick one when you need one — and actually end it." />
      )}

      {modalOpen ? (
        <ProtocolModal onClose={() => setModalOpen(false)} onSaved={() => setModalOpen(false)} />
      ) : null}
    </section>
  );
}
