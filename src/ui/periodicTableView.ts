// Periodic Table of Knots (0–9 crossings = 85 visual silhouette tiles + 10–12c explorer).
// - Zero synthetic sequential index numbers (1..85): Rolfsen label + crossing row identify each knot.
// - Crisp minimal SVG knot silhouettes on every 0–9 crossing tile.
// - Clear visual column gap separating non-alternating 8_19–8_21 (row 8) and 9_42–9_49 (row 9).
// - High-contrast lenses: Family, Chirality, Fox p-coloring, and Heatmap (det, |σ|, g, bi).

import type { TableKnot } from "../engine/identify";
import { symmetryOf } from "../engine/identify";
import { classifyKnot, isAlternatingKnot, KnotFamily, pColorBucket, PColorBucket } from "../engine/families";
import { COMMON_NAMES, knotHTML, knotLabel, num } from "./format";
import silhouetteData from "../data/silhouettes.json";

const SILHOUETTES = silhouetteData as Record<string, string>;

export type TableLens = "family" | "chirality" | "pcolor" | "heatmap";
export type HeatMetric = "det" | "sig" | "genus" | "bi";

export interface PeriodicTableDeps {
  onSelectKnot: (name: string) => void;
  onLoadKnot: (name: string) => void;
  onClearHighlight: () => void;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

interface LegendItem {
  key: string;
  label: string;
  cls: string;
}

const FAMILY_LEGEND: LegendItem[] = [
  { key: "unknot", label: "Unknot", cls: "fam-unknot" },
  { key: "torus", label: "Torus T(p,q)", cls: "fam-torus" },
  { key: "twist", label: "Twist", cls: "fam-twist" },
  { key: "alternating", label: "Alternating", cls: "fam-alternating" },
  { key: "non-alternating", label: "Non-alternating", cls: "fam-non-alternating" },
];

const CHIRALITY_LEGEND: LegendItem[] = [
  { key: "reversible", label: "Chiral (reversible)", cls: "chi-reversible" },
  { key: "chiral", label: "Chiral (non-invertible)", cls: "chi-chiral" },
  { key: "fully-amph", label: "Fully amphicheiral", cls: "chi-fully-amph" },
  { key: "neg-amph", label: "Negative amphicheiral", cls: "chi-neg-amph" },
];

const PCOLOR_LEGEND: LegendItem[] = [
  { key: "p3", label: "p = 3", cls: "pc-p3" },
  { key: "p5", label: "p = 5", cls: "pc-p5" },
  { key: "p7", label: "p = 7", cls: "pc-p7" },
  { key: "multi", label: "Multi-prime", cls: "pc-multi" },
  { key: "high", label: "p ≥ 11", cls: "pc-high" },
  { key: "none", label: "None (det = 1)", cls: "pc-none" },
];

function chiralityBucket(k: TableKnot): string {
  const sym = symmetryOf(k);
  if (sym === "unknot" || sym === "fully amphicheiral") return "fully-amph";
  if (sym === "negative amphicheiral" || sym === "positive amphicheiral") return "neg-amph";
  if (sym === "chiral") return "chiral";
  return "reversible";
}

function heatValue(k: TableKnot, metric: HeatMetric): number {
  switch (metric) {
    case "det":
      return k.d;
    case "sig":
      return Math.abs(k.s);
    case "genus":
      return k.g;
    case "bi":
      return k.bi;
  }
}

function heatBucket(val: number, metric: HeatMetric): number {
  if (metric === "det") {
    if (val <= 1) return 0;
    if (val <= 9) return 1;
    if (val <= 25) return 2;
    if (val <= 49) return 3;
    return 4;
  }
  if (metric === "sig") {
    if (val === 0) return 0;
    if (val === 2) return 1;
    if (val === 4) return 2;
    if (val === 6) return 3;
    return 4;
  }
  if (metric === "genus") {
    return Math.min(4, val);
  }
  // braid index 1..6+
  if (val <= 2) return 0;
  if (val === 3) return 1;
  if (val === 4) return 2;
  if (val === 5) return 3;
  return 4;
}

function pColorTooltip(primes: number[], det: number): string {
  if (primes.length === 0) return `Fox p-colorings: none (det = ${det})`;
  return `Fox p-colorable for ${primes.map((p) => `p = ${p}`).join(", ")} (det = ${det})`;
}

export class PeriodicTableView {
  private knots: TableKnot[] = [];
  private lens: TableLens = "family";
  private heatMetric: HeatMetric = "det";
  private activeFilter: string | null = null;
  private highlighted = new Set<string>();
  private activeKnot: string | null = null;
  private comparePrompt: string | null = null;
  private extCrossing: 10 | 11 | 12 = 10;
  private extQuery = "";
  private extOpen = false;

