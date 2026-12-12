/*
 * Bloodwork biomarkers — the fixed panel we ask for. Ported verbatim from
 * prototype §BIOMARKERS.
 *
 * These IDs serve as the keys in `Bloodwork.values`. When adding a new
 * biomarker, add it here AND run a migration to backfill existing rows
 * with `null` — otherwise display logic will treat "not measured" as
 * "missing record," which is a lie.
 */

export interface BiomarkerDef {
  id: string;
  label: string;
  unit: string;
  /** Display-only range, e.g. "40–60" or ">8" — not parsed for comparison. */
  optimal: string;
  /** Display-only low threshold, or "n/a" when no clinical low exists. */
  low: string;
}

export const BIOMARKERS: readonly BiomarkerDef[] = [
  { id: "vit_d", label: "Vitamin D (25-OH)", unit: "ng/mL", optimal: "40–60", low: "<30" },
  { id: "ferritin", label: "Ferritin", unit: "ng/mL", optimal: "50–150", low: "<30" },
  { id: "b12", label: "Vitamin B12", unit: "pg/mL", optimal: "500–900", low: "<300" },
  { id: "folate", label: "Folate (RBC)", unit: "ng/mL", optimal: ">400", low: "<280" },
  {
    id: "magnesium",
    label: "Magnesium (RBC)",
    unit: "mg/dL",
    optimal: "4.6–6.8",
    low: "<4.2",
  },
  { id: "omega3_index", label: "Omega-3 Index", unit: "%", optimal: ">8", low: "<4" },
  {
    id: "testosterone",
    label: "Total Testosterone",
    unit: "ng/dL",
    optimal: "600–900 (M)",
    low: "<350",
  },
  { id: "tsh", label: "TSH", unit: "mIU/L", optimal: "1.0–2.5", low: "<0.4 or >4.0" },
  { id: "hba1c", label: "HbA1c", unit: "%", optimal: "<5.4", low: "n/a" },
  { id: "hs_crp", label: "hs-CRP", unit: "mg/L", optimal: "<1.0", low: "n/a" },
  { id: "homocysteine", label: "Homocysteine", unit: "µmol/L", optimal: "<9", low: "n/a" },
] as const;

export const BIOMARKER_IDS = BIOMARKERS.map((b) => b.id);
