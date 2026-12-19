// Corner readout: small monospace lines, "i" explanations, delta
// highlights, and the identification line.

import type { Readout } from "../engine/index";
import type { Provenance } from "../engine/chirality";
import { EXPLAIN } from "./explain";
import { knotHTML, num, poly } from "./format";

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

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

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
        ? `<div class="ro-line unchanged"><span class="ro-k">✓</span><span class="ro-v">invariants unchanged: that move was an isotopy</span><button class="ro-i" data-info="moves" aria-label="About moves">i</button></div>`
        : "";
    const html = lines
      .map((l) => {
        const isLong = l.long && !this.expanded.has(l.key);
        const content = l.html ?? esc(l.value);
        const more = l.long ? ` <button class="more" data-more="${l.key}" aria-label="${isLong ? "Show all" : "Show less"}">${isLong ? "…" : "‹"}</button>` : "";
        return `<div class="ro-line${changed.has(l.key) ? " flash" : ""}${l.cls ? ` ${l.cls}` : ""}"><span class="ro-k">${esc(l.label)}</span><span class="ro-v${l.long && !isLong ? " wrap" : ""}">${content}${more}</span>${
          l.info ? `<button class="ro-i" data-info="${l.info}" aria-label="About ${esc(l.label || l.info)}" aria-expanded="${this.open === l.info}">i</button>` : ""
        }</div>`;
      })
      .join("");
    const explain = this.open ? `<div id="explain">${esc(EXPLAIN[this.open])}</div>` : "";
    const next = html + unchangedNote + explain;
    // replacing identical markup mid-click would swallow the click
    if (next !== this.lastHtml) {
      this.host.innerHTML = next;
      this.lastHtml = next;
    }
  }
}

function idLine(r: Readout, ctx: ReadoutContext): Line | null {
  if (r.mu !== 1) return null;
  const p = ctx.provenance;
  if (!r.id) return { key: "id", label: "≈", value: r.jones.status === "pending" ? "identifying…" : "loading table…", info: "id" };
  const cands = r.id.candidates;
  if (p.kind === "table") {
    // the preset leads with its own name; other matches are listed as sharing the invariants
    const own = `${p.mirrored ? "mirror of " : ""}${knotHTML(p.name)} (from the table)`;
    const others = cands.filter((c) => c.name !== p.name).map((c) => (c.polarity === "mirror" ? "mirror " : "") + knotHTML(c.name));
    const html = others.length ? `${own}; same invariants as ${others.join(", ")}` : own;
    return { key: "id", label: "≈", value: html, html, info: "id", long: others.length > 2 };
  }
  const html = esc(r.id.summary).replace(/(\d+[an]?)_(\d+)/g, (m) => knotHTML(m));
  return { key: "id", label: "≈", value: html, html, info: "id", long: cands.length > 2 };
}

function buildLines(r: Readout, ctx: ReadoutContext, ctxPalette: readonly string[]): Line[] {
  const lines: Line[] = [];
  lines.push({ key: "badge", label: "", value: r.badge.label, cls: "badge", info: "chirality" });
  const id = idLine(r, ctx);
  if (id) lines.push(id);
  lines.push({ key: "counts", label: "", value: `n ${r.n}   c ${r.c}   w ${num(r.w)}   μ ${r.mu}`, info: "counts" });
  if (r.split) lines.push({ key: "split", label: "", value: `Split link (disconnected braid): σ${r.missingGenerators.join(", σ")} missing`, info: "split" });
  if (r.linking && r.linking.pairs.length) {
    const html = r.linking.pairs
      .map((p) => `<span class="sw" style="background:${ctxPalette[p.a % ctxPalette.length]}"></span><span class="sw" style="background:${ctxPalette[p.b % ctxPalette.length]}"></span>${fmtHalf(p.lk)}`)
      .join("  ");
    lines.push({ key: "lk", label: "lk", value: "", html: `${html}  <span style="color:var(--ink-faint)">total ${fmtHalf(r.linking.total)}</span>`, info: "lk" });
  }
  lines.push({ key: "alex", label: "Δ", value: poly(r.alexander, "t", 2), info: "alexander", long: r.alexander.terms.size > 7 });
  const J = r.jones;
  lines.push({
    key: "jones",
    label: "V",
    value: J.status === "ok" ? poly(J.value, "t", 2) : J.status === "pending" ? "…" : J.reason === "strands" ? "skipped: more than 9 strands" : "skipped: over the speed budget",
    info: "jones",
    long: J.status === "ok" && J.value.terms.size > 7,
  });
  const S = r.signature;
  const sig = S.status === "ok" ? num(S.value) : S.status === "pending" ? "…" : "skipped (budget)";
  const genus = r.genusExact !== null ? `g = ${r.genusExact}` : r.genusBound !== null ? `g ≤ ${r.genusBound}` : "g: n/a";
  lines.push({ key: "sig", label: "σ", value: `${sig}   det ${r.det}   ${genus}`, info: "signature" });
  if (ctx.cable?.on) lines.push({ key: "cable", label: "", value: `(2,${ctx.cable.q}) cable of the knot in the strip`, info: "cable" });
  return lines;
}

function fmtHalf(x: number): string {
  return Number.isInteger(x) ? num(x) : `${num(x * 2)}/2`;
}
