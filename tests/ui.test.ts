// UI-state tests: braid text parsing, the shareable hash, and store actions.

import { describe, expect, it } from "vitest";
import { Store, fromHash, parseUserBraid, presetBase, PRESETS, toHash, State } from "../src/ui/store";
import { mirrorMove, flip } from "../src/engine/moves";

function fresh(): Store {
  return new Store({
    base: presetBase("3_1", PRESETS["3_1"]),
    cable: { on: false, q: 1 },
    seifert: false,
    view: "3d",
    density: 2,
    tube: 0.075,
    selected: null,
    lastKind: "load",
  } as State);
}

describe("braid text entry", () => {
  it("reads numbers, brackets and s-notation", () => {
    expect(Array.from(parseUserBraid("1,1,-2").word)).toEqual([1, 1, -2]);
    expect(Array.from(parseUserBraid("[1 1 -2]").word)).toEqual([1, 1, -2]);
    expect(Array.from(parseUserBraid("s1 s1 S2").word)).toEqual([1, 1, -2]);
    expect(Array.from(parseUserBraid("s1 s2^-1").word)).toEqual([1, -2]);
    expect(parseUserBraid("n=4; 1,2").n).toBe(4);
  });
  it("rejects junk", () => {
    expect(() => parseUserBraid("hello")).toThrow();
    expect(() => parseUserBraid("1,0,2")).toThrow();
  });
});

describe("shareable hash", () => {
  it("round-trips presets, mirrored presets, torus knots, braids with provenance, and cables", () => {
    const s = fresh();
    expect(toHash(s.state)).toBe("p-3-1");
    s.applyMove(mirrorMove(s.state.base.braid));
    expect(toHash(s.state)).toBe("p-3-1-mir");
    const back = fromHash("#p-3-1-mir")!;
    expect(Array.from(back.base.braid.word)).toEqual([-1, -1, -1]);
    expect(back.base.provenance.kind === "table" && back.base.provenance.mirrored).toBe(true);

    s.loadTorus(3, -4);
    expect(toHash(s.state)).toBe("t-3-m4");
    expect(fromHash("#t-3-m4")!.base.braid.word.length).toBe(8);

    s.loadText("1,1,-2,1");
    s.setCable(true, -3);
    const h = toHash(s.state);
    expect(h).toBe("b-3-1-1-m2-1-c-m3");
    const r = fromHash(`#${h}`)!;
    expect(r.cable).toEqual({ on: true, q: -3 });
    expect(Array.from(r.base.braid.word)).toEqual([1, 1, -2, 1]);
  });

  it("keeps table provenance through an isotopy in the hash", () => {
    const s = fresh();
    s.loadPreset("4_1");
    s.applyMove({ braid: s.state.base.braid, kind: "isotopy", name: "conjugate" });
    const h = toHash(s.state);
    expect(h).toContain("-k-4-1");
    expect(fromHash(`#${h}`)!.base.provenance.kind).toBe("table");
  });

  it("ignores hashes it cannot read", () => {
    expect(fromHash("#nonsense")).toBeNull();
    expect(fromHash("#b-2-5")).toBeNull();
  });
});

