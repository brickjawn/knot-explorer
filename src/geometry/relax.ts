// Topology-safe relaxation.
//
// Gradient steps on springs (edge length), bending (Laplacian smoothing) and
// short-range repulsion between points that are not neighbours along a curve.
// Guard: let d* = min(cutoff, smallest distance between non-adjacent segments).
// Every point moves at most 0.4 d* per step, so any two segments move closer by
// at most 0.8 d* < d* and can never meet. The knot type cannot change.

export interface RelaxState {
  pos: Float64Array; // all points, flat xyz
  prev: Int32Array; // previous point index along its component
  next: Int32Array;
  comp: Int32Array; // component of each point
  local: Int32Array; // index within its component
  sizes: number[]; // points per component
  rest: number; // target edge length
  cutoff: number; // repulsion and guard radius
  steps: number;
  lastMove: number; // largest displacement in the last step
  minSeg: number; // d* from the last step
}

export const MAX_STEPS = 2500;
export const NEAR = 1; // points this close along a curve do not repel (bending handles them)

export function createState(components: Float32Array[]): RelaxState {
  const total = components.reduce((s, c) => s + c.length / 3, 0);
  const pos = new Float64Array(total * 3);
  const prev = new Int32Array(total), next = new Int32Array(total);
  const comp = new Int32Array(total), local = new Int32Array(total);
  const sizes: number[] = [];
  let base = 0;
  let lenSum = 0;
  components.forEach((c, ci) => {
    const m = c.length / 3;
    sizes.push(m);
    for (let i = 0; i < m; i++) {
      const g = base + i;
      pos[3 * g] = c[3 * i];
      pos[3 * g + 1] = c[3 * i + 1];
      pos[3 * g + 2] = c[3 * i + 2];
      prev[g] = base + ((i - 1 + m) % m);
      next[g] = base + ((i + 1) % m);
      comp[g] = ci;
      local[g] = i;
    }
    base += m;
  });
  for (let g = 0; g < total; g++) lenSum += dist(pos, g, next[g]);
  const rest = lenSum / total;
  return { pos, prev, next, comp, local, sizes, rest, cutoff: rest * 4.5, steps: 0, lastMove: Infinity, minSeg: Infinity };
}

function dist(p: Float64Array, a: number, b: number): number {
  return Math.hypot(p[3 * a] - p[3 * b], p[3 * a + 1] - p[3 * b + 1], p[3 * a + 2] - p[3 * b + 2]);
}

/** Index distance along the same component, or Infinity for different components. */
function along(s: RelaxState, a: number, b: number): number {
  if (s.comp[a] !== s.comp[b]) return Infinity;
  const m = s.sizes[s.comp[a]];
  const d = Math.abs(s.local[a] - s.local[b]);
  return Math.min(d, m - d);
}

/** Uniform grid over points, cell size = cutoff. */
function buildGrid(s: RelaxState): Map<string, number[]> {
  const h = s.cutoff;
  const grid = new Map<string, number[]>();
  const n = s.pos.length / 3;
  for (let i = 0; i < n; i++) {
    const k = `${Math.floor(s.pos[3 * i] / h)},${Math.floor(s.pos[3 * i + 1] / h)},${Math.floor(s.pos[3 * i + 2] / h)}`;
    const cell = grid.get(k);
    if (cell) cell.push(i);
    else grid.set(k, [i]);
  }
  return grid;
}

function* neighbours(s: RelaxState, grid: Map<string, number[]>, i: number): Generator<number> {
  const h = s.cutoff;
  const cx = Math.floor(s.pos[3 * i] / h), cy = Math.floor(s.pos[3 * i + 1] / h), cz = Math.floor(s.pos[3 * i + 2] / h);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    const cell = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
    if (cell) for (const j of cell) if (j > i) yield j;
  }
}

