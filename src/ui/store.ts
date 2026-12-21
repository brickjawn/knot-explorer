// Application state, actions, undo history and the shareable URL hash.
// The braid word is the single source of truth; everything on screen is
// derived from `base` plus the view settings.

import { Braid, makeBraid, parseBraid, components } from "../engine/braid";
import { Provenance, NO_PROVENANCE, nextProvenance, parseSymmetry, ProvenanceEvent } from "../engine/chirality";
import { cable2, connectedSum, isExactMirrorPair } from "../engine/constructions";
import { LIMITS, MoveResult, USER_MAX_CROSSINGS, USER_MAX_STRANDS } from "../engine/moves";
import { CURATED, torusBraid } from "../engine/presets";
import presetData from "../data/presets.json";

export type Source =
  | { kind: "preset"; name: string }
  | { kind: "torus"; p: number; q: number }
  | { kind: "braid" };

export interface Base {
  braid: Braid;
  provenance: Provenance;
  source: Source;
  /** Name from the user's library; dropped by the next move or edit. */
  label?: string;
}

export interface DrawerState {
  open: boolean;
  primary: string | null;
  compare: string | null;
  pickingCompare?: boolean;
}

export interface State {
  base: Base;
  cable: { on: boolean; q: number };
  seifert: boolean;
  pColor: boolean;
  view: "3d" | "2d";
  mode: "workbench" | "table";
  railOpen: boolean;
  /** Legacy compatibility field (kept optional for tests/resume). */
  density?: 0 | 1 | 2;
  tube: number;
  selected: { kind: "chip"; index: number } | { kind: "gap"; index: number } | null;
  lastKind: "isotopy" | "edit" | "mirror" | "load" | null;
  highlightedKnots: string[];
  drawer: DrawerState;
}

export interface PresetRecord {
  n: number;
  braid: number[];
  sym: string;
  g: number;
  c: number;
  components: number[][];
  ids: number[];
}

export const PRESETS = presetData as unknown as Record<string, PresetRecord>;

export function presetBase(name: string, rec: { n: number; braid: number[]; sym: string; g: number; c: number }): Base {
  return {
    braid: makeBraid(rec.n, rec.braid),
    provenance: { kind: "table", name, symmetry: parseSymmetry(rec.sym, name), genus: rec.g, crossingNumber: rec.c, mirrored: false },
    source: { kind: "preset", name },
  };
}

type Listener = (s: State, prev: State) => void;

export class Store {
  state: State;
  private listeners: Listener[] = [];
  private past: Array<Pick<State, "base" | "cable">> = [];
  private future: Array<Pick<State, "base" | "cable">> = [];

  constructor(initial: Partial<State> & Pick<State, "base" | "cable" | "seifert" | "view" | "tube" | "selected" | "lastKind">) {
    this.state = {
      mode: "workbench",
      pColor: false,
      railOpen: true,
      highlightedKnots: [],
      drawer: { open: false, primary: null, compare: null, pickingCompare: false },
      ...initial,
    };
  }

  subscribe(f: Listener): void {
    this.listeners.push(f);
  }

  private set(patch: Partial<State>, record = false): void {
    const prev = this.state;
    if (record) {
      this.past.push({ base: prev.base, cable: prev.cable });
      if (this.past.length > 200) this.past.shift();
      this.future = [];
    }
    this.state = { ...prev, ...patch };
    for (const f of this.listeners) f(this.state, prev);
  }

  /** Effective braid and provenance (cable mode replaces the base). */
  effective(): { braid: Braid; provenance: Provenance } {
    const { base, cable } = this.state;
    if (cable.on && components(base.braid) === 1 && 2 * base.braid.n <= 16) {
      return { braid: cable2(base.braid, cable.q), provenance: nextProvenance(base.provenance, { kind: "cable" }) };
    }
    return { braid: base.braid, provenance: base.provenance };
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }
  canRedo(): boolean {
    return this.future.length > 0;
  }
  undo(): void {
    const p = this.past.pop();
    if (!p) return;
    this.future.push({ base: this.state.base, cable: this.state.cable });
    this.set({ ...p, selected: null, lastKind: "load" });
  }
  redo(): void {
    const f = this.future.pop();
    if (!f) return;
    this.past.push({ base: this.state.base, cable: this.state.cable });
    this.set({ ...f, selected: null, lastKind: "load" });
  }

  loadPreset(name: string): void {
    const rec = PRESETS[name];
    if (rec) this.set({ base: presetBase(name, rec), selected: null, lastKind: "load", seifert: this.state.seifert }, true);
  }

  loadTableKnot(name: string, rec: { n: number; braid: number[]; sym: string; g: number; c: number }): void {
    this.set({ base: presetBase(name, rec), selected: null, lastKind: "load" }, true);
  }

  loadTorus(p: number, q: number): void {
    const braid = torusBraid(p, q);
    const base: Base = { braid, provenance: nextProvenance(NO_PROVENANCE, { kind: "torus-change" }), source: { kind: "torus", p, q } };
    this.set({ base, selected: null, lastKind: "load" }, true);
  }

