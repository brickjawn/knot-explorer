// (2,q) cable drawn as a framed pushoff of the relaxed companion.
//
// A rotation-minimising frame is carried around the core and closed up; then
// the frame is turned so the pushoff has linking number 0 with the core
// (Seifert framing). The guard recomputes that linking number and reports
// failure instead of drawing a wrongly framed cable; the caller then falls back
// to relaxing the cable braid itself.

import { linkingNumber } from "./gauss";
import { resampleClosed } from "./smooth";

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const unit = (a: V): V => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

/** Rotate v about unit axis k by angle a (Rodrigues). */
function rot(v: V, k: V, a: number): V {
  const c = Math.cos(a), s = Math.sin(a);
  return add(add(scale(v, c), scale(cross(k, v), s)), scale(k, dot(k, v) * (1 - c)));
}

export interface Frame {
  core: V[];
  T: V[];
  N: V[];
  B: V[];
}

/** Closed rotation-minimising frame, optionally with `extraTurns` full turns added. */
export function closedFrame(corePts: Float32Array, extraTurns = 0): Frame {
  const m = corePts.length / 3;
  const core: V[] = Array.from({ length: m }, (_, i) => [corePts[3 * i], corePts[3 * i + 1], corePts[3 * i + 2]]);
  const T: V[] = core.map((_, i) => unit(sub(core[(i + 1) % m], core[(i - 1 + m) % m])));
  const N: V[] = new Array(m);
  // initial normal: any vector perpendicular to T0
  const seed: V = Math.abs(T[0][2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  N[0] = unit(sub(seed, scale(T[0], dot(seed, T[0]))));
  for (let i = 1; i <= m; i++) {
    const a = T[i - 1], b = T[i % m];
    const axis = cross(a, b);
    const s = Math.hypot(axis[0], axis[1], axis[2]);
    const prev = N[i - 1];
    let next: V = s < 1e-12 ? prev : rot(prev, scale(axis, 1 / s), Math.atan2(s, dot(a, b)));
    next = unit(sub(next, scale(b, dot(next, b))));
    if (i < m) N[i] = next;
    else {
      // holonomy: angle from the transported normal back to N[0], about T[0]
      const B0 = cross(T[0], N[0]);
      const alpha = Math.atan2(dot(next, B0), dot(next, N[0]));
      for (let k = 0; k < m; k++) {
        const ang = -alpha * (k / m) + 2 * Math.PI * extraTurns * (k / m);
        N[k] = rot(N[k], T[k], ang);
      }
    }
  }
  const B = T.map((t, i) => cross(t, N[i]));
  return { core, T, N, B };
}

export interface CableResult {
  ok: boolean;
  /** One closed curve (q odd) or two (q even), flat xyz. */
  strands: Float32Array[];
  /** Linking number of core and 0-framed pushoff after correction (should be 0). */
  pushoffLk: number;
}

function pushoff(f: Frame, eps: number): Float32Array {
  const out = new Float32Array(f.core.length * 3);
  f.core.forEach((c, i) => {
    out[3 * i] = c[0] + eps * f.N[i][0];
    out[3 * i + 1] = c[1] + eps * f.N[i][1];
    out[3 * i + 2] = c[2] + eps * f.N[i][2];
  });
  return out;
}

/** Sign that maps positive q to positive (right-handed) twisting; fixed by tests. */
export const CABLE_SIGN = 1;

/** Seifert-framed frame of a core, with the guard result. Expensive (linking numbers); cache it per core. */
export function cableFrame(corePolygon: Float32Array, eps: number, perSegment = 4): { frame: Frame; ok: boolean; lk: number } {
  const core = resampleClosed(corePolygon, perSegment);
  let f = closedFrame(core);
  const lk0 = Math.round(linkingNumber(core, pushoff(f, eps * 0.5)));
  f = closedFrame(core, -lk0 * CABLE_FRAME_SIGN);
  const lk = linkingNumber(core, pushoff(f, eps * 0.5));
  return { frame: f, ok: Math.abs(lk) < 0.25, lk };
}

/** Strands of the (2,q) cable on a framed core: one closed curve for odd q, two for even q. Cheap. */
export function strandsFrom(f: Frame, q: number, eps: number): Float32Array[] {
  const m = f.core.length;
  const strandAt = (u: number, offset: number): V => {
    const i = u % m;
    const phi = CABLE_SIGN * (Math.PI * q * u) / m + offset;
    return add(f.core[i], add(scale(f.N[i], eps * Math.cos(phi)), scale(f.B[i], eps * Math.sin(phi))));
  };
  const strands: Float32Array[] = [];
  if (q % 2 !== 0) {
    const pts = new Float32Array(2 * m * 3);
    for (let u = 0; u < 2 * m; u++) pts.set(strandAt(u, 0), 3 * u);
    strands.push(pts);
  } else {
    for (const off of [0, Math.PI]) {
      const pts = new Float32Array(m * 3);
      for (let u = 0; u < m; u++) pts.set(strandAt(u, off), 3 * u);
      strands.push(pts);
    }
  }
  return strands;
}

export function cableStrands(corePolygon: Float32Array, q: number, eps: number, perSegment = 4): CableResult {
  const { frame, ok, lk } = cableFrame(corePolygon, eps, perSegment);
  return { ok, strands: strandsFrom(frame, q, eps), pushoffLk: lk };
}

/** Direction of the frame correction; fixed by the guard test. */
export const CABLE_FRAME_SIGN = 1;
