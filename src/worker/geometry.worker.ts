// Relaxation worker. Runs guarded steps in ~12 ms slices and posts
// frames so the UI can show the knot settling. A new job replaces the old one
// between slices; the UI can also terminate the worker.

import { createState, isSettled, recentre, step, RelaxState } from "../geometry/relax";
import { Frame, cableFrame, strandsFrom } from "../geometry/cable";

export type ToGeo =
  | { type: "relax"; jobId: number; components: Float32Array[]; maxSteps?: number }
  | { type: "cable"; jobId: number; coreKey: string; core: Float32Array; q: number; eps: number }
  | { type: "stop" };
export type FromGeo =
  | { type: "frame"; jobId: number; components: Float32Array[]; done: boolean; steps: number }
  | { type: "cable"; jobId: number; strands: Float32Array[]; ok: boolean };

let cached: { key: string; eps: number; frame: Frame; ok: boolean } | null = null;

let current = 0;

function frame(s: RelaxState): Float32Array[] {
  const out: Float32Array[] = [];
  let base = 0;
  for (const m of s.sizes) {
    out.push(Float32Array.from(s.pos.subarray(3 * base, 3 * (base + m))));
    base += m;
  }
  return out;
}

self.onmessage = (ev: MessageEvent<ToGeo>) => {
  const msg = ev.data;
  if (msg.type === "stop") {
    current = -1;
    return;
  }
  if (msg.type === "cable") {
    if (!cached || cached.key !== msg.coreKey || cached.eps !== msg.eps) {
      const r = cableFrame(msg.core, msg.eps);
      cached = { key: msg.coreKey, eps: msg.eps, frame: r.frame, ok: r.ok };
    }
    const strands = cached.ok ? strandsFrom(cached.frame, msg.q, msg.eps) : [];
    (self as unknown as Worker).postMessage({ type: "cable", jobId: msg.jobId, strands, ok: cached.ok } satisfies FromGeo, strands.map((c) => c.buffer));
    return;
  }
  const job = msg.jobId;
  current = job;
  const s = createState(msg.components);
  const maxSteps = msg.maxSteps ?? 2500;
  const slice = () => {
    if (current !== job) return;
    const t0 = performance.now();
    while (performance.now() - t0 < 12 && !isSettled(s) && s.steps < maxSteps) step(s);
    recentre(s);
    const done = isSettled(s) || s.steps >= maxSteps;
    const comps = frame(s);
    (self as unknown as Worker).postMessage({ type: "frame", jobId: job, components: comps, done, steps: s.steps } satisfies FromGeo, comps.map((c) => c.buffer));
    if (!done) setTimeout(slice, 0);
  };
  slice();
};