  loadText(src: string, label?: string): string | null {
    let b: Braid;
    try {
      b = parseUserBraid(src);
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
    if (b.n > LIMITS.strands) return `At most ${LIMITS.strands} strands`;
    if (b.word.length > LIMITS.crossings) return `At most ${LIMITS.crossings} crossings`;
    const prov = nextProvenance(NO_PROVENANCE, { kind: "text-entry" });
    this.set({ base: { braid: b, provenance: prov, source: { kind: "braid" }, ...(label ? { label } : {}) }, selected: null, lastKind: "load" }, true);
    return null;
  }

  /** Open a parsed shared link as it is: torus knots stay torus knots, presets stay presets. */
  loadLink(link: { base: Base; cable?: { on: boolean; q: number } }, label?: string): void {
    const base = label ? { ...link.base, label } : link.base;
    this.set({ base, cable: link.cable ?? { on: false, q: this.state.cable.q }, selected: null, lastKind: "load" }, true);
  }

  applyMove(r: MoveResult): void {
    const ev: ProvenanceEvent = { kind: r.kind };
    const base: Base = {
      braid: r.braid,
      provenance: nextProvenance(this.state.base.provenance, ev),
      source: r.kind === "isotopy" || r.kind === "mirror" ? keepSource(this.state.base.source, r) : { kind: "braid" },
    };
    this.set({ base, selected: null, lastKind: r.kind }, true);
  }

  connectSum(other: Braid, mirrorOther: boolean, otherIsSelf: boolean): string | null {
    const a = this.state.base.braid;
    if (components(a) !== 1) return "Connected sum needs a knot, not a link";
    let b: Braid;
    try {
      b = connectedSum(a, other, mirrorOther);
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
    if (b.n > LIMITS.strands) return `The sum would need ${b.n} strands (limit ${LIMITS.strands})`;
    if (b.word.length > LIMITS.crossings) return `The sum would need ${b.word.length} crossings (limit ${LIMITS.crossings})`;
    const second = mirrorOther ? makeBraid(other.n, Array.from(other.word, (g) => -g)) : other;
    const amph = otherIsSelf && mirrorOther && isExactMirrorPair(a, second);
    const provenance = nextProvenance(this.state.base.provenance, { kind: "connected-sum", amphicheiralByConstruction: amph });
    this.set({ base: { braid: b, provenance, source: { kind: "braid" } }, selected: null, lastKind: "edit", cable: { ...this.state.cable, on: false } }, true);
    return null;
  }

  setCable(on: boolean, q = this.state.cable.q): void {
    this.set({ cable: { on, q }, lastKind: "edit" }, true);
  }
  setCableQ(q: number): void {
    this.set({ cable: { ...this.state.cable, q }, lastKind: "edit" });
  }
  setSeifert(on: boolean): void {
    this.set({ seifert: on });
  }
  setPColor(on: boolean): void {
    this.set({ pColor: on });
  }
  setView(v: "3d" | "2d"): void {
    this.set({ view: v });
  }
  setMode(mode: "workbench" | "table"): void {
    this.set({ mode });
  }
  setRailOpen(open: boolean): void {
    this.set({ railOpen: open });
  }
  toggleRail(): void {
    this.set({ railOpen: !this.state.railOpen });
  }
  highlightOnTable(names: string[]): void {
    this.set({ mode: "table", highlightedKnots: [...names] });
  }
  clearHighlights(): void {
    if (this.state.highlightedKnots.length) this.set({ highlightedKnots: [] });
  }
  openDrawer(primary: string, compare: string | null = null): void {
    this.set({ drawer: { open: true, primary, compare, pickingCompare: false } });
  }
  setCompare(compare: string | null): void {
    if (!this.state.drawer.open) return;
    this.set({ drawer: { ...this.state.drawer, compare, pickingCompare: false } });
  }
  setPickingCompare(picking: boolean): void {
    if (!this.state.drawer.open) return;
    this.set({ drawer: { ...this.state.drawer, pickingCompare: picking } });
  }
  closeDrawer(): void {
    if (!this.state.drawer.open) return;
    this.set({ drawer: { open: false, primary: null, compare: null, pickingCompare: false } });
  }
  cycleDensity(): void {
    this.set({ railOpen: !this.state.railOpen });
  }
  setDensity(d: 0 | 1 | 2): void {
    this.set({ density: d, railOpen: d > 0 });
  }
  setTube(t: number): void {
    this.set({ tube: t });
  }
  select(sel: State["selected"]): void {
    this.set({ selected: sel });
  }
}

function keepSource(src: Source, r: MoveResult): Source {
  // Mirroring a preset keeps it a preset (the hash records "-mir"). Any other
  // move changes the word, so it is no longer the preset's or the torus formula.
  if (r.kind === "mirror" && src.kind === "preset") return src;
  return { kind: "braid" };
}

/** Accepts "1,1,-2", "[1 1 -2]", "s1 s1 S2" (capital S = inverse), and an optional "n=4" prefix. */
export function parseUserBraid(src: string): Braid {
  let s = src.trim();
  let n: number | undefined;
  const nm = s.match(/^n\s*=\s*(\d+)\s*[;:,]?\s*/i);
  if (nm) {
    n = Number(nm[1]);
    s = s.slice(nm[0].length);
  }
  if (/[sS]\d/.test(s)) {
    const toks = s.match(/[sS]\d+(\^-1)?/g) ?? [];
    const rest = s.replace(/[sS]\d+(\^-1)?/g, "").replace(/[\s,[\]{}]/g, "");
    if (rest) throw new Error(`Could not read "${rest}"`);
    const word = toks.map((t) => {
      const i = Number(t.slice(1).replace("^-1", ""));
      const inv = t[0] === "S" || t.endsWith("^-1");
      return inv ? -i : i;
    });
    return makeBraid(n ?? word.reduce((m, g) => Math.max(m, Math.abs(g) + 1), 1), word);
  }
  if (!/^[\s,[\]{}\d-]*$/.test(s)) throw new Error("Use numbers like 1,1,-2 or letters like s1 s1 S2");
  return parseBraid(`[${s.replace(/[[\]{}]/g, "").trim().replace(/\s+/g, ",").replace(/,+/g, ",")}]`, n);
}

// ---------- URL hash (plain #name: letters, digits, hyphens) ----------

const enc = (x: number) => (x < 0 ? `m${-x}` : String(x));
const dec = (t: string) => (t.startsWith("m") ? -Number(t.slice(1)) : Number(t));

export function toHash(s: State): string {
  const src = s.base.source;
  let h: string;
  if (src.kind === "preset") h = `p-${src.name.replace("_", "-")}`;
  else if (src.kind === "torus") h = `t-${src.p}-${enc(src.q)}`;
  else h = `b-${s.base.braid.n}-${Array.from(s.base.braid.word, enc).join("-") || "e"}`;
  const pv = s.base.provenance;
  if (src.kind === "braid" && pv.kind === "table" && PRESETS[pv.name]) h += `-k-${pv.name.replace("_", "-")}`;
  if (pv.kind === "table" && pv.mirrored) h += "-mir";
  if (s.cable.on) h += `-c-${enc(s.cable.q)}`;
  return h;
}

/** Returns a Base and cable setting from a hash, or null if it doesn't parse. */
export function fromHash(hash: string): { base: Base; cable?: { on: boolean; q: number } } | null {
  const h = hash.replace(/^#/, "");
  if (!h) return null;
  let rest = h;
  let cable: { on: boolean; q: number } | undefined;
  const cm = rest.match(/-c-(m?\d+)$/);
  if (cm) {
    const q = dec(cm[1]);
    if (q % 2 !== 0 && Math.abs(q) <= 15) cable = { on: true, q };
    rest = rest.slice(0, -cm[0].length);
  }
  try {
    const mir = rest.endsWith("-mir");
    if (mir) rest = rest.slice(0, -4);
    if (rest.startsWith("p-")) {
      let name = rest.slice(2);
      name = name.replace(/^(\d+[an]?)-(\d+)$/, "$1_$2");
      const rec = PRESETS[name];
      if (!rec) return null;
      let base = presetBase(name, rec);
      if (mir) {
        base = {
          braid: makeBraid(base.braid.n, Array.from(base.braid.word, (g) => -g)),
          provenance: nextProvenance(base.provenance, { kind: "mirror" }),
          source: base.source,
        };
      }
      return { base, cable };
    }
    if (rest.startsWith("t-")) {
      const [p, q] = rest.slice(2).split("-").map(dec);
      return { base: { braid: torusBraid(p, q), provenance: NO_PROVENANCE, source: { kind: "torus", p, q } }, cable };
    }
    if (rest.startsWith("b-")) {
      let prov: Provenance = NO_PROVENANCE;
      const km = rest.match(/-k-(\d+[an]?)-(\d+)$/);
      if (km) {
        const name = `${km[1]}_${km[2]}`;
        const rec = PRESETS[name];
        if (rec) {
          prov = presetBase(name, rec).provenance;
          if (mir && prov.kind === "table") prov = { ...prov, mirrored: true };
        }
        rest = rest.slice(0, -km[0].length);
      }
      const parts = rest.slice(2).split("-");
      const n = Number(parts[0]);
      const word = parts[1] === "e" ? [] : parts.slice(1).map(dec);
      const braid = makeBraid(n, word);
      // a shared link opens up to the ceilings, whatever this browser's own limits are
      if (n > USER_MAX_STRANDS || word.length > USER_MAX_CROSSINGS) return null;
      return { base: { braid, provenance: prov, source: { kind: "braid" } }, cable };
    }
  } catch {
    return null;
  }
  return null;
}

export const CURATED_ORDER = CURATED;
