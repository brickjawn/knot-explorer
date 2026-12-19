// Braid moves (isotopies) and edits (non-isotopies).
// Every operation returns its kind so provenance (chirality.ts) and delta
// highlights can treat isotopies and edits differently.

import { Braid, makeBraid, mirror as mirrorBraid } from "./braid";

export type MoveKind = "isotopy" | "edit" | "mirror";

export interface MoveResult {
  braid: Braid;
  kind: MoveKind;
  /** Short machine name, e.g. "commute", "flip". */
  name: string;
}

/** UI limit on strands for user braids. Cables may go to 16. */
/** Hard ceilings for anything a user can build. */
export const USER_MAX_STRANDS = 8;
export const USER_MAX_CROSSINGS = 48;

/** The limits in force: a settings choice, never above the ceilings. */
export const LIMITS = { strands: USER_MAX_STRANDS, crossings: USER_MAX_CROSSINGS };

export function setLimits(strands: number, crossings: number): void {
  LIMITS.strands = Math.max(2, Math.min(USER_MAX_STRANDS, Math.floor(strands)));
  LIMITS.crossings = Math.max(1, Math.min(USER_MAX_CROSSINGS, Math.floor(crossings)));
}

const w = (b: Braid) => Array.from(b.word);

function out(b: Braid, word: number[], kind: MoveKind, name: string, n = b.n): MoveResult {
  return { braid: makeBraid(n, word), kind, name };
}

// ---------- isotopies ----------

/** Far commutation of positions p and p+1 (|i - j| >= 2). */
export function commute(b: Braid, p: number): MoveResult | null {
  const x = w(b);
  if (p < 0 || p + 1 >= x.length) return null;
  if (Math.abs(Math.abs(x[p]) - Math.abs(x[p + 1])) < 2) return null;
  [x[p], x[p + 1]] = [x[p + 1], x[p]];
  return out(b, x, "isotopy", "commute");
}

/** Braid relation (R3) on positions p..p+2: s_i s_j s_i -> s_j s_i s_j with |i - j| = 1, all the same sign. */
export function braidRelation(b: Braid, p: number): MoveResult | null {
  const x = w(b);
  if (p < 0 || p + 2 >= x.length) return null;
  const [a, c, d] = [x[p], x[p + 1], x[p + 2]];
  if (a !== d) return null;
  if (Math.sign(a) !== Math.sign(c)) return null;
  if (Math.abs(Math.abs(a) - Math.abs(c)) !== 1) return null;
  x[p] = c;
  x[p + 1] = a;
  x[p + 2] = c;
  return out(b, x, "isotopy", "braid-relation");
}

/** Cancel an adjacent inverse pair at p, p+1 (R2). */
export function cancelPair(b: Braid, p: number): MoveResult | null {
  const x = w(b);
  if (p < 0 || p + 1 >= x.length) return null;
  if (x[p] !== -x[p + 1]) return null;
  x.splice(p, 2);
  return out(b, x, "isotopy", "cancel-pair");
}

/** Insert s_i^e s_i^-e before position p (R2). */
export function insertPair(b: Braid, p: number, i: number, e: 1 | -1): MoveResult | null {
  if (i < 1 || i > b.n - 1 || p < 0 || p > b.word.length) return null;
  if (b.word.length + 2 > LIMITS.crossings) return null;
  const x = w(b);
  x.splice(p, 0, e * i, -e * i);
  return out(b, x, "isotopy", "insert-pair");
}

/** Conjugation: rotate the word by one (dir 1 moves the first letter to the end). */
export function conjugate(b: Braid, dir: 1 | -1 = 1): MoveResult | null {
  const x = w(b);
  if (x.length < 2) return null;
  if (dir === 1) x.push(x.shift()!);
  else x.unshift(x.pop()!);
  return out(b, x, "isotopy", "conjugate");
}

/** Markov stabilization: beta in B_n -> beta s_n^e in B_(n+1) (R1). */
export function stabilize(b: Braid, e: 1 | -1): MoveResult | null {
  if (b.n + 1 > LIMITS.strands || b.word.length + 1 > LIMITS.crossings) return null;
  return out(b, [...w(b), e * b.n], "isotopy", "stabilize", b.n + 1);
}

/**
 * Markov destabilization. Valid when s_(n-1) appears exactly once: rotate that
 * letter to the end (conjugation) and remove it, dropping one strand.
 */
export function destabilize(b: Braid): MoveResult | null {
  if (b.n < 2) return null;
  const x = w(b);
  const top = b.n - 1;
  const idx = x.map((g, k) => (Math.abs(g) === top ? k : -1)).filter((k) => k >= 0);
  if (idx.length !== 1) return null;
  const k = idx[0];
  const rotated = [...x.slice(k + 1), ...x.slice(0, k)];
  return out(b, rotated, "isotopy", "destabilize", b.n - 1);
}

// ---------- edits (not isotopies) ----------

export function flip(b: Braid, p: number): MoveResult | null {
  const x = w(b);
  if (p < 0 || p >= x.length) return null;
  x[p] = -x[p];
  return out(b, x, "edit", "flip");
}

export function insertGenerator(b: Braid, p: number, g: number): MoveResult | null {
  if (g === 0 || Math.abs(g) > b.n - 1 || p < 0 || p > b.word.length) return null;
  if (b.word.length + 1 > LIMITS.crossings) return null;
  const x = w(b);
  x.splice(p, 0, g);
  return out(b, x, "edit", "insert");
}

export function deleteGenerator(b: Braid, p: number): MoveResult | null {
  const x = w(b);
  if (p < 0 || p >= x.length) return null;
  x.splice(p, 1);
  return out(b, x, "edit", "delete");
}

/** Mirror keeps chirality status and flips polarity, so it has its own kind. */
export function mirrorMove(b: Braid): MoveResult {
  return { braid: mirrorBraid(b), kind: "mirror", name: "mirror" };
}

// ---------- menu for the UI ----------

export interface MoveOption {
  name: string;
  label: string;
  kind: MoveKind;
  result: MoveResult;
}

/** Every operation valid at word position p, isotopies first. */
export function movesAt(b: Braid, p: number): MoveOption[] {
  const opts: MoveOption[] = [];
  const add = (label: string, r: MoveResult | null) => {
    if (r) opts.push({ name: r.name, label, kind: r.kind, result: r });
  };
  add("Slide right (commute)", commute(b, p));
  add("Slide left (commute)", commute(b, p - 1));
  add("Braid relation (R3)", braidRelation(b, p));
  add("Braid relation (R3)", braidRelation(b, p - 1));
  add("Braid relation (R3)", braidRelation(b, p - 2));
  add("Cancel pair (R2)", cancelPair(b, p));
  add("Cancel pair (R2)", cancelPair(b, p - 1));
  add("Flip crossing", flip(b, p));
  add("Delete crossing", deleteGenerator(b, p));
  // de-duplicate identical results (R3 can be reachable from two anchors)
  const seen = new Set<string>();
  return opts.filter((o) => {
    const k = `${o.name}:${o.result.braid.n}:${Array.from(o.result.braid.word).join(",")}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
