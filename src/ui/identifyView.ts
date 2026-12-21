// Floating live Identify pill & inline 4-outcome popover (Prime, Composite, Link, Unresolved)
// positioned top-left on the Workbench canvas. Replaces any standalone Identify tab.

import type { IdCandidate, IdResult } from "../engine/identify";
import type { Readout } from "../engine/index";
import type { Provenance } from "../engine/chirality";
import { COMMON_NAMES, knotHTML, num } from "./format";

export interface IdentifyDeps {
  onHighlightTable: (names: string[]) => void;
  onOpenCard: (name: string, compare?: string | null) => void;
  onOpenTable: () => void;
  onOpenSettings: () => void;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function polBadge(p: IdCandidate["polarity"]): string {
  switch (p) {
    case "same":
      return "";
    case "mirror":
      return `<span class="id-pol">mirror</span>`;
    case "amphicheiral":
      return `<span class="id-pol amph">amphicheiral</span>`;
    case "either":
      return `<span class="id-pol">mirror or same</span>`;
  }
}

export class IdentifyView {
  private open = false;
  private lastReadout: Readout | null = null;
  private lastProv: Provenance = { kind: "none" };
  private lastHtml = "";

  constructor(private host: HTMLElement, private deps: IdentifyDeps) {
    host.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const pill = t.closest<HTMLButtonElement>("#id-pill");
      if (pill) {
        this.open = !this.open;
        this.rerender();
        return;
      }
      if (t.closest("[data-id-close]")) {
        this.close();
        return;
      }
      const hi = t.closest<HTMLButtonElement>("[data-id-highlight]");
      if (hi) {
        const names = hi.dataset.idHighlight!.split(",").filter(Boolean);
        this.close();
        this.deps.onHighlightTable(names);
        return;
      }
      const card = t.closest<HTMLButtonElement>("[data-id-card]");
      if (card) {
        const primary = card.dataset.idCard!;
        const cmp = card.dataset.idCompare || null;
        this.close();
        this.deps.onOpenCard(primary, cmp);
        return;
      }
      if (t.closest("[data-id-table]")) {
        this.close();
        this.deps.onOpenTable();
        return;
      }
      if (t.closest("[data-id-settings]")) {
        this.close();
        this.deps.onOpenSettings();
      }
    });