/** Closest approach of segments [a1,a2] and [b1,b2]: distance, parameters, and the vector from b to a. */
export function segClosest(p: Float64Array, a1: number, a2: number, b1: number, b2: number): [number, number, number, number, number, number] {
  const ux = p[3 * a2] - p[3 * a1], uy = p[3 * a2 + 1] - p[3 * a1 + 1], uz = p[3 * a2 + 2] - p[3 * a1 + 2];
  const vx = p[3 * b2] - p[3 * b1], vy = p[3 * b2 + 1] - p[3 * b1 + 1], vz = p[3 * b2 + 2] - p[3 * b1 + 2];
  const wx = p[3 * a1] - p[3 * b1], wy = p[3 * a1 + 1] - p[3 * b1 + 1], wz = p[3 * a1 + 2] - p[3 * b1 + 2];
  const a = ux * ux + uy * uy + uz * uz, b = ux * vx + uy * vy + uz * vz, c = vx * vx + vy * vy + vz * vz;
  const d = ux * wx + uy * wy + uz * wz, e = vx * wx + vy * wy + vz * wz;
  const D = a * c - b * b;
  let sN, sD = D, tN, tD = D;
  if (D < 1e-12) {
    sN = 0; sD = 1; tN = e; tD = c;
  } else {
    sN = b * e - c * d;
    tN = a * e - b * d;
    if (sN < 0) { sN = 0; tN = e; tD = c; } else if (sN > sD) { sN = sD; tN = e + b; tD = c; }
  }
  if (tN < 0) {
    tN = 0;
    if (-d < 0) sN = 0; else if (-d > a) sN = sD; else { sN = -d; sD = a; }
  } else if (tN > tD) {
    tN = tD;
    if (-d + b < 0) sN = 0; else if (-d + b > a) sN = sD; else { sN = -d + b; sD = a; }
  }
  const sc = Math.abs(sN) < 1e-12 ? 0 : sN / sD;
  const tc = Math.abs(tN) < 1e-12 ? 0 : tN / tD;
  const dx = wx + sc * ux - tc * vx, dy = wy + sc * uy - tc * vy, dz = wz + sc * uz - tc * vz;
  return [Math.hypot(dx, dy, dz), sc, tc, dx, dy, dz];
}

/** Distance between segments [a1,a2] and [b1,b2]. */
export function segDist(p: Float64Array, a1: number, a2: number, b1: number, b2: number): number {
  return segClosest(p, a1, a2, b1, b2)[0];
}

/**
 * Lower bound d* on the distance between non-adjacent segments (segment i runs
 * from point i to next[i]). Pairs are found through the point grid, which sees
 * every pair of start points closer than the cutoff, so any two segments closer
 * than cutoff - 2 * (longest edge) are measured exactly; d* never exceeds that.
 */
export function minSegmentDistance(s: RelaxState, grid = buildGrid(s)): number {
  const n = s.pos.length / 3;
  let maxEdge = 0;
  for (let i = 0; i < n; i++) maxEdge = Math.max(maxEdge, dist(s.pos, i, s.next[i]));
  let best = Math.max(0, s.cutoff - 2 * maxEdge);
  for (let i = 0; i < n; i++) {
    for (const j of neighbours(s, grid, i)) {
      if (along(s, i, j) <= 1) continue; // segments i and j share a point or are the same
      const dd = segDist(s.pos, i, s.next[i], j, s.next[j]);
      if (dd < best) best = dd;
    }
  }
  return best;
}

export interface StepOptions {
  spring?: number;
  bend?: number;
  repel?: number;
  contact?: number;
  rate?: number;
}

