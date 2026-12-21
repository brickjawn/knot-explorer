// Precompute crisp minimal 48x48 SVG knot silhouettes (with real over/under crossing gaps)
// for all 85 knots with 0–9 crossings in src/data/table.json.
// Output: src/data/silhouettes.json (bundled with the app for instant Periodic Table rendering).

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { makeBraid } from "../src/engine/braid";
import { TORUS_TABLE } from "../src/engine/families";
import { stackedCurve } from "../src/geometry/embed";
import { relaxFully } from "../src/geometry/relax";
import { torusCurve } from "../src/geometry/torus";

const root = resolve(import.meta.dirname, "..");

interface TableRow {
  name: string;
  braid: number[];
  n: number;
  c: number;
}

type Vec3 = [number, number, number];
type Vec2 = [number, number];

const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm3 = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function toVec3List(flat: Float32Array): Vec3[] {
  const m = flat.length / 3;
  const out: Vec3[] = new Array(m);
  for (let i = 0; i < m; i++) out[i] = [flat[3 * i], flat[3 * i + 1], flat[3 * i + 2]];
  return out;
}

function smoothClosed(pts: Vec3[], passes = 1): Vec3[] {
  let cur = pts;
  const m = cur.length;
  for (let p = 0; p < passes; p++) {
    const next: Vec3[] = new Array(m);
    for (let i = 0; i < m; i++) {
      const a = cur[(i - 1 + m) % m];
      const b = cur[i];
      const c = cur[(i + 1) % m];
      next[i] = [
        0.2 * a[0] + 0.6 * b[0] + 0.2 * c[0],
        0.2 * a[1] + 0.6 * b[1] + 0.2 * c[1],
        0.2 * a[2] + 0.6 * b[2] + 0.2 * c[2],
      ];
    }
    cur = next;
  }
  return cur;
}

function fibonacciHemisphere(count: number): Vec3[] {
  const dirs: Vec3[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const z = (i + 0.5) / count; // (0, 1] upper hemisphere
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const theta = golden * i;
    dirs.push(norm3([r * Math.cos(theta), r * Math.sin(theta), z]));
  }
  return dirs;
}

interface Crossing2D {
  i: number;
  ti: number;
  j: number;
  tj: number;
  x: number;
  y: number;
  zi: number;
  zj: number;
  sinAngle: number;
}

function segIntersect2D(
  a0: Vec2, a1: Vec2, b0: Vec2, b1: Vec2,
): { ta: number; tb: number; x: number; y: number; sinAngle: number } | null {
  const rx = a1[0] - a0[0], ry = a1[1] - a0[1];
  const sx = b1[0] - b0[0], sy = b1[1] - b0[1];
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-9) return null;
  const qpx = b0[0] - a0[0], qpy = b0[1] - a0[1];
  const ta = (qpx * sy - qpy * sx) / denom;
  const tb = (qpx * ry - qpy * rx) / denom;
  if (ta <= 1e-4 || ta >= 1 - 1e-4 || tb <= 1e-4 || tb >= 1 - 1e-4) return null;
  const lr = Math.hypot(rx, ry), ls = Math.hypot(sx, sy);
  const sinAngle = lr > 1e-9 && ls > 1e-9 ? Math.abs(denom) / (lr * ls) : 0;
  return { ta, tb, x: a0[0] + ta * rx, y: a0[1] + ta * ry, sinAngle };
}

