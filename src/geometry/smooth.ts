// Closed Catmull-Rom resampling of a polygon (uniform parameter), pure TS.

export function resampleClosed(pts: Float32Array, perSegment: number): Float32Array {
  const n = pts.length / 3;
  const out = new Float32Array(n * perSegment * 3);
  const P = (i: number, c: number) => pts[3 * (((i % n) + n) % n) + c];
  let k = 0;
  for (let i = 0; i < n; i++) {
    for (let s = 0; s < perSegment; s++) {
      const t = s / perSegment, t2 = t * t, t3 = t2 * t;
      for (let c = 0; c < 3; c++) {
        const p0 = P(i - 1, c), p1 = P(i, c), p2 = P(i + 1, c), p3 = P(i + 2, c);
        out[k++] = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
      }
    }
  }
  return out;
}