  constructor(private host: HTMLElement, private deps: PeriodicTableDeps) {
    host.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const lensBtn = t.closest<HTMLButtonElement>("[data-lens]");
      if (lensBtn) {
        this.lens = lensBtn.dataset.lens as TableLens;
        this.activeFilter = null;
        this.render();
        return;
      }
      const heatBtn = t.closest<HTMLButtonElement>("[data-heat]");
      if (heatBtn) {
        this.heatMetric = heatBtn.dataset.heat as HeatMetric;
        this.render();
        return;
      }
      const legBtn = t.closest<HTMLButtonElement>("[data-filter]");
      if (legBtn) {
        const key = legBtn.dataset.filter!;
        this.activeFilter = this.activeFilter === key ? null : key;
        this.render();
        return;
      }
      if (t.closest("[data-clear-hi]")) {
        this.deps.onClearHighlight();
        return;
      }
      const tile = t.closest<HTMLButtonElement>("[data-knot]");
      if (tile) {
        this.deps.onSelectKnot(tile.dataset.knot!);
        return;
      }
      const extC = t.closest<HTMLButtonElement>("[data-ext-c]");
      if (extC) {
        this.extCrossing = Number(extC.dataset.extC) as 10 | 11 | 12;
        this.extOpen = true;
        this.render();
      }
    });