    document.addEventListener("pointerdown", (e) => {
      if (this.open && !this.host.contains(e.target as Node)) this.close();
    });
  }

  isOpen(): boolean {
    return this.open;
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.rerender();
  }

  render(r: Readout, prov: Provenance): void {
    this.lastReadout = r;
    this.lastProv = prov;
    this.rerender();
  }

  private rerender(): void {
    const r = this.lastReadout;
    if (!r) return;
    const html = this.buildHtml(r, this.lastProv);
    if (html !== this.lastHtml) {
      this.host.innerHTML = html;
      this.lastHtml = html;
    }
  }

  private pillSpec(r: Readout, prov: Provenance): { outcome: string; cls: string; text: string } {
    const id = r.id;
    if (!id) {
      return {
        outcome: r.mu > 1 ? "Link" : "Identify",
        cls: r.mu > 1 ? "link" : "pending",
        text: r.jones.status === "pending" ? "checking…" : "loading table…",
      };
    }
    if (id.outcome === "prime") {
      if (prov.kind === "table") {
        const extra = id.candidates.filter((c) => c.name !== prov.name).length;
        const label = `${prov.mirrored ? "mirror " : ""}${knotHTML(prov.name)}${extra ? ` (+${extra})` : ""}`;
        return { outcome: "Prime", cls: "prime", text: label };
      }
      const first = id.candidates[0];
      const extra = id.candidates.length > 1 ? ` (+${id.candidates.length - 1})` : "";
      const mir = first.polarity === "mirror" ? "mirror " : "";
      const tag = first.name === "0_1" ? "≈ 0<sub>1</sub> unknot?" : `≈ ${mir}${knotHTML(first.name)}${extra}`;
      return { outcome: "Prime", cls: "prime", text: tag };
    }
    if (id.outcome === "composite") {
      const comp = id.composites[0];
      const expr = comp.factors
        .map((f) => `${f.polarity === "mirror" ? "m·" : ""}${knotHTML(f.name)}`)
        .join(" # ");
      return { outcome: "Composite", cls: "composite", text: comp.label ? `${expr} · ${esc(comp.label)}` : expr };
    }
    if (id.outcome === "link") {
      const info = id.linkInfo;
      const text = info?.matchedName
        ? esc(info.matchedName.replace(" candidate", ""))
        : `${r.mu} components${info?.lkTotal !== null && info?.lkTotal !== undefined ? ` · lk ${num(info.lkTotal)}` : ""}`;
      return { outcome: "Link", cls: "link", text };
    }
    return {
      outcome: "Unresolved",
      cls: "unresolved",
      text: id.strength === "full" ? "no ≤12c match" : "budget skipped",
    };
  }

  private buildHtml(r: Readout, prov: Provenance): string {
    const spec = this.pillSpec(r, prov);
    const pill = `
      <button type="button" id="id-pill" class="id-pill ${spec.cls}" aria-expanded="${this.open}" aria-haspopup="dialog" title="Click for identification details and actions">
        <span class="id-dot" aria-hidden="true"></span>
        <span class="id-tag">${esc(spec.outcome)}</span>
        <span class="id-label">${spec.text}</span>
        <span class="id-caret" aria-hidden="true">${this.open ? "▴" : "▾"}</span>
      </button>`;
    if (!this.open) return pill;
    return pill + this.popoverHtml(r, prov);
  }

  private popoverHtml(r: Readout, prov: Provenance): string {
    const id = r.id;
    if (!id) {
      return `
        <div id="id-popover" class="id-popover" role="dialog" aria-label="Knot identification">
          <div class="idp-head"><span class="idp-badge pending">Checking</span><button type="button" class="idp-x" data-id-close aria-label="Close">✕</button></div>
          <p class="idp-summary">Computing invariants and loading the 2,978-knot table…</p>
        </div>`;
    }

    const strengthLabel =
      id.strength === "full"
        ? "Full check (V, ∇, σ)"
        : id.strength === "weak"
          ? "Weak check (∇, σ, det — Jones skipped)"
          : id.strength === "weakest"
            ? "Weakest check (∇, det — V & σ skipped)"
            : r.mu > 1
              ? `${r.mu} components`
              : "";

    let body = "";
    if (id.outcome === "prime") {
      body = this.primeBody(id, prov);
    } else if (id.outcome === "composite") {
      body = this.compositeBody(id);
    } else if (id.outcome === "link") {
      body = this.linkBody(r, id);
    } else {
      body = this.unresolvedBody(r, id);
    }

    const titleLabel =
      id.outcome === "prime"
        ? "Prime"
        : id.outcome === "composite"
          ? "Composite"
          : id.outcome === "link"
            ? "Link"
            : "Unresolved";

    return `
      <div id="id-popover" class="id-popover" role="dialog" aria-label="Identification details">
        <div class="idp-head">
          <span class="idp-badge ${id.outcome}">${titleLabel}</span>
          ${strengthLabel ? `<span class="idp-strength">${esc(strengthLabel)}</span>` : ""}
          <button type="button" class="idp-x" data-id-close aria-label="Close">✕</button>
        </div>
        ${body}
      </div>`;
  }

  private primeBody(id: IdResult, prov: Provenance): string {
    const provLine =
      prov.kind === "table"
        ? `<p class="idp-note">Loaded from table as <strong>${prov.mirrored ? "mirror of " : ""}${knotHTML(prov.name)}</strong> (provenance preserved across isotopies).</p>`
        : `<p class="idp-note">Invariants match the prime knot(s) below. Table lookup covers up to 12 crossings and is evidence, not proof.</p>`;

    const rows = id.candidates.slice(0, 6).map((c) => {
      const common = COMMON_NAMES[c.name] ? `<span class="idp-common">${esc(COMMON_NAMES[c.name])}</span>` : "";
      return `
        <li class="idp-row">
          <div class="idp-name"><strong>${knotHTML(c.name)}</strong> ${polBadge(c.polarity)} ${common}</div>
          <div class="idp-acts">
            <button type="button" class="idp-btn" data-id-highlight="${esc(c.name)}">Highlight on Table</button>
            <button type="button" class="idp-btn primary" data-id-card="${esc(c.name)}">Knot Card</button>
          </div>
        </li>`;
    }).join("");

    const extraActions =
      id.candidates.length >= 2
        ? `<div class="idp-foot">
             <button type="button" class="idp-btn" data-id-highlight="${esc(id.candidates.map((c) => c.name).join(","))}">Highlight all on Table</button>
             <button type="button" class="idp-btn" data-id-card="${esc(id.candidates[0].name)}" data-id-compare="${esc(id.candidates[1].name)}">Compare ${knotHTML(id.candidates[0].name)} vs ${knotHTML(id.candidates[1].name)}</button>
           </div>`
        : "";

    return `${provLine}<ul class="idp-list">${rows}</ul>${extraActions}`;
  }

  private compositeBody(id: IdResult): string {
    const first = id.composites[0];
    const expr = first.factors
      .map((f) => `${f.polarity === "mirror" ? "mirror " : ""}${knotHTML(f.name)}`)
      .join(" # ");
    const uniqueNames = [...new Set(first.factors.map((f) => f.name))];

    const rows = uniqueNames.map((name) => {
      const common = COMMON_NAMES[name] ? `<span class="idp-common">${esc(COMMON_NAMES[name])}</span>` : "";
      return `
        <li class="idp-row">
          <div class="idp-name"><strong>${knotHTML(name)}</strong> ${common}</div>
          <div class="idp-acts">
            <button type="button" class="idp-btn" data-id-highlight="${esc(name)}">Highlight on Table</button>
            <button type="button" class="idp-btn primary" data-id-card="${esc(name)}">Knot Card</button>
          </div>
        </li>`;
    }).join("");

    const foot =
      uniqueNames.length >= 2
        ? `<div class="idp-foot">
             <button type="button" class="idp-btn" data-id-highlight="${esc(uniqueNames.join(","))}">Highlight factors</button>
             <button type="button" class="idp-btn" data-id-card="${esc(uniqueNames[0])}" data-id-compare="${esc(uniqueNames[1])}">Compare factors</button>
           </div>`
        : "";

    return `
      <p class="idp-summary">Invariants match <strong>${expr}</strong>${first.label ? ` (${esc(first.label)})` : ""}.</p>
      <p class="idp-note">Under connected sum K₁ # K₂, Δ and V multiply while σ adds. Inspect the prime summands:</p>
      <ul class="idp-list">${rows}</ul>
      ${foot}`;
  }

  private linkBody(r: Readout, id: IdResult): string {
    const info = id.linkInfo;
    const lkText =
      r.linking && r.linking.pairs.length
        ? `Total linking number: <code>${Number.isInteger(r.linking.total) ? num(r.linking.total) : `${num(r.linking.total * 2)}/2`}</code>.`
        : "";
    return `
      <p class="idp-summary">${esc(id.summary)}</p>
      <p class="idp-note">This closed braid has <strong>${r.mu} components</strong>${info?.split ? " and is a split braid (disconnected strands)" : ""}. ${lkText} The Periodic Table catalogs prime knots (1 component).</p>
      <div class="idp-foot">
        <button type="button" class="idp-btn" data-id-table>Open Periodic Table</button>
      </div>`;
  }

  private unresolvedBody(r: Readout, id: IdResult): string {
    const skipped = r.jones.status === "skipped" || r.signature.status === "skipped";
    return `
      <p class="idp-summary">${esc(id.summary)}</p>
      <p class="idp-note">${
        skipped
          ? "Jones or signature hit the current computation budget. You can raise the limits in Settings, or simplify the braid using green isotopy moves."
          : "This knot likely has more than 12 crossings (such as a cable or high-order torus knot) or a composite decomposition outside the prime table."
      }</p>
      <div class="idp-foot">
        <button type="button" class="idp-btn" data-id-table>Browse Periodic Table</button>
        ${skipped ? `<button type="button" class="idp-btn primary" data-id-settings>Math Limits</button>` : ""}
      </div>`;
  }
}
