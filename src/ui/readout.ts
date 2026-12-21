// Compact bottom-left HUD readout: live invariants, delta highlights,
// dividing-primes-only Fox p-colorings, and clearly labeled diagram genus bound.

import type { Readout } from "../engine/index";
import type { Provenance } from "../engine/chirality";
import { formatColoringSummary } from "../engine/coloring";
import { EXPLAIN } from "./explain";
import { num, poly } from "./format";

export interface ReadoutContext {
  provenance: Provenance;
  cable: { on: boolean; q: number } | null;
  /** The kind of the last change, to show "invariants unchanged" after an isotopy. */
  lastKind: string | null;
}

interface Line {
  key: string; // stable id for delta highlights
  label: string;
  value: string; // plain text (escaped when rendered)
  html?: string; // pre-escaped HTML, used instead of value
  info?: keyof typeof EXPLAIN;
  long?: boolean;
  cls?: string;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export class ReadoutView {
  /** Component colours, set from the settings. */
  palette: readonly string[] = ["#1E3550"];
  private prev = new Map<string, string>();
  private expanded = new Set<string>();
  private open: string | null = null;
  private lastData: { r: Readout; ctx: ReadoutContext } | null = null;
  private lastHtml = "";

  constructor(private host: HTMLElement) {
    host.addEventListener("click", (ev) => {
      const t = ev.target as HTMLElement;
      const info = t.closest<HTMLElement>("[data-info]");
      if (info) {
        const k = info.dataset.info!;
        this.open = this.open === k ? null : k;
        this.rerender();
        return;
      }
      const more = t.closest<HTMLElement>("[data-more]");
      if (more) {
        const k = more.dataset.more!;
        if (this.expanded.has(k)) this.expanded.delete(k);
        else this.expanded.add(k);
        this.rerender();
      }
    });
  }

  private rerender(): void {
    if (this.lastData) this.render(this.lastData.r, this.lastData.ctx, false);
  }

  render(r: Readout, ctx: ReadoutContext, highlight = true): void {
    this.lastData = { r, ctx };
    const lines = buildLines(r, ctx, this.palette);
    const changed = new Set<string>();
    if (highlight) {
      for (const l of lines) {
        const v = l.html ?? l.value;
        const before = this.prev.get(l.key);
        if (before !== undefined && before !== v && !v.includes("…")) changed.add(l.key);
      }
      this.prev = new Map(lines.map((l) => [l.key, l.html ?? l.value]));
    }
    const unchangedNote =
      highlight && ctx.lastKind === "isotopy" && changed.size === 0
        ? `<div class="ro-line unchanged"><span class="ro-k">✓</span><span class="ro-v">invariants unchanged · isotopy</span><button class="ro-i" data-info="moves" aria-label="About moves">i</button></div>`
        : "";
    const html = lines
      .map((l) => {
        const isLong = l.long && !this.expanded.has(l.key);
        const content = l.html ?? esc(l.value);
        const more = l.long
          ? ` <button class="more" data-more="${l.key}" aria-label="${isLong ? "Show all" : "Show less"}">${isLong ? "…" : "‹"}</button>`
          : "";
        return `<div class="ro-line${changed.has(l.key) ? " flash" : ""}${l.cls ? ` ${l.cls}` : ""}"><span class="ro-k">${esc(l.label)}</span><span class="ro-v${l.long && !isLong ? " wrap" : ""}">${content}${more}</span>${
          l.info
            ? `<button class="ro-i" data-info="${l.info}" aria-label="About ${esc(l.label || l.info)}" aria-expanded="${this.open === l.info}">i</button>`
            : ""
        }</div>`;
      })
      .join("");
    const explain = this.open ? `<div id="explain">${esc(EXPLAIN[this.open])}</div>` : "";
    const next = html + unchangedNote + explain;
    if (next !== this.lastHtml) {
      this.host.innerHTML = next;
      this.lastHtml = next;
    }
  }
}

function buildLines(r: Readout, ctx: ReadoutContext, ctxPalette: readonly string[]): Line[] {
  const lines: Line[] = [];
  lines.push({
    key: "badge",
    label: "",
    value: `${r.badge.label}   ·   n ${r.n}  c ${r.c}  w ${num(r.w)}  μ ${r.mu}`,
    cls: "badge",
    info: "chirality",
  });
  if (r.split) {
    lines.push({
      key: "split",
      label: "",
      value: `Split link: σ${r.missingGenerators.join(", σ")} missing`,
      info: "split",
    });
  }
  if (r.linking && r.linking.pairs.length) {
    const html = r.linking.pairs
      .map(
        (p) =>
          `<span class="sw" style="background:${ctxPalette[p.a % ctxPalette.length]}"></span><span class="sw" style="background:${ctxPalette[p.b % ctxPalette.length]}"></span>${fmtHalf(p.lk)}`,
      )
      .join("  ");
    lines.push({
      key: "lk",
      label: "lk",
      value: "",
      html: `${html}  <span class="ro-dim">total ${fmtHalf(r.linking.total)}</span>`,
      info: "lk",
    });
  }
  lines.push({ key: "alex", label: "Δ", value: poly(r.alexander, "t", 2), info: "alexander", long: r.alexander.terms.size > 7 });
  const J = r.jones;
  lines.push({
    key: "jones",
    label: "V",
    value:
      J.status === "ok"
        ? poly(J.value, "t", 2)
        : J.status === "pending"
          ? "…"
          : J.reason === "strands"
            ? "skipped (>9 strands)"
            : "skipped (speed budget)",
    info: "jones",
    long: J.status === "ok" && J.value.terms.size > 7,
  });
  const S = r.signature;
  const sig = S.status === "ok" ? num(S.value) : S.status === "pending" ? "…" : "skipped";
  lines.push({ key: "sigdet", label: "σ", value: `${sig}   ·   det ${r.det}`, info: "signature" });
  lines.push({
    key: "pcol",
    label: "p-col",
    value: formatColoringSummary(r.colorings, r.det),
    info: "pcolor",
    long: r.colorings.primes.length > 2,
  });
  const genusText =
    r.genusExact !== null && r.genusBound !== null
      ? `g = ${r.genusExact} (exact) · diagram genus bound ≤ ${r.genusBound}`
      : r.genusExact !== null
        ? `g = ${r.genusExact} (exact)`
        : r.genusBound !== null
          ? `diagram genus bound g ≤ ${r.genusBound}`
          : "diagram genus bound: n/a (split)";
  lines.push({ key: "genus", label: "g", value: genusText, info: "genus" });
  if (ctx.cable?.on) {
    lines.push({ key: "cable", label: "", value: `(2,${ctx.cable.q}) cable of base knot`, info: "cable" });
  }
  return lines;
}

function fmtHalf(x: number): string {
  return Number.isInteger(x) ? num(x) : `${num(x * 2)}/2`;
}
