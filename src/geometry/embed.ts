// Canonical "stacked" layout of a braid closure.
//
// The braid runs once around the z axis. Strand position k sits at height
// z_k = (k - (n-1)/2) * GAP on a cylinder of radius R. In the angular slot of a
// crossing, the two strands swap heights while bulging radially, one outward and
// one inward. That bulge decides over and under as seen from outside, and the
// sign test in tests/geometry.test.ts pins it to the engine's convention
// (sigma_i positive = right-handed crossing).
//
// The same layout is the start of relaxation and the frame for the Seifert
// surface, whose disks are the horizontal circles z = z_k.

import { Braid, componentOfStrand } from "../engine/braid";

export const GAP = 0.42; // vertical spacing between strand levels
export const BULGE = 0.26; // radial bulge at a crossing
export const PER_SLOT = 9; // points per crossing slot for every strand
/** +1 or -1: which strand bulges outward for a positive generator. Fixed by the sign test. */
export const OVER = -1;

export interface Layout {
  n: number;
  R: number;
  slots: number; // number of angular slots (crossings, at least 3)
  levels: number[]; // z of each strand level
}

export function layoutFor(b: Braid): Layout {
  const c = b.word.length;
  const slots = Math.max(c, 3);
  // arc length per point ~ 0.075 keeps neighbouring points evenly spaced
  const R = Math.max(0.9, (0.11 * PER_SLOT * slots) / (2 * Math.PI));
  const levels = Array.from({ length: b.n }, (_, k) => (k - (b.n - 1) / 2) * GAP);
  return { n: b.n, R, slots, levels };
}

/** Smooth symmetric ramp, f(1 - s) = 1 - f(s). */
export const ramp = (s: number) => s * s * (3 - 2 * s);

/** Cylindrical point to xyz. */
function cyl(theta: number, r: number, z: number): [number, number, number] {
  return [r * Math.cos(theta), r * Math.sin(theta), z];
}

export interface Curve {
  /** One closed polyline per link component, flat xyz. */
  components: Float32Array[];
  /** For each component, the braid component index it belongs to (for colour). */
  componentIds: number[];
}

/**
 * Sample the closure in the stacked layout. Each strand track gets PER_SLOT
 * points per slot; tracks are then chained into closed components through the
 * braid permutation.
 */
export function stackedCurve(b: Braid): Curve {
  const L = layoutFor(b);
  const { n, R, slots, levels } = L;
  const word = Array.from(b.word);
  // track[s] holds the points of the strand that starts at position s, for one turn
  const tracks: number[][] = Array.from({ length: n }, () => []);
  const at = Array.from({ length: n }, (_, k) => k); // at[position] = starting strand
  const dTheta = (2 * Math.PI) / slots;
  for (let slot = 0; slot < slots; slot++) {
    const g = slot < word.length ? word[slot] : 0;
    const i = g === 0 ? -1 : Math.abs(g) - 1; // positions i and i+1 cross
    for (let p = 0; p < PER_SLOT; p++) {
      const s = p / PER_SLOT;
      const theta = (slot + s) * dTheta;
      for (let pos = 0; pos < n; pos++) {
        const strand = at[pos];
        let z = levels[pos];
        let r = R;
        if (i >= 0 && (pos === i || pos === i + 1)) {
          const up = pos === i; // the strand at i moves up to i+1
          const from = levels[pos];
          const to = levels[up ? i + 1 : i];
          z = from + (to - from) * ramp(s);
          // the strand moving up bulges outward for OVER * sign(g) > 0
          const out = (up ? 1 : -1) * Math.sign(g) * OVER;
          r = R + out * BULGE * Math.sin(Math.PI * s);
        }
        tracks[strand].push(...cyl(theta, r, z));
      }
    }
    if (i >= 0) [at[i], at[i + 1]] = [at[i + 1], at[i]];
  }
  // after one turn, the strand that started at position s ends at position endPos[s]
  const endPos = new Array<number>(n);
  for (let pos = 0; pos < n; pos++) endPos[at[pos]] = pos;
  const comp = componentOfStrand(b);
  const seen = new Array<boolean>(n).fill(false);
  const components: Float32Array[] = [];
  const componentIds: number[] = [];
  for (let s0 = 0; s0 < n; s0++) {
    if (seen[s0]) continue;
    const pts: number[] = [];
    let s = s0;
    while (!seen[s]) {
      seen[s] = true;
      pts.push(...tracks[s]);
      s = endPos[s]; // the strand starting at that position continues this component
    }
    components.push(Float32Array.from(pts));
    componentIds.push(comp[s0]);
  }
  return { components, componentIds };
}
