// Gauss linking number of two closed polygons, using the exact solid-angle
// formula for each pair of segments (Klenin and Langowski, 2000). Used to check
// geometric sign conventions and the cable framing guard.

export type Vec = [number, number, number];

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec): Vec => {
  const l = norm(a);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
};

function point(arr: Float32Array | number[], i: number): Vec {
  return [arr[3 * i], arr[3 * i + 1], arr[3 * i + 2]];
}

/** Signed solid-angle contribution of segment pair (a1->a2, b1->b2), divided by 4 pi. */
function pairTerm(a1: Vec, a2: Vec, b1: Vec, b2: Vec): number {
  const r13 = sub(b1, a1), r14 = sub(b2, a1), r23 = sub(b1, a2), r24 = sub(b2, a2);
  const faces = [cross(r13, r14), cross(r14, r24), cross(r24, r23), cross(r23, r13)].map(unit);
  let omega = 0;
  for (let k = 0; k < 4; k++) {
    const d = Math.max(-1, Math.min(1, dot(faces[k], faces[(k + 1) % 4])));
    omega += Math.asin(d);
  }
  const s = Math.sign(dot(cross(sub(b2, b1), sub(a2, a1)), r13));
  return (omega * s) / (4 * Math.PI);
}

/** Linking number of two closed polygons given as flat xyz arrays. */
export function linkingNumber(a: Float32Array | number[], b: Float32Array | number[]): number {
  const na = a.length / 3, nb = b.length / 3;
  let lk = 0;
  for (let i = 0; i < na; i++) {
    const a1 = point(a, i), a2 = point(a, (i + 1) % na);
    for (let j = 0; j < nb; j++) lk += pairTerm(a1, a2, point(b, j), point(b, (j + 1) % nb));
  }
  return lk;
}

/** Writhe of one closed polygon (sum over non-adjacent segment pairs, times 2). */
export function writhe(a: Float32Array | number[]): number {
  const n = a.length / 3;
  let w = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      w += pairTerm(point(a, i), point(a, (i + 1) % n), point(a, j), point(a, (j + 1) % n));
    }
  }
  return 2 * w;
}
