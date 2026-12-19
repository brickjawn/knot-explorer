// Calibration benchmark worker. Times Jones and signature on a
// seeded ladder of braids and reports milliseconds next to the cost estimates.

import { makeBraid, Braid } from "../engine/braid";
import { jonesCost } from "../engine/budget";
import { cable2 } from "../engine/constructions";
import { torusBraid } from "../engine/presets";
import { jones } from "../engine/jones";
import { braidSignature, seifertSize } from "../engine/seifert";

export interface Sample {
  job: "jones" | "signature";
  label?: string;
  n: number;
  c: number;
  cost: number; // E_J for Jones, m^3 for signature
  m?: number;
  ms: number;
  round: number;
}

export type BenchMsg =
  | { type: "sample"; sample: Sample }
  | { type: "progress"; text: string }
  | { type: "done" };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Random braid using every generator (non-split), seeded. */
function braidWith(n: number, c: number, r: () => number): Braid {
  const w: number[] = [];
  for (let i = 1; i < n; i++) w.push(r() < 0.5 ? i : -i);
  while (w.length < c) w.push((1 + Math.floor(r() * (n - 1))) * (r() < 0.5 ? 1 : -1));
  for (let i = w.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [w[i], w[j]] = [w[j], w[i]];
  }
  return makeBraid(n, w);
}

const post = (m: BenchMsg) => (self as unknown as Worker).postMessage(m);

// Structured braids are the expensive case: random braids run far below the
// E_J estimate, so calibrating on them would set the budget too high. The ladder
// uses torus braids and 2-cables of table knots, the families the app produces.
const T = (p: number, q: number): [string, Braid] => [`T(${p},${q})`, torusBraid(p, q)];
const C = (name: string, word: number[], n: number, q: number): [string, Braid] => [`${name} (2,${q}) cable`, cable2(makeBraid(n, word), q)];
const JONES_LADDER: Array<[string, Braid]> = [
  T(5, 15), T(6, 11), T(7, 8), T(8, 5), T(8, 7),
  C("8_19", [1, 1, 1, 2, 1, 1, 1, 2], 3, 1),
  C("10_48", [-1, -1, -1, -1, 2, 2, -1, 2, 2, 2], 3, 7),
  C("12n242", [1, 2, 2, 1, 1, 2, 2, 2, 2, 2, 2, 2], 3, 1),
  C("9_42", [-1, -1, -1, 2, 1, 1, -3, 2, -3], 4, 1),
  C("9_42", [-1, -1, -1, 2, 1, 1, -3, 2, -3], 4, 7),
  C("11n34", [-1, -1, 2, -1, 2, -1, 3, -2, -2, 3, 3], 4, 1),
  T(8, 9), T(8, 11),
];
const SIG_LADDER: Array<[number, number]> = [[4, 40], [6, 80], [8, 120], [10, 170], [12, 220]];
const STOP_MS = 2500;

self.onmessage = (ev: MessageEvent<{ rounds: number }>) => {
  const rounds = ev.data.rounds;
  for (let round = 1; round <= rounds; round++) {
    const r = rng(20261218);
    post({ type: "progress", text: `Round ${round} of ${rounds}: Jones` });
    for (const [label, b] of JONES_LADDER) {
      const t0 = performance.now();
      jones(b);
      const ms = performance.now() - t0;
      post({ type: "sample", sample: { job: "jones", label, n: b.n, c: b.word.length, cost: jonesCost(b), ms, round } });
      if (ms > STOP_MS) break; // keep the phone from cooking on the largest rungs
    }
    post({ type: "progress", text: `Round ${round} of ${rounds}: signature` });
    for (const [n, c] of SIG_LADDER) {
      const b = braidWith(n, c, r);
      const m = seifertSize(b);
      const t0 = performance.now();
      braidSignature(b);
      const ms = performance.now() - t0;
      post({ type: "sample", sample: { job: "signature", label: `random n=${n}`, n, c, cost: m ** 3, m, ms, round } });
      if (ms > STOP_MS) break;
    }
  }
  post({ type: "done" });
};
