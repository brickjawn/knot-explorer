// Messages between the UI and the invariants worker. Laurent polynomials and
// BigInts are not structured-clone friendly in every browser, so they travel
// as plain arrays and strings.

import type { Readout, Maybe } from "../engine/index";
import type { ColoringSummary, PrimeColoring } from "../engine/coloring";
import { Laurent } from "../engine/laurent";
import type { Provenance } from "../engine/chirality";
import type { KnotTableJson } from "../engine/identify";

export type WirePoly = Array<[number, string]>;

export function toWire(p: Laurent): WirePoly {
  return p.entries().map(([k, v]) => [k, v.toString()]);
}

export function fromWire(w: WirePoly): Laurent {
  return new Laurent(w.map(([k, v]) => [k, BigInt(v)] as [number, bigint]));
}

export type WireMaybe<T> =
  | { status: "ok"; value: T }
  | { status: "skipped"; reason: "strands" | "budget" }
  | { status: "pending" };

export interface WirePrimeColoring extends Omit<PrimeColoring, "total"> {
  total: string;
}

export interface WireColoringSummary {
  primes: WirePrimeColoring[];
  unboundedZeroDet: boolean;
}

export interface WireReadout extends Omit<Readout, "alexander" | "conway" | "det" | "jones" | "colorings"> {
  alexander: WirePoly;
  conway: WirePoly;
  det: string;
  colorings: WireColoringSummary;
  jones: WireMaybe<WirePoly>;
}

export function readoutToWire(r: Readout): WireReadout {
  return {
    ...r,
    alexander: toWire(r.alexander),
    conway: toWire(r.conway),
    det: r.det.toString(),
    colorings: {
      unboundedZeroDet: r.colorings.unboundedZeroDet,
      primes: r.colorings.primes.map((x) => ({ ...x, total: x.total.toString() })),
    },
    jones: r.jones.status === "ok" ? { status: "ok", value: toWire(r.jones.value) } : r.jones,
  };
}

export function readoutFromWire(w: WireReadout): Readout {
  const jones: Maybe<Laurent> = w.jones.status === "ok" ? { status: "ok", value: fromWire(w.jones.value) } : w.jones;
  const colorings: ColoringSummary = {
    unboundedZeroDet: w.colorings.unboundedZeroDet,
    primes: w.colorings.primes.map((x) => ({ ...x, total: BigInt(x.total) })),
  };
  return { ...w, alexander: fromWire(w.alexander), conway: fromWire(w.conway), det: BigInt(w.det), colorings, jones };
}

export type ToWorker =
  | { type: "table"; table: KnotTableJson }
  | { type: "compute"; jobId: number; n: number; word: number[]; provenance: Provenance; budget?: { jones: number; signatureMaxSize: number } };

export type FromWorker =
  | { type: "result"; jobId: number; phase: "fast" | "full"; readout: WireReadout }
  | { type: "error"; jobId: number; message: string };
