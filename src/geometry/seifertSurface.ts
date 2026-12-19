// Seifert surface of a braid closure in the stacked layout.
//
// One horizontal disk per strand level, and one half-twisted band per crossing.
// A band's two long edges are exactly the two crossing arcs drawn by
// stackedCurve(), and its short edges lie on the rims of the two disks it joins.
// All disks face up (+z). Each band's winding is chosen so its front face
// continues the front of the lower disk across the rim; the half twist then
// makes it meet the upper disk front to front, so the two-tone colouring shows
// an orientable surface.

import { Braid } from "../engine/braid";
import { BULGE, OVER, layoutFor, ramp } from "./embed";

export interface SurfaceMesh {
  positions: Float32Array;
  indices: Uint32Array;
}

const DISK_SEGMENTS = 96;
const BAND_U = 6;
const BAND_V = 12;

export function seifertSurface(b: Braid): SurfaceMesh {
  const { R, slots, levels } = layoutFor(b);
  const pos: number[] = [];
  const idx: number[] = [];
  const dTheta = (2 * Math.PI) / slots;

  // disks (fans), front = +z: counter-clockwise seen from above
  for (const z of levels) {
    const c = pos.length / 3;
    pos.push(0, 0, z);
    for (let k = 0; k < DISK_SEGMENTS; k++) {
      const a = (2 * Math.PI * k) / DISK_SEGMENTS;
      pos.push(R * Math.cos(a), R * Math.sin(a), z);
    }
    for (let k = 0; k < DISK_SEGMENTS; k++) idx.push(c, c + 1 + k, c + 1 + ((k + 1) % DISK_SEGMENTS));
  }

  // bands
  Array.from(b.word).forEach((g, slot) => {
    const i = Math.abs(g) - 1;
    const z0 = levels[i], z1 = levels[i + 1];
    const thA0 = slot * dTheta;
    const outA = Math.sign(g) * OVER; // the strand moving up bulges this way
    const start = pos.length / 3;
    const pt = (u: number, a: number): [number, number, number] => {
      const thA = thA0 + a * dTheta;
      const thB = thA0 + (1 - a) * dTheta;
      const rA = R + outA * BULGE * Math.sin(Math.PI * a);
      const rB = R - outA * BULGE * Math.sin(Math.PI * a);
      const th = thA + (thB - thA) * u;
      const r = rA + (rB - rA) * u;
      return [r * Math.cos(th), r * Math.sin(th), z0 + (z1 - z0) * ramp(a)];
    };
    for (let vi = 0; vi <= BAND_V; vi++) {
      for (let ui = 0; ui <= BAND_U; ui++) pos.push(...pt(ui / BAND_U, vi / BAND_V));
    }
    // orientation check near the lower rim: the front should face the axis (-radial)
    const p0 = pt(0.5, 0.06), pu = pt(0.55, 0.06), pv = pt(0.5, 0.1);
    const du = [pu[0] - p0[0], pu[1] - p0[1], pu[2] - p0[2]];
    const dv = [pv[0] - p0[0], pv[1] - p0[1], pv[2] - p0[2]];
    const nrm = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
    const inward = -(nrm[0] * p0[0] + nrm[1] * p0[1]);
    const flip = inward < 0;
    const W = BAND_U + 1;
    for (let vi = 0; vi < BAND_V; vi++) {
      for (let ui = 0; ui < BAND_U; ui++) {
        const a = start + vi * W + ui, bq = a + 1, c = a + W, d = c + 1;
        if (!flip) idx.push(a, bq, d, a, d, c);
        else idx.push(a, d, bq, a, c, d);
      }
    }
  });
  return { positions: Float32Array.from(pos), indices: Uint32Array.from(idx) };
}
