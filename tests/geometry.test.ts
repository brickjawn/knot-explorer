// Geometry tests. Signs are checked with the
// Gauss linking number, so the picture always has the same chirality as the math.

import { describe, expect, it } from "vitest";
import { components as braidComponents, linkingNumbers, makeBraid, parseBraid } from "../src/engine/braid";
import { stackedCurve } from "../src/geometry/embed";
import { linkingNumber } from "../src/geometry/gauss";
import { createState, isSettled, recentre, step, components as relaxedComponents } from "../src/geometry/relax";
import { torusCurve } from "../src/geometry/torus";
import { cableStrands } from "../src/geometry/cable";
import { seifertSurface } from "../src/geometry/seifertSurface";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Pairwise Gauss linking numbers of a curve's components, keyed by braid component ids. */
function geometricLk(comps: Float32Array[], ids: number[]): Map<string, number> {
  const m = new Map<string, number>();
  for (let a = 0; a < comps.length; a++) {
    for (let b = a + 1; b < comps.length; b++) {
      const [x, y] = ids[a] < ids[b] ? [ids[a], ids[b]] : [ids[b], ids[a]];
      m.set(`${x},${y}`, Math.round(linkingNumber(comps[a], comps[b]) * 1000) / 1000);
    }
  }
  return m;
}

describe("stacked embedding has the engine's chirality", () => {
  it("positive Hopf link has lk +1, negative -1, T(2,4) +2", () => {
    for (const [w, lk] of [["[1,1]", 1], ["[-1,-1]", -1], ["[1,1,1,1]", 2]] as const) {
      const c = stackedCurve(parseBraid(w));
      expect(linkingNumber(c.components[0], c.components[1])).toBeCloseTo(lk, 6);
    }
  });

  it("random links: every pairwise geometric lk equals the braid's lk", () => {
    const r = rng(99);
    for (let t = 0; t < 40; t++) {
      const n = 2 + Math.floor(r() * 3);
      const w: number[] = [];
      for (let k = 0; k < 3 + Math.floor(r() * 8); k++) w.push((1 + Math.floor(r() * (n - 1))) * (r() < 0.5 ? 1 : -1));
      const b = makeBraid(n, w);
      if (braidComponents(b) < 2) continue;
      const c = stackedCurve(b);
      const geo = geometricLk(c.components, c.componentIds);
      for (const p of linkingNumbers(b).pairs) expect(geo.get(`${p.a},${p.b}`)).toBeCloseTo(p.lk, 6);
    }
  });
});

describe("torus curves", () => {
  it("T(2,2), T(2,4), T(2,-4) and T(3,3) link with the braid's signs", () => {
    const lk = (p: number, q: number) => {
      const c = torusCurve(p, q);
      return linkingNumber(c.components[0], c.components[1]);
    };
    expect(lk(2, 2)).toBeCloseTo(1, 6);
    expect(lk(2, 4)).toBeCloseTo(2, 6);
    expect(lk(2, -4)).toBeCloseTo(-2, 6);
    expect(lk(3, 3)).toBeCloseTo(1, 6);
  });
});

describe("relaxation guard", () => {
  it("never lets segments meet, and links keep every pairwise linking number", () => {
    const cases = ["[1,1]", "[1,1,1,1]", "[1,2,1,2,1,2]", "[1,-2,1,2,-1,2,1,1]"];
    for (const w of cases) {
      const b = parseBraid(w);
      const c = stackedCurve(b);
      const before = geometricLk(c.components, c.componentIds);
      const s = createState(c.components);
      let minSeg = Infinity;
      while (!isSettled(s) && s.steps < 1500) {
        step(s);
        minSeg = Math.min(minSeg, s.minSeg);
      }
      recentre(s);
      expect(minSeg).toBeGreaterThan(1e-3);
      const after = geometricLk(relaxedComponents(s), c.componentIds);
      expect(after).toEqual(before);
    }
  });
});

describe("cable framing", () => {
  const circle = new Float32Array(60 * 3);
  for (let i = 0; i < 60; i++) {
    const a = (2 * Math.PI * i) / 60;
    circle.set([Math.cos(a), Math.sin(a), 0], 3 * i);
  }

  it("the 0-framed pushoff has linking number 0 and q even gives lk q/2", () => {
    for (const q of [2, -2, 4]) {
      const r = cableStrands(circle, q, 0.15);
      expect(r.ok).toBe(true);
      expect(linkingNumber(r.strands[0], r.strands[1])).toBeCloseTo(q / 2, 5);
    }
  });

  it("works on a relaxed, writhed trefoil", () => {
    const c = stackedCurve(parseBraid("[1,1,1]"));
    const s = createState(c.components);
    while (!isSettled(s) && s.steps < 1500) step(s);
    const core = relaxedComponents(s)[0];
    const r = cableStrands(core, 6, 0.08);
    expect(r.ok).toBe(true);
    expect(Math.abs(r.pushoffLk)).toBeLessThan(0.05);
    expect(linkingNumber(r.strands[0], r.strands[1])).toBeCloseTo(3, 4);
  });

  it("odd q gives one closed strand", () => {
    expect(cableStrands(circle, 3, 0.15).strands.length).toBe(1);
  });
});

describe("Seifert surface mesh", () => {
  it("has n disks and one band per crossing", () => {
    const b = parseBraid("[1,-2,1,-2]");
    const m = seifertSurface(b);
    const diskTris = 3 * 96;
    const bandTris = 4 * 6 * 12 * 2;
    expect(m.indices.length / 3).toBe(diskTris + bandTris);
    expect(m.positions.every(Number.isFinite)).toBe(true);
  });
});
