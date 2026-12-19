// Analytic torus knots and links T(p,q). p strands around the z axis,
// q meridional turns; gcd(p,q) = d gives d components. The sign convention
// matches the braid (s1 ... s_(p-1))^q, checked by tests/geometry.test.ts.

import type { Curve } from "./embed";

function gcd(a: number, b: number): number {
  a = Math.abs(a); b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

/** Sign that maps positive q to positive crossings. Fixed by the linking-number test. */
export const TORUS_SIGN = -1;

export function torusCurve(p: number, q: number, samplesPerTurn = 64): Curve {
  const d = gcd(p, q);
  const pc = p / d; // strands per component
  const R = 1.6, r = 0.62;
  const components: Float32Array[] = [];
  const componentIds: number[] = [];
  for (let c = 0; c < d; c++) {
    const m = samplesPerTurn * pc;
    const pts = new Float32Array(m * 3);
    for (let i = 0; i < m; i++) {
      const u = (2 * Math.PI * pc * i) / m; // around the axis
      const v = (q / p) * u + (2 * Math.PI * c) / p; // around the tube; components are shifted along v
      const rr = R + r * Math.cos(v);
      pts[3 * i] = rr * Math.cos(u);
      pts[3 * i + 1] = rr * Math.sin(u);
      pts[3 * i + 2] = TORUS_SIGN * r * Math.sin(v);
    }
    components.push(pts);
    componentIds.push(c);
  }
  return { components, componentIds };
}
