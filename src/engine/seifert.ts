// Seifert matrix of the canonical Seifert surface of a braid closure, after
// J. Collins, "An algorithm for computing the Seifert matrix of a link from a
// braid representation" (2007, corrections 2013; Ensaios Mat. 30, 2016).
//
// Homology generators: for each crossing i, h(i) is the next crossing in the
// same column. Each pair (i, h(i)) gives one loop. Entries m_ij = lk(f_i, f_j^+).

import { Braid, splitPieces } from "./braid";
import { Laurent } from "./laurent";
import { intDet, laurentDet, signature as symSignature } from "./linalg";

/** Variant switches for the two rules the source text leaves ambiguous; fixed by the M0 convention check. */
export interface SeifertRules {
  /** Shared crossing x_j > 0: [m_ij, m_ji]. */
  sharedPositive: [number, number];
  /** Shared crossing x_j < 0: [m_ij, m_ji]. */
  sharedNegative: [number, number];
}

export const DEFAULT_RULES: SeifertRules = {
  sharedPositive: [0, 1],
  sharedNegative: [-1, 0],
};

export function seifertMatrix(b: Braid, rules: SeifertRules = DEFAULT_RULES): bigint[][] {
  const x = Array.from(b.word);
  const L = x.length;
  const h = new Array<number>(L).fill(-1);
  for (let i = 0; i < L; i++) {
    for (let j = i + 1; j < L; j++) {
      if (Math.abs(x[j]) === Math.abs(x[i])) { h[i] = j; break; }
    }
  }
  const gens = [...Array(L).keys()].filter((i) => h[i] !== -1);
  const N = gens.length;
  const m: bigint[][] = Array.from({ length: N }, () => new Array<bigint>(N).fill(0n));
  for (let a = 0; a < N; a++) {
    const i = gens[a];
    const si = Math.sign(x[i]);
    const sh = Math.sign(x[h[i]]);
    m[a][a] = si === sh ? BigInt(-si) : 0n;
    for (let bIdx = a + 1; bIdx < N; bIdx++) {
      const j = gens[bIdx]; // i < j
      if (h[i] > h[j]) continue; // nested
      if (h[i] < j) continue; // disjoint
      const ci = Math.abs(x[i]);
      const cj = Math.abs(x[j]);
      if (h[i] === j) {
        const [mij, mji] = x[j] > 0 ? rules.sharedPositive : rules.sharedNegative;
        m[a][bIdx] = BigInt(mij);
        m[bIdx][a] = BigInt(mji);
        continue;
      }
      // interleaved: i < j < h(i) < h(j)
      if (Math.abs(ci - cj) !== 1) continue;
      if (ci - cj === -1) {
        m[a][bIdx] = 1n;
        m[bIdx][a] = 0n;
      } else {
        m[a][bIdx] = 0n;
        m[bIdx][a] = -1n;
      }
    }
  }
  return m;
}

/** Signature of the closure. Split braids are handled piece by piece (signature adds). */
export function braidSignature(b: Braid, rules: SeifertRules = DEFAULT_RULES): number {
  let total = 0;
  for (const piece of splitPieces(b)) {
    const v = seifertMatrix(piece, rules);
    const s = v.map((row, i) => row.map((e, j) => e + v[j][i]));
    total += symSignature(s).signature;
  }
  return total;
}

/** Size of the Seifert matrix (first Betti number of the canonical surface): c - n + 1 when not split. */
export function seifertSize(b: Braid): number {
  let size = 0;
  for (const piece of splitPieces(b)) size += Math.max(0, piece.word.length - piece.n + 1);
  return size;
}

/**
 * Conway-normalized Alexander polynomial from the Seifert matrix:
 * Delta(t) = det(t^(-1/2) V - t^(1/2) V^T), doubled exponents. With Collins'
 * convention m_ij = lk(f_i, f_j^+) this is the ordering that gives
 * Conway(positive Hopf link) = z. Used to cross-check the Burau computation.
 */
export function seifertAlexander(b: Braid, rules: SeifertRules = DEFAULT_RULES): Laurent {
  if (splitPieces(b).length > 1) return Laurent.zero();
  const v = seifertMatrix(b, rules);
  const N = v.length;
  // det(t V - V^T) in plain exponents, times t^(-N/2) (doubled keys 2e - N),
  // times (-1)^N to turn det(t^(1/2)V - t^(-1/2)V^T) into det(t^(-1/2)V - t^(1/2)V^T)
  const m = v.map((row, i) => row.map((e, j) => new Laurent([[1, e], [0, -v[j][i]]])));
  return laurentDet(m).mapExp((e) => 2 * e - N).scale(N % 2 === 0 ? 1n : -1n);
}

export function seifertDeterminant(b: Braid, rules: SeifertRules = DEFAULT_RULES): bigint {
  const v = seifertMatrix(b, rules);
  const d = intDet(v.map((row, i) => row.map((e, j) => e + v[j][i])));
  return d < 0n ? -d : d;
}
