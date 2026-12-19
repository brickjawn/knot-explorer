// Knot identification by table lookup.
// Results always read "Invariants match ...": the table stops at 12 crossings,
// so a match is evidence, not proof.

import { Laurent } from "./laurent";
import { Symmetry, isAmphicheiralSymmetry, parseSymmetry } from "./chirality";

export interface TableKnot {
  name: string;
  braid: number[];
  n: number;
  c: number;
  g: number;
  bi: number;
  sym: string;
  J: number[]; // [lowExp, coefs...] in t
  C: number[]; // [lowExp, coefs...] in z
  s: number;
  d: number;
}

export interface KnotTableJson {
  knots: TableKnot[];
}

export interface KnotTable {
  knots: TableKnot[];
  byName: Map<string, TableKnot>;
  full: Map<string, TableKnot[]>; // Jones | Conway | signature
  weak: Map<string, TableKnot[]>; // Conway | signature | det
  weakest: Map<string, TableKnot[]>; // Conway | det
}

/** KnotInfo "11n_34" -> "11n34"; Rolfsen names like "5_2" stay as they are. */
export function displayName(name: string): string {
  return name.replace(/^(\d+[an])_(\d+)$/, "$1$2");
}

function denseKey(d: number[]): string {
  return d.join(",");
}

function laurentDense(p: Laurent): number[] {
  if (p.isZero()) return [0];
  const lo = p.minExp();
  const hi = p.maxExp();
  const out = [lo];
  for (let e = lo; e <= hi; e++) out.push(Number(p.coef(e)));
  return out;
}

function push(m: Map<string, TableKnot[]>, k: string, v: TableKnot) {
  const a = m.get(k);
  if (a) a.push(v);
  else m.set(k, [v]);
}

export function buildTable(json: KnotTableJson): KnotTable {
  const t: KnotTable = { knots: json.knots, byName: new Map(), full: new Map(), weak: new Map(), weakest: new Map() };
  for (const k of json.knots) {
    t.byName.set(k.name, k);
    const C = denseKey(k.C);
    push(t.full, `${denseKey(k.J)}|${C}|${k.s}`, k);
    push(t.weak, `${C}|${k.s}|${k.d}`, k);
    push(t.weakest, `${C}|${k.d}`, k);
  }
  return t;
}

export function symmetryOf(k: TableKnot): Symmetry {
  return parseSymmetry(k.sym, k.name);
}

export interface IdQuery {
  mu: number;
  /** Jones in doubled exponents, or null if skipped. */
  jones: Laurent | null;
  /** Conway polynomial, key = power of z. */
  conway: Laurent;
  signature: number | null;
  det: bigint;
}

export type Polarity = "same" | "mirror" | "either" | "amphicheiral";

export interface IdCandidate {
  name: string;
  polarity: Polarity;
}

export interface IdResult {
  status: "match" | "no-match" | "not-a-knot";
  strength: "full" | "weak" | "weakest" | null;
  candidates: IdCandidate[];
  summary: string;
}

/** Plain (integer) exponent Jones from doubled keys; knots only. */
function jonesPlain(p: Laurent): Laurent {
  return p.mapExp((k) => {
    if (k % 2 !== 0) throw new Error("knot Jones has a half-integer power");
    return k / 2;
  });
}

export function identify(q: IdQuery, table: KnotTable): IdResult {
  if (q.mu !== 1) return { status: "not-a-knot", strength: null, candidates: [], summary: "Identification is for knots only" };
  const C = denseKey(laurentDense(q.conway));
  let strength: IdResult["strength"];
  let direct: TableKnot[];
  let mirrored: TableKnot[];
  if (q.jones !== null && q.signature !== null) {
    strength = "full";
    const Jp = jonesPlain(q.jones);
    direct = table.full.get(`${denseKey(laurentDense(Jp))}|${C}|${q.signature}`) ?? [];
    mirrored = table.full.get(`${denseKey(laurentDense(Jp.mapExp((e) => -e)))}|${C}|${-q.signature}`) ?? [];
  } else if (q.signature !== null) {
    strength = "weak";
    direct = table.weak.get(`${C}|${q.signature}|${q.det}`) ?? [];
    mirrored = table.weak.get(`${C}|${-q.signature}|${q.det}`) ?? [];
  } else {
    strength = "weakest";
    direct = table.weakest.get(`${C}|${q.det}`) ?? [];
    mirrored = direct;
  }
  const names = new Map<string, { k: TableKnot; d: boolean; m: boolean }>();
  for (const k of direct) names.set(k.name, { k, d: true, m: names.get(k.name)?.m ?? false });
  for (const k of mirrored) names.set(k.name, { k, d: names.get(k.name)?.d ?? false, m: true });
  const candidates: IdCandidate[] = [...names.values()].map(({ k, d, m }) => {
    const amph = isAmphicheiralSymmetry(symmetryOf(k));
    const polarity: Polarity = amph ? "amphicheiral" : d && m ? "either" : d ? "same" : "mirror";
    return { name: k.name, polarity };
  });
  candidates.sort((a, b) => (table.byName.get(a.name)!.c - table.byName.get(b.name)!.c) || a.name.localeCompare(b.name));
  if (candidates.length === 0) {
    return { status: "no-match", strength, candidates, summary: "No match among knots up to 12 crossings" };
  }
  const tail = strength === "full" ? "" : strength === "weak" ? " (weaker match: Jones skipped)" : " (weakest match: Jones and signature skipped)";
  return { status: "match", strength, candidates, summary: summarize(candidates) + tail };
}

function phrase(c: IdCandidate): string {
  const n = displayName(c.name);
  if (c.name === "0_1") return "the unknot (not a proof)";
  switch (c.polarity) {
    case "same":
    case "amphicheiral":
      return n;
    case "mirror":
      return `mirror of ${n}`;
    case "either":
      return `${n} or its mirror (polarity unresolved)`;
  }
}

function summarize(c: IdCandidate[]): string {
  if (c.length === 1) return `Invariants match ${phrase(c[0])}`;
  return `Invariants match ${c.map(phrase).join(", ")} (these invariants can't separate them)`;
}
