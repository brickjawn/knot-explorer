// Chirality badge and provenance.
//
// Computed proofs (signature, Jones asymmetry) are always allowed. Table and
// construction facts are "provenance": they survive isotopies and mirroring,
// and are cleared by any other edit.

import type { MoveKind } from "./moves";

export type Symmetry =
  | "reversible" | "chiral" | "fully amphicheiral" | "negative amphicheiral" | "positive amphicheiral" | "unknot";

export type Provenance =
  | { kind: "none" }
  | { kind: "table"; name: string; symmetry: Symmetry; genus: number; crossingNumber: number; mirrored: boolean }
  | { kind: "construction-amphicheiral" };

export const NO_PROVENANCE: Provenance = { kind: "none" };

export function isAmphicheiralSymmetry(s: Symmetry): boolean {
  return s === "unknot" || s.endsWith("amphicheiral");
}

/** Normalize KnotInfo's symmetry_type strings ("" is the unknot). */
export function parseSymmetry(src: string, name: string): Symmetry {
  if (name === "0_1" || src.trim() === "") return "unknot";
  const s = src.trim().toLowerCase();
  if (s === "reversible" || s === "chiral" || s === "fully amphicheiral" || s === "negative amphicheiral" || s === "positive amphicheiral") return s;
  throw new Error(`unknown symmetry type "${src}" for ${name}`);
}

export type ProvenanceEvent =
  | { kind: MoveKind }
  | { kind: "load-preset"; provenance: Provenance }
  | { kind: "connected-sum"; amphicheiralByConstruction: boolean }
  | { kind: "cable" }
  | { kind: "torus-change" }
  | { kind: "text-entry" };

/** Provenance transitions. */
export function nextProvenance(p: Provenance, e: ProvenanceEvent): Provenance {
  switch (e.kind) {
    case "isotopy":
      return p;
    case "mirror":
      return p.kind === "table" ? { ...p, mirrored: !p.mirrored } : p;
    case "load-preset":
      return e.provenance;
    case "connected-sum":
      return e.amphicheiralByConstruction ? { kind: "construction-amphicheiral" } : NO_PROVENANCE;
    case "edit":
    case "cable":
    case "torus-change":
    case "text-entry":
      return NO_PROVENANCE;
  }
}

export type BadgeState = "chiral" | "amphicheiral" | "unresolved";

export interface Badge {
  state: BadgeState;
  /** Short label for the readout, e.g. "Chiral (σ ≠ 0)". */
  label: string;
  /** Machine reason. */
  reason: "signature" | "jones" | "table" | "construction" | "none" | "link";
}

export interface ChiralityInputs {
  mu: number;
  signature: number | null; // null when skipped
  jonesSymmetric: boolean | null; // null when Jones skipped
}

export class ProvenanceConflictError extends Error {}

/**
 * Badge from computed invariants plus provenance. A computed proof of chirality
 * together with amphicheiral provenance is a bug, and throws.
 */
export function chiralityBadge(inv: ChiralityInputs, p: Provenance): Badge {
  if (inv.mu !== 1) {
    // Signature and Jones of links depend on orientations, so they cannot
    // settle unoriented chirality. v1 does not badge links.
    return { state: "unresolved", label: "Unresolved (links)", reason: "link" };
  }
  let computed: Badge | null = null;
  if (inv.signature !== null && inv.signature !== 0) computed = { state: "chiral", label: "Chiral (σ ≠ 0)", reason: "signature" };
  else if (inv.jonesSymmetric === false) computed = { state: "chiral", label: "Chiral (Jones)", reason: "jones" };

  const provAmph = (p.kind === "table" && isAmphicheiralSymmetry(p.symmetry)) || p.kind === "construction-amphicheiral";
  if (computed && provAmph) throw new ProvenanceConflictError("computed chirality contradicts amphicheiral provenance");
  if (computed) return computed;
  if (p.kind === "table") {
    return isAmphicheiralSymmetry(p.symmetry)
      ? { state: "amphicheiral", label: "Amphicheiral (table)", reason: "table" }
      : { state: "chiral", label: "Chiral (table)", reason: "table" };
  }
  if (p.kind === "construction-amphicheiral") return { state: "amphicheiral", label: "Amphicheiral (K # mirror K)", reason: "construction" };
  return { state: "unresolved", label: "Unresolved", reason: "none" };
}
