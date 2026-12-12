"use client";

import { useState } from "react";
import dynamic from "next/dynamic";

import type { ApiEnvelope } from "@/lib/api/envelope";
import type { BecomingData } from "@/lib/schemas/api-becoming";

import { IdentitiesView } from "./IdentitiesView";

// NewIdentityModal streams new-identity-habit suggestions from Claude
// (~375 lines). Defer until the user clicks "name another identity"
// (Phase 12b.5).
const NewIdentityModal = dynamic(
  () => import("@/components/NewIdentityModal").then((m) => m.NewIdentityModal),
  { ssr: false },
);

/*
 * Client wrapper that owns the NewIdentityModal open/close state. Sits
 * between the server-component BecomingPage (which produces the SSR
 * envelope) and IdentitiesView (which rendered the surface but stayed
 * agnostic about *which* modal "+ name another identity" should mount).
 *
 * Keeping this as a separate file (rather than letting IdentitiesView
 * import NewIdentityModal directly) preserves IdentitiesView's testability:
 * its own tests can stub the `onAddIdentity` callback without dragging in
 * the AI-mutation hooks NewIdentityModal depends on.
 */
export function BecomingClient({ initialData }: { initialData: ApiEnvelope<BecomingData> }) {
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <>
      <IdentitiesView initialData={initialData} onAddIdentity={() => setModalOpen(true)} />
      {modalOpen && <NewIdentityModal onClose={() => setModalOpen(false)} />}
    </>
  );
}
