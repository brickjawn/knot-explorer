// UI-side client for the invariants worker.
//
// - Every new request cancels the one in flight by terminating the worker and
//   starting a fresh one, so a stale long Jones job can never block a new edit.
// - A wall-clock timeout (4 s) is only a backstop; the run/skip decision is
//   made deterministically by budget.ts inside the engine.
// - The worker factory is injected so tests can use a fake worker, and so the
//   app can pass Vite's `?worker&inline` constructor for the single-file build.

import type { Braid } from "../engine/braid";
import type { Provenance } from "../engine/chirality";
import type { KnotTableJson } from "../engine/identify";
import type { Readout } from "../engine/index";
import { FromWorker, ToWorker, readoutFromWire } from "./protocol";

export interface WorkerLike {
  postMessage(m: ToWorker): void;
  terminate(): void;
  onmessage: ((ev: { data: FromWorker }) => void) | null;
}

export type Outcome =
  | { kind: "result"; phase: "fast" | "full"; readout: Readout }
  | { kind: "error"; message: string }
  | { kind: "timeout" }
  | { kind: "cancelled" };

export const TIMEOUT_MS = 4000;

export class InvariantsClient {
  private worker: WorkerLike | null = null;
  private table: KnotTableJson | null = null;
  private busyJob: number | null = null;
  private nextId = 1;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private listener: ((jobId: number, o: Outcome) => void) | null = null;

  constructor(
    private readonly factory: () => WorkerLike,
    private readonly timeoutMs = TIMEOUT_MS,
    private readonly timers: { set: (f: () => void, ms: number) => ReturnType<typeof setTimeout>; clear: (t: ReturnType<typeof setTimeout>) => void } = {
      set: (f, ms) => setTimeout(f, ms),
      clear: (t) => clearTimeout(t),
    },
  ) {}

  /** Receives every outcome, tagged with its job id. Stale job ids are never reported after cancellation. */
  onOutcome(f: (jobId: number, o: Outcome) => void): void {
    this.listener = f;
  }

  setTable(t: KnotTableJson): void {
    this.table = t;
    this.worker?.postMessage({ type: "table", table: t });
  }

  /** Submit a braid. Cancels any job in flight. Returns the new job id. */
  submit(b: Braid, provenance: Provenance, budget?: { jones: number; signatureMaxSize: number }): number {
    if (this.busyJob !== null) this.cancel();
    const w = this.ensureWorker();
    const jobId = this.nextId++;
    this.busyJob = jobId;
    this.timer = this.timers.set(() => {
      if (this.busyJob !== jobId) return;
      this.kill();
      this.listener?.(jobId, { kind: "timeout" });
    }, this.timeoutMs);
    w.postMessage({ type: "compute", jobId, n: b.n, word: Array.from(b.word), provenance, budget });
    return jobId;
  }

  cancel(): void {
    const job = this.busyJob;
    if (job === null) return;
    this.kill();
    this.listener?.(job, { kind: "cancelled" });
  }

  dispose(): void {
    this.kill();
  }

  private kill(): void {
    if (this.timer !== null) this.timers.clear(this.timer);
    this.timer = null;
    this.busyJob = null;
    this.worker?.terminate();
    this.worker = null;
  }

  private ensureWorker(): WorkerLike {
    if (this.worker) return this.worker;
    const w = this.factory();
    w.onmessage = (ev) => this.handle(ev.data);
    if (this.table) w.postMessage({ type: "table", table: this.table });
    this.worker = w;
    return w;
  }

  private handle(m: FromWorker): void {
    if (m.jobId !== this.busyJob) return; // stale
    if (m.type === "error") {
      this.finish();
      this.listener?.(m.jobId, { kind: "error", message: m.message });
      return;
    }
    if (m.phase === "full") this.finish();
    this.listener?.(m.jobId, { kind: "result", phase: m.phase, readout: readoutFromWire(m.readout) });
  }

  private finish(): void {
    if (this.timer !== null) this.timers.clear(this.timer);
    this.timer = null;
    this.busyJob = null;
  }
}
