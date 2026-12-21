// Global quick-jump search in the slim top bar. Searches all 2,978 knots
// by Rolfsen/KnotInfo name, common name, Torus T(p,q), or det=N.

import type { TableKnot } from "../engine/identify";
import { classifyKnot } from "../engine/families";
import { COMMON_NAMES, knotHTML } from "./format";

export interface QuickSearchDeps {
  loadTable: () => Promise<TableKnot[]>;
  onLoadKnot: (k: TableKnot) => void;
  onOpenCard: (name: string) => void;
  onHighlightTable: (name: string) => void;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export class QuickSearch {
  private knots: TableKnot[] | null = null;
  private loading = false;
  private hits: TableKnot[] = [];
  private activeIdx = 0;
  private open = false;
  private input!: HTMLInputElement;
  private listEl!: HTMLElement;

  constructor(private host: HTMLElement, private deps: QuickSearchDeps) {
    host.innerHTML = `
      <div class="qs-box">
        <svg class="qs-icon" viewBox="0 0 20 20" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M13 13l4 4"/></svg>
        <input id="qs-input" type="search" role="combobox" aria-expanded="false" aria-controls="qs-list" aria-autocomplete="list" placeholder="Jump to knot (3_1, trefoil, T(3,4), det=15)…" autocomplete="off" spellcheck="false">
        <kbd class="qs-kbd">/</kbd>
      </div>
      <div id="qs-list" class="qs-list" role="listbox" hidden></div>`;
    this.input = host.querySelector<HTMLInputElement>("#qs-input")!;
    this.listEl = host.querySelector<HTMLElement>("#qs-list")!;
    this.wire();
  }

  setTable(knots: TableKnot[]): void {
    this.knots = knots;
    if (this.open) this.search();
  }

  focus(): void {
    this.input.focus();
    this.input.select();
  }

  close(): void {
    this.open = false;
    this.listEl.hidden = true;
    this.input.setAttribute("aria-expanded", "false");
  }

  private async ensureTable(): Promise<void> {
    if (this.knots || this.loading) return;
    this.loading = true;
    this.knots = await this.deps.loadTable();
    this.loading = false;
    if (this.open) this.search();
  }

  private wire(): void {
    this.input.addEventListener("focus", () => {
      this.open = true;
      void this.ensureTable();
      this.search();
    });
    this.input.addEventListener("input", () => {
      this.open = true;
      this.activeIdx = 0;
      void this.ensureTable();
      this.search();
    });
    this.input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        this.close();
        this.input.blur();
        e.preventDefault();
        return;
      }
      if (!this.open || this.hits.length === 0) return;
      if (e.key === "ArrowDown") {
        this.activeIdx = (this.activeIdx + 1) % this.hits.length;
        this.renderList();
        e.preventDefault();
      } else if (e.key === "ArrowUp") {
        this.activeIdx = (this.activeIdx - 1 + this.hits.length) % this.hits.length;
        this.renderList();
        e.preventDefault();
      } else if (e.key === "Enter") {
        const k = this.hits[this.activeIdx];
        if (k) {
          this.deps.onLoadKnot(k);
          this.close();
          this.input.blur();
          e.preventDefault();
        }
      }
    });

    this.listEl.addEventListener("mousedown", (e) => e.preventDefault());
    this.listEl.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const cardBtn = t.closest<HTMLButtonElement>("[data-qs-card]");
      if (cardBtn) {
        this.deps.onOpenCard(cardBtn.dataset.qsCard!);
        this.close();
        return;
      }
      const tabBtn = t.closest<HTMLButtonElement>("[data-qs-table]");
      if (tabBtn) {
        this.deps.onHighlightTable(tabBtn.dataset.qsTable!);
        this.close();
        return;
      }
      const row = t.closest<HTMLElement>("[data-qs-idx]");
      if (row) {
        const k = this.hits[Number(row.dataset.qsIdx)];
        if (k) {
          this.deps.onLoadKnot(k);
          this.close();
          this.input.blur();
        }
      }
    });

    document.addEventListener("pointerdown", (e) => {
      if (this.open && !this.host.contains(e.target as Node)) this.close();
    });
  }

  private search(): void {
    if (!this.knots) {
      this.listEl.hidden = false;
      this.listEl.innerHTML = `<div class="qs-empty">Loading 2,978 knots…</div>`;
      return;
    }
    const raw = this.input.value.trim().toLowerCase();
    if (!raw) {
      // Show notable quick-jump defaults when empty
      const defaults = ["3_1", "4_1", "5_1", "5_2", "8_17", "8_19", "10_132", "11n_34"];
      this.hits = defaults.map((n) => this.knots!.find((k) => k.name === n)!).filter(Boolean);
      this.activeIdx = 0;
      this.renderList("Quick jumps");
      return;
    }

    const detM = raw.match(/^det\s*=?\s*(\d+)$/);
    const norm = raw.replace(/^(\d+[an])(\d+)$/, "$1_$2").replace(/^(\d+)-(\d+)$/, "$1_$2");
    let scored: Array<{ k: TableKnot; score: number }> = [];

    if (detM) {
      const d = Number(detM[1]);
      scored = this.knots.filter((k) => k.d === d).slice(0, 12).map((k) => ({ k, score: k.c }));
    } else {
      for (const k of this.knots) {
        const nLow = k.name.toLowerCase();
        const nNo = nLow.replace("_", "");
        const common = (COMMON_NAMES[k.name] ?? "").toLowerCase();
        const cls = classifyKnot(k);
        const torusStr = cls.torusPQ ? `t(${cls.torusPQ[0]},${cls.torusPQ[1]})` : "";
        let score = 999;
        if (nLow === norm || nNo === raw) score = 0;
        else if (nLow.startsWith(norm) || nNo.startsWith(raw)) score = 10 + k.c;
        else if (torusStr && torusStr.replace(/\s+/g, "").includes(raw.replace(/\s+/g, ""))) score = 15 + k.c;
        else if (common.includes(raw)) score = 20 + k.c;
        else if (nLow.includes(norm)) score = 40 + k.c;
        if (score < 999) scored.push({ k, score });
      }
      scored.sort((a, b) => a.score - b.score || a.k.c - b.k.c);
    }

    this.hits = scored.slice(0, 10).map((x) => x.k);
    this.activeIdx = Math.min(this.activeIdx, Math.max(0, this.hits.length - 1));
    this.renderList();
  }

  private renderList(header?: string): void {
    this.listEl.hidden = !this.open;
    this.input.setAttribute("aria-expanded", String(this.open));
    if (!this.open) return;
    if (this.hits.length === 0) {
      this.listEl.innerHTML = `<div class="qs-empty">No knots matching "${esc(this.input.value)}"</div>`;
      return;
    }
    const headHtml = header ? `<div class="qs-head">${esc(header)}</div>` : "";
    this.listEl.innerHTML =
      headHtml +
      this.hits
        .map((k, idx) => {
          const common = COMMON_NAMES[k.name] ? `<span class="qs-common">${esc(COMMON_NAMES[k.name])}</span>` : "";
          const cls = classifyKnot(k);
          return `
            <div class="qs-item${idx === this.activeIdx ? " is-active" : ""}" role="option" aria-selected="${idx === this.activeIdx}" data-qs-idx="${idx}">
              <div class="qs-main">
                <strong>${knotHTML(k.name)}</strong>
                ${common}
                <span class="qs-meta">${esc(cls.familyLabel)} · det ${k.d}</span>
              </div>
              <div class="qs-acts">
                <button type="button" class="qs-act" data-qs-table="${esc(k.name)}" title="Highlight on Periodic Table">Table</button>
                <button type="button" class="qs-act" data-qs-card="${esc(k.name)}" title="Open Knot Card">Card</button>
              </div>
            </div>`;
        })
        .join("");
  }
}
