// Knot identification by table lookup with 4 explicit outcomes:
//   - "prime":      matches prime table knot(s) up to 12 crossings
//   - "composite":  matches connected-sum product of prime knots (e.g. 3_1 # mirror 3_1)
//   - "link":       multi-component link (mu >= 2), with classic link recognition
//   - "unresolved": single-component knot with no prime (<=12c) or composite match
//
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

interface SignedFactor {
  name: string;
  polarity: "same" | "mirror" | "amphicheiral";
  c: number;
  d: bigint;
  s: number;
  C: Laurent;
  J: Laurent;
}

export interface KnotTable {
  knots: TableKnot[];
  byName: Map<string, TableKnot>;
  full: Map<string, TableKnot[]>; // Jones | Conway | signature
  weak: Map<string, TableKnot[]>; // Conway | signature | det
  weakest: Map<string, TableKnot[]>; // Conway | det
  /** Signed prime factors (c <= 9 plus det=1 knots) used for composite identification. */
  factors: SignedFactor[];
  /** Small prime factors (c <= 5) for 3-factor composite checks. */
  smallFactors: SignedFactor[];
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

function laurentFromDense(d: number[]): Laurent {
  if (d.length <= 1) return Laurent.zero();
  return Laurent.fromArray(d[0], d.slice(1));
}

function push(m: Map<string, TableKnot[]>, k: string, v: TableKnot) {
  const a = m.get(k);
  if (a) a.push(v);
  else m.set(k, [v]);
}

export function buildTable(json: KnotTableJson): KnotTable {
  const factors: SignedFactor[] = [];
  const smallFactors: SignedFactor[] = [];
  const t: KnotTable = {
    knots: json.knots,
    byName: new Map(),
    full: new Map(),
    weak: new Map(),
    weakest: new Map(),
    factors,
    smallFactors,
  };
  for (const k of json.knots) {
    t.byName.set(k.name, k);
    const C = denseKey(k.C);
    push(t.full, `${denseKey(k.J)}|${C}|${k.s}`, k);
    push(t.weak, `${C}|${k.s}|${k.d}`, k);
    push(t.weakest, `${C}|${k.d}`, k);

    if (k.c > 0 && (k.c <= 9 || k.d === 1)) {
      const Cpoly = laurentFromDense(k.C);
      const Jpoly = laurentFromDense(k.J);
      const amph = isAmphicheiralSymmetry(symmetryOf(k));
      const d = BigInt(k.d);
      const fSame: SignedFactor = { name: k.name, polarity: amph ? "amphicheiral" : "same", c: k.c, d, s: k.s, C: Cpoly, J: Jpoly };
      factors.push(fSame);
      if (k.c <= 5) smallFactors.push(fSame);
      if (!amph) {
        const fMir: SignedFactor = {
          name: k.name,
          polarity: "mirror",
          c: k.c,
          d,
          s: -k.s,
          C: Cpoly,
          J: Jpoly.mapExp((e) => -e),
        };
        factors.push(fMir);
        if (k.c <= 5) smallFactors.push(fMir);
      }
    }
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
  split?: boolean;
  linkingTotal?: number | null;
}

export type Polarity = "same" | "mirror" | "either" | "amphicheiral";

export interface IdCandidate {
  name: string;
  polarity: Polarity;
}

export interface CompositeCandidate {
  factors: IdCandidate[];
  /** Recognizable common name when applicable (e.g., "square knot", "granny knot"). */
  label?: string;
}

export interface LinkInfo {
  mu: number;
  split: boolean;
  lkTotal: number | null;
  matchedName: string | null;
}

export type IdOutcome = "prime" | "composite" | "link" | "unresolved";

export interface IdResult {
  status: "match" | "no-match" | "not-a-knot";
  outcome: IdOutcome;
  strength: "full" | "weak" | "weakest" | null;
  candidates: IdCandidate[];
  composites: CompositeCandidate[];
  linkInfo?: LinkInfo;
  summary: string;
}

/** Plain (integer) exponent Jones from doubled keys; knots only. */
function jonesPlain(p: Laurent): Laurent {
  return p.mapExp((k) => {
    if (k % 2 !== 0) throw new Error("knot Jones has a half-integer power");
    return k / 2;
  });
}

function identifyLink(q: IdQuery): IdResult {
  const split = Boolean(q.split);
  const lkTotal = q.linkingTotal ?? null;
  let matchedName: string | null = null;
  if (q.mu === 2) {
    if (split && q.conway.isZero() && q.det === 0n) {
      matchedName = "2-component unlink (split)";
    } else if (!split && q.det === 2n && q.conway.equals(Laurent.mono(1, 1n)) && lkTotal !== null && Math.abs(lkTotal) === 1) {
      matchedName = lkTotal > 0 ? "Hopf link T(2, 2)" : "mirror Hopf link T(2, −2)";
    } else if (!split && q.det === 2n && q.conway.equals(Laurent.mono(1, -1n)) && lkTotal !== null && Math.abs(lkTotal) === 1) {
      matchedName = "Hopf link T(2, −2)";
    } else if (!split && q.det === 4n && lkTotal !== null && Math.abs(lkTotal) === 2) {
      matchedName = lkTotal > 0 ? "Solomon link T(2, 4)" : "mirror Solomon link T(2, −4)";
    } else if (!split && q.det === 8n && lkTotal === 0) {
      matchedName = "Whitehead link candidate (lk = 0, det = 8)";
    }
  } else if (q.mu === 3 && !split && q.det === 0n && lkTotal === 0 && q.conway.equals(Laurent.mono(4, 1n))) {
    matchedName = "Borromean rings candidate";
  }

  const lkText = lkTotal !== null ? `, total lk = ${Number.isInteger(lkTotal) ? lkTotal : `${lkTotal * 2}/2`}` : "";
  const summary = matchedName
    ? `Invariants match ${matchedName} (${q.mu} components${lkText})`
    : `${q.mu}-component ${split ? "split " : ""}link${lkText}`;

  return {
    status: "not-a-knot",
    outcome: "link",
    strength: null,
    candidates: [],
    composites: [],
    linkInfo: { mu: q.mu, split, lkTotal, matchedName },
    summary,
  };
}

function compositeLabel(factors: IdCandidate[]): string | undefined {
  if (factors.length === 2 && factors[0].name === "3_1" && factors[1].name === "3_1") {
    if (factors[0].polarity !== factors[1].polarity) return "square knot";
    return "granny knot";
  }
  return undefined;
}

function findComposites(q: IdQuery, Jp: Laurent | null, table: KnotTable): CompositeCandidate[] {
  const out: CompositeCandidate[] = [];
  const seen = new Set<string>();
  const fs = table.factors;

  const pushComp = (list: SignedFactor[]) => {
    const factors: IdCandidate[] = list.map((f) => ({ name: f.name, polarity: f.polarity }));
    const key = factors.map((f) => `${f.name}:${f.polarity}`).join("#");
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ factors, label: compositeLabel(factors) });
  };

