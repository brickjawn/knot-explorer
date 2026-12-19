// Curated presets and loading a table knot with provenance.

import { Braid, makeBraid } from "./braid";
import { Provenance, parseSymmetry } from "./chirality";
import { TableKnot } from "./identify";

/** KnotInfo names. The torus family T(p,q) is separate (sliders). */
export const CURATED: readonly string[] = [
  "0_1", "3_1", "4_1", "5_1", "5_2", "6_1", "7_1", "7_4", "8_17", "8_19",
  "8_20", "9_42", "10_48", "10_124", "10_132", "11n_34", "11n_42", "12n_242",
];

export function presetFromTable(k: TableKnot): { braid: Braid; provenance: Provenance } {
  return {
    braid: makeBraid(k.n, k.braid),
    provenance: {
      kind: "table",
      name: k.name,
      symmetry: parseSymmetry(k.sym, k.name),
      genus: k.g,
      crossingNumber: k.c,
      mirrored: false,
    },
  };
}

/** T(p,q) as the braid (s1 ... s_(p-1))^q. q may be negative (mirror). */
export function torusBraid(p: number, q: number): Braid {
  if (!Number.isInteger(p) || p < 2 || p > 8) throw new Error("p must be 2 to 8");
  if (!Number.isInteger(q) || q === 0 || Math.abs(q) > 15) throw new Error("q must be -15 to 15, not 0");
  const word: number[] = [];
  for (let r = 0; r < Math.abs(q); r++) for (let i = 1; i < p; i++) word.push(Math.sign(q) * i);
  return makeBraid(p, word);
}
