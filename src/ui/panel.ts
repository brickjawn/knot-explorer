// Collapsible right-hand inspector rail (bottom sheet on mobile).
// Compact single-row green equivalence chips (Twist R1, Poke R2, Slide R3, Rotate)
// and single-row orange edit chips (Flip, Delete, Insert, Mirror), with compact
// hover/focus inline hints for disabled chips and collapsible sections for Torus,
// Constructions, Display, and Saved Knots.

import { Braid, components, mirror as mirrorBraid } from "../engine/braid";
import {
  braidRelation, cancelPair, commute, conjugate, deleteGenerator, destabilize,
  flip, insertGenerator, insertPair, mirrorMove, stabilize, LIMITS, MoveResult,
} from "../engine/moves";
import { makeBraid } from "../engine/braid";
import { CURATED } from "../engine/presets";
import { COMMON_NAMES, gen, genHTML, knotHTML, knotLabel } from "./format";
import { PRESETS, State, Store } from "./store";

const REPO = "https://github.com/crocboot/knot-explorer";

const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string) => root.querySelector<T>(sel)!;

export interface PanelDeps {
  store: Store;
  onInfo: (key: string) => void;
  onOpenTable: () => void;
}

type SubMode = "r1" | "r2" | "r3" | "insert" | null;

interface SubChoice {
  label: string;
  cls: "iso" | "edit";
  run: () => MoveResult | null;
}

export class Panel {
  private root: HTMLElement;
  private sumMirror = false;
  private subMode: SubMode = null;
  private subChoices: SubChoice[] = [];
  private defaultHint = "Select a crossing chip or + gap; hover any move for details.";

  constructor(host: HTMLElement, private deps: PanelDeps) {
    this.root = host;
    host.innerHTML = this.skeleton();
    this.wire();
  }