function projectPoints(pts: Vec3[], dir: Vec3): { uv: Vec2[]; depth: number[]; aspect: number } {
  const ref: Vec3 = Math.abs(dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1 = norm3(cross3(ref, dir));
  const e2 = norm3(cross3(dir, e1));
  const rawU: number[] = [];
  const rawV: number[] = [];
  const depth: number[] = [];
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const p of pts) {
    const u = dot3(p, e1);
    const v = dot3(p, e2);
    const z = dot3(p, dir);
    rawU.push(u);
    rawV.push(v);
    depth.push(z);
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const spanU = Math.max(maxU - minU, 1e-6);
  const spanV = Math.max(maxV - minV, 1e-6);
  const span = Math.max(spanU, spanV);
  const scale = 37 / span; // fits cleanly into [5.5, 42.5] inside 48x48 viewBox
  const cu = (minU + maxU) / 2;
  const cv = (minV + maxV) / 2;
  const uv: Vec2[] = rawU.map((u, idx) => [24 + (u - cu) * scale, 24 - (rawV[idx] - cv) * scale]);
  const aspect = Math.min(spanU, spanV) / span;
  return { uv, depth, aspect };
}

function findCrossings(uv: Vec2[], depth: number[]): Crossing2D[] {
  const m = uv.length;
  const out: Crossing2D[] = [];
  for (let i = 0; i < m; i++) {
    const a0 = uv[i], a1 = uv[(i + 1) % m];
    for (let j = i + 2; j < m; j++) {
      if (i === 0 && j === m - 1) continue;
      const b0 = uv[j], b1 = uv[(j + 1) % m];
      const hit = segIntersect2D(a0, a1, b0, b1);
      if (!hit) continue;
      const zi = depth[i] + hit.ta * (depth[(i + 1) % m] - depth[i]);
      const zj = depth[j] + hit.tb * (depth[(j + 1) % m] - depth[j]);
      out.push({ i, ti: hit.ta, j, tj: hit.tb, x: hit.x, y: hit.y, zi, zj, sinAngle: hit.sinAngle });
    }
  }
  return out;
}

function resampleClosed(pts: Vec3[], targetCount: number): Vec3[] {
  const m = pts.length;
  if (m <= targetCount) return pts;
  const cum: number[] = new Array(m + 1);
  cum[0] = 0;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  const total = cum[m];
  const out: Vec3[] = new Array(targetCount);
  let j = 0;
  for (let k = 0; k < targetCount; k++) {
    const s = (k / targetCount) * total;
    while (j < m - 1 && cum[j + 1] < s) j++;
    const seg = Math.max(cum[j + 1] - cum[j], 1e-9);
    const t = (s - cum[j]) / seg;
    const a = pts[j], b = pts[(j + 1) % m];
    out[k] = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
  }
  return out;
}

function chooseProjection(pts: Vec3[], targetC: number, fixedDir?: Vec3): { uv: Vec2[]; depth: number[]; crossings: Crossing2D[] } {
  if (fixedDir) {
    const p = projectPoints(pts, fixedDir);
    return { uv: p.uv, depth: p.depth, crossings: findCrossings(p.uv, p.depth) };
  }
  const dirs = fibonacciHemisphere(36);
  let bestScore = Infinity;
  let best: { uv: Vec2[]; depth: number[]; crossings: Crossing2D[] } | null = null;
  for (const dir of dirs) {
    const { uv, depth, aspect } = projectPoints(pts, dir);
    const xs = findCrossings(uv, depth);
    let minDist = 18;
    let minSin = 1;
    let minDepthGap = 10;
    for (let a = 0; a < xs.length; a++) {
      if (xs[a].sinAngle < minSin) minSin = xs[a].sinAngle;
      const dz = Math.abs(xs[a].zi - xs[a].zj);
      if (dz < minDepthGap) minDepthGap = dz;
      for (let b = a + 1; b < xs.length; b++) {
        const d = Math.hypot(xs[a].x - xs[b].x, xs[a].y - xs[b].y);
        if (d < minDist) minDist = d;
      }
    }
    const underPenalty = xs.length < targetC ? 1e6 : 0;
    const extraCross = Math.max(0, xs.length - targetC);
    const score =
      underPenalty +
      extraCross * 36 -
      Math.min(minDist, 10) * 5.5 -
      minSin * 14 -
      aspect * 12 -
      Math.min(minDepthGap, 1) * 4;
    if (score < bestScore) {
      bestScore = score;
      best = { uv, depth, crossings: xs };
    }
  }
  return best!;
}

function r1(v: number): string {
  const s = v.toFixed(1);
  return s.endsWith(".0") ? s.slice(0, -2) : s;
}

function buildBrokenPath(uv: Vec2[], crossings: Crossing2D[], targetC: number): string {
  const m = uv.length;
  const cum: number[] = new Array(m + 1);
  cum[0] = 0;
  for (let i = 0; i < m; i++) {
    const a = uv[i], b = uv[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const total = cum[m];
  if (total < 1e-6) return "";

  const gapHalf = Math.min(2.15, Math.max(1.25, 2.25 - 0.09 * targetC));
  const blocked: Array<[number, number]> = [];
  const addInterval = (a: number, b: number) => {
    if (a < 0) {
      blocked.push([0, b]);
      blocked.push([a + total, total]);
    } else if (b > total) {
      blocked.push([a, total]);
      blocked.push([0, b - total]);
    } else {
      blocked.push([a, b]);
    }
  };

  for (const x of crossings) {
    const underSeg = x.zi < x.zj ? x.i : x.j;
    const underT = x.zi < x.zj ? x.ti : x.tj;
    const edgeLen = cum[underSeg + 1] - cum[underSeg];
    const s = cum[underSeg] + underT * edgeLen;
    addInterval(s - gapHalf, s + gapHalf);
  }

  blocked.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [a, b] of blocked) {
    if (merged.length === 0 || a > merged[merged.length - 1][1]) merged.push([a, b]);
    else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], b);
  }

  // Visible arcs are the complement of merged intervals in [0, total]
  const visible: Array<[number, number]> = [];
  let cursor = 0;
  for (const [a, b] of merged) {
    if (a > cursor + 0.2) visible.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (total > cursor + 0.2) visible.push([cursor, total]);

  // If the first and last visible arcs meet smoothly across s=0/total, join them into one stroke
  const sampleAt = (s: number): Vec2 => {
    let lo = 0, hi = m - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cum[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    const len = cum[lo + 1] - cum[lo];
    const t = len > 1e-9 ? (s - cum[lo]) / len : 0;
    const p0 = uv[lo], p1 = uv[(lo + 1) % m];
    return [p0[0] + t * (p1[0] - p0[0]), p0[1] + t * (p1[1] - p0[1])];
  };

  const collectArcPoints = (startS: number, endS: number): Vec2[] => {
    const pts: Vec2[] = [sampleAt(startS)];
    for (let i = 0; i < m; i++) {
      if (cum[i] > startS + 0.05 && cum[i] < endS - 0.05) {
        const last = pts[pts.length - 1];
        const cur = uv[i];
        if (Math.hypot(cur[0] - last[0], cur[1] - last[1]) >= 1.35) pts.push(cur);
      }
    }
    const endPt = sampleAt(endS);
    const last = pts[pts.length - 1];
    if (Math.hypot(endPt[0] - last[0], endPt[1] - last[1]) > 0.1) pts.push(endPt);
    return pts;
  };

  let arcs: Vec2[][] = visible.map(([a, b]) => collectArcPoints(a, b));
  if (visible.length >= 2 && visible[0][0] < 0.05 && total - visible[visible.length - 1][1] < 0.05) {
    const tail = arcs.pop()!;
    arcs[0] = [...tail, ...arcs[0].slice(1)];
  }

  return arcs
    .filter((pts) => pts.length >= 2)
    .map((pts) => `M${r1(pts[0][0])} ${r1(pts[0][1])}` + pts.slice(1).map((p) => `L${r1(p[0])} ${r1(p[1])}`).join(""))
    .join("");
}

function downsampleFlat(flat: Float32Array, stride: number): Float32Array {
  const m = flat.length / 3;
  if (stride <= 1 || m <= 96) return flat;
  const out: number[] = [];
  for (let i = 0; i < m; i += stride) out.push(flat[3 * i], flat[3 * i + 1], flat[3 * i + 2]);
  return Float32Array.from(out);
}

const table = JSON.parse(readFileSync(resolve(root, "src/data/table.json"), "utf8")) as { knots: TableRow[] };
const presets = JSON.parse(readFileSync(resolve(root, "src/data/presets.json"), "utf8")) as Record<string, { components: number[][] }>;
const rows = table.knots.filter((k) => k.c <= 9);
const out: Record<string, string> = {};
const t0 = Date.now();

for (const k of rows) {
  if (k.name === "0_1" || k.c === 0) {
    out[k.name] = "M39.5 24A15.5 15.5 0 1 0 8.5 24A15.5 15.5 0 1 0 39.5 24Z";
    continue;
  }
  const torusPQ = TORUS_TABLE[k.name];
  if (torusPQ) {
    const [p, q] = torusPQ;
    const samples = p === 2 ? Math.max(32, 48 - q * 2) : 44;
    const pts = toVec3List(torusCurve(p, q, samples).components[0]);
    const proj = chooseProjection(pts, k.c, [0, 0, 1]);
    out[k.name] = buildBrokenPath(proj.uv, proj.crossings, k.c);
    continue;
  }
  const pre = presets[k.name];
  const raw3d = pre
    ? Float32Array.from(pre.components[0])
    : relaxFully(stackedCurve(makeBraid(k.n, k.braid)).components.map((c) => downsampleFlat(c, 2)), 200)[0];
  const pts = resampleClosed(smoothClosed(toVec3List(raw3d), 1), 84);
  const proj = chooseProjection(pts, k.c);
  out[k.name] = buildBrokenPath(proj.uv, proj.crossings, k.c);
}

const destDir = resolve(root, "src/data");
mkdirSync(destDir, { recursive: true });
const json = JSON.stringify(out);
writeFileSync(resolve(destDir, "silhouettes.json"), json);
console.log(`wrote src/data/silhouettes.json (${Object.keys(out).length} knots, ${(json.length / 1024).toFixed(1)} KB raw) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
