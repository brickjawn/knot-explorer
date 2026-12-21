// Fox p-colorings over F_p and per-vertex braid arc color tracing.
//
// Sign convention matches src/geometry/embed.ts (OVER = -1) and src/ui/diagram2d.ts:
//   - Positive generator +i (positions i-1 and i):
//       strand at position i passes OVER to i-1 (color unchanged),
//       strand at position i-1 passes UNDER to i (new color = 2*over - under mod p).
//   - Negative generator -i:
//       strand at position i-1 passes OVER to i (color unchanged),
//       strand at position i passes UNDER to i-1 (new color = 2*over - under mod p).

import { Braid } from "./braid";

export interface PrimeColoring {
  p: number;
  /** Kernel dimension k of (M_beta - I) mod p; total colorings = p^k, non-trivial = p^k - p. */
  nullity: number;
  /** Exact total count p^k as bigint (e.g., 9n for 3_1 mod 3, 27n for 3_1 # 3_1 mod 3). */
  total: bigint;
  /** Canonical non-trivial top-strand coloring in (Z/pZ)^n maximizing distinct colors. */
  sample: number[];
}

export interface ColoringSummary {
  /** Only odd primes p admitting non-trivial Fox p-colorings (for knots: exact odd prime divisors of det). */
  primes: PrimeColoring[];
  /** True when det = 0 (e.g., split links or zero-determinant links where every odd prime works). */
  unboundedZeroDet: boolean;
}

const DEFAULT_PER_SLOT = 9; // matches PER_SLOT in src/geometry/embed.ts

const mod = (x: number, p: number) => ((x % p) + p) % p;

function modInv(a: number, p: number): number {
  let t = 0, newT = 1;
  let r = p, newR = mod(a, p);
  while (newR !== 0) {
    const q = Math.floor(r / newR);
    [t, newT] = [newT, t - q * newT];
    [r, newR] = [newR, r - q * newR];
  }
  if (r !== 1) throw new Error(`${a} is not invertible mod ${p}`);
  return mod(t, p);
}

/** Distinct odd prime divisors of |n|, sorted ascending. Returns [] for 0, 1, or powers of 2. */
export function oddPrimeDivisors(n: bigint | number): number[] {
  let v = typeof n === "bigint" ? n : BigInt(Math.trunc(n));
  if (v < 0n) v = -v;
  if (v <= 1n) return [];
  while ((v & 1n) === 0n) v >>= 1n;
  const out: number[] = [];
  for (let d = 3n; d * d <= v && d <= 100003n; d += 2n) {
    if (v % d === 0n) {
      out.push(Number(d));
      while (v % d === 0n) v /= d;
    }
  }
  if (v > 1n) {
    if (v <= BigInt(Number.MAX_SAFE_INTEGER)) {
      const rem = factorLargeOdd(v);
      for (const f of rem) out.push(f);
    }
  }
  out.sort((a, b) => a - b);
  return [...new Set(out)];
}

function mulModBig(a: bigint, b: bigint, m: bigint): bigint {
  return (a * b) % m;
}

function powModBig(base: bigint, exp: bigint, m: bigint): bigint {
  let res = 1n;
  let b = base % m;
  let e = exp;
  while (e > 0n) {
    if ((e & 1n) === 1n) res = mulModBig(res, b, m);
    b = mulModBig(b, b, m);
    e >>= 1n;
  }
  return res;
}