/** One guarded gradient step. Returns the largest point displacement. */
export function step(s: RelaxState, o: StepOptions = {}): number {
  const spring = o.spring ?? 1.0, bend = o.bend ?? 0.35, repel = o.repel ?? 0.004, rate = o.rate ?? 0.2;
  const contactK = o.contact ?? 0.6 * s.rest;
  const n = s.pos.length / 3;
  const f = new Float64Array(n * 3);
  const p = s.pos;
  // springs and bending
  for (let i = 0; i < n; i++) {
    const j = s.next[i];
    const dx = p[3 * j] - p[3 * i], dy = p[3 * j + 1] - p[3 * i + 1], dz = p[3 * j + 2] - p[3 * i + 2];
    const l = Math.hypot(dx, dy, dz) || 1e-9;
    const k = (spring * (l - s.rest)) / l;
    f[3 * i] += k * dx; f[3 * i + 1] += k * dy; f[3 * i + 2] += k * dz;
    f[3 * j] -= k * dx; f[3 * j + 1] -= k * dy; f[3 * j + 2] -= k * dz;
    const a = s.prev[i];
    for (let c = 0; c < 3; c++) f[3 * i + c] += bend * (0.5 * (p[3 * a + c] + p[3 * j + c]) - p[3 * i + c]);
  }
  // repulsion: all pairs not near along a curve, softened 1/d^2. All pairs is
  // affordable for the sizes the app relaxes (a few thousand points at most).
  const r2 = s.rest * s.rest;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (along(s, i, j) <= NEAR) continue;
      const dx = p[3 * i] - p[3 * j], dy = p[3 * i + 1] - p[3 * j + 1], dz = p[3 * i + 2] - p[3 * j + 2];
      const d2 = dx * dx + dy * dy + dz * dz + 1e-9;
      const d = Math.sqrt(d2);
      const mag = (repel * r2) / (d2 * d);
      f[3 * i] += mag * dx; f[3 * i + 1] += mag * dy; f[3 * i + 2] += mag * dz;
      f[3 * j] -= mag * dx; f[3 * j + 1] -= mag * dy; f[3 * j + 2] -= mag * dz;
    }
  }
  // the guard grid must see every pair of start points closer than 2 edges + margin
  let maxEdge = 0;
  for (let i = 0; i < n; i++) maxEdge = Math.max(maxEdge, dist(p, i, s.next[i]));
  s.cutoff = 4.5 * Math.max(s.rest, maxEdge);
  const grid = buildGrid(s);
  // segment contact forces (points alone let two segments touch between their
  // vertices) and the guard distance, in one pass over nearby segment pairs
  const contact = 1.3 * s.rest;
  let dStar = Math.max(0, s.cutoff - 2 * maxEdge);
  for (let i = 0; i < n; i++) {
    for (const j of neighbours(s, grid, i)) {
      if (along(s, i, j) <= 1) continue;
      const i2 = s.next[i], j2 = s.next[j];
      const [d, sc, tc, dx, dy, dz] = segClosest(p, i, i2, j, j2);
      if (d < dStar) dStar = d;
      if (d < contact && d > 1e-12) {
        const mag = (contactK * (contact - d)) / (contact * d);
        const fx = mag * dx, fy = mag * dy, fz = mag * dz;
        f[3 * i] += (1 - sc) * fx; f[3 * i + 1] += (1 - sc) * fy; f[3 * i + 2] += (1 - sc) * fz;
        f[3 * i2] += sc * fx; f[3 * i2 + 1] += sc * fy; f[3 * i2 + 2] += sc * fz;
        f[3 * j] -= (1 - tc) * fx; f[3 * j + 1] -= (1 - tc) * fy; f[3 * j + 2] -= (1 - tc) * fz;
        f[3 * j2] -= tc * fx; f[3 * j2 + 1] -= tc * fy; f[3 * j2 + 2] -= tc * fz;
      }
    }
  }
  s.minSeg = dStar;
  const cap = 0.4 * dStar;
  let maxMove = 0;
  for (let i = 0; i < n; i++) {
    let mx = rate * f[3 * i], my = rate * f[3 * i + 1], mz = rate * f[3 * i + 2];
    const m = Math.hypot(mx, my, mz);
    if (m > cap) {
      const sc = cap / m;
      mx *= sc; my *= sc; mz *= sc;
    }
    p[3 * i] += mx; p[3 * i + 1] += my; p[3 * i + 2] += mz;
    if (m > maxMove) maxMove = Math.min(m, cap);
  }
  s.steps++;
  s.lastMove = maxMove;
  return maxMove;
}

/** Recentre on the origin (does not change shape). */
export function recentre(s: RelaxState): void {
  const n = s.pos.length / 3;
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < n; i++) { cx += s.pos[3 * i]; cy += s.pos[3 * i + 1]; cz += s.pos[3 * i + 2]; }
  cx /= n; cy /= n; cz /= n;
  for (let i = 0; i < n; i++) { s.pos[3 * i] -= cx; s.pos[3 * i + 1] -= cy; s.pos[3 * i + 2] -= cz; }
}

export function isSettled(s: RelaxState): boolean {
  return s.lastMove < s.rest * 4e-4 || s.steps >= MAX_STEPS;
}

/** Split the flat position array back into per-component Float32Arrays. */
export function components(s: RelaxState): Float32Array[] {
  const out: Float32Array[] = [];
  let base = 0;
  for (const m of s.sizes) {
    out.push(Float32Array.from(s.pos.subarray(3 * base, 3 * (base + m))));
    base += m;
  }
  return out;
}

/** Run to completion (used at build time and in tests). */
export function relaxFully(components0: Float32Array[], maxSteps = MAX_STEPS): Float32Array[] {
  const s = createState(components0);
  while (!isSettled(s) && s.steps < maxSteps) step(s);
  recentre(s);
  return components(s);
}
