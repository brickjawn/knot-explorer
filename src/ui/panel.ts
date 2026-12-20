// Side panel / bottom sheet. Built once; parts are updated in
// place so sliders keep working while they are dragged.

import { components, mirror as mirrorBraid } from "../engine/braid";
import {
  conjugate, deleteGenerator, destabilize, flip, insertGenerator, mirrorMove, movesAt, stabilize,
  LIMITS,
} from "../engine/moves";
import { makeBraid } from "../engine/braid";
import { CURATED } from "../engine/presets";
import { COMMON_NAMES, gen, genHTML, knotHTML, knotLabel } from "./format";
import { PRESETS, State, Store } from "./store";
import type { TableKnot } from "../engine/identify";

const REPO = "https://github.com/crocboot/knot-explorer";

const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string) => root.querySelector<T>(sel)!;

export interface PanelDeps {
  store: Store;
  loadTable: () => Promise<TableKnot[]>;
  onInfo: (key: string) => void;
}

export class Panel {
  private root: HTMLElement;
  private tableKnots: TableKnot[] | null = null;
  private browseC = 7;
  private sumMirror = false;

  constructor(host: HTMLElement, private deps: PanelDeps) {
    this.root = host;
    host.innerHTML = this.skeleton();
    this.wire();
  }

  private skeleton(): string {
    const presetItems = CURATED.map(
      (n) => `<li><button data-preset="${n}" title="${COMMON_NAMES[n] ?? ""}">${knotHTML(n)}</button></li>`,
    ).join("");
    const sumOptions = CURATED.filter((n) => n !== "0_1" && PRESETS[n].n <= 4)
      .map((n) => `<option value="${n}">${knotLabel(n)}${COMMON_NAMES[n] ? `  ${COMMON_NAMES[n]}` : ""}</option>`)
      .join("");
    const cs = Array.from({ length: 10 }, (_, i) => i + 3)
      .map((c) => `<button data-c="${c}" aria-pressed="${c === this.browseC}">${c}</button>`)
      .join("");
    return `
      <section data-min="1">
        <h2>Knots</h2>
        <ul class="presets">${presetItems}</ul>
        <details class="browse" id="browse">
          <summary>Browse every knot up to 12 crossings</summary>
          <div class="seg" role="group" aria-label="Crossing number">${cs}</div>
          <div class="browse-list" id="browse-list"><span class="hint">Loading the table…</span></div>
        </details>
      </section>
      <section data-min="1">
        <h2>Torus family T(p, q)</h2>
        <div class="row"><label for="tp">p</label><input id="tp" type="range" min="2" max="8" step="1" value="2"><output id="tpv">2</output></div>
        <div class="row"><label for="tq">q</label><input id="tq" type="range" min="-15" max="15" step="1" value="3"><output id="tqv">3</output></div>
        <p class="hint">gcd(p, q) components; q &lt; 0 is the mirror image.</p>
      </section>
      <section data-min="1">
        <h2>Braid word <button class="ro-i" data-info="moves" aria-label="About moves">i</button></h2>
        <div class="chips" id="chips" role="list"></div>
        <div class="tray" id="tray"></div>
        <div class="toolbar">
          <button id="rotL" title="Conjugate: move the last letter to the front">⟲ rotate</button>
          <button id="rotR" title="Conjugate: move the first letter to the end">rotate ⟳</button>
          <button id="stab" title="Add a strand with one crossing (Markov stabilization)">+ strand</button>
          <button id="destab" title="Remove the last strand if it has one crossing">− strand</button>
          <button id="mirror" title="Mirror image: flip every crossing">mirror</button>
          <button id="undo" title="Undo (Ctrl+Z)">undo</button>
          <button id="redo" title="Redo (Ctrl+Shift+Z)">redo</button>
        </div>
        <form class="textin" id="textin" autocomplete="off">
          <input id="word" name="word" aria-label="Braid word" placeholder="1,1,-2  or  s1 s1 S2" spellcheck="false" inputmode="text">
          <button type="submit">Load</button>
        </form>
        <div class="err" id="werr" role="alert"></div>
      </section>
      <section data-min="1">
        <h2>Display</h2>
        <div class="row"><label for="tube" title="Tube radius">⌀</label><input id="tube" type="range" min="0.03" max="0.16" step="0.005" value="0.075"><output id="tubev">0.075</output></div>
      </section>
      <section data-min="2">
        <h2>Constructions</h2>
        <div class="sum">
          <div class="line"><select id="sumk" aria-label="Second knot">${sumOptions}</select></div>
          <label class="toggle"><input type="checkbox" id="summ"> mirror the second knot</label>
          <div class="line"><button id="sumgo">Add as connected sum</button><button class="ghost" id="sumself" title="K # mirror(K): the square-knot construction">K # mirror K</button><button class="ro-i" data-info="sum" aria-label="About connected sum">i</button></div>
          <div class="err" id="sumerr" role="alert"></div>
        </div>
        <label class="toggle"><input type="checkbox" id="cab"> (2, q) cable <button class="ro-i" data-info="cable" aria-label="About cables">i</button></label>
        <div class="row"><label for="cq">q</label><input id="cq" type="range" min="-15" max="15" step="2" value="1"><output id="cqv">1</output></div>
        <div class="err" id="caberr"></div>
        <label class="toggle"><input type="checkbox" id="seif"> Seifert surface <button class="ro-i" data-info="seifert" aria-label="About Seifert surfaces">i</button></label>
      </section>
      <div class="about">
        <kbd>H</kbd> detail level · <kbd>Ctrl</kbd>+<kbd>←</kbd><kbd>→</kbd> presets · <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo · 2D: <kbd>+</kbd><kbd>−</kbd> zoom, <kbd>0</kbd> fit · <kbd>,</kbd> settings<br>
        Knot data: C. Livingston and A. H. Moore, <a href="https://knotinfo.org" target="_blank" rel="noopener">KnotInfo</a>. GPL-3.0.<br>
        <a id="report" href="${REPO}/issues/new" target="_blank" rel="noopener">Report a problem</a> · <a href="${REPO}" target="_blank" rel="noopener">Source on GitHub</a>
      </div>`;
  }