    host.addEventListener("dblclick", (e) => {
      const tile = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-knot]");
      if (tile) this.deps.onLoadKnot(tile.dataset.knot!);
    });

    host.addEventListener("input", (e) => {
      const inp = (e.target as HTMLElement).closest<HTMLInputElement>("#pt-ext-search");
      if (inp) {
        this.extQuery = inp.value;
        this.extOpen = true;
        this.renderExtendedList();
      }
    });

    host.addEventListener("toggle", (e) => {
      const det = e.target as HTMLDetailsElement;
      if (det.id === "pt-ext") this.extOpen = det.open;
    }, true);
  }

  setTable(knots: TableKnot[]): void {
    this.knots = knots;
    this.render();
  }

  setActiveKnot(name: string | null): void {
    if (this.activeKnot === name) return;
    this.activeKnot = name;
    this.host.querySelectorAll<HTMLButtonElement>("[data-knot]").forEach((b) => {
      b.classList.toggle("is-current", b.dataset.knot === name);
    });
  }

  setComparePrompt(primaryName: string | null): void {
    if (this.comparePrompt === primaryName) return;
    this.comparePrompt = primaryName;
    if (this.knots.length) this.render();
  }

  setHighlights(names: string[], scrollToFirst = false): void {
    this.highlighted = new Set(names);
    if (names.some((n) => {
      const k = this.knots.find((x) => x.name === n);
      return k && k.c >= 10;
    })) {
      const firstHigh = this.knots.find((x) => this.highlighted.has(x.name) && x.c >= 10);
      if (firstHigh) {
        this.extCrossing = firstHigh.c as 10 | 11 | 12;
        this.extQuery = firstHigh.name;
        this.extOpen = true;
      }
    }
    if (this.knots.length) {
      this.render();
      if (scrollToFirst && names.length > 0) {
        const el = this.host.querySelector<HTMLElement>(`[data-knot="${CSS.escape(names[0])}"]`);
        el?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
      }
    }
  }

  private tileHtml(k: TableKnot): string {
    const clsInfo = classifyKnot(k);
    const sil = SILHOUETTES[k.name] ?? "";
    const pc = pColorBucket(k.d);
    const chi = chiralityBucket(k);

    let colorCls = "";
    let filterKey = "";
    let micro = "";
    if (this.lens === "family") {
      colorCls = `fam-${clsInfo.family}`;
      filterKey = clsInfo.family;
      micro = clsInfo.torusPQ ? `T(${clsInfo.torusPQ[0]},${clsInfo.torusPQ[1]})` : clsInfo.twistHalfTurns ? `${clsInfo.twistHalfTurns}-tw` : "";
    } else if (this.lens === "chirality") {
      colorCls = `chi-${chi}`;
      filterKey = chi;
      micro = chi === "fully-amph" ? "amph" : chi === "neg-amph" ? "−amph" : chi === "chiral" ? "non-inv" : "";
    } else if (this.lens === "pcolor") {
      colorCls = `pc-${pc.bucket}`;
      filterKey = pc.bucket;
      micro = pc.primes.length === 0 ? "—" : pc.primes.length === 1 ? `p=${pc.primes[0]}` : pc.primes.slice(0, 2).join("·");
    } else {
      const v = heatValue(k, this.heatMetric);
      colorCls = `heat-${heatBucket(v, this.heatMetric)}`;
      filterKey = `heat-${heatBucket(v, this.heatMetric)}`;
      micro = this.heatMetric === "sig" ? `σ${num(k.s)}` : this.heatMetric === "det" ? `${k.d}` : this.heatMetric === "genus" ? `g${k.g}` : `b${k.bi}`;
    }

    const dimmed = this.activeFilter && this.activeFilter !== filterKey ? " is-dim" : "";
    const hi = this.highlighted.has(k.name) ? " is-highlighted" : "";
    const cur = this.activeKnot === k.name ? " is-current" : "";
    const nonAltCorner = !clsInfo.alternating && clsInfo.family === "torus" ? `<span class="pt-corner" title="Non-alternating torus knot"></span>` : "";
    const common = COMMON_NAMES[k.name] ? ` (${COMMON_NAMES[k.name]})` : "";
    const tip = `${knotLabel(k.name)}${common} · ${clsInfo.familyLabel} · σ=${num(k.s)} · ${pColorTooltip(pc.primes, k.d)}`;

    return `
      <button type="button" class="pt-tile ${colorCls}${dimmed}${hi}${cur}" data-knot="${esc(k.name)}" title="${esc(tip)}" aria-label="${esc(knotLabel(k.name))}${esc(common)}">
        ${nonAltCorner}
        <svg class="pt-svg" viewBox="0 0 48 48" aria-hidden="true">${sil ? `<path d="${sil}"/>` : ""}</svg>
        <span class="pt-name">${knotHTML(k.name)}</span>
        ${micro ? `<span class="pt-micro">${esc(micro)}</span>` : ""}
      </button>`;
  }

  private legendHtml(): string {
    if (this.lens === "heatmap") {
      const metrics: Array<[HeatMetric, string]> = [
        ["det", "det(K)"],
        ["sig", "|σ|"],
        ["genus", "Genus g"],
        ["bi", "Braid index"],
      ];
      const labels: Record<HeatMetric, string[]> = {
        det: ["1", "3–9", "11–25", "27–49", "51+"],
        sig: ["0", "2", "4", "6", "8+"],
        genus: ["0", "1", "2", "3", "4+"],
        bi: ["1–2", "3", "4", "5", "6+"],
      };
      const metricBtns = metrics
        .map(([m, lbl]) => `<button type="button" data-heat="${m}" aria-pressed="${this.heatMetric === m}">${lbl}</button>`)
        .join("");
      const stops = labels[this.heatMetric]
        .map((lbl, i) => `<button type="button" class="pt-leg-chip heat-${i}${this.activeFilter === `heat-${i}` ? " is-active" : ""}" data-filter="heat-${i}"><span class="pt-sw"></span>${lbl}</button>`)
        .join("");
      return `
        <div class="pt-heat-bar">
          <div class="seg pt-subseg" role="group" aria-label="Heatmap metric">${metricBtns}</div>
          <div class="pt-legend">${stops}</div>
        </div>`;
    }

    const items = this.lens === "family" ? FAMILY_LEGEND : this.lens === "chirality" ? CHIRALITY_LEGEND : PCOLOR_LEGEND;
    return `<div class="pt-legend">${items
      .map(
        (it) =>
          `<button type="button" class="pt-leg-chip ${it.cls}${this.activeFilter === it.key ? " is-active" : ""}" data-filter="${it.key}"><span class="pt-sw"></span>${esc(it.label)}</button>`,
      )
      .join("")}</div>`;
  }

  render(): void {
    if (this.knots.length === 0) {
      this.host.innerHTML = `<div class="pt-shell"><p class="pt-loading">Loading the Periodic Table of Knots…</p></div>`;
      return;
    }

    const core = this.knots.filter((k) => k.c <= 9);
    const rows = [0, 3, 4, 5, 6, 7, 8, 9];
    const byC = new Map<number, { alt: TableKnot[]; nonAlt: TableKnot[] }>();
    for (const c of rows) byC.set(c, { alt: [], nonAlt: [] });
    for (const k of core) {
      const bucket = byC.get(k.c);
      if (!bucket) continue;
      if (isAlternatingKnot(k.name, k.c)) bucket.alt.push(k);
      else bucket.nonAlt.push(k);
    }

    const bannerCompare = this.comparePrompt
      ? `<div class="pt-banner">Comparing with <strong>${knotHTML(this.comparePrompt)}</strong> — click any knot tile to pair it side-by-side.</div>`
      : "";

    const bannerHi =
      this.highlighted.size > 0
        ? `<div class="pt-banner hi">Highlighted: ${[...this.highlighted].map((n) => `<strong>${knotHTML(n)}</strong>`).join(", ")} <button type="button" class="idp-btn" data-clear-hi>Clear</button></div>`
        : "";

    const lensBtns: Array<[TableLens, string]> = [
      ["family", "Family"],
      ["chirality", "Chirality"],
      ["pcolor", "Fox p-coloring"],
      ["heatmap", "Heatmap"],
    ];

    const gridRows = rows
      .map((c) => {
        const { alt, nonAlt } = byC.get(c)!;
        const total = alt.length + nonAlt.length;
        const altTiles = alt.map((k) => this.tileHtml(k)).join("");
        const nonAltTiles = nonAlt.map((k) => this.tileHtml(k)).join("");
        const showNonAltHeader = c === 8;
        return `
          <div class="pt-row${nonAlt.length ? " has-nonalt" : ""}" data-row-c="${c}">
            <div class="pt-row-head" title="${c} crossings (${total} knot${total === 1 ? "" : "s"})">
              <span class="pt-c">${c}</span>
              <small>${total}</small>
            </div>
            <div class="pt-alt-block" data-block="alt">${altTiles}</div>
            <div class="pt-col-gap${nonAlt.length ? " active" : ""}" aria-hidden="true"></div>
            <div class="pt-nonalt-block" data-block="nonalt">
              ${showNonAltHeader ? `<div class="pt-nonalt-head">Non-alternating</div>` : ""}
              <div class="pt-nonalt-grid">${nonAltTiles}</div>
            </div>
          </div>`;
      })
      .join("");

    const extCount = this.knots.length - core.length;
    const extButtons = ([10, 11, 12] as const)
      .map((c) => {
        const n = this.knots.filter((k) => k.c === c).length;
        return `<button type="button" data-ext-c="${c}" aria-pressed="${this.extCrossing === c}">${c} crossings (${n})</button>`;
      })
      .join("");

    this.host.innerHTML = `
      <div class="pt-shell">
        <div class="pt-head">
          <div class="pt-title-block">
            <h1>Periodic Table of Knots</h1>
            <p class="pt-subhead">All 85 prime knots (0–9 crossings) arranged by crossing number. Click a tile for its stat card &amp; compare, or double-click to open in 3D.</p>
          </div>
          <div class="pt-controls">
            <div class="seg pt-lens-seg" role="group" aria-label="Color lens">
              ${lensBtns.map(([l, lbl]) => `<button type="button" data-lens="${l}" aria-pressed="${this.lens === l}">${lbl}</button>`).join("")}
            </div>
            ${this.legendHtml()}
          </div>
        </div>
        ${bannerCompare}
        ${bannerHi}
        <div class="pt-grid-scroll">
          <div class="pt-grid" role="region" aria-label="Knots with 0 to 9 crossings">
            <div class="pt-col-headers" aria-hidden="true">
              <span class="pt-ch-c">c</span>
              <span class="pt-ch-alt">Alternating prime knots</span>
              <span class="pt-ch-gap"></span>
              <span class="pt-ch-nonalt">Non-alternating</span>
            </div>
            ${gridRows}
          </div>
        </div>
        <details class="pt-ext" id="pt-ext"${this.extOpen ? " open" : ""}>
          <summary>Explore 10–12 crossings (${extCount.toLocaleString()} additional prime knots)</summary>
          <div class="pt-ext-bar">
            <div class="seg" role="group" aria-label="Extended crossing number">${extButtons}</div>
            <input id="pt-ext-search" type="search" value="${esc(this.extQuery)}" placeholder="Filter by name (e.g. 10_132, 11n34, Conway) or det=1…" aria-label="Filter 10 to 12 crossing knots">
          </div>
          <div class="pt-ext-list" id="pt-ext-list"></div>
        </details>
      </div>`;
    this.renderExtendedList();
  }

  private renderExtendedList(): void {
    const list = this.host.querySelector<HTMLElement>("#pt-ext-list");
    if (!list) return;
    const q = this.extQuery.trim().toLowerCase().replace(/^(\d+[an])(\d+)$/, "$1_$2");
    let matches = this.knots.filter((k) => k.c === this.extCrossing);
    if (q) {
      const detMatch = q.match(/^det\s*=?\s*(\d+)$/);
      if (detMatch) {
        const targetDet = Number(detMatch[1]);
        matches = matches.filter((k) => k.d === targetDet);
      } else {
        matches = matches.filter((k) => {
          const common = (COMMON_NAMES[k.name] ?? "").toLowerCase();
          return k.name.toLowerCase().includes(q) || k.name.replace("_", "").toLowerCase().includes(q) || common.includes(q);
        });
      }
    }
    const capped = matches.slice(0, 180);
    const more = matches.length > capped.length ? `<div class="pt-ext-more">Showing first ${capped.length} of ${matches.length} — refine the filter or use top-bar Quick-Jump search.</div>` : "";
    list.innerHTML =
      capped
        .map((k) => {
          const hi = this.highlighted.has(k.name) ? " is-highlighted" : "";
          const cur = this.activeKnot === k.name ? " is-current" : "";
          const common = COMMON_NAMES[k.name] ? `<small>${esc(COMMON_NAMES[k.name])}</small>` : `<small>det ${k.d}</small>`;
          return `<button type="button" class="pt-ext-chip${hi}${cur}" data-knot="${esc(k.name)}"><span>${knotHTML(k.name)}</span>${common}</button>`;
        })
        .join("") + more;
  }
}

export type { KnotFamily, PColorBucket };
