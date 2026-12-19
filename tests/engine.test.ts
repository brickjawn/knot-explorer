// M0 engine tests. Random tests use a fixed seed.

import { describe, expect, it } from "vitest";
import {
  Braid, components, isSplitBraid, linkingNumbers, makeBraid, mirror, parseBraid, writhe,
} from "../src/engine/braid";
import { jones, isSymmetric } from "../src/engine/jones";
import { alexander, conwayFromAlexander, determinantFromAlexander } from "../src/engine/burau";
import { braidSignature, seifertAlexander, seifertSize } from "../src/engine/seifert";
import { Laurent, parseKnotInfoPoly } from "../src/engine/laurent";
import { runConventionCheck } from "../scripts/conventionCheck";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function randomBraid(r: () => number, maxN = 5, maxLen = 12): Braid {
  const n = 2 + Math.floor(r() * (maxN - 1));
  const len = Math.floor(r() * (maxLen + 1));
  const w: number[] = [];
  for (let k = 0; k < len; k++) w.push((1 + Math.floor(r() * (n - 1))) * (r() < 0.5 ? 1 : -1));
  return makeBraid(n, w);
}

const V = (b: Braid) => jones(b).poly;
const J = (s: string) => parseKnotInfoPoly(s, "t");
const Z = new Laurent([[1, 1n], [-1, -1n]]); // z = t^(1/2) - t^(-1/2), doubled keys

describe("convention check against KnotInfo", () => {
  it("matches Jones, Conway, signature and determinant on all 2,978 knots up to 12 crossings", () => {
    const r = runConventionCheck();
    expect(r.checked).toBe(2978);
    expect(r.mismatches).toEqual([]);
    expect(r.excepted.length).toBe(1); // unknot determinant, documented
  });
});

describe("named knots", () => {
  it("3_1 = [1,1,1]: sigma -2, Jones t + t^3 - t^4, chiral by signature", () => {
    const b = parseBraid("[1,1,1]");
    expect(braidSignature(b)).toBe(-2);
    expect(V(b).equals(J("t + t^3 - t^4"))).toBe(true);
    expect(isSymmetric(V(b))).toBe(false);
  });

  it("4_1: symmetric Jones, sigma 0", () => {
    const b = parseBraid("[1,-2,1,-2]");
    expect(isSymmetric(V(b))).toBe(true);
    expect(braidSignature(b)).toBe(0);
  });

  it("9_42: symmetric Jones but nonzero signature", () => {
    const b = parseBraid("[-1,-1,-1,2,1,1,-3,2,-3]");
    expect(isSymmetric(V(b))).toBe(true);
    expect(Math.abs(braidSignature(b))).toBe(2);
  });

  it("10_48: symmetric Jones and sigma 0, so computation alone cannot prove chirality", () => {
    const b = parseBraid("[-1,-1,-1,-1,2,2,-1,2,2,2]");
    expect(isSymmetric(V(b))).toBe(true);
    expect(braidSignature(b)).toBe(0);
  });

  it("5_1 vs 10_132: same Alexander, Jones of 10_132 is Jones of 5_1 at 1/t, signatures differ", () => {
    const a = parseBraid("[1,1,1,1,1]");
    const b = parseBraid("[1,1,1,-2,-1,-1,-2,-3,2,-3,-3]");
    expect(alexander(a).equals(alexander(b))).toBe(true);
    expect(V(b).equals(V(a).mapExp((k) => -k))).toBe(true);
    expect(braidSignature(a)).toBe(-4);
    expect(braidSignature(b)).toBe(0);
  });
});

describe("links", () => {
  it("positive Hopf link [1,1] in B_2", () => {
    const b = parseBraid("[1,1]");
    expect(components(b)).toBe(2);
    expect(linkingNumbers(b).total).toBe(1);
    expect(V(b).equals(new Laurent([[1, -1n], [5, -1n]]))).toBe(true); // -t^(1/2) - t^(5/2)
    expect(conwayFromAlexander(alexander(b)).equals(Laurent.mono(1, 1n))).toBe(true); // Conway = z
    expect(braidSignature(b)).toBe(-1);
  });

  it("[1,1] in B_3 is split (sigma_2 missing): Alexander 0, Jones picks up a factor", () => {
    const b = makeBraid(3, [1, 1]);
    expect(isSplitBraid(b)).toBe(true);
    expect(alexander(b).isZero()).toBe(true);
    expect(components(b)).toBe(3);
    const hopf = V(parseBraid("[1,1]"));
    const factor = new Laurent([[1, -1n], [-1, -1n]]); // -t^(1/2) - t^(-1/2)
    expect(V(b).equals(hopf.mul(factor))).toBe(true);
  });

  it("T(2,4) = [1,1,1,1]: two components, lk 2", () => {
    const b = parseBraid("[1,1,1,1]");
    expect(components(b)).toBe(2);
    expect(linkingNumbers(b).total).toBe(2);
  });

  it("T(3,6) = (s1 s2)^6: three components", () => {
    const w: number[] = [];
    for (let k = 0; k < 6; k++) w.push(1, 2);
    expect(components(makeBraid(3, w))).toBe(3);
  });
});

