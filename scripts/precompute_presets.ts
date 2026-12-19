// Precompute relaxed curves for the curated presets so they appear instantly
// at load. Output: src/data/presets.json (bundled with the app).

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { root } from "./conventionCheck";
import { makeBraid } from "../src/engine/braid";
import { CURATED } from "../src/engine/presets";
import { stackedCurve } from "../src/geometry/embed";
import { relaxFully } from "../src/geometry/relax";

const table = JSON.parse(readFileSync(resolve(root, "src/data/table.json"), "utf8")) as { knots: Array<{ name: string; n: number; braid: number[]; sym: string; g: number; c: number }> };
const byName = new Map(table.knots.map((k) => [k.name, k]));
const out: Record<string, { n: number; braid: number[]; sym: string; g: number; c: number; components: number[][]; ids: number[] }> = {};
const t0 = Date.now();
for (const name of CURATED) {
  const k = byName.get(name)!;
  const c = stackedCurve(makeBraid(k.n, k.braid));
  const relaxed = relaxFully(c.components);
  out[name] = { n: k.n, braid: k.braid, sym: k.sym, g: k.g, c: k.c, components: relaxed.map((a) => Array.from(a, (v) => Math.round(v * 1000) / 1000)), ids: c.componentIds };
  console.log(`${name}: ${relaxed.reduce((s, a) => s + a.length / 3, 0)} points`);
}
mkdirSync(resolve(root, "src/data"), { recursive: true });
const json = JSON.stringify(out);
writeFileSync(resolve(root, "src/data/presets.json"), json);
console.log(`wrote src/data/presets.json (${(json.length / 1024).toFixed(0)} KB) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
