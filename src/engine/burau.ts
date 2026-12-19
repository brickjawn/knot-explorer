// Alexander / Conway polynomial from the reduced Burau representation.
//
//   det(I - psi(beta)) = (1 + t + ... + t^(n-1)) * Delta(t)   (up to units +-t^k)
//
// The unit is fixed afterwards: exponents are centered (doubled keys, so links
// with an even number of components get half-integer powers) and the sign is
// fixed by Delta(1) = 1 for knots and by (-1)^(mu-1) for links (alexanderSign()).

import { Braid, components } from "./braid";
import { Laurent } from "./laurent";
import { laurentDet } from "./linalg";

type Mat = Laurent[][];

const T = (e: number, c: bigint = 1n) => Laurent.mono(e, c);
const ZERO = Laurent.zero();
const ONE = Laurent.one();

/** Block of the reduced Burau matrix for generator g (and its inverse). Returns [startIndex, block]. */
function burauBlock(n: number, g: number): [number, Mat] {
  const i = Math.abs(g); // 1-based generator index
  const pos = g > 0;
  if (n === 2) return [0, [[pos ? T(1, -1n) : T(-1, -1n)]]];
  if (i === 1) {
    return [0, pos
      ? [[T(1, -1n), ZERO], [ONE, ONE]]
      : [[T(-1, -1n), ZERO], [T(-1), ONE]]];
  }
  if (i === n - 1) {
    return [n - 3, pos
      ? [[ONE, T(1)], [ZERO, T(1, -1n)]]
      : [[ONE, ONE], [ZERO, T(-1, -1n)]]];
  }
  return [i - 2, pos
    ? [[ONE, T(1), ZERO], [ZERO, T(1, -1n), ZERO], [ZERO, ONE, ONE]]
    : [[ONE, ONE, ZERO], [ZERO, T(-1, -1n), ZERO], [ZERO, T(-1), ONE]]];
}

/** Reduced Burau matrix of the whole braid, (n-1) x (n-1). */
export function burauMatrix(b: Braid): Mat {
  const d = b.n - 1;
  const p: Mat = Array.from({ length: d }, (_, r) => Array.from({ length: d }, (_, c) => (r === c ? ONE : ZERO)));
  for (const g of b.word) {
    const [s, blk] = burauBlock(b.n, g);
    const k = blk.length;
    for (let r = 0; r < d; r++) {
      const old = p[r].slice(s, s + k);
      for (let c = 0; c < k; c++) {
        let acc = ZERO;
        for (let x = 0; x < k; x++) if (!old[x].isZero() && !blk[x][c].isZero()) acc = acc.add(old[x].mul(blk[x][c]));
        p[r][s + c] = acc;
      }
    }
  }
  return p;
}

/** Shift exponents so the polynomial is centered on 0, returning doubled keys. */
export function centerDoubled(p: Laurent): Laurent {
  if (p.isZero()) return p;
  const lo = p.minExp();
  const hi = p.maxExp();
  return p.mapExp((e) => 2 * e - (lo + hi));
}

/**
 * Alexander polynomial, Conway-normalized, doubled exponents (key k = t^(k/2)).
 * Zero for split links.
 */
export function alexander(b: Braid): Laurent {
  const n = b.n;
  if (n === 1) return Laurent.one();
  const p = burauMatrix(b);
  const m: Mat = p.map((row, r) => row.map((e, c) => (r === c ? ONE.sub(e) : e.scale(-1n))));
  const det = laurentDet(m);
  if (det.isZero()) return Laurent.zero();
  const phi = Laurent.fromArray(0, new Array(n).fill(1));
  const raw = det.divExact(phi);
  const centered = centerDoubled(raw);
  return centered.scale(alexanderSign(b, centered));
}

/**
 * Sign fixing the Conway normalization. Knots: Delta(1) = 1. Links: the centered
 * Burau quotient must be multiplied by (-1)^(mu-1). This rule was derived in M0
 * from the Conway skein relation (link polynomials built recursively from knot
 * polynomials, independent of Burau signs) and is enforced by
 * tests/alexander.test.ts on random links with up to 6 strands and 5 components.
 */
function alexanderSign(b: Braid, centered: Laurent): bigint {
  const mu = components(b);
  if (mu === 1) return centered.valueAtOne() > 0n ? 1n : -1n;
  return (mu - 1) % 2 === 0 ? 1n : -1n;
}

/** Conway polynomial coefficients from a Conway-normalized Alexander polynomial (doubled keys). Key = power of z. */
export function conwayFromAlexander(delta: Laurent): Laurent {
  let rem = delta;
  const out = new Map<number, bigint>();
  let guard = 0;
  while (!rem.isZero()) {
    if (++guard > 10000) throw new Error("conway conversion did not terminate");
    const k = rem.maxExp(); // doubled exponent = power of z
    if (k < 0) throw new Error("Alexander polynomial is not symmetric");
    const c = rem.coef(k);
    out.set(k, (out.get(k) ?? 0n) + c);
    // z^k = (t^(1/2) - t^(-1/2))^k : doubled keys k - 2j with coefficient C(k,j)(-1)^j
    let binom = 1n;
    const terms: Array<[number, bigint]> = [];
    for (let j = 0; j <= k; j++) {
      terms.push([k - 2 * j, (j % 2 === 0 ? binom : -binom) * c]);
      binom = (binom * BigInt(k - j)) / BigInt(j + 1);
    }
    rem = rem.sub(new Laurent(terms));
  }
  return new Laurent(out);
}

/** Determinant |Delta(-1)|, evaluating t^(1/2) = i for doubled keys. */
export function determinantFromAlexander(delta: Laurent): bigint {
  let re = 0n;
  let im = 0n;
  for (const [k, c] of delta.terms) {
    const r = ((k % 4) + 4) % 4;
    if (r === 0) re += c;
    else if (r === 1) im += c;
    else if (r === 2) re -= c;
    else im -= c;
  }
  if (re !== 0n && im !== 0n) throw new Error("determinant is not a Gaussian unit multiple");
  const v = re !== 0n ? re : im;
  return v < 0n ? -v : v;
}
