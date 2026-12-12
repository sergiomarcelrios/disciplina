"use client";

import { BloodworkSection } from "./BloodworkSection";
import { ProtocolSection } from "./ProtocolSection";
import { RoutineSection } from "./RoutineSection";
import { SupplementStackSection } from "./SupplementStackSection";
import { VitalsSection } from "./VitalsSection";
import { WitnessSection } from "./WitnessSection";
import { colors } from "@/lib/design/colors";

/*
 * PracticeView (task 9.8). Composes the six sections that make up
 * the Practice tab, in the prototype's order:
 *
 *   1. Routines (morning + evening)
 *   2. Vitals (with device sync)
 *   3. Witness (mock for now; privacy boundary already in place)
 *   4. Protocol (active + designer)
 *   5. Supplement stack
 *   6. Bloodwork
 *
 * Each section owns its own data via hooks + modals. PracticeView is
 * a dumb composer on purpose — the stateful pieces live close to
 * their domain so phase 11 sub-phases (real Oura, real witness) can
 * swap one section at a time without touching this file.
 */

export function PracticeView() {
  return (
    <div className="fade-in">
      <div className="mono-label" style={{ color: colors.textFaint, marginBottom: 8 }}>
        Practice
      </div>
      <h1
        className="serif"
        style={{
          fontSize: 34,
          fontWeight: 300,
          margin: 0,
          letterSpacing: "-0.01em",
          fontStyle: "italic",
          color: colors.text,
          marginBottom: 40,
        }}
      >
        The scaffolding of the practice.
      </h1>

      <RoutineSection type="morning" />
      <RoutineSection type="evening" />
      <VitalsSection />
      <WitnessSection />
      <ProtocolSection />
      <SupplementStackSection />
      <BloodworkSection />
    </div>
  );
}