  // 2-factor connected sums
  for (let i = 0; i < fs.length; i++) {
    const a = fs[i];
    if (a.d !== 0n && q.det % a.d !== 0n) continue;
    for (let j = i; j < fs.length; j++) {
      const b = fs[j];
      if (a.d * b.d !== q.det) continue;
      if (q.signature !== null && a.s + b.s !== q.signature) continue;
      if (!a.C.mul(b.C).equals(q.conway)) continue;
      if (Jp !== null && !a.J.mul(b.J).equals(Jp)) continue;
      pushComp([a, b]);
      if (out.length >= 6) return out;
    }
  }

  // 3-factor connected sums of small prime knots (c <= 5)
  if (out.length === 0) {
    const sf = table.smallFactors;
    for (let i = 0; i < sf.length; i++) {
      const a = sf[i];
      if (q.det % a.d !== 0n) continue;
      for (let j = i; j < sf.length; j++) {
        const b = sf[j];
        const dab = a.d * b.d;
        if (q.det % dab !== 0n) continue;
        const Cab = a.C.mul(b.C);
        for (let k = j; k < sf.length; k++) {
          const c = sf[k];
          if (dab * c.d !== q.det) continue;
          if (q.signature !== null && a.s + b.s + c.s !== q.signature) continue;
          if (!Cab.mul(c.C).equals(q.conway)) continue;
          if (Jp !== null && !a.J.mul(b.J).mul(c.J).equals(Jp)) continue;
          pushComp([a, b, c]);
          if (out.length >= 4) return out;
        }
      }
    }
  }

  return out;
}

export function identify(q: IdQuery, table: KnotTable): IdResult {
  if (q.mu !== 1) return identifyLink(q);
  const C = denseKey(laurentDense(q.conway));
  let strength: IdResult["strength"];
  let direct: TableKnot[];
  let mirrored: TableKnot[];
  let Jp: Laurent | null = null;
  if (q.jones !== null && q.signature !== null) {
    strength = "full";
    Jp = jonesPlain(q.jones);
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

  const tail =
    strength === "full"
      ? ""
      : strength === "weak"
        ? " (weaker match: Jones skipped)"
        : " (weakest match: Jones and signature skipped)";

  if (candidates.length > 0) {
    return {
      status: "match",
      outcome: "prime",
      strength,
      candidates,
      composites: [],
      summary: summarize(candidates) + tail,
    };
  }

  // No prime match up to 12 crossings: check composite factorizations
  const composites = findComposites(q, Jp, table);
  if (composites.length > 0) {
    const first = composites[0];
    const expr = first.factors.map(phrase).join(" # ");
    const tag = first.label ? ` (${first.label})` : "";
    const extra = composites.length > 1 ? ` (+${composites.length - 1} other factorization${composites.length > 2 ? "s" : ""})` : "";
    return {
      status: "no-match",
      outcome: "composite",
      strength,
      candidates: [],
      composites,
      summary: `Invariants match composite ${expr}${tag}${extra}${tail}`,
    };
  }

  const reason =
    strength === "full"
      ? "No prime (≤ 12 crossings) or 2-factor composite match"
      : "Unresolved (no match in table; some invariants were skipped by budget)";
  return {
    status: "no-match",
    outcome: "unresolved",
    strength,
    candidates: [],
    composites: [],
    summary: reason,
  };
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
