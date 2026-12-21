// Fox p-coloring solver, formatting, arc-tracing, and isotopy invariance tests.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { makeBraid, parseBraid } from "../src/engine/braid";
import { alexander, determinantFromAlexander } from "../src/engine/burau";
import {
  computeColorings, formatColoringSummary, oddPrimeDivisors, propagateColors, solveModP, traceBraidArcColors,
} from "../src/engine/coloring";
import { connectedSum } from "../src/engine/constructions";
import { braidRelation, commute, conjugate, insertPair, stabilize } from "../src/engine/moves";
import { stackedCurve } from "../src/geometry/embed";
import type { KnotTableJson } from "../src/engine/identify";

const tableJson = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../src/data/table.json"), "utf8"),
) as KnotTableJson;

describe("Fox p-colorings", () => {
  it("matches p | det(K) iff nullity >= 2 across all 85 knots up to 9 crossings", () => {
    const core = tableJson.knots.filter((k) => k.c <= 9);
    expect(core.length).toBe(85);
    for (const k of core) {
      const b = makeBraid(k.n, k.braid);
      const det = BigInt(k.d);
      const summary = computeColorings(b, det, 1);
      const expectedPrimes = oddPrimeDivisors(det);
      expect(summary.unboundedZeroDet).toBe(false);
      expect(summary.primes.map((x) => x.p)).toEqual(expectedPrimes);
      for (const pc of summary.primes) {
        expect(pc.nullity).toBeGreaterThanOrEqual(2);
        expect(pc.total).toBe(BigInt(pc.p) ** BigInt(pc.nullity));
        // sample closes identically under braid propagation and is non-constant
        expect(propagateColors(b, pc.sample, pc.p)).toEqual(pc.sample);
        expect(new Set(pc.sample).size).toBeGreaterThanOrEqual(2);
      }
      // non-dividing small odd primes must have nullity === 1 (trivial colorings only)
      for (const p of [3, 5, 7]) {
        if (det % BigInt(p) !== 0n) {
          expect(solveModP(b, p).nullity).toBe(1);
        }
      }
    }
  });

  it("computes exact 27 colorings (nullity 3) for composite 3_1 # 3_1 at p = 3", () => {
    const trefoil = parseBraid("[1,1,1]");
    const granny = connectedSum(trefoil, trefoil, false);
    const det = determinantFromAlexander(alexander(granny));
    expect(det).toBe(9n);
    const c = computeColorings(granny, det, 1);
    expect(c.primes.length).toBe(1);
    expect(c.primes[0].p).toBe(3);
    expect(c.primes[0].nullity).toBe(3);
    expect(c.primes[0].total).toBe(27n);
    expect(formatColoringSummary(c, det)).toBe("p = 3 (27 colorings)");
  });

  it("formats only dividing primes (never 'p=5: none · p=7: none')", () => {
    const trefoil = parseBraid("[1,1,1]");
    expect(formatColoringSummary(computeColorings(trefoil, 3n, 1), 3n)).toBe("p = 3 (9 colorings)");

    const unknot = makeBraid(1, []);
    expect(formatColoringSummary(computeColorings(unknot, 1n, 1), 1n)).toBe("none (det = 1)");

    const k10_124 = tableJson.knots.find((k) => k.name === "10_124")!;
    expect(k10_124.d).toBe(1);
    expect(formatColoringSummary(computeColorings(makeBraid(k10_124.n, k10_124.braid), 1n, 1), 1n)).toBe("none (det = 1)");

    const k8_21 = tableJson.knots.find((k) => k.name === "8_21")!;
    expect(k8_21.d).toBe(15);
    const s821 = formatColoringSummary(computeColorings(makeBraid(k8_21.n, k8_21.braid), 15n, 1), 15n);
    expect(s821).toBe("p = 3 (9 colorings) · p = 5 (25 colorings)");
    expect(s821).not.toContain("none");
  });

  it("traceBraidArcColors matches stackedCurve vertex counts 1-to-1 and uses valid residues", () => {
    for (const name of ["3_1", "4_1", "5_2", "8_21"]) {
      const k = tableJson.knots.find((x) => x.name === name)!;
      const b = makeBraid(k.n, k.braid);
      const curve = stackedCurve(b);
      const first = computeColorings(b, BigInt(k.d), 1).primes[0];
      const traced = traceBraidArcColors(b, first.p, first.sample);
      expect(traced.length).toBe(curve.components.length);
      for (let i = 0; i < curve.components.length; i++) {
        expect(traced[i].length).toBe(curve.components[i].length / 3);
        expect(new Set(traced[i]).size).toBeGreaterThanOrEqual(2);
        for (const col of traced[i]) {
          expect(col).toBeGreaterThanOrEqual(0);
          expect(col).toBeLessThan(first.p);
        }
      }
    }
  });

  it("preserves Fox p-coloring counts under R1, R2, R3, commute, and conjugate isotopies", () => {
    const b0 = parseBraid("[1,1,1]"); // 3_1
    const base = computeColorings(b0, 3n, 1).primes[0].total;
    const moves = [
      stabilize(b0, 1)!.braid,
      stabilize(b0, -1)!.braid,
      insertPair(b0, 1, 1, 1)!.braid,
      conjugate(b0, 1)!.braid,
    ];
    for (const m of moves) {
      const c = computeColorings(m, 3n, 1);
      expect(c.primes.length).toBe(1);
      expect(c.primes[0].total).toBe(base);
    }
    // R3 & commute on 4_1 = [1,-2,1,-2] stabilized
    const f8 = parseBraid("[1,-2,1,-2]");
    const st = stabilize(f8, 1)!.braid; // [1,-2,1,-2,3] on 4 strands: pos 0 and 4 commute after rotation
    const rot = conjugate(st, -1)!.braid; // [3,1,-2,1,-2]
    const com = commute(rot, 0)!.braid; // [1,3,-2,1,-2]
    expect(computeColorings(com, 5n, 1).primes[0].total).toBe(25n);

    // R3 on 8_19 = [1,1,1,2,1,1,1,2] -> contains [1,2,1] at index 2
    const k819 = tableJson.knots.find((x) => x.name === "8_19")!;
    const b819 = makeBraid(k819.n, k819.braid);
    const r3 = braidRelation(b819, 2)!.braid;
    expect(computeColorings(r3, 3n, 1).primes[0].total).toBe(9n);
  });
});
