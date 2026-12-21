// Tests for 4-outcome identification (Prime, Composite, Link, Unresolved),
// knot family & alternating classification, and Periodic Table silhouettes.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { makeBraid, parseBraid } from "../src/engine/braid";
import { computeAll } from "../src/engine/index";
import { NO_PROVENANCE } from "../src/engine/chirality";
import { cable2, connectedSum } from "../src/engine/constructions";
import { alexanderFromConway, classifyKnot, isAlternatingKnot } from "../src/engine/families";
import { alexander } from "../src/engine/burau";
import { buildTable, KnotTableJson } from "../src/engine/identify";

const tableJson = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../src/data/table.json"), "utf8"),
) as KnotTableJson;
const table = buildTable(tableJson);

describe("4-outcome identification", () => {
  it("identifies prime knots with outcome='prime'", () => {
    const r31 = computeAll(parseBraid("[1,1,1]"), NO_PROVENANCE, { table });
    expect(r31.id?.outcome).toBe("prime");
    expect(r31.id?.candidates[0].name).toBe("3_1");

    const kConway = table.byName.get("11n_34")!;
    const rCon = computeAll(makeBraid(kConway.n, kConway.braid), NO_PROVENANCE, { table });
    expect(rCon.id?.outcome).toBe("prime");
    expect(rCon.id?.candidates.some((c) => c.name === "11n_34")).toBe(true);
  });

  it("identifies composite connected sums (square, granny, 3_1 # 4_1) with outcome='composite'", () => {
    const t = parseBraid("[1,1,1]");
    const f8 = parseBraid("[1,-2,1,-2]");

    const square = connectedSum(t, t, true);
    const rSq = computeAll(square, NO_PROVENANCE, { table });
    expect(rSq.id?.outcome).toBe("composite");
    expect(rSq.id?.composites[0].label).toBe("square knot");
    expect(rSq.id?.composites[0].factors.map((f) => f.name)).toEqual(["3_1", "3_1"]);

    const granny = connectedSum(t, t, false);
    const rGr = computeAll(granny, NO_PROVENANCE, { table });
    expect(rGr.id?.outcome).toBe("composite");
    expect(rGr.id?.composites[0].label).toBe("granny knot");

    const sum34 = connectedSum(t, f8, false);
    const r34 = computeAll(sum34, NO_PROVENANCE, { table });
    expect(r34.id?.outcome).toBe("composite");
    expect(r34.id?.composites[0].factors.map((f) => f.name).sort()).toEqual(["3_1", "4_1"]);
  });

  it("identifies multi-component braids with outcome='link'", () => {
    const hopf = parseBraid("[1,1]");
    const rHopf = computeAll(hopf, NO_PROVENANCE, { table });
    expect(rHopf.id?.outcome).toBe("link");
    expect(rHopf.id?.linkInfo?.mu).toBe(2);
    expect(rHopf.id?.linkInfo?.matchedName).toContain("Hopf link");

    const split = makeBraid(3, [1, 1]);
    const rSplit = computeAll(split, NO_PROVENANCE, { table });
    expect(rSplit.id?.outcome).toBe("link");
    expect(rSplit.id?.linkInfo?.split).toBe(true);
  });

  it("returns outcome='unresolved' for high-crossing cables outside the table", () => {
    const cabled = cable2(parseBraid("[1,1,1]"), 3);
    const rCab = computeAll(cabled, NO_PROVENANCE, { table });
    expect(rCab.id?.outcome).toBe("unresolved");
  });
});

describe("knot families, alternating split, and Alexander derivation", () => {
  it("separates non-alternating 8_19..8_21 and 9_42..9_49 accurately", () => {
    expect(isAlternatingKnot("8_18", 8)).toBe(true);
    expect(isAlternatingKnot("8_19", 8)).toBe(false);
    expect(isAlternatingKnot("8_20", 8)).toBe(false);
    expect(isAlternatingKnot("8_21", 8)).toBe(false);
    expect(isAlternatingKnot("9_41", 9)).toBe(true);
    expect(isAlternatingKnot("9_42", 9)).toBe(false);
    expect(isAlternatingKnot("9_49", 9)).toBe(false);

    // 8_19 is both a torus knot T(3,4) and non-alternating
    const c819 = classifyKnot(table.byName.get("8_19")!);
    expect(c819.family).toBe("torus");
    expect(c819.alternating).toBe(false);
    expect(c819.torusPQ).toEqual([3, 4]);

    expect(classifyKnot(table.byName.get("4_1")!).family).toBe("twist");
    expect(classifyKnot(table.byName.get("5_2")!).family).toBe("twist");
    expect(classifyKnot(table.byName.get("8_20")!).family).toBe("non-alternating");
  });

  it("derives exact Alexander polynomial from table Conway polynomial", () => {
    for (const name of ["0_1", "3_1", "4_1", "5_1", "5_2", "8_19", "10_132", "11n_34"]) {
      const k = table.byName.get(name)!;
      const fromC = alexanderFromConway(k.C);
      const fromB = alexander(makeBraid(k.n, k.braid));
      expect(fromC.equals(fromB)).toBe(true);
    }
  });
});

describe("Periodic Table silhouettes (0–9 crossings)", () => {
  it("contains valid bounded SVG paths for all 85 knots with c <= 9", () => {
    const sil = JSON.parse(
      readFileSync(resolve(import.meta.dirname, "../src/data/silhouettes.json"), "utf8"),
    ) as Record<string, string>;
    const core = tableJson.knots.filter((k) => k.c <= 9);
    expect(core.length).toBe(85);
    expect(Object.keys(sil).length).toBe(85);
    for (const k of core) {
      const d = sil[k.name];
      expect(typeof d).toBe("string");
      expect(d.length).toBeGreaterThan(20);
      expect(d.startsWith("M")).toBe(true);
      expect(d).not.toContain("NaN");
      expect(d).not.toContain("Infinity");
    }
  });
});
