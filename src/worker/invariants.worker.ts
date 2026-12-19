// Invariants worker. Posts a fast result (cheap
// invariants) first, then the full result with Jones and signature.
// Cancellation is done by the client terminating this worker.

import { computeAll, makeBraid } from "../engine/index";
import { KnotTable, buildTable } from "../engine/identify";
import { ToWorker, FromWorker, readoutToWire } from "./protocol";

let table: KnotTable | null = null;

const post = (m: FromWorker) => (self as unknown as Worker).postMessage(m);

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  if (msg.type === "table") {
    table = buildTable(msg.table);
    return;
  }
  try {
    const b = makeBraid(msg.n, msg.word);
    const fast = computeAll(b, msg.provenance, { phase: "fast", table, budget: msg.budget });
    post({ type: "result", jobId: msg.jobId, phase: "fast", readout: readoutToWire(fast) });
    const full = computeAll(b, msg.provenance, { phase: "full", table, budget: msg.budget });
    post({ type: "result", jobId: msg.jobId, phase: "full", readout: readoutToWire(full) });
  } catch (e) {
    post({ type: "error", jobId: msg.jobId, message: e instanceof Error ? e.message : String(e) });
  }
};
