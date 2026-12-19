// Convention check shared by scripts/build_table.ts and the test suite.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseBraid, Braid } from "../src/engine/braid";
import { jones } from "../src/engine/jones";
import { alexander, conwayFromAlexander, determinantFromAlexander } from "../src/engine/burau";
import { braidSignature, seifertAlexander } from "../src/engine/seifert";
import { Laurent, parseKnotInfoPoly } from "../src/engine/laurent";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

interface Raw {
  name: string;
  braid_notation: string;
  crossing_number: string;
  three_genus: string;
  braid_index: string;
  signature: string;
  jones_polynomial: string;
  conway_polynomial: string;
  determinant: string;
  symmetry_type: string;
}

/**
 * Documented data exceptions (also listed in docs/convention-exceptions.md).
 * Each entry names the knot, the field, and why the KnotInfo value is not compared.
 */
export const EXCEPTIONS: Record<string, { field: string; reason: string }> = {
  "0_1": { field: "determinant", reason: "KnotInfo lists 0 for the unknot; |Delta(-1)| = 1" },
};

function halve(p: Laurent): Laurent {
  return p.mapExp((k) => {
    if (k % 2 !== 0) throw new Error("odd doubled exponent where an integer power was expected");
    return k / 2;
  });
}

/** Dense [lowExponent, ...coefficients] encoding for compact JSON. */
function dense(p: Laurent): number[] {
  if (p.isZero()) return [0];
  const lo = p.minExp();
  const hi = p.maxExp();
  const out: number[] = [lo];
  for (let e = lo; e <= hi; e++) out.push(Number(p.coef(e)));
  return out;
}

export interface CheckResult {
  checked: number;
  multiRep: number;
  mismatches: string[];
  excepted: string[];
  table: unknown[];
  version: string;
  seconds: number;
}

export function runConventionCheck(): CheckResult {
const raw = JSON.parse(readFileSync(resolve(root, "data/knotinfo_raw.json"), "utf8")) as { knots: Raw[]; database_knotinfo_version: string };
const t0 = Date.now();
const mismatches: string[] = [];
const excepted: string[] = [];
const table: unknown[] = [];
let checked = 0;
let multiRep = 0;

for (const k of raw.knots) {
  // Some entries list several braid representatives ("[[...],[...]]"). The first
  // is used for the table; every representative is checked.
  const src = k.braid_notation.trim();
  const reps: Braid[] = src === "" ? [parseBraid("[]", 1)]
    : src.startsWith("[[") ? (JSON.parse(src) as number[][]).map((w) => parseBraid(JSON.stringify(w)))
    : [parseBraid(src)];
  multiRep += reps.length > 1 ? 1 : 0;
  const b: Braid = reps[0];
  const J = jones(b).poly; // doubled
  const A = alexander(b); // doubled, Conway-normalized
  const conway = conwayFromAlexander(A); // power of z
  const sig = braidSignature(b);
  const det = determinantFromAlexander(A);
  const AS = seifertAlexander(b);

  const kiJ = parseKnotInfoPoly(k.jones_polynomial, "t"); // doubled
  const kiC = halve(parseKnotInfoPoly(k.conway_polynomial, "z"));
  const kiSig = Number(k.signature);
  const kiDet = BigInt(k.determinant);

  const fail = (field: string, ours: string, theirs: string) => {
    const ex = EXCEPTIONS[k.name];
    const msg = `${k.name} ${field}: engine ${ours} | KnotInfo ${theirs}`;
    if (ex && ex.field === field) excepted.push(`${msg}  (exception: ${ex.reason})`);
    else mismatches.push(msg);
  };
  if (!J.equals(kiJ)) fail("jones", J.format("t", 2), kiJ.format("t", 2));
  if (!conway.equals(kiC)) fail("conway", conway.format("z"), kiC.format("z"));
  if (sig !== kiSig) fail("signature", String(sig), String(kiSig));
  if (det !== kiDet) fail("determinant", String(det), String(kiDet));
  if (!AS.equals(A)) fail("alexander(seifert vs burau)", AS.format("t", 2), A.format("t", 2));
  for (let r = 1; r < reps.length; r++) {
    if (!jones(reps[r]).poly.equals(J)) fail(`jones(representative ${r + 1})`, jones(reps[r]).poly.format("t", 2), J.format("t", 2));
    if (braidSignature(reps[r]) !== sig) fail(`signature(representative ${r + 1})`, String(braidSignature(reps[r])), String(sig));
  }
  checked++;

  table.push({
    name: k.name,
    braid: Array.from(b.word),
    n: b.n,
    c: Number(k.crossing_number),
    g: Number(k.three_genus),
    bi: Number(k.braid_index),
    sym: k.symmetry_type,
    J: dense(halve(J)),
    C: dense(conway),
    s: sig,
    d: Number(det),
  });
}
return { checked, multiRep, mismatches, excepted, table, version: raw.database_knotinfo_version, seconds: (Date.now() - t0) / 1000 };
}
