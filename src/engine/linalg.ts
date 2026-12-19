// Exact linear algebra for the engine: polynomial determinants and integer signatures.

import { Laurent } from "./laurent";

/**
 * Determinant of a square matrix of Laurent polynomials, exact.
 * Rows are shifted to nonnegative exponents, then fraction-free (Bareiss)
 * elimination runs with exact polynomial division.
 */
export function laurentDet(m: Laurent[][]): Laurent {
  const n = m.length;
  if (n === 0) return Laurent.one();
  let totalShift = 0;
  const a: Laurent[][] = m.map((row) => {
    let lo = Infinity;
    for (const e of row) if (!e.isZero()) lo = Math.min(lo, e.minExp());
    if (lo === Infinity || lo >= 0) return row.slice();
    totalShift += -lo;
    return row.map((e) => e.shift(-lo));
  });
  let sign = 1n;
  let prev = Laurent.one();
  for (let k = 0; k < n - 1; k++) {
    if (a[k][k].isZero()) {
      let swap = -1;
      for (let r = k + 1; r < n; r++) if (!a[r][k].isZero()) { swap = r; break; }
      if (swap === -1) return Laurent.zero();
      [a[k], a[swap]] = [a[swap], a[k]];
      sign = -sign;
    }
    for (let i = k + 1; i < n; i++) {
      for (let j = k + 1; j < n; j++) {
        a[i][j] = a[k][k].mul(a[i][j]).sub(a[i][k].mul(a[k][j])).divExact(prev);
      }
      a[i][k] = Laurent.zero();
    }
    prev = a[k][k];
  }
  return a[n - 1][n - 1].scale(sign).shift(-totalShift);
}

function gcd(x: bigint, y: bigint): bigint {
  if (x < 0n) x = -x;
  if (y < 0n) y = -y;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
}

/**
 * Signature (number of positive minus negative eigenvalues) of a symmetric
 * integer matrix, computed exactly by congruence. Diagonal pivots are used
 * when available; when every remaining diagonal entry is zero, a row/column
 * is replaced by its sum with another to create a nonzero diagonal entry.
 * Schur complements are kept integral by scaling with |pivot| > 0, which does
 * not change signature.
 */
export function signature(input: bigint[][]): { signature: number; nullity: number } {
  let m = input.map((r) => r.slice());
  let sig = 0;
  let nullity = 0;
  while (m.length > 0) {
    const n = m.length;
    let p = -1;
    for (let i = 0; i < n; i++) if (m[i][i] !== 0n) { p = i; break; }
    if (p === -1) {
      // all diagonal zero: find a nonzero off-diagonal entry
      let fi = -1;
      let fj = -1;
      for (let i = 0; i < n && fi === -1; i++) {
        for (let j = 0; j < n; j++) if (m[i][j] !== 0n) { fi = i; fj = j; break; }
      }
      if (fi === -1) {
        nullity += n;
        break;
      }
      // row_i += row_j, col_i += col_j  (congruence by an elementary matrix)
      for (let k = 0; k < n; k++) m[fi][k] += m[fj][k];
      for (let k = 0; k < n; k++) m[k][fi] += m[k][fj];
      continue;
    }
    const piv = m[p][p];
    sig += piv > 0n ? 1 : -1;
    const absP = piv > 0n ? piv : -piv;
    const sgnP = piv > 0n ? 1n : -1n;
    const rest = [...Array(n).keys()].filter((i) => i !== p);
    const next: bigint[][] = rest.map((i) => rest.map((j) => absP * m[i][j] - sgnP * m[i][p] * m[p][j]));
    // keep numbers small
    let g = 0n;
    for (const row of next) for (const v of row) g = gcd(g, v);
    if (g > 1n) for (const row of next) for (let j = 0; j < row.length; j++) row[j] /= g;
    m = next;
  }
  return { signature: sig, nullity };
}

/** Exact integer determinant (Bareiss). */
export function intDet(input: bigint[][]): bigint {
  const n = input.length;
  if (n === 0) return 1n;
  const a = input.map((r) => r.slice());
  let sign = 1n;
  let prev = 1n;
  for (let k = 0; k < n - 1; k++) {
    if (a[k][k] === 0n) {
      let swap = -1;
      for (let r = k + 1; r < n; r++) if (a[r][k] !== 0n) { swap = r; break; }
      if (swap === -1) return 0n;
      [a[k], a[swap]] = [a[swap], a[k]];
      sign = -sign;
    }
    for (let i = k + 1; i < n; i++) {
      for (let j = k + 1; j < n; j++) a[i][j] = (a[k][k] * a[i][j] - a[i][k] * a[k][j]) / prev;
      a[i][k] = 0n;
    }
    prev = a[k][k];
  }
  return sign * a[n - 1][n - 1];
}
