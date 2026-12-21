// Slide-over Knot Detail stat-card drawer with "+ Compare" side-by-side split mode.
// Replaces any standalone "Knot" tab; opens over Workbench or Periodic Table from
// any table tile, Workbench Identify popover, or Quick-Jump search hit.

import type { TableKnot } from "../engine/identify";
import { symmetryOf } from "../engine/identify";
import { makeBraid } from "../engine/braid";
import { formatTableColorings } from "../engine/coloring";
import { alexanderFromConway, classifyKnot, laurentFromDense } from "../engine/families";
import { COMMON_NAMES, knotHTML, knotLabel, num, poly } from "./format";
import silhouetteData from "../data/silhouettes.json";

const SILHOUETTES = silhouetteData as Record<string, string>;

export interface KnotDrawerDeps {
  onClose: () => void;
  onLoadWorkbench: (k: TableKnot) => void;
  onConnectSum: (k: TableKnot) => void;
  onHighlightTable: (name: string) => void;
  onSetCompare: (name: string | null) => void;
  onPickCompare: (picking: boolean) => void;
  onSwap: (primary: string, compare: string) => void;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const COMPARE_SUGGESTIONS: Record<string, Array<{ name: string; why: string }>> = {
  "3_1": [
    { name: "4_1", why: "chiral vs amphicheiral" },
    { name: "5_1", why: "T(2,3) vs T(2,5)" },
    { name: "8_19", why: "first non-alt torus" },
  ],
  "4_1": [
    { name: "3_1", why: "amphicheiral vs chiral" },
    { name: "5_2", why: "2-twist vs 3-twist" },
    { name: "6_3", why: "next amphicheiral" },
  ],
  "5_1": [
    { name: "5_2", why: "both 5 crossings" },
    { name: "10_132", why: "same Δ(t), different σ" },
    { name: "7_1", why: "T(2,5) vs T(2,7)" },
  ],
  "5_2": [
    { name: "5_1", why: "both 5 crossings" },
    { name: "6_1", why: "3-twist vs 4-twist" },
  ],
  "8_17": [
    { name: "8_18", why: "negative vs fully amph." },
    { name: "4_1", why: "fully amphicheiral" },
  ],
  "8_19": [
    { name: "8_20", why: "both non-alt 8c" },
    { name: "10_124", why: "T(3,4) vs T(3,5)" },
  ],
  "11n_34": [
    { name: "11n_42", why: "Conway vs KT mutant" },
  ],
  "11n_42": [
    { name: "11n_34", why: "KT vs Conway mutant" },
  ],
};

interface ComputedCard {
  k: TableKnot;
  cls: ReturnType<typeof classifyKnot>;
  symLabel: string;
  pcol: string;
  alex: string;
  conway: string;
  jones: string;
  braidStr: string;
}

function buildCard(k: TableKnot): ComputedCard {
  const cls = classifyKnot(k);
  const sym = symmetryOf(k);
  const symLabel =
    sym === "unknot"
      ? "Unknot (amphicheiral)"
      : sym === "reversible"
        ? "Chiral (reversible)"
        : sym === "chiral"
          ? "Chiral (non-invertible)"
          : sym[0].toUpperCase() + sym.slice(1);
  const b = makeBraid(k.n, k.braid);
  return {
    k,
    cls,
    symLabel,
    pcol: formatTableColorings(b, k.d),
    alex: poly(alexanderFromConway(k.C), "t", 2),
    conway: poly(laurentFromDense(k.C), "z", 1),
    jones: poly(laurentFromDense(k.J), "t", 1),
    braidStr: k.braid.length ? `[${k.braid.join(", ")}]` : "[] (trivial)",
  };
}

export class KnotDrawer {
  private byName = new Map<string, TableKnot>();
  private knots: TableKnot[] = [];
  private open = false;
  private primaryName: string | null = null;
  private compareName: string | null = null;
  private pickingCompare = false;
  private pickerQuery = "";

