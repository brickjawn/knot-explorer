// Jones polynomial via the Temperley-Lieb (Kauffman bracket) state of a braid.
//
// Convention (checked against KnotInfo): for sigma_i the A-smoothing is the
// identity and the A^-1 smoothing is e_i; for sigma_i^-1 it is the reverse.
// delta = -A^2 - A^-2. V(t) = (-A^3)^(-w) <closure> / delta, with t = A^-4.
// The result uses doubled exponents: key k means t^(k/2).

import { Braid, writhe } from "./braid";
import { Laurent } from "./laurent";

const DELTA = new Laurent([[2, -1n], [-2, -1n]]);

/** A Temperley-Lieb basis diagram on n strands: pairing of 2n endpoints. Top k is k, bottom k is n+k. */
type Diagram = Int8Array;

function keyOf(d: Diagram): string {
  return String.fromCharCode(...d);
}

function identity(n: number): Diagram {
  const d = new Int8Array(2 * n);
  for (let k = 0; k < n; k++) {
    d[k] = n + k;
    d[n + k] = k;
  }
  return d;
}

/** Compose D with e_i stacked below. Returns the new diagram and whether a closed loop formed. */
function timesE(d: Diagram, n: number, i: number): { d: Diagram; loop: boolean } {
  const a = n + i;
  const b = n + i + 1;
  const out = Int8Array.from(d);
  let loop = false;
  if (d[a] === b) {
    loop = true;
  } else {
    const p = d[a];
    const q = d[b];
    out[p] = q;
    out[q] = p;
  }
  out[a] = b;
  out[b] = a;
  return { d: out, loop };
}

/** Number of loops in the braid closure of a diagram (top k joined to bottom k). */
function closureLoops(d: Diagram, n: number): number {
  const seen = new Uint8Array(2 * n);
  let loops = 0;
  for (let start = 0; start < 2 * n; start++) {
    if (seen[start]) continue;
    loops++;
    let x = start;
    // walk: inside-diagram arc, then closure arc, alternating
    while (!seen[x]) {
      seen[x] = 1;
      const y = d[x];
      seen[y] = 1;
      x = y < n ? y + n : y - n; // closure arc
    }
  }
  return loops;
}

export interface JonesResult {
  /** Jones polynomial, doubled exponents (key k = t^(k/2)). */
  poly: Laurent;
  /** Kauffman bracket of the closure in A (normalized so the unknot diagram is 1). */
  bracket: Laurent;
}

/** Exact Jones polynomial. Cost grows like c^2 * Catalan(n) * n; gate with budget.ts before calling. */
export function jones(b: Braid): JonesResult {
  const n = b.n;
  let state = new Map<string, { d: Diagram; c: Laurent }>();
  const id = identity(n);
  state.set(keyOf(id), { d: id, c: Laurent.one() });
  for (const g of b.word) {
    const i = Math.abs(g) - 1;
    const idExp = g > 0 ? 1 : -1; // A-power on the identity smoothing
    const next = new Map<string, { d: Diagram; c: Laurent }>();
    const put = (d: Diagram, c: Laurent) => {
      const k = keyOf(d);
      const cur = next.get(k);
      if (cur) {
        const s = cur.c.add(c);
        if (s.isZero()) next.delete(k);
        else cur.c = s;
      } else if (!c.isZero()) next.set(k, { d, c });
    };
    for (const { d, c } of state.values()) {
      put(d, c.shift(idExp));
      const { d: de, loop } = timesE(d, n, i);
      let ce = c.shift(-idExp);
      if (loop) ce = ce.mul(DELTA);
      put(de, ce);
    }
    state = next;
  }
  let bracket = Laurent.zero();
  for (const { d, c } of state.values()) {
    const loops = closureLoops(d, n);
    let term = c;
    for (let k = 1; k < loops; k++) term = term.mul(DELTA);
    bracket = bracket.add(term);
  }
  const w = writhe(b);
  const pref = Laurent.mono(-3 * w, w % 2 === 0 ? 1n : -1n); // (-A^3)^(-w)
  const vA = pref.mul(bracket);
  // t = A^-4: A^a = t^(-a/4), doubled key = -a/2
  const poly = vA.mapExp((a) => {
    if (a % 2 !== 0) throw new Error("odd A exponent in Jones normalization");
    return -a / 2;
  });
  return { poly, bracket };
}

/** V(1/t) in doubled exponents. */
export function jonesMirror(p: Laurent): Laurent {
  return p.mapExp((k) => -k);
}

export function isSymmetric(p: Laurent): boolean {
  return p.equals(jonesMirror(p));
}