  private skeleton(): string {
    const presetItems = CURATED.map(
      (n) => `<li><button type="button" data-preset="${n}" title="${COMMON_NAMES[n] ?? ""}">${knotHTML(n)}</button></li>`,
    ).join("");
    const sumOptions = CURATED.filter((n) => n !== "0_1" && PRESETS[n].n <= 4)
      .map((n) => `<option value="${n}">${knotLabel(n)}${COMMON_NAMES[n] ? `  ${COMMON_NAMES[n]}` : ""}</option>`)
      .join("");

    return `
      <div class="rail-bar">
        <div class="rail-hist">
          <button type="button" id="undo" class="rail-mini" title="Undo (Ctrl+Z)">↶ Undo</button>
          <button type="button" id="redo" class="rail-mini" title="Redo (Ctrl+Shift+Z)">↷ Redo</button>
        </div>
        <span class="rail-meta" id="rail-meta">2 strands · 3 crossings</span>
      </div>

      <section class="rail-sec braid-sec">
        <div class="sec-head">
          <h2>Braid word</h2>
          <button type="button" class="ro-i" data-info="moves" aria-label="About moves">i</button>
        </div>
        <div class="chips" id="chips" role="list"></div>

        <div class="move-group">
          <div class="move-label iso-lbl">Equivalence moves <small>(isotopies)</small></div>
          <div class="move-row" id="iso-row" role="group" aria-label="Equivalence moves">
            <button type="button" class="mchip iso" id="mv-r1" data-mv="r1">Twist R1</button>
            <button type="button" class="mchip iso" id="mv-r2" data-mv="r2">Poke R2</button>
            <button type="button" class="mchip iso" id="mv-r3" data-mv="r3">Slide R3</button>
            <button type="button" class="mchip iso" id="mv-rot" data-mv="rot">Rotate</button>
          </div>
        </div>

        <div class="move-group">
          <div class="move-label edit-lbl">Edits <small>(change knot)</small></div>
          <div class="move-row" id="edit-row" role="group" aria-label="Braid edits">
            <button type="button" class="mchip edit" id="mv-flip" data-mv="flip">Flip</button>
            <button type="button" class="mchip edit" id="mv-del" data-mv="del">Delete</button>
            <button type="button" class="mchip edit" id="mv-ins" data-mv="ins">Insert</button>
            <button type="button" class="mchip edit" id="mv-mir" data-mv="mir">Mirror</button>
          </div>
        </div>

        <div class="move-hint" id="move-hint" aria-live="polite"></div>
        <div class="sub-moves" id="sub-moves" hidden></div>

        <form class="textin" id="textin" autocomplete="off">
          <input id="word" name="word" aria-label="Braid word" placeholder="1,1,-2  or  s1 s1 S2" spellcheck="false" inputmode="text">
          <button type="submit">Load</button>
        </form>
        <div class="err" id="werr" role="alert"></div>
      </section>

      <details class="rail-acc" open>
        <summary>Torus T(p, q) &amp; Presets</summary>
        <div class="acc-body">
          <div class="row"><label for="tp">p</label><input id="tp" type="range" min="2" max="8" step="1" value="2"><output id="tpv">2</output></div>
          <div class="row"><label for="tq">q</label><input id="tq" type="range" min="-15" max="15" step="1" value="3"><output id="tqv">3</output></div>
          <p class="hint">gcd(p, q) components; q &lt; 0 is the mirror image.</p>
          <ul class="presets">${presetItems}</ul>
          <button type="button" class="btn ghost full-w" id="open-pt-btn">Open Periodic Table (0–12c) →</button>
        </div>
      </details>

      <details class="rail-acc" open>
        <summary>Constructions</summary>
        <div class="acc-body">
          <div class="sum">
            <div class="line"><select id="sumk" aria-label="Second knot">${sumOptions}</select></div>
            <label class="toggle"><input type="checkbox" id="summ"> mirror the second knot</label>
            <div class="line">
              <button type="button" id="sumgo">Add as connected sum</button>
              <button type="button" class="ghost" id="sumself" title="K # mirror(K): the square-knot construction">K # mirror K</button>
              <button type="button" class="ro-i" data-info="sum" aria-label="About connected sum">i</button>
            </div>
            <div class="err" id="sumerr" role="alert"></div>
          </div>
          <label class="toggle"><input type="checkbox" id="cab"> (2, q) cable <button type="button" class="ro-i" data-info="cable" aria-label="About cables">i</button></label>
          <div class="row"><label for="cq">q</label><input id="cq" type="range" min="-15" max="15" step="2" value="1"><output id="cqv">1</output></div>
          <div class="err" id="caberr"></div>
        </div>
      </details>

      <details class="rail-acc">
        <summary>Display</summary>
        <div class="acc-body">
          <div class="row"><label for="tube" title="Tube radius">⌀</label><input id="tube" type="range" min="0.03" max="0.16" step="0.005" value="0.075"><output id="tubev">0.075</output></div>
          <p class="hint">Toggle <strong>Seifert surface</strong> and <strong>p-color arcs</strong> directly on the 3D canvas.</p>
        </div>
      </details>

      <details class="rail-acc" id="lib-acc">
        <summary>Saved Knots</summary>
        <div class="acc-body" id="lib-slot"></div>
      </details>

      <div class="about">
        <kbd>/</kbd> search · <kbd>]</kbd> inspector · <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo · <kbd>,</kbd> settings<br>
        Knot data: C. Livingston &amp; A. H. Moore, <a href="https://knotinfo.org" target="_blank" rel="noopener">KnotInfo</a>. GPL-3.0.<br>
        <a id="report" href="${REPO}/issues/new" target="_blank" rel="noopener">Report a problem</a> · <a href="${REPO}" target="_blank" rel="noopener">GitHub</a>
      </div>`;
  }

  mountLibrary(el: HTMLElement): void {
    const slot = $(this.root, "#lib-slot");
    // Drop redundant <h2>Your knots</h2> since the accordion summary already titles it
    el.querySelector("h2")?.remove();
    slot.appendChild(el);
  }

