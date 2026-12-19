// Build-time convention check and table generation.
//
// Runs the engine on every KnotInfo braid word (crossing number <= 12) and
// compares Jones, Conway, signature and determinant with KnotInfo exactly.
// Any mismatch not covered by a documented exception exits nonzero.
// Output: src/data/table.json (compact lookup table, lazily imported by the app).

import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { runConventionCheck, root } from "./conventionCheck";

const r = runConventionCheck();
for (const e of r.excepted) console.log(`excepted: ${e}`);
for (const m of r.mismatches.slice(0, 50)) console.log(`MISMATCH: ${m}`);
console.log(`${r.multiRep} entries have several braid representatives (all checked)`);
console.log(`${r.checked} checked, ${r.mismatches.length} mismatches, ${r.excepted.length} documented exceptions, ${r.seconds.toFixed(1)}s`);
if (r.mismatches.length > 0) process.exit(1);

const outDir = resolve(root, "src/data");
mkdirSync(outDir, { recursive: true });
const json = JSON.stringify({
  source: "KnotInfo (C. Livingston and A. H. Moore), knotinfo.org",
  database_knotinfo_version: r.version,
  conventions: "J: Jones, [lowExp, coefs...] in t. C: Conway, [lowExp, coefs...] in z. s: signature (right-handed trefoil = -2). d: determinant. Mirror: J(t)->J(1/t), s->-s.",
  knots: r.table,
});
writeFileSync(resolve(outDir, "table.json"), json);
console.log(`wrote src/data/table.json (${(json.length / 1024).toFixed(0)} KB raw)`);