  constructor(private host: HTMLElement, private backdrop: HTMLElement, private deps: KnotDrawerDeps) {
    backdrop.addEventListener("click", () => this.deps.onClose());

    host.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t.closest("[data-kd-close]")) {
        this.deps.onClose();
        return;
      }
      if (t.closest("[data-kd-start-cmp]")) {
        this.pickerQuery = "";
        this.deps.onPickCompare(true);
        return;
      }
      if (t.closest("[data-kd-cancel-cmp]")) {
        this.deps.onSetCompare(null);
        return;
      }
      if (t.closest("[data-kd-swap]")) {
        if (this.primaryName && this.compareName) this.deps.onSwap(this.compareName, this.primaryName);
        return;
      }
      const pick = t.closest<HTMLButtonElement>("[data-kd-pick]");
      if (pick) {
        this.deps.onSetCompare(pick.dataset.kdPick!);
        return;
      }
      const load = t.closest<HTMLButtonElement>("[data-kd-load]");
      if (load) {
        const k = this.byName.get(load.dataset.kdLoad!);
        if (k) this.deps.onLoadWorkbench(k);
        return;
      }
      const sum = t.closest<HTMLButtonElement>("[data-kd-sum]");
      if (sum) {
        const k = this.byName.get(sum.dataset.kdSum!);
        if (k) this.deps.onConnectSum(k);
        return;
      }
      const hi = t.closest<HTMLButtonElement>("[data-kd-table]");
      if (hi) {
        this.deps.onHighlightTable(hi.dataset.kdTable!);
      }
    });

    host.addEventListener("input", (e) => {
      const inp = (e.target as HTMLElement).closest<HTMLInputElement>("#kd-cmp-q");
      if (inp) {
        this.pickerQuery = inp.value;
        this.renderPickerResults();
      }
    });
  }

  setTable(knots: TableKnot[]): void {
    this.knots = knots;
    this.byName = new Map(knots.map((k) => [k.name, k]));
    if (this.open) this.render();
  }

  sync(state: { open: boolean; primary: string | null; compare: string | null; pickingCompare?: boolean }): void {
    this.open = state.open;
    this.primaryName = state.primary;
    this.compareName = state.compare;
    this.pickingCompare = Boolean(state.pickingCompare);
    this.host.hidden = !this.open;
    this.backdrop.hidden = !this.open;
    this.host.classList.toggle("is-split", Boolean(this.compareName || this.pickingCompare));
    if (this.open) this.render();
  }

  private suggestionsFor(name: string): Array<{ name: string; why: string }> {
    const preset = COMPARE_SUGGESTIONS[name];
    if (preset) return preset.filter((s) => this.byName.has(s.name));
    const cur = this.byName.get(name);
    if (!cur) return [];
    const sameC = this.knots.filter((k) => k.c === cur.c && k.name !== cur.name).slice(0, 3);
    return sameC.map((k) => ({ name: k.name, why: `same ${k.c} crossings` }));
  }

  private renderCard(card: ComputedCard, other: ComputedCard | null, slot: "primary" | "compare"): string {
    const { k, cls } = card;
    const sil = SILHOUETTES[k.name];
    const common = COMMON_NAMES[k.name] ? `<div class="kd-common">${esc(COMMON_NAMES[k.name])}</div>` : "";
    const eq = (same: boolean) => (other ? (same ? `<span class="kd-eq same" title="Identical to compared knot">=</span>` : `<span class="kd-eq diff" title="Differs from compared knot">≠</span>`) : "");

    const row = (label: string, value: string, same = false, mono = true) => `
      <div class="kd-row${other && same ? " is-same" : ""}">
        <span class="kd-k">${esc(label)}</span>
        <span class="kd-v${mono ? " mono" : ""}">${esc(value)}</span>
        ${eq(same)}
      </div>`;

    return `
      <article class="kd-card" data-slot="${slot}">
        <div class="kd-hero">
          <div class="kd-art">
            ${
              sil
                ? `<svg class="kd-svg" viewBox="0 0 48 48" aria-hidden="true"><path d="${sil}"/></svg>`
                : `<div class="kd-art-fallback">${knotHTML(k.name)}</div>`
            }
          </div>
          <div class="kd-meta">
            <h3 class="kd-name">${knotHTML(k.name)}</h3>
            ${common}
            <div class="kd-pills">
              <span class="kd-pill fam-${cls.family}">${esc(cls.familyLabel)}</span>
              <span class="kd-pill">${esc(card.symLabel)}</span>
            </div>
          </div>
        </div>

        <div class="kd-actions">
          <button type="button" class="btn" data-kd-load="${esc(k.name)}">Load in Workbench</button>
          <button type="button" class="btn ghost" data-kd-sum="${esc(k.name)}" title="Form connected sum with current Workbench knot"># Sum</button>
          <button type="button" class="btn ghost" data-kd-table="${esc(k.name)}">Table</button>
        </div>

        <div class="kd-stats">
          ${row("Crossings c", String(k.c), other?.k.c === k.c)}
          ${row("3-genus g", String(k.g), other?.k.g === k.g)}
          ${row("Braid index", String(k.bi), other?.k.bi === k.bi)}
          ${row("Signature σ", num(k.s), other?.k.s === k.s)}
          ${row("Determinant", String(k.d), other?.k.d === k.d)}
          ${row("Alternating", cls.alternating ? "Yes" : "No", other?.cls.alternating === cls.alternating, false)}
          ${row("p-colorings", card.pcol, other?.pcol === card.pcol)}
          ${row("Alexander Δ", card.alex, other?.alex === card.alex)}
          ${row("Conway ∇", card.conway, other?.conway === card.conway)}
          ${row("Jones V", card.jones, other?.jones === card.jones)}
          ${row(`Braid (n=${k.n})`, card.braidStr, other?.braidStr === card.braidStr)}
        </div>
      </article>`;
  }

  private renderPicker(): string {
    const sugg = this.primaryName ? this.suggestionsFor(this.primaryName) : [];
    const suggHtml = sugg
      .map(
        (s) =>
          `<button type="button" class="kd-sugg" data-kd-pick="${esc(s.name)}"><strong>${knotHTML(s.name)}</strong><small>${esc(s.why)}</small></button>`,
      )
      .join("");
    return `
      <div class="kd-picker">
        <div class="kd-picker-head">
          <h3>Choose knot to compare</h3>
          <button type="button" class="idp-x" data-kd-cancel-cmp aria-label="Cancel compare">✕</button>
        </div>
        <input id="kd-cmp-q" type="search" value="${esc(this.pickerQuery)}" placeholder="Search knot (e.g. 5_2, 10_132, Conway)…" aria-label="Search knot to compare" autocomplete="off">
        ${sugg.length ? `<div class="kd-sugg-label">Suggested pairs</div><div class="kd-sugg-grid">${suggHtml}</div>` : ""}
        <div class="kd-picker-list" id="kd-picker-list"></div>
      </div>`;
  }

  private renderPickerResults(): void {
    const list = this.host.querySelector<HTMLElement>("#kd-picker-list");
    if (!list) return;
    const q = this.pickerQuery.trim().toLowerCase().replace(/^(\d+[an])(\d+)$/, "$1_$2");
    if (!q) {
      list.innerHTML = `<p class="hint">Or click any tile on the Periodic Table to compare directly.</p>`;
      return;
    }
    const hits = this.knots
      .filter((k) => {
        if (k.name === this.primaryName) return false;
        const c = (COMMON_NAMES[k.name] ?? "").toLowerCase();
        return k.name.toLowerCase().includes(q) || k.name.replace("_", "").toLowerCase().includes(q) || c.includes(q);
      })
      .slice(0, 14);
    list.innerHTML = hits.length
      ? hits
          .map(
            (k) =>
              `<button type="button" class="kd-pick-row" data-kd-pick="${esc(k.name)}"><strong>${knotHTML(k.name)}</strong><span>${esc(COMMON_NAMES[k.name] ?? `${k.c}c · det ${k.d}`)}</span></button>`,
          )
          .join("")
      : `<p class="hint">No matching knots.</p>`;
  }

  private render(): void {
    const k1 = this.primaryName ? this.byName.get(this.primaryName) : null;
    if (!k1) {
      this.host.innerHTML = `
        <div class="kd-head">
          <h2>Knot Card</h2>
          <button type="button" class="idp-x" data-kd-close aria-label="Close drawer">✕</button>
        </div>
        <p class="kd-loading">Loading knot table…</p>`;
      return;
    }

    const k2 = this.compareName ? this.byName.get(this.compareName) ?? null : null;
    const c1 = buildCard(k1);
    const c2 = k2 ? buildCard(k2) : null;

    const headRight = c2
      ? `<button type="button" class="btn ghost mini" data-kd-swap title="Swap cards">⇄ Swap</button>
         <button type="button" class="btn ghost mini" data-kd-start-cmp>Change B</button>
         <button type="button" class="btn ghost mini" data-kd-cancel-cmp>Single</button>`
      : this.pickingCompare
        ? `<button type="button" class="btn ghost mini" data-kd-cancel-cmp>Cancel Compare</button>`
        : `<button type="button" class="btn ghost mini" data-kd-start-cmp>+ Compare</button>`;

    const title = c2
      ? `Compare ${knotLabel(k1.name)} vs ${knotLabel(k2!.name)}`
      : `Knot Card · ${knotLabel(k1.name)}`;

    this.host.innerHTML = `
      <div class="kd-head">
        <h2>${esc(title)}</h2>
        <div class="kd-head-acts">
          ${headRight}
          <button type="button" class="idp-x" data-kd-close aria-label="Close drawer">✕</button>
        </div>
      </div>
      <div class="kd-body${c2 || this.pickingCompare ? " split" : ""}">
        ${this.renderCard(c1, c2, "primary")}
        ${c2 ? this.renderCard(c2, c1, "compare") : this.pickingCompare ? this.renderPicker() : ""}
      </div>`;

    if (this.pickingCompare) {
      this.renderPickerResults();
      this.host.querySelector<HTMLInputElement>("#kd-cmp-q")?.focus();
    }
  }
}
