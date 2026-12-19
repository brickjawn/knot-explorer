// Braid words: the app's single internal representation.
// Generator +i is sigma_i (positive crossing of strands i and i+1), -i is its inverse.

export interface Braid {
  readonly n: number; // strand count
  readonly word: Int8Array; // nonzero entries in [-(n-1), n-1]
}

export const MAX_STRANDS = 16; // hard engine limit (cables); UI limits user braids to 8

export function makeBraid(n: number, word: ArrayLike<number>): Braid {
  if (!Number.isInteger(n) || n < 1 || n > MAX_STRANDS) throw new Error(`bad strand count ${n}`);
  const w = Int8Array.from(word);
  for (const g of w) {
    if (g === 0 || Math.abs(g) > n - 1) throw new Error(`generator ${g} out of range for ${n} strands`);
  }
  return { n, word: w };
}

/** Parse KnotInfo braid notation like "[1,1,-2]" or "{1,1,-2}". Strand count = max |g| + 1 unless given. */
export function parseBraid(src: string, n?: number): Braid {
  const body = src.trim().replace(/^[[{]|[\]}]$/g, "").trim();
  const word = body === "" ? [] : body.split(/[\s,]+/).map((x) => {
    const v = Number(x);
    if (!Number.isInteger(v) || v === 0) throw new Error(`bad generator "${x}" in "${src}"`);
    return v;
  });
  const need = word.reduce((m, g) => Math.max(m, Math.abs(g) + 1), 1);
  return makeBraid(n ?? need, word);
}

export function formatBraid(b: Braid): string {
  return `[${Array.from(b.word).join(",")}]`;
}

export function crossings(b: Braid): number {
  return b.word.length;
}

export function writhe(b: Braid): number {
  let w = 0;
  for (const g of b.word) w += g > 0 ? 1 : -1;
  return w;
}

export function mirror(b: Braid): Braid {
  return makeBraid(b.n, Array.from(b.word, (g) => -g));
}

/**
 * Strand permutation of the braid: perm[startPosition] = endPosition.
 * Each generator swaps positions |g|-1 and |g| regardless of sign.
 */
export function permutation(b: Braid): number[] {
  // track where each starting strand currently sits
  const posOf = Array.from({ length: b.n }, (_, i) => i);
  const at = Array.from({ length: b.n }, (_, i) => i); // at[position] = starting strand
  for (const g of b.word) {
    const i = Math.abs(g) - 1;
    const s1 = at[i];
    const s2 = at[i + 1];
    at[i] = s2;
    at[i + 1] = s1;
    posOf[s1] = i + 1;
    posOf[s2] = i;
  }
  return posOf;
}

/** Component label for each starting strand position (labels 0..mu-1 in order of first appearance). */
export function componentOfStrand(b: Braid): number[] {
  const perm = permutation(b);
  const comp = new Array<number>(b.n).fill(-1);
  let next = 0;
  for (let s = 0; s < b.n; s++) {
    if (comp[s] !== -1) continue;
    let x = s;
    while (comp[x] === -1) {
      comp[x] = next;
      x = perm[x];
    }
    next++;
  }
  return comp;
}

/** Number of link components (mu) = number of cycles of the permutation. */
export function components(b: Braid): number {
  const comp = componentOfStrand(b);
  return comp.length === 0 ? 0 : Math.max(...comp) + 1;
}

/**
 * Columns i (1..n-1) that never appear. A braid missing a generator closes to a
 * split link. The converse is false: a braid using every generator can still be split.
 */
export function missingGenerators(b: Braid): number[] {
  const seen = new Array<boolean>(b.n).fill(false);
  for (const g of b.word) seen[Math.abs(g)] = true;
  const out: number[] = [];
  for (let i = 1; i < b.n; i++) if (!seen[i]) out.push(i);
  return out;
}

export function isSplitBraid(b: Braid): boolean {
  return missingGenerators(b).length > 0;
}

/**
 * Split a braid at missing generators into independent sub-braids, each re-indexed
 * to start at strand 1. A braid with no missing generators returns [itself].
 */
export function splitPieces(b: Braid): Braid[] {
  const missing = new Set(missingGenerators(b));
  const pieces: Braid[] = [];
  let start = 1; // first strand of current block (1-based)
  for (let cut = 1; cut <= b.n; cut++) {
    if (cut === b.n || missing.has(cut)) {
      const lo = start;
      const hi = cut; // strands lo..hi
      const word = Array.from(b.word).filter((g) => Math.abs(g) >= lo && Math.abs(g) < hi)
        .map((g) => Math.sign(g) * (Math.abs(g) - lo + 1));
      pieces.push(makeBraid(hi - lo + 1, word));
      start = cut + 1;
    }
  }
  return pieces;
}

/**
 * Pairwise linking numbers. Each crossing between strands of different components
 * contributes sign/2 to lk of that pair.
 */
export function linkingNumbers(b: Braid): { mu: number; pairs: Array<{ a: number; b: number; lk: number }>; total: number } {
  const comp = componentOfStrand(b);
  const mu = comp.length === 0 ? 0 : Math.max(...comp) + 1;
  const at = Array.from({ length: b.n }, (_, i) => i);
  const twice = new Map<string, number>();
  for (const g of b.word) {
    const i = Math.abs(g) - 1;
    const ca = comp[at[i]];
    const cb = comp[at[i + 1]];
    if (ca !== cb) {
      const key = ca < cb ? `${ca},${cb}` : `${cb},${ca}`;
      twice.set(key, (twice.get(key) ?? 0) + (g > 0 ? 1 : -1));
    }
    const t = at[i];
    at[i] = at[i + 1];
    at[i + 1] = t;
  }
  const pairs: Array<{ a: number; b: number; lk: number }> = [];
  let total = 0;
  for (let x = 0; x < mu; x++) {
    for (let y = x + 1; y < mu; y++) {
      const lk = (twice.get(`${x},${y}`) ?? 0) / 2;
      pairs.push({ a: x, b: y, lk });
      total += lk;
    }
  }
  return { mu, pairs, total };
}