function isProbablePrime(n: bigint): boolean {
  if (n < 2n) return false;
  for (const p of [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n]) {
    if (n === p) return true;
    if (n % p === 0n) return false;
  }
  let d = n - 1n;
  let s = 0;
  while ((d & 1n) === 0n) {
    d >>= 1n;
    s++;
  }
  const bases = [2n, 3n, 5n, 7n, 11n, 13n, 17n];
  for (const a of bases) {
    if (a >= n) continue;
    let x = powModBig(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    let composite = true;
    for (let r = 1; r < s; r++) {
      x = mulModBig(x, x, n);
      if (x === n - 1n) {
        composite = false;
        break;
      }
    }
    if (composite) return false;
  }
  return true;
}

function gcdBig(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function pollardRho(n: bigint): bigint {
  if ((n & 1n) === 0n) return 2n;
  for (let c = 1n; c < 20n; c++) {
    let x = 2n;
    let y = 2n;
    let d = 1n;
    const f = (v: bigint) => (mulModBig(v, v, n) + c) % n;
    let steps = 0;
    while (d === 1n && steps < 50000) {
      x = f(x);
      y = f(f(y));
      d = gcdBig(x > y ? x - y : y - x, n);
      steps++;
    }
    if (d > 1n && d < n) return d;
  }
  return n;
}

function factorLargeOdd(n: bigint): number[] {
  if (n <= 1n) return [];
  if (isProbablePrime(n)) return [Number(n)];
  const d = pollardRho(n);
  if (d === n) return [Number(n)];
  return [...factorLargeOdd(d), ...factorLargeOdd(n / d)];
}

/** Propagate a strand-color vector through the braid word mod p. */
export function propagateColors(b: Braid, top: readonly number[], p: number): number[] {
  const c = top.map((x) => mod(x, p));
  for (let k = 0; k < b.word.length; k++) {
    const g = b.word[k];
    const i = Math.abs(g) - 1;
    const left = c[i];
    const right = c[i + 1];
    if (g > 0) {
      // right strand passes OVER to i; left strand passes UNDER to i+1
      c[i] = right;
      c[i + 1] = mod(2 * right - left, p);
    } else {
      // left strand passes OVER to i+1; right strand passes UNDER to i
      c[i] = mod(2 * left - right, p);
      c[i + 1] = left;
    }
  }
  return c;
}

/** Exact Fox p-coloring space for braid b modulo odd prime p. */
export function solveModP(b: Braid, p: number): PrimeColoring {
  const n = b.n;
  if (n <= 1) return { p, nullity: 1, total: BigInt(p), sample: [] };

  // Build A = (M_beta - I) mod p, where column j is propagate(e_j) - e_j.
  const A: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let j = 0; j < n; j++) {
    const e = new Array<number>(n).fill(0);
    e[j] = 1;
    const col = propagateColors(b, e, p);
    for (let r = 0; r < n; r++) A[r][j] = mod(col[r] - (r === j ? 1 : 0), p);
  }

  // Reduced row echelon form over F_p.
  const pivotCols: number[] = [];
  let row = 0;
  for (let col = 0; col < n && row < n; col++) {
    let piv = -1;
    for (let r = row; r < n; r++) {
      if (A[r][col] !== 0) {
        piv = r;
        break;
      }
    }
    if (piv === -1) continue;
    if (piv !== row) [A[row], A[piv]] = [A[piv], A[row]];
    const inv = modInv(A[row][col], p);
    for (let c = col; c < n; c++) A[row][c] = mod(A[row][c] * inv, p);
    for (let r = 0; r < n; r++) {
      if (r === row || A[r][col] === 0) continue;
      const factor = A[r][col];
      for (let c = col; c < n; c++) A[r][c] = mod(A[r][c] - factor * A[row][c], p);
    }
    pivotCols.push(col);
    row++;
  }

  const pivotSet = new Set(pivotCols);
  const freeCols: number[] = [];
  for (let c = 0; c < n; c++) if (!pivotSet.has(c)) freeCols.push(c);

  const nullity = freeCols.length;
  const total = BigInt(p) ** BigInt(nullity);
  if (nullity < 2) return { p, nullity, total, sample: [] };

  // Kernel basis vectors
  const basis: number[][] = freeCols.map((fc) => {
    const v = new Array<number>(n).fill(0);
    v[fc] = 1;
    for (let r = 0; r < pivotCols.length; r++) {
      v[pivotCols[r]] = mod(-A[r][fc], p);
    }
    return v;
  });

  // Shift each basis vector so entry 0 is 0; non-zero shifted vectors are guaranteed non-constant.
  const nonConst: number[][] = [];
  for (const v of basis) {
    const s = v.map((x) => mod(x - v[0], p));
    const nz = s.find((x) => x !== 0);
    if (nz !== undefined) {
      const inv = modInv(nz, p);
      nonConst.push(s.map((x) => mod(x * inv, p)));
    }
  }

  const sample = pickRichSample(b, nonConst, p);
  return { p, nullity, total, sample };
}

function distinctArcColorCount(b: Braid, top: number[], p: number): number {
  const seen = new Set<number>(top);
  const c = top.slice();
  for (let k = 0; k < b.word.length; k++) {
    const g = b.word[k];
    const i = Math.abs(g) - 1;
    const left = c[i], right = c[i + 1];
    if (g > 0) {
      c[i] = right;
      c[i + 1] = mod(2 * right - left, p);
    } else {
      c[i] = mod(2 * left - right, p);
      c[i + 1] = left;
    }
    seen.add(c[i]);
    seen.add(c[i + 1]);
  }
  return seen.size;
}

function pickRichSample(b: Braid, nonConst: number[][], p: number): number[] {
  if (nonConst.length === 0) return [];
  let best = nonConst[0];
  let bestScore = distinctArcColorCount(b, best, p);
  if (nonConst.length >= 2 && bestScore < p) {
    const maxK = Math.min(p - 1, 6);
    for (let j = 1; j < nonConst.length && bestScore < p; j++) {
      for (let k = 1; k <= maxK; k++) {
        const cand = nonConst[0].map((x, idx) => mod(x + k * nonConst[j][idx], p));
        if (cand.every((v) => v === cand[0])) continue;
        const sc = distinctArcColorCount(b, cand, p);
        if (sc > bestScore) {
          best = cand;
          bestScore = sc;
          if (bestScore >= p) break;
        }
      }
    }
  }
  return best;
}

/**
 * Compute Fox p-colorings for braid b.
 * For knots (mu === 1, odd det >= 1), non-trivial p-colorings exist iff odd prime p | det.
 * For links with det === 0, every odd prime admits non-trivial colorings; we sample p = 3, 5, 7.
 */
export function computeColorings(b: Braid, det: bigint, mu: number): ColoringSummary {
  if (det === 0n) {
    const primes: PrimeColoring[] = [];
    for (const p of [3, 5, 7]) {
      const r = solveModP(b, p);
      if (r.nullity >= 2) primes.push(r);
    }
    return { primes, unboundedZeroDet: mu >= 2 || primes.length > 0 };
  }
  const divs = oddPrimeDivisors(det);
  const primes: PrimeColoring[] = [];
  for (const p of divs) {
    if (p <= 1_000_003) {
      const r = solveModP(b, p);
      if (r.nullity >= 2) primes.push(r);
    } else {
      primes.push({ p, nullity: 2, total: BigInt(p) * BigInt(p), sample: [] });
    }
  }
  return { primes, unboundedZeroDet: false };
}

/**
 * Format Fox p-colorings cleanly: ONLY list primes that actually divide det(K)
 * and admit non-trivial colorings (e.g. "p = 3 (9 colorings)").
 * Never emits "p=5: none · p=7: none".
 */
export function formatColoringSummary(c: ColoringSummary, det: bigint): string {
  if (c.unboundedZeroDet && det === 0n) {
    const first = c.primes[0];
    return first
      ? `every odd prime (det = 0; p = ${first.p}: ${first.total} colorings)`
      : "every odd prime (det = 0)";
  }
  if (c.primes.length === 0) return `none (det = ${det})`;
  return c.primes.map((x) => `p = ${x.p} (${x.total} colorings)`).join(" · ");
}

/**
 * Format Fox p-colorings for a table knot given its determinant (exact for prime knots
 * up to 12 crossings, where cyclic Fox coloring space for prime knots has nullity >= 2;
 * when exact braid is available, prefer computeColorings + formatColoringSummary).
 */
export function formatTableColorings(b: Braid, det: number | bigint): string {
  const d = typeof det === "bigint" ? det : BigInt(det);
  return formatColoringSummary(computeColorings(b, d, 1), d);
}

/**
 * Trace per-vertex Fox p-color indices along every closed component of stackedCurve(b).
 * Vertex order and counts match stackedCurve(b) (and relaxed / preset curves) 1-to-1,
 * transitioning the under-strand color at the midpoint of each crossing slot.
 */
export function traceBraidArcColors(
  b: Braid,
  p: number,
  topColors: readonly number[],
  perSlot = DEFAULT_PER_SLOT,
): number[][] {
  const n = b.n;
  const word = Array.from(b.word);
  const slots = Math.max(word.length, 3);
  const tracks: number[][] = Array.from({ length: n }, () => []);
  const at = Array.from({ length: n }, (_, k) => k); // at[pos] = starting strand
  const cur = topColors.map((x) => mod(x, p)); // cur[pos] = current Fox color at position pos
  const mid = Math.floor(perSlot / 2);

  for (let slot = 0; slot < slots; slot++) {
    const g = slot < word.length ? word[slot] : 0;
    const i = g === 0 ? -1 : Math.abs(g) - 1;
    let nextLeft = 0;
    let nextRight = 0;
    let underPos = -1;
    let underNew = 0;
    if (i >= 0) {
      const left = cur[i];
      const right = cur[i + 1];
      if (g > 0) {
        // pos i+1 passes OVER to i; pos i passes UNDER to i+1
        underPos = i;
        underNew = mod(2 * right - left, p);
        nextLeft = right;
        nextRight = underNew;
      } else {
        // pos i passes OVER to i+1; pos i+1 passes UNDER to i
        underPos = i + 1;
        underNew = mod(2 * left - right, p);
        nextLeft = underNew;
        nextRight = left;
      }
    }
    for (let sub = 0; sub < perSlot; sub++) {
      for (let pos = 0; pos < n; pos++) {
        const strand = at[pos];
        if (pos === underPos && sub >= mid) tracks[strand].push(underNew);
        else tracks[strand].push(cur[pos]);
      }
    }
    if (i >= 0) {
      [at[i], at[i + 1]] = [at[i + 1], at[i]];
      cur[i] = nextLeft;
      cur[i + 1] = nextRight;
    }
  }

  const endPos = new Array<number>(n);
  for (let pos = 0; pos < n; pos++) endPos[at[pos]] = pos;
  const seen = new Array<boolean>(n).fill(false);
  const components: number[][] = [];
  for (let s0 = 0; s0 < n; s0++) {
    if (seen[s0]) continue;
    const cols: number[] = [];
    let s = s0;
    while (!seen[s]) {
      seen[s] = true;
      cols.push(...tracks[s]);
      s = endPos[s];
    }
    components.push(cols);
  }
  return components;
}