  private wire(): void {
    const { store } = this.deps;
    const r = this.root;

    r.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((b) =>
      b.addEventListener("click", () => store.loadPreset(b.dataset.preset!)),
    );
    r.querySelectorAll<HTMLButtonElement>("[data-info]").forEach((b) =>
      b.addEventListener("click", (e) => {
        e.preventDefault();
        this.deps.onInfo(b.dataset.info!);
      }),
    );
    $(r, "#open-pt-btn").addEventListener("click", () => this.deps.onOpenTable());

    // torus sliders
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

    // undo / redo
    $(r, "#undo").addEventListener("click", () => store.undo());
    $(r, "#redo").addEventListener("click", () => store.redo());

    // braid text input
    $<HTMLFormElement>(r, "#textin").addEventListener("submit", (e) => {
      e.preventDefault();
      const err = store.loadText($<HTMLInputElement>(r, "#word").value);
      $(r, "#werr").textContent = err ?? "";
    });

    // display tube slider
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
      const err = store.connectSum(store.state.base.braid, true, true);
      $(r, "#sumerr").textContent = err ?? "";
    });
    const cab = $<HTMLInputElement>(r, "#cab"), cq = $<HTMLInputElement>(r, "#cq");
    cab.addEventListener("change", () => store.setCable(cab.checked, Number(cq.value)));
    cq.addEventListener("input", () => {
      $(r, "#cqv").textContent = cq.value;
      store.setCableQ(Number(cq.value));
    });

    // braid word chips
    $(r, "#chips").addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
      if (!b) return;
      const idx = Number(b.dataset.i);
      const kind = b.classList.contains("ins") ? "gap" : "chip";
      const cur = store.state.selected;
      this.subMode = null;
      store.select(cur && cur.kind === kind && cur.index === idx ? null : { kind, index: idx });
    });

    // move chips hover/focus inline hint + click dispatch
    const hintEl = $(r, "#move-hint");
    r.querySelectorAll<HTMLButtonElement>(".mchip").forEach((btn) => {
      const showHint = () => {
        hintEl.textContent = btn.dataset.hint || this.defaultHint;
        hintEl.dataset.disabledHint = btn.getAttribute("aria-disabled") === "true" ? "1" : "0";
      };
      const resetHint = () => {
        hintEl.textContent = this.defaultHint;
        hintEl.dataset.disabledHint = "0";
      };
      btn.addEventListener("pointerenter", showHint);
      btn.addEventListener("focus", showHint);
      btn.addEventListener("pointerleave", resetHint);
      btn.addEventListener("blur", resetHint);
      btn.addEventListener("click", (e) => {
        if (btn.getAttribute("aria-disabled") === "true") {
          showHint();
          return;
        }
        this.onMoveChip(btn.dataset.mv!, (e as MouseEvent).shiftKey);
      });
    });

    // inline sub-move picker
    $(r, "#sub-moves").addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-sub]");
      if (!b) return;
      const choice = this.subChoices[Number(b.dataset.sub)];
      if (!choice) return;
      const res = choice.run();
      this.subMode = null;
      this.renderSubMoves();
      if (res) store.applyMove(res);
    });
  }

  private getR1Choices(b: Braid): SubChoice[] {
    const out: SubChoice[] = [];
    const d = destabilize(b);
    if (d) out.push({ label: `−σ${b.n - 1} untwist (drop strand)`, cls: "iso", run: () => destabilize(b) });
    if (stabilize(b, 1)) {
      out.push({ label: `+${genHTML(b.n)} (+strand)`, cls: "iso", run: () => stabilize(b, 1) });
      out.push({ label: `+${genHTML(-b.n)} (+strand)`, cls: "iso", run: () => stabilize(b, -1) });
    }
    return out;
  }

  private getR2Choices(b: Braid, sel: State["selected"]): { cancel: MoveResult | null; insertPos: number | null } {
    let cancel: MoveResult | null = null;
    if (sel?.kind === "chip") {
      cancel = cancelPair(b, sel.index) ?? cancelPair(b, sel.index - 1);
    }
    const canInsert = b.word.length + 2 <= LIMITS.crossings && b.n >= 2;
    const insertPos = canInsert
      ? sel?.kind === "gap"
        ? sel.index
        : sel?.kind === "chip"
          ? sel.index + 1
          : b.word.length
      : null;
    return { cancel, insertPos };
  }

  private getR3Choices(b: Braid, sel: State["selected"]): SubChoice[] {
    if (sel?.kind !== "chip") return [];
    const p = sel.index;
    const raw: Array<{ label: string; res: MoveResult | null }> = [
      { label: "Braid relation (R3)", res: braidRelation(b, p) },
      { label: "Braid relation (R3)", res: braidRelation(b, p - 1) },
      { label: "Braid relation (R3)", res: braidRelation(b, p - 2) },
      { label: "Slide right (commute)", res: commute(b, p) },
      { label: "Slide left (commute)", res: commute(b, p - 1) },
    ];
    const seen = new Set<string>();
    const out: SubChoice[] = [];
    for (const item of raw) {
      if (!item.res) continue;
      const k = `${item.res.braid.n}:${Array.from(item.res.braid.word).join(",")}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const res = item.res;
      out.push({ label: item.label, cls: "iso", run: () => res });
    }
    return out;
  }

  private onMoveChip(mv: string, shiftKey: boolean): void {
    const { store } = this.deps;
    const b = store.state.base.braid;
    const sel = store.state.selected;

    if (mv === "rot") {
      this.subMode = null;
      const res = conjugate(b, shiftKey ? -1 : 1);
      if (res) store.applyMove(res);
      return;
    }
    if (mv === "mir") {
      this.subMode = null;
      store.applyMove(mirrorMove(b));
      return;
    }
    if (mv === "flip") {
      this.subMode = null;
      if (sel?.kind === "chip") {
        const res = flip(b, sel.index);
        if (res) store.applyMove(res);
      }
      return;
    }
    if (mv === "del") {
      this.subMode = null;
      if (sel?.kind === "chip") {
        const res = deleteGenerator(b, sel.index);
        if (res) store.applyMove(res);
      }
      return;
    }
    if (mv === "r1") {
      const choices = this.getR1Choices(b);
      if (choices.length === 1) {
        const res = choices[0].run();
        if (res) store.applyMove(res);
        return;
      }
      this.toggleSub("r1", choices);
      return;
    }
    if (mv === "r2") {
      const { cancel, insertPos } = this.getR2Choices(b, sel);
      if (cancel) {
        this.subMode = null;
        this.renderSubMoves();
        store.applyMove(cancel);
        return;
      }
      if (insertPos !== null) {
        const choices: SubChoice[] = [];
        for (let i = 1; i < b.n; i++) {
          const genIdx = i;
          choices.push({
            label: `+${genHTML(genIdx)}${genHTML(-genIdx)}`,
            cls: "iso",
            run: () => insertPair(b, insertPos, genIdx, 1),
          });
        }
        if (choices.length === 1) {
          const res = choices[0].run();
          if (res) store.applyMove(res);
          return;
        }
        this.toggleSub("r2", choices);
      }
      return;
    }
    if (mv === "r3") {
      const choices = this.getR3Choices(b, sel);
      if (choices.length === 1) {
        this.subMode = null;
        this.renderSubMoves();
        const res = choices[0].run();
        if (res) store.applyMove(res);
        return;
      }
      this.toggleSub("r3", choices);
      return;
    }
    if (mv === "ins") {
      const pos = sel?.kind === "gap" ? sel.index : sel?.kind === "chip" ? sel.index + 1 : b.word.length;
      const choices: SubChoice[] = [];
      for (let i = 1; i < b.n; i++) {
        const gPos = i, gNeg = -i;
        choices.push({ label: genHTML(gPos), cls: "edit", run: () => insertGenerator(b, pos, gPos) });
        choices.push({ label: genHTML(gNeg), cls: "edit", run: () => insertGenerator(b, pos, gNeg) });
      }
      if (b.n < LIMITS.strands) {
        const atEnd = pos === b.word.length;
        const gNew = b.n;
        choices.push({
          label: `${genHTML(gNew)} ${atEnd ? "(new strand, R1)" : "(new strand)"}`,
          cls: atEnd ? "iso" : "edit",
          run: () =>
            atEnd
              ? stabilize(b, 1)
              : insertGenerator(makeBraid(b.n + 1, Array.from(b.word)), pos, gNew),
        });
      }
      this.toggleSub("insert", choices);
    }
  }

  private toggleSub(mode: SubMode, choices: SubChoice[]): void {
    if (this.subMode === mode) {
      this.subMode = null;
      this.subChoices = [];
    } else {
      this.subMode = mode;
      this.subChoices = choices;
    }
    this.renderSubMoves();
  }

  private renderSubMoves(): void {
    const el = $(this.root, "#sub-moves");
    if (!this.subMode || this.subChoices.length === 0) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    el.hidden = false;
    el.innerHTML = this.subChoices
      .map((c, idx) => `<button type="button" class="sub-chip ${c.cls}" data-sub="${idx}">${c.label}</button>`)
      .join("");
  }

  update(s: State, prev: State | null): void {
    const r = this.root;
    const b = s.base.braid;
    $(r, "#rail-meta").textContent = `${b.n} strand${b.n === 1 ? "" : "s"} · ${b.word.length} crossing${b.word.length === 1 ? "" : "s"}`;

    this.updateCurrent(s);

    // torus sliders follow torus source
    if (s.base.source.kind === "torus" && document.activeElement?.id !== "tp" && document.activeElement?.id !== "tq") {
      $<HTMLInputElement>(r, "#tp").value = String(s.base.source.p);
      $<HTMLInputElement>(r, "#tq").value = String(s.base.source.q);
      $(r, "#tpv").textContent = String(s.base.source.p);
      $(r, "#tqv").textContent = String(s.base.source.q);
    }

    if (!prev || prev.base !== s.base || prev.selected !== s.selected) {
      this.subMode = null;
      this.renderChips(s);
      this.syncMoveChips(s);
      this.renderSubMoves();
    }

    $<HTMLButtonElement>(r, "#undo").disabled = !this.deps.store.canUndo();
    $<HTMLButtonElement>(r, "#redo").disabled = !this.deps.store.canRedo();

    const isKnot = components(b) === 1;
    const cab = $<HTMLInputElement>(r, "#cab");
    cab.checked = s.cable.on;
    cab.disabled = !isKnot || 2 * b.n > 16;
    $(r, "#caberr").textContent = !isKnot ? "Cabling needs a knot (one component)." : "";
    $<HTMLInputElement>(r, "#cq").disabled = !s.cable.on;
    const cqEl = $<HTMLInputElement>(r, "#cq");
    if (document.activeElement !== cqEl && cqEl.value !== String(s.cable.q)) {
      cqEl.value = String(s.cable.q);
      $(r, "#cqv").textContent = String(s.cable.q);
    }
    $<HTMLButtonElement>(r, "#sumgo").disabled = !isKnot;
    $<HTMLButtonElement>(r, "#sumself").disabled = !isKnot;

    const word = $<HTMLInputElement>(r, "#word");
    if (document.activeElement !== word) word.value = Array.from(b.word).join(",");
  }

  private syncMoveChips(s: State): void {
    const r = this.root;
    const b = s.base.braid;
    const sel = s.selected;

    const setChip = (id: string, enabled: boolean, hint: string, active = false) => {
      const el = $(r, id);
      el.setAttribute("aria-disabled", String(!enabled));
      el.dataset.hint = hint;
      el.title = hint;
      el.classList.toggle("active", active);
    };

    // Twist R1
    const r1 = this.getR1Choices(b);
    const hasDestab = destabilize(b) !== null;
    setChip(
      "#mv-r1",
      r1.length > 0,
      r1.length > 0
        ? hasDestab
          ? "Markov R1: untwist lone top-strand crossing or add a stabilized strand."
          : "Markov R1: add a stabilized strand with one twist (isotopy)."
        : `Unavailable: at ${LIMITS.strands}-strand limit and top strand cannot destabilize.`,
    );

    // Poke R2
    const { cancel, insertPos } = this.getR2Choices(b, sel);
    setChip(
      "#mv-r2",
      cancel !== null || insertPos !== null,
      cancel !== null
        ? "Reidemeister II: cancel this adjacent inverse pair σᵢσᵢ⁻¹."
        : insertPos !== null
          ? "Reidemeister II: poke an inverse pair σᵢσᵢ⁻¹ into the braid."
          : `Unavailable: crossing limit (${LIMITS.crossings}) reached and no inverse pair selected.`,
    );

    // Slide R3
    const r3 = this.getR3Choices(b, sel);
    setChip(
      "#mv-r3",
      r3.length > 0,
      r3.length > 0
        ? `Reidemeister III / commute: ${r3.map((c) => c.label).join(" or ")}.`
        : sel?.kind === "chip"
          ? "No R3 triple (σᵢσⱼσᵢ) or commuting neighbor at this crossing."
          : "Select a crossing chip in a σᵢσⱼσᵢ triple or commuting pair.",
    );

    // Rotate
    const canRot = b.word.length >= 2;
    setChip(
      "#mv-rot",
      canRot,
      canRot
        ? "Conjugate: move first crossing to the end (Shift+click reverses)."
        : "Needs at least 2 crossings to rotate.",
    );

    // Orange Edits
    const chipSel = sel?.kind === "chip";
    setChip(
      "#mv-flip",
      chipSel,
      chipSel ? `Flip crossing ${sel.index + 1} (${gen(b.word[sel.index])}) over ↔ under.` : "Select a crossing chip to flip over ↔ under.",
    );
    setChip(
      "#mv-del",
      chipSel,
      chipSel ? `Delete crossing ${sel.index + 1} (${gen(b.word[sel.index])}).` : "Select a crossing chip to delete.",
    );
    const canIns = b.word.length < LIMITS.crossings;
    setChip(
      "#mv-ins",
      canIns,
      canIns
        ? sel?.kind === "gap"
          ? `Insert a crossing at gap ${sel.index}.`
          : "Insert a crossing into the braid word."
        : `Crossing limit (${LIMITS.crossings}) reached.`,
    );
    setChip("#mv-mir", true, "Mirror image: invert every crossing σᵢ → σᵢ⁻¹.");

    this.defaultHint = chipSel
      ? `Crossing ${sel.index + 1} (${gen(b.word[sel.index])}) selected.`
      : sel?.kind === "gap"
        ? `Gap ${sel.index} selected — click Insert or Poke R2.`
        : "Tap a crossing chip or + gap; hover any move for details.";
    const hintEl = $(r, "#move-hint");
    hintEl.textContent = this.defaultHint;
    hintEl.dataset.disabledHint = "0";
  }

  private updateCurrent(s: State): void {
    const name =
      s.base.source.kind === "preset"
        ? s.base.source.name
        : s.base.provenance.kind === "table"
          ? s.base.provenance.name
          : null;
    this.root.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((b) => {
      b.setAttribute("aria-current", String(b.dataset.preset === name && s.base.source.kind === "preset"));
    });
  }

  private renderChips(s: State): void {
    const b = s.base.braid;
    const sel = s.selected;
    const w = Array.from(b.word);
    const parts: string[] = [];
    for (let i = 0; i <= w.length; i++) {
      const gapSel = sel?.kind === "gap" && sel.index === i;
      parts.push(`<button type="button" class="chip ins" data-i="${i}" aria-pressed="${gapSel}" aria-label="Insert a crossing at position ${i}">+</button>`);
      if (i < w.length) {
        const chipSel = sel?.kind === "chip" && sel.index === i;
        parts.push(`<button type="button" class="chip" data-i="${i}" aria-pressed="${chipSel}" aria-label="Crossing ${i + 1}, ${gen(w[i])}">${genHTML(w[i])}</button>`);
      }
    }
    $(this.root, "#chips").innerHTML = parts.join("");
  }

  static mirrorOf = mirrorBraid;
}
