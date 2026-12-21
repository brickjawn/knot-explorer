// Engine entry point: computeAll(braid, provenance) -> Readout.

import {
  Braid, components, crossings, isSplitBraid, linkingNumbers, missingGenerators, writhe,
} from "./braid";
import { alexander, conwayFromAlexander, determinantFromAlexander } from "./burau";
import { BUDGET, jonesGate, signatureGate } from "./budget";
import { Badge, Provenance, chiralityBadge } from "./chirality";
import { ColoringSummary, computeColorings } from "./coloring";
import { IdResult, KnotTable, identify } from "./identify";
import { isSymmetric, jones } from "./jones";
import { Laurent } from "./laurent";
import { braidSignature } from "./seifert";

export type Maybe<T> =
  | { status: "ok"; value: T }
  | { status: "skipped"; reason: "strands" | "budget" }
  | { status: "pending" };

export interface Readout {
  n: number;
  c: number;
  w: number;
  mu: number;
  split: boolean;
  missingGenerators: number[];
  linking: ReturnType<typeof linkingNumbers> | null;
  /** Conway-normalized Alexander, doubled exponents. */
  alexander: Laurent;
  /** Conway polynomial, key = power of z. */
  conway: Laurent;
  det: bigint;
  /** Exact Fox p-colorings for odd primes dividing det(K) (or det=0 links). */
  colorings: ColoringSummary;
  /** (c - n + 2 - mu)/2, an upper bound; null for split braids. */
  genusBound: number | null;
  /** Exact values from the table, only while table provenance is intact. */
  genusExact: number | null;
  crossingNumberExact: number | null;
  /** Jones, doubled exponents. */
  jones: Maybe<Laurent>;
  signature: Maybe<number>;
  badge: Badge;
  id: IdResult | null;
}

export interface ComputeOptions {
  table?: KnotTable | null;
  /** "fast" skips Jones and signature (they report "pending"). */
  phase?: "fast" | "full";
  budget?: { jones: number; signatureMaxSize: number };
}

export function computeAll(b: Braid, prov: Provenance, opts: ComputeOptions = {}): Readout {
  const phase = opts.phase ?? "full";
  const budget = opts.budget ?? BUDGET;
  const mu = components(b);
  const split = isSplitBraid(b);
  const A = alexander(b);
  const conway = conwayFromAlexander(A);
  const det = determinantFromAlexander(A);
  const colorings = computeColorings(b, det, mu);
  const linking = mu >= 2 ? linkingNumbers(b) : null;

  let J: Maybe<Laurent> = { status: "pending" };
  let S: Maybe<number> = { status: "pending" };
  if (phase === "full") {
    const jg = jonesGate(b, budget.jones);
    J = jg.run ? { status: "ok", value: jones(b).poly } : { status: "skipped", reason: jg.reason };
    const sg = signatureGate(b, budget.signatureMaxSize);
    S = sg.run ? { status: "ok", value: braidSignature(b) } : { status: "skipped", reason: sg.reason };
  }
  const sigVal = S.status === "ok" ? S.value : null;
  const jonesVal = J.status === "ok" ? J.value : null;

  const badge = chiralityBadge(
    { mu, signature: sigVal, jonesSymmetric: jonesVal ? isSymmetric(jonesVal) : null },
    prov,
  );

  let id: IdResult | null = null;
  if (opts.table && phase === "full") {
    id = identify(
      { mu, jones: jonesVal, conway, signature: sigVal, det, split, linkingTotal: linking?.total ?? null },
      opts.table,
    );
  }

  const c = crossings(b);
  return {
    n: b.n,
    c,
    w: writhe(b),
    mu,
    split,
    missingGenerators: missingGenerators(b),
    linking,
    alexander: A,
    conway,
    det,
    colorings,
    genusBound: split ? null : (c - b.n + 2 - mu) / 2,
    genusExact: prov.kind === "table" ? prov.genus : null,
    crossingNumberExact: prov.kind === "table" ? prov.crossingNumber : null,
    jones: J,
    signature: S,
    badge,
    id,
  };
}

export * from "./braid";
export * from "./moves";
export * from "./constructions";
export * from "./chirality";
export * from "./coloring";
export * from "./families";
export * from "./identify";
export * from "./budget";
export { Laurent } from "./laurent";
