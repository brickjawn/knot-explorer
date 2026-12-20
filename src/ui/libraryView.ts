// "Your knots": save the current knot, reopen or delete saved ones, export and
// import. Loading a saved knot goes through the same path as typing
// a braid word, so every invariant and the badge are recomputed.

import {
  loadLibrary, makeExport, mergeLibrary, newId, parseImport, requestPersistence, SavedKnot, saveLibrary, validateKnot,
} from "./library";
import { Settings, SettingsStore, storage } from "./settings";
export interface LibraryDeps {
  current: () => { link: string; title: string };
  open: (k: SavedKnot) => void;
  settings: SettingsStore;
  openSettings: () => void;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export class LibraryView {
  readonly el: HTMLElement;
  private lib: SavedKnot[] = loadLibrary();
  private readonly canStore = storage() !== null;
  private pendingSettings: Settings | null = null;
  private msgFor = ""; // the knot a message refers to; it clears when the knot changes

  constructor(private deps: LibraryDeps) {
    const el = document.createElement("section");
    el.dataset.min = "1";
    el.id = "lib";
    el.innerHTML = `
      <h2>Your knots</h2>
      <form class="lib-save" id="lib-form" autocomplete="off">
        <input id="lib-name" maxlength="60" aria-label="Name for the saved knot" placeholder="Name this knot">
        <button type="submit">Save</button>
      </form>
      <input id="lib-note" maxlength="500" aria-label="Note (optional)" placeholder="Note (optional)" class="lib-note">
      <ul class="lib-list" id="lib-list"></ul>
      <p class="hint" id="lib-hint"></p>
      <div class="err" id="lib-msg" role="status"></div>
      <div class="lib-row">
        <button type="button" class="btn ghost" id="lib-export">Export</button>
        <button type="button" class="btn ghost" id="lib-import">Import</button>
        <button type="button" class="btn ghost" id="lib-settings">Settings</button>
        <input type="file" id="lib-file" accept="application/json,.json" hidden>
      </div>`;
    this.el = el;
    this.wire();
    this.render();
  }

  private q<T extends HTMLElement>(sel: string): T {
    return this.el.querySelector<T>(sel)!;
  }

  private msg(text: string, action?: { label: string; run: () => void }): void {
    this.msgFor = this.deps.current().link;
    const m = this.q<HTMLElement>("#lib-msg");
    m.textContent = text;
    if (action) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn ghost";
      b.style.marginLeft = "6px";
      b.textContent = action.label;
      b.addEventListener("click", () => {
        action.run();
        b.remove();
      });
      m.appendChild(b);
    }
  }