describe("store", () => {
  it("undo and redo restore the braid and its provenance", () => {
    const s = fresh();
    const before = s.state.base;
    s.applyMove(flip(s.state.base.braid, 0)!);
    expect(s.state.base.provenance.kind).toBe("none");
    s.undo();
    expect(s.state.base).toBe(before);
    s.redo();
    expect(Array.from(s.state.base.braid.word)).toEqual([-1, 1, 1]);
  });

  it("K # mirror K gets amphicheiral provenance; a plain sum does not", () => {
    const s = fresh();
    expect(s.connectSum(s.state.base.braid, true, true)).toBeNull();
    expect(s.state.base.provenance.kind).toBe("construction-amphicheiral");
    const t = fresh();
    expect(t.connectSum(t.state.base.braid, false, false)).toBeNull();
    expect(t.state.base.provenance.kind).toBe("none");
  });

  it("cable mode replaces the effective braid and clears provenance", () => {
    const s = fresh();
    s.setCable(true, 3);
    const eff = s.effective();
    expect(eff.braid.n).toBe(4);
    expect(eff.provenance.kind).toBe("none");
  });

  it("supports studio navigation, independent 3D layers, table highlights, and compare drawer", () => {
    const s = fresh();
    expect(s.state.mode).toBe("workbench");
    expect(s.state.seifert).toBe(false);
    expect(s.state.pColor).toBe(false);
    expect(s.state.railOpen).toBe(true);

    s.setSeifert(true);
    s.setPColor(true);
    expect(s.state.seifert).toBe(true);
    expect(s.state.pColor).toBe(true);

    s.toggleRail();
    expect(s.state.railOpen).toBe(false);

    s.highlightOnTable(["5_1", "10_132"]);
    expect(s.state.mode).toBe("table");
    expect(s.state.highlightedKnots).toEqual(["5_1", "10_132"]);

    s.openDrawer("5_1");
    expect(s.state.drawer).toEqual({ open: true, primary: "5_1", compare: null, pickingCompare: false });
    s.setCompare("5_2");
    expect(s.state.drawer.compare).toBe("5_2");
    s.closeDrawer();
    expect(s.state.drawer.open).toBe(false);
  });
});

import { clampView, fitView, pinch, zoomAt, MAX_S, MIN_S } from "../src/ui/panzoom";

describe("2D pan and zoom", () => {
  const box = { w: 300, h: 900, cw: 400, ch: 500 };
  const at = (v: { s: number; tx: number; ty: number }, x: number, y: number) => [(x - v.tx) / v.s, (y - v.ty) / v.s];

  it("fits a long braid legibly, top-aligned and centred across", () => {
    const v = fitView(box);
    expect(v.s).toBeCloseTo(0.6);
    expect(v.ty).toBe(0);
    expect(v.tx).toBeCloseTo((400 - 300 * 0.6) / 2);
  });

  it("Fit shows the whole long braid, centred on both axes", () => {
    const v = fitView(box, true);
    expect(v.s).toBeCloseTo(500 / 900);
    expect(v.ty).toBeCloseTo(0);
    expect(v.tx).toBeCloseTo((400 - 300 * v.s) / 2);
    const tall = fitView({ w: 300, h: 300, cw: 400, ch: 500 }, true);
    expect(tall.ty).toBeCloseTo((500 - 300 * tall.s) / 2);
    expect(tall.tx).toBeCloseTo((400 - 300 * tall.s) / 2);
  });

  it("centres a small diagram and caps the enlargement", () => {
    const v = fitView({ w: 100, h: 100, cw: 400, ch: 500 });
    expect(v.s).toBe(2.5);
    expect(v.tx).toBeCloseTo(75);
    expect(v.ty).toBeCloseTo(125);
  });

  it("wheel zoom keeps the point under the pointer fixed", () => {
    const v0 = { s: 1, tx: 20, ty: -100 };
    const v1 = zoomAt(v0, 1.5, 150, 200, box);
    const [a, b] = at(v0, 150, 200), [c, d] = at(v1, 150, 200);
    expect(c).toBeCloseTo(a);
    expect(d).toBeCloseTo(b);
  });

  it("pinch follows the fingers: the start point lands under the new midpoint", () => {
    const v0 = { s: 1, tx: 0, ty: 0 };
    const v1 = pinch(v0, [100, 100], 100, [140, 180], 200, box);
    expect(v1.s).toBeCloseTo(2);
    const [x, y] = at(v1, 140, 180);
    expect(x).toBeCloseTo(100);
    expect(y).toBeCloseTo(100);
  });

  it("never loses the diagram and respects the zoom limits", () => {
    const far = clampView({ s: 1, tx: 5000, ty: -5000 }, box);
    expect(far.tx).toBeLessThanOrEqual(box.cw - 72);
    expect(far.ty + box.h).toBeGreaterThanOrEqual(72);
    expect(clampView({ s: 99, tx: 0, ty: 0 }, box).s).toBe(MAX_S);
    expect(clampView({ s: 0.001, tx: 0, ty: 0 }, box).s).toBe(MIN_S);
  });
});