  private wire(): void {
    const { store } = this.deps;
    const r = this.root;
    r.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((b) => b.addEventListener("click", () => store.loadPreset(b.dataset.preset!)));
    r.querySelectorAll<HTMLButtonElement>("[data-info]").forEach((b) => b.addEventListener("click", (e) => {
      e.preventDefault();
      this.deps.onInfo(b.dataset.info!);
    }));
    // browse
    const browse = $<HTMLDetailsElement>(r, "#browse");
    browse.addEventListener("toggle", () => {
      if (browse.open) void this.fillBrowse();
    });
    r.querySelectorAll<HTMLButtonElement>("[data-c]").forEach((b) => b.addEventListener("click", () => {
      this.browseC = Number(b.dataset.c);
      r.querySelectorAll<HTMLButtonElement>("[data-c]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      void this.fillBrowse();
    }));
    // torus
    const tp = $<HTMLInputElement>(r, "#tp"), tq = $<HTMLInputElement>(r, "#tq");
    const torus = () => {
      let q = Number(tq.value);
      if (q === 0) q = 1;
      $(r, "#tpv").textContent = tp.value;
      $(r, "#tqv").textContent = String(q);
      store.loadTorus(Number(tp.value), q);
    };
    tp.addEventListener("input", torus);
    tq.addEventListener("input", torus);
    // braid toolbar
    const act = (f: () => ReturnType<typeof conjugate>) => () => {
      const res = f();
      if (res) store.applyMove(res);
    };
    $(r, "#rotL").addEventListener("click", act(() => conjugate(store.state.base.braid, -1)));
    $(r, "#rotR").addEventListener("click", act(() => conjugate(store.state.base.braid, 1)));
    $(r, "#stab").addEventListener("click", act(() => stabilize(store.state.base.braid, 1)));
    $(r, "#destab").addEventListener("click", act(() => destabilize(store.state.base.braid)));
    $(r, "#mirror").addEventListener("click", () => store.applyMove(mirrorMove(store.state.base.braid)));
    $(r, "#undo").addEventListener("click", () => store.undo());
    $(r, "#redo").addEventListener("click", () => store.redo());
    $<HTMLFormElement>(r, "#textin").addEventListener("submit", (e) => {
      e.preventDefault();
      const err = store.loadText($<HTMLInputElement>(r, "#word").value);
      $(r, "#werr").textContent = err ?? "";
    });
    // display
    const tube = $<HTMLInputElement>(r, "#tube");
    tube.addEventListener("input", () => {
      $(r, "#tubev").textContent = Number(tube.value).toFixed(3);
      store.setTube(Number(tube.value));
    });
    // constructions
    $(r, "#summ").addEventListener("change", (e) => (this.sumMirror = (e.target as HTMLInputElement).checked));
    $(r, "#sumgo").addEventListener("click", () => {
      const name = $<HTMLSelectElement>(r, "#sumk").value;
      const rec = PRESETS[name];
      const err = store.connectSum(makeBraid(rec.n, rec.braid), this.sumMirror, false);
      $(r, "#sumerr").textContent = err ?? "";
    });
    $(r, "#sumself").addEventListener("click", () => {
      const self = store.state.base.braid;
      const err = store.connectSum(self, true, true);
      $(r, "#sumerr").textContent = err ?? "";
    });
    const cab = $<HTMLInputElement>(r, "#cab"), cq = $<HTMLInputElement>(r, "#cq");
    cab.addEventListener("change", () => store.setCable(cab.checked, Number(cq.value)));
    cq.addEventListener("input", () => {
      $(r, "#cqv").textContent = cq.value;
      store.setCableQ(Number(cq.value));
    });
    $<HTMLInputElement>(r, "#seif").addEventListener("change", (e) => store.setSeifert((e.target as HTMLInputElement).checked));
    // chips (delegated)
    $(r, "#chips").addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
      if (!b) return;
      const idx = Number(b.dataset.i);
      const kind = b.classList.contains("ins") ? "gap" : "chip";
      const cur = store.state.selected;
      store.select(cur && cur.kind === kind && cur.index === idx ? null : { kind, index: idx });
    });
    $(r, "#tray").addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-act]");
      if (!b) return;
      this.runTray(b.dataset.act!, b.dataset.arg);
    });
  }

  private runTray(act: string, arg?: string): void {
    const { store } = this.deps;
    const b = store.state.base.braid;
    const sel = store.state.selected;
    if (!sel) return;
    if (act === "move") {
      const opt = movesAt(b, sel.index)[Number(arg)];
      if (opt) store.applyMove(opt.result);
      return;
    }
    if (act === "insert") {
      const g = Number(arg);
      if (Math.abs(g) === b.n) {
        // a new strand: stabilization when appended at the end, otherwise an edit on a wider braid
        if (b.n + 1 > LIMITS.strands) return;
        const wide = makeBraid(b.n + 1, Array.from(b.word));
        const r = sel.index === b.word.length ? stabilize(b, g > 0 ? 1 : -1) : insertGenerator(wide, sel.index, g);
        if (r) store.applyMove(r);
      } else {
        const r = insertGenerator(b, sel.index, g);
        if (r) store.applyMove(r);
      }
      return;
    }
    if (act === "flip") {
      const r = flip(b, sel.index);
      if (r) store.applyMove(r);
    }
    if (act === "delete") {
      const r = deleteGenerator(b, sel.index);
      if (r) store.applyMove(r);
    }
  }

  private async fillBrowse(): Promise<void> {
    const list = $(this.root, "#browse-list");
    if (!this.tableKnots) {
      list.innerHTML = `<span class="hint">Loading the table…</span>`;
      this.tableKnots = await this.deps.loadTable();
    }
    const knots = this.tableKnots.filter((k) => k.c === this.browseC);
    list.innerHTML = knots.map((k) => `<button data-k="${k.name}">${knotHTML(k.name)}</button>`).join("");
    list.querySelectorAll<HTMLButtonElement>("[data-k]").forEach((b) =>
      b.addEventListener("click", () => {
        const k = knots.find((x) => x.name === b.dataset.k)!;
        this.deps.store.loadTableKnot(k.name, k);
      }),
    );
    this.updateCurrent(this.deps.store.state);
  }

  update(s: State, prev: State | null): void {
    const r = this.root;
    r.querySelectorAll<HTMLElement>("section[data-min]").forEach((sec) => {
      sec.hidden = s.density < Number(sec.dataset.min);
    });
    this.updateCurrent(s);
    // torus sliders follow a torus source
    if (s.base.source.kind === "torus" && document.activeElement?.id !== "tp" && document.activeElement?.id !== "tq") {
      $<HTMLInputElement>(r, "#tp").value = String(s.base.source.p);
      $<HTMLInputElement>(r, "#tq").value = String(s.base.source.q);
      $(r, "#tpv").textContent = String(s.base.source.p);
      $(r, "#tqv").textContent = String(s.base.source.q);
    }
    if (!prev || prev.base !== s.base || prev.selected !== s.selected) this.renderChips(s);
    $<HTMLButtonElement>(r, "#undo").disabled = !this.deps.store.canUndo();
    $<HTMLButtonElement>(r, "#redo").disabled = !this.deps.store.canRedo();
    $<HTMLButtonElement>(r, "#destab").disabled = destabilize(s.base.braid) === null;
    $<HTMLButtonElement>(r, "#stab").disabled = s.base.braid.n >= LIMITS.strands;
    const isKnot = components(s.base.braid) === 1;
    const cab = $<HTMLInputElement>(r, "#cab");
    cab.checked = s.cable.on;
    cab.disabled = !isKnot || 2 * s.base.braid.n > 16;
    $(r, "#caberr").textContent = !isKnot ? "Cabling needs a knot (one component)." : "";
    $<HTMLInputElement>(r, "#cq").disabled = !s.cable.on;
    // keep the slider in step when a link or a saved knot sets q
    const cqEl = $<HTMLInputElement>(r, "#cq");
    if (document.activeElement !== cqEl && cqEl.value !== String(s.cable.q)) {
      cqEl.value = String(s.cable.q);
      $(r, "#cqv").textContent = String(s.cable.q);
    }
    $<HTMLInputElement>(r, "#seif").checked = s.seifert;
    $<HTMLButtonElement>(r, "#sumgo").disabled = !isKnot;
    $<HTMLButtonElement>(r, "#sumself").disabled = !isKnot;
    // keep the word field in sync unless it is being edited
    const word = $<HTMLInputElement>(r, "#word");
    if (document.activeElement !== word) word.value = Array.from(s.base.braid.word).join(",");
  }

  private updateCurrent(s: State): void {
    const name = s.base.source.kind === "preset" ? s.base.source.name : s.base.provenance.kind === "table" ? s.base.provenance.name : null;
    this.root.querySelectorAll<HTMLButtonElement>("[data-preset],[data-k]").forEach((b) => {
      b.setAttribute("aria-current", String((b.dataset.preset ?? b.dataset.k) === name && s.base.source.kind === "preset"));
    });
  }

  private renderChips(s: State): void {
    const b = s.base.braid;
    const sel = s.selected;
    const w = Array.from(b.word);
    const parts: string[] = [];
    for (let i = 0; i <= w.length; i++) {
      const gapSel = sel?.kind === "gap" && sel.index === i;
      parts.push(`<button class="chip ins" data-i="${i}" aria-pressed="${gapSel}" aria-label="Insert a crossing here">+</button>`);
      if (i < w.length) {
        const chipSel = sel?.kind === "chip" && sel.index === i;
        parts.push(`<button class="chip" data-i="${i}" aria-pressed="${chipSel}" aria-label="Crossing ${i + 1}, ${gen(w[i])}">${genHTML(w[i])}</button>`);
      }
    }
    $(this.root, "#chips").innerHTML = parts.join("");
    const tray = $(this.root, "#tray");
    if (!sel) {
      tray.innerHTML = `<span class="note">Tap a crossing to move or change it, or a + to insert one. ${b.n} strands.</span>`;
      return;
    }
    if (sel.kind === "chip") {
      const opts = movesAt(b, sel.index);
      tray.innerHTML =
        opts
          .map((o, k) =>
            o.kind === "isotopy"
              ? `<button class="iso" data-act="move" data-arg="${k}">${o.label}</button>`
              : `<button class="edit" data-act="move" data-arg="${k}">${o.label}</button>`,
          )
          .join("") + `<span class="note">Green moves are isotopies; orange ones change the knot.</span>`;
      return;
    }
    // insertion picker: existing generators plus a new strand
    const gens: number[] = [];
    for (let i = 1; i < b.n; i++) gens.push(i, -i);
    if (b.n < LIMITS.strands) gens.push(b.n, -b.n);
    tray.innerHTML =
      gens
        .map((g) => {
          const newStrand = Math.abs(g) === b.n;
          const atEnd = sel.index === b.word.length;
          const cls = newStrand && atEnd ? "iso" : "edit";
          const label = genHTML(g) + (newStrand ? (atEnd ? " new strand (R1)" : " new strand") : "");
          return `<button class="${cls}" data-act="insert" data-arg="${g}">${label}</button>`;
        })
        .join("") + `<span class="note">Inserting a crossing changes the knot; adding a strand at the end is a Markov stabilization.</span>`;
  }

  /** Mirror of a braid, exported for the "K # mirror K" check elsewhere. */
  static mirrorOf = mirrorBraid;
}