  private wire(): void {
    this.q("#lib-form").addEventListener("submit", (e) => {
      e.preventDefault();
      this.save();
    });
    this.q("#lib-list").addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const li = t.closest<HTMLElement>("li[data-id]");
      if (!li) return;
      const k = this.lib.find((x) => x.id === li.dataset.id);
      if (!k) return;
      if (t.closest(".del")) this.remove(k);
      else if (t.closest(".open")) this.deps.open(k);
    });
    this.q("#lib-export").addEventListener("click", () => this.exportFile());
    this.q("#lib-import").addEventListener("click", () => this.q<HTMLInputElement>("#lib-file").click());
    this.q<HTMLInputElement>("#lib-file").addEventListener("change", (e) => {
      const inp = e.target as HTMLInputElement;
      const f = inp.files?.[0];
      inp.value = "";
      if (f) this.importFile(f);
    });
    this.q("#lib-settings").addEventListener("click", () => this.deps.openSettings());
  }

  /** On every knot change: drop a message about the previous knot, and prefill the name. */
  knotChanged(link: string, title: string): void {
    if (this.msgFor && link !== this.msgFor) {
      this.q<HTMLElement>("#lib-msg").textContent = "";
      this.msgFor = "";
    }
    this.suggestName(title);
  }

  /** Prefill the name field with the current knot's title, unless the user typed one. */
  suggestName(title: string): void {
    const inp = this.q<HTMLInputElement>("#lib-name");
    if (document.activeElement !== inp && (!inp.value || inp.dataset.auto === "1")) {
      inp.value = title;
      inp.dataset.auto = "1";
    }
  }

  private persist(): boolean {
    if (saveLibrary(this.lib)) return true;
    this.msg("Couldn't save: this browser's storage is full or blocked.");
    return false;
  }

  private save(): void {
    if (!this.canStore) return;
    const { link, title } = this.deps.current();
    const nameEl = this.q<HTMLInputElement>("#lib-name");
    const noteEl = this.q<HTMLInputElement>("#lib-note");
    // through the same validation as an imported record: what is saved always reopens
    const rec = validateKnot({
      id: newId(),
      link,
      name: (nameEl.value.trim() || title || "untitled").slice(0, 60),
      note: noteEl.value.trim().slice(0, 500),
      t: new Date().toISOString(),
    });
    if (!rec) {
      this.msg("This knot can't be saved. Share its link instead.");
      return;
    }
    const first = this.lib.length === 0;
    const { library, report } = mergeLibrary(this.lib, [rec]);
    if (report.duplicates) {
      this.msg("That knot is already saved under this name.");
      return;
    }
    if (report.dropped) {
      this.msg("The library is full (500 knots). Delete some first.");
      return;
    }
    const before = this.lib;
    this.lib = library;
    if (!this.persist()) {
      this.lib = before;
      return;
    }
    noteEl.value = "";
    nameEl.dataset.auto = "1";
    this.render();
    this.msg(`Saved "${rec.name}".`);
    if (first) requestPersistence(); // ask once, on the first save
  }

  private remove(k: SavedKnot): void {
    const before = this.lib;
    this.lib = this.lib.filter((x) => x.id !== k.id);
    if (!this.persist()) {
      this.lib = before;
      return;
    }
    this.render();
    this.msg(`Deleted "${k.name}".`, {
      label: "Undo",
      run: () => {
        this.lib = mergeLibrary(this.lib, [k]).library;
        if (this.persist()) this.render();
        this.msg(`Restored "${k.name}".`);
      },
    });
  }

  private exportFile(): void {
    if (!__PWA__) {
      // the claude.ai demo viewer can't hand out files
      this.msg("Export needs the full site: crocboot.github.io/knot-explorer");
      return;
    }
    const data = makeExport(this.deps.settings.value, this.lib);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `knot-explorer-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    this.msg(`Exported ${this.lib.length} knot${this.lib.length === 1 ? "" : "s"} and your settings.`);
  }

  private async importFile(f: File): Promise<void> {
    if (f.size > 1_000_000) {
      this.msg("That file is larger than 1 MB, which is too big to be a Knot Explorer export.");
      return;
    }
    const parsed = parseImport(await f.text());
    if (!parsed.ok) {
      this.msg(parsed.error);
      return;
    }
    const { library, report } = mergeLibrary(this.lib, parsed.knots);
    const before = this.lib;
    this.lib = library;
    if (report.added && !this.persist()) {
      this.lib = before;
      return;
    }
    this.render();
    const parts = [`Imported ${report.added} knot${report.added === 1 ? "" : "s"}`];
    if (report.duplicates) parts.push(`${report.duplicates} already saved`);
    if (parsed.invalid) parts.push(`${parsed.invalid} invalid and skipped`);
    if (report.dropped) parts.push(`${report.dropped} over the 500 limit`);
    this.pendingSettings = parsed.settings;
    // settings are never replaced silently: the file's settings need a second, explicit tap
    this.msg(
      `${parts.join(", ")}.${parsed.settings ? " The file also has settings; yours are unchanged." : ""}`,
      parsed.settings
        ? { label: "Use its settings", run: () => this.pendingSettings && this.deps.settings.update(this.pendingSettings) }
        : undefined,
    );
  }

  render(): void {
    const list = this.q<HTMLElement>("#lib-list");
    const hint = this.q<HTMLElement>("#lib-hint");
    if (!this.canStore) {
      this.q<HTMLButtonElement>("#lib-form button").disabled = true;
      hint.innerHTML = `Saving isn't available in this window. Open the <a href="https://crocboot.github.io/knot-explorer/" target="_blank" rel="noopener">full site</a> to keep a library.`;
      list.innerHTML = "";
      return;
    }
    const sorted = this.lib.slice().sort((a, b) => b.t.localeCompare(a.t));
    list.innerHTML = sorted
      .map((k) => {
        const date = k.t.slice(0, 10);
        return `<li data-id="${esc(k.id)}"><button type="button" class="open" title="${esc(k.note || "Open")}">${esc(k.name)}<small>${k.n} strands, ${k.c} crossings · ${date}${k.note ? ` · ${esc(k.note.slice(0, 40))}` : ""}</small></button><button type="button" class="del" aria-label="Delete ${esc(k.name)}" title="Delete">✕</button></li>`;
      })
      .join("");
    hint.textContent = this.lib.length
      ? "Saved in this browser on this device only. Export to keep a backup."
      : "Nothing saved yet. Saved knots stay in this browser on this device; export to back them up.";
  }
}