describe("random braids (seeded)", () => {
  const r = rng(20261218);
  const sample = Array.from({ length: 400 }, () => randomBraid(r));

  it("half-integer powers appear exactly when the number of components is even", () => {
    for (const b of sample) {
      const mu = components(b);
      const p = V(b);
      const odd = [...p.terms.keys()].some((k) => k % 2 !== 0);
      expect(odd).toBe(mu % 2 === 0);
    }
  });

  it("Conway skein holds for the Burau Alexander polynomial (fixes the link sign rule)", () => {
    for (const b of sample) {
      if (b.word.length === 0) continue;
      const p = Math.floor(r() * b.word.length);
      const w = Array.from(b.word);
      const plus = makeBraid(b.n, w.map((g, i) => (i === p ? Math.abs(g) : g)));
      const minus = makeBraid(b.n, w.map((g, i) => (i === p ? -Math.abs(g) : g)));
      const zero = makeBraid(b.n, w.filter((_, i) => i !== p));
      expect(alexander(plus).sub(alexander(minus)).equals(Z.mul(alexander(zero)))).toBe(true);
    }
  });

  it("Jones skein holds: t^-1 V+ - t V- = (t^(1/2) - t^(-1/2)) V0", () => {
    for (const b of sample) {
      if (b.word.length === 0) continue;
      const p = Math.floor(r() * b.word.length);
      const w = Array.from(b.word);
      const plus = makeBraid(b.n, w.map((g, i) => (i === p ? Math.abs(g) : g)));
      const minus = makeBraid(b.n, w.map((g, i) => (i === p ? -Math.abs(g) : g)));
      const zero = makeBraid(b.n, w.filter((_, i) => i !== p));
      const lhs = V(plus).shift(-2).sub(V(minus).shift(2));
      expect(lhs.equals(Z.mul(V(zero)))).toBe(true);
    }
  });

  it("Seifert-matrix Alexander equals Burau Alexander on non-split links", () => {
    for (const b of sample) {
      if (isSplitBraid(b)) continue;
      expect(seifertAlexander(b).equals(alexander(b))).toBe(true);
    }
  });

  it("mirror: sigma -> -sigma, V(t) -> V(1/t), lk -> -lk, Delta(t) -> Delta(1/t) (Conway z -> -z)", () => {
    for (const b of sample) {
      const m = mirror(b);
      expect(braidSignature(m) + braidSignature(b)).toBe(0);
      expect(V(m).equals(V(b).mapExp((k) => -k))).toBe(true);
      expect(linkingNumbers(m).total + linkingNumbers(b).total).toBe(0);
      expect(alexander(m).equals(alexander(b).mapExp((k) => -k))).toBe(true);
    }
  });

  it("isotopy: conjugation, stabilization and inserting s_i s_i^-1 leave invariants unchanged", () => {
    for (const b of sample) {
      const base = { v: V(b), a: alexander(b), s: braidSignature(b) };
      const w = Array.from(b.word);
      const variants: Braid[] = [
        makeBraid(b.n, w.length ? [...w.slice(1), w[0]] : w), // conjugation
        makeBraid(b.n + 1, [...w, b.n]), // positive stabilization
        makeBraid(b.n + 1, [...w, -b.n]), // negative stabilization
        makeBraid(b.n, [1, -1, ...w]), // R2 pair
      ];
      for (const x of variants) {
        expect(V(x).equals(base.v)).toBe(true);
        expect(alexander(x).equals(base.a)).toBe(true);
        expect(braidSignature(x)).toBe(base.s);
      }
    }
  });

  it("determinant is |Delta(-1)| and odd for knots", () => {
    for (const b of sample) {
      if (components(b) !== 1) continue;
      expect(determinantFromAlexander(alexander(b)) % 2n).toBe(1n);
    }
  });

  it("Seifert genus bound (c - n + 2 - mu)/2 is a nonnegative integer for non-split braids", () => {
    for (const b of sample) {
      if (isSplitBraid(b)) continue;
      const g2 = b.word.length - b.n + 2 - components(b);
      expect(g2 % 2).toBe(0);
      expect(g2).toBeGreaterThanOrEqual(0);
      expect(seifertSize(b)).toBe(b.word.length - b.n + 1);
    }
  });

  it("writhe and crossing counts agree in parity", () => {
    for (const b of sample) expect(Math.abs(writhe(b) - b.word.length) % 2).toBe(0);
  });
});
