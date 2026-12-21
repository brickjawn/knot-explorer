// Mathematical knot family classification, alternating flag, and polynomial helpers
// for the Periodic Table lenses and Knot Detail / Compare stat cards.

import type { TableKnot } from "./identify";
import { Laurent } from "./laurent";
import { oddPrimeDivisors } from "./coloring";

export type KnotFamily = "unknot" | "torus" | "twist" | "alternating" | "non-alternating";

export interface KnotClassification {
  family: KnotFamily;
  alternating: boolean;
  torusPQ: [number, number] | null;
  twistHalfTurns: number | null;
  familyLabel: string;
}

/** Exact prime torus knots up to 12 crossings. */
export const TORUS_TABLE: Readonly<Record<string, [number, number]>> = {
  "3_1": [2, 3],
  "5_1": [2, 5],
  "7_1": [2, 7],
  "8_19": [3, 4],
  "9_1": [2, 9],
  "10_124": [3, 5],
  "11a_367": [2, 11],
};

/** Exact twist knots (excluding 3_1 which is primarily Torus T(2,3), 1-twist). */
export const TWIST_KNOTS: Readonly<Record<string, number>> = {
  "4_1": 2,
  "5_2": 3,
  "6_1": 4,
  "7_2": 5,
  "8_1": 6,
  "9_2": 7,
  "10_1": 8,
};

/**
 * Whether a prime knot in KnotInfo/Rolfsen notation is alternating.
 * Up to 7 crossings all prime knots are alternating;
 * 8_19..8_21, 9_42..9_49, 10_124..10_165, 11n_*, 12n_* are non-alternating.
 */
export function isAlternatingKnot(name: string, c: number): boolean {
  if (c <= 7) return true;
  if (name.includes("a_")) return true;
  if (name.includes("n_")) return false;
  const m = name.match(/^(\d+)_(\d+)$/);
  if (!m) return true;
  const cr = Number(m[1]);
  const idx = Number(m[2]);
  if (cr === 8) return idx <= 18;
  if (cr === 9) return idx <= 41;
  if (cr === 10) return idx <= 123;
  return true;
}

export function classifyKnot(k: Pick<TableKnot, "name" | "c" | "n">): KnotClassification {
  if (k.name === "0_1" || k.c === 0) {
    return { family: "unknot", alternating: true, torusPQ: null, twistHalfTurns: null, familyLabel: "Unknot" };
  }
  const alternating = isAlternatingKnot(k.name, k.c);
  const torusPQ: [number, number] | null =
    TORUS_TABLE[k.name] ?? (k.n === 2 && k.c >= 3 && k.c % 2 === 1 ? [2, k.c] : null);
  if (torusPQ) {
    const extra = k.name === "3_1" ? " · 1-twist" : !alternating ? " · non-alt" : "";
    return {
      family: "torus",
      alternating,
      torusPQ,
      twistHalfTurns: k.name === "3_1" ? 1 : null,
      familyLabel: `Torus T(${torusPQ[0]},${torusPQ[1]})${extra}`,
    };
  }
  const twistHalfTurns = TWIST_KNOTS[k.name] ?? null;
  if (twistHalfTurns !== null) {
    return {
      family: "twist",
      alternating,
      torusPQ: null,
      twistHalfTurns,
      familyLabel: `Twist (${twistHalfTurns}-twist)`,
    };
  }
  if (!alternating) {
    return { family: "non-alternating", alternating: false, torusPQ: null, twistHalfTurns: null, familyLabel: "Non-alternating" };
  }
  return { family: "alternating", alternating: true, torusPQ: null, twistHalfTurns: null, familyLabel: "Alternating" };
}

export type PColorBucket = "none" | "p3" | "p5" | "p7" | "multi" | "high";

export function pColorBucket(det: number | bigint): { bucket: PColorBucket; primes: number[] } {
  const primes = oddPrimeDivisors(det);
  if (primes.length === 0) return { bucket: "none", primes };
  if (primes.length >= 2) return { bucket: "multi", primes };
  if (primes[0] === 3) return { bucket: "p3", primes };
  if (primes[0] === 5) return { bucket: "p5", primes };
  if (primes[0] === 7) return { bucket: "p7", primes };
  return { bucket: "high", primes };
}

/** Convert dense table encoding [lowExp, c0, c1, ...] to a Laurent polynomial. */
export function laurentFromDense(dense: readonly number[]): Laurent {
  if (dense.length <= 1) return Laurent.zero();
  return Laurent.fromArray(dense[0], dense.slice(1));
}

/**
 * Exact Conway-normalized Alexander polynomial Delta(t) in doubled exponents
 * derived directly from dense Conway polynomial C(z) via z = t^(1/2) - t^(-1/2).
 */
export function alexanderFromConway(conwayDense: readonly number[]): Laurent {
  const C = laurentFromDense(conwayDense);
  if (C.isZero()) return Laurent.zero();
  const Z = new Laurent([[1, 1n], [-1, -1n]]);
  let zPow = Laurent.one();
  const maxDeg = C.maxExp();
  let acc = Laurent.zero();
  for (let k = 0; k <= maxDeg; k++) {
    const coef = C.coef(k);
    if (coef !== 0n) acc = acc.add(zPow.scale(coef));
    if (k < maxDeg) zPow = zPow.mul(Z);
  }
  return acc;
}

export { oddPrimeDivisors };
