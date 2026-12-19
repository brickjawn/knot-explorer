// Calibration page: runs the benchmark worker and shows a copyable summary.
import BenchWorker from "./bench.worker.ts?worker&inline";
import type { BenchMsg, Sample } from "./bench.worker";

const $ = (id: string) => document.getElementById(id)!;
const samples: Sample[] = [];

function summary(): string {
  const byJob = (j: Sample["job"]) => samples.filter((s) => s.job === j);
  const per = (s: Sample[]) => s.filter((x) => x.ms >= 20).map((x) => x.ms / x.cost).sort((a, b) => a - b);
  const q = (a: number[], p: number) => (a.length ? a[Math.min(a.length - 1, Math.floor(p * (a.length - 1)))] : NaN);
  const j = per(byJob("jones"));
  const lastRound = Math.max(...samples.map((s) => s.round));
  const jl = per(samples.filter((s) => s.job === "jones" && s.round === lastRound));
  const sig = byJob("signature");
  return JSON.stringify({
    ua: navigator.userAgent,
    cores: navigator.hardwareConcurrency,
    jones_ms_per_unit_median: q(j, 0.5),
    jones_ms_per_unit_p95: q(j, 0.95),
    jones_ms_per_unit_last_round_median: q(jl, 0.5),
    signature: sig.map((s) => [s.round, s.m, Math.round(s.ms)]),
    jones: byJob("jones").map((s) => [s.round, s.label, Math.round(s.ms)]),
  });
}

function row(s: Sample) {
  const tr = document.createElement("tr");
  const cells = [s.round, s.job === "jones" ? s.label : `signature m ${s.m}`, s.n, s.c, s.cost.toExponential(1), s.ms.toFixed(0)];
  for (const c of cells) {
    const td = document.createElement("td");
    td.textContent = String(c);
    tr.appendChild(td);
  }
  $("rows").appendChild(tr);
}

$("run").addEventListener("click", () => {
  ($("run") as HTMLButtonElement).disabled = true;
  samples.length = 0;
  $("rows").innerHTML = "";
  $("out").textContent = "";
  const w = new BenchWorker();
  w.onmessage = (ev: MessageEvent<BenchMsg>) => {
    const m = ev.data;
    if (m.type === "progress") $("status").textContent = m.text;
    else if (m.type === "sample") {
      samples.push(m.sample);
      row(m.sample);
    } else {
      $("status").textContent = "Done. Copy the result and paste it back into the chat.";
      $("out").textContent = summary();
      ($("copy") as HTMLButtonElement).disabled = false;
      ($("run") as HTMLButtonElement).disabled = false;
      w.terminate();
    }
  };
  w.postMessage({ rounds: 3 });
});

$("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("out").textContent ?? "");
    $("copy").textContent = "Copied";
  } catch {
    const range = document.createRange();
    range.selectNodeContents($("out"));
    const sel = getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    $("copy").textContent = "Selected, copy it manually";
  }
});
