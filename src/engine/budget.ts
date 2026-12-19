// Deterministic cost checks.
// The decision depends only on the braid, never on wall-clock time, so every
// device makes the same run/skip choice. Constants are calibrated in M1 on the
// reference phone and then fixed here.

import { Braid } from "./braid";
import { seifertSize } from "./seifert";

export const JONES_MAX_STRANDS = 9;

/**
 * Budget constants. Placeholders until calibration (early timing
 * showed an earlier value of 1.5e8 was far too high).
 */
export const BUDGET = {
  jones: 1.5e7,
  signatureMaxSize: 160,
};

export function catalan(n: number): number {
  let c = 1;
  for (let i = 0; i < n; i++) c = (c * 2 * (2 * i + 1)) / (i + 2);
  return Math.round(c);
}

/** E_J = c^2 * Catalan(n) * n. The Jones span is at most c, which gives the c^2. */
export function jonesCost(b: Braid): number {
  const c = b.word.length;
  return Math.max(1, c * c) * catalan(b.n) * b.n;
}

export type Gate = { run: true } | { run: false; reason: "strands" | "budget" };

export function jonesGate(b: Braid, budget = BUDGET.jones): Gate {
  if (b.n > JONES_MAX_STRANDS) return { run: false, reason: "strands" };
  if (jonesCost(b) > budget) return { run: false, reason: "budget" };
  return { run: true };
}

export function signatureGate(b: Braid, maxSize = BUDGET.signatureMaxSize): Gate {
  if (seifertSize(b) > maxSize) return { run: false, reason: "budget" };
  return { run: true };
}
