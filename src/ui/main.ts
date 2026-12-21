// Knot Explorer entry point: wires the store, the 3D/2D Workbench studio,
// Periodic Table of Knots, live Identify pill popover, slide-over Knot Detail & Compare drawer,
// Quick-Jump search, and both Web Workers together.

import "@fontsource/instrument-sans/latin-400.css";
import "@fontsource/instrument-sans/latin-500.css";
import "@fontsource/instrument-sans/latin-600.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/greek-400.css";
import "./theme.css";

import InvWorker from "../worker/invariants.worker.ts?worker&inline";
import GeoWorker from "../worker/geometry.worker.ts?worker&inline";
import type { FromGeo, ToGeo } from "../worker/geometry.worker";
import { InvariantsClient, WorkerLike } from "../worker/client";
import type { KnotTableJson, TableKnot } from "../engine/identify";
import type { ColoringSummary } from "../engine/coloring";
import { traceBraidArcColors } from "../engine/coloring";
import { components, makeBraid, Braid } from "../engine/braid";
import { CURATED } from "../engine/presets";
import { stackedCurve, Curve } from "../geometry/embed";
import { torusCurve } from "../geometry/torus";
import { seifertSurface } from "../geometry/seifertSurface";
import { cable2 } from "../engine/constructions";
import { Viewport3D } from "./viewport3d";
import { renderDiagram } from "./diagram2d";
import { PanZoom } from "./panzoom";
import { ReadoutView } from "./readout";
import { IdentifyView } from "./identifyView";
import { Panel } from "./panel";
import { PeriodicTableView } from "./periodicTableView";
import { KnotDrawer } from "./knotDrawer";
import { QuickSearch } from "./quickSearch";
import { PRESETS, State, Store, fromHash, presetBase, toHash } from "./store";
import { COMMON_NAMES, knotHTML } from "./format";
import { EXPLAIN } from "./explain";
import {
  foxArcPalette, loadSettings, paletteFor, QUALITY, SCENE_BY_THEME, Settings, SettingsStore, Theme, THEME_COLOR,
} from "./settings";
import { setLimits } from "../engine/moves";
import { decideBoot, readBootFlag, readResume, writeBootFlag, writeResume } from "./library";
import { LibraryView } from "./libraryView";
import { SettingsView } from "./settingsView";
import { initOffline } from "./offline";

const $ = (id: string) => document.getElementById(id)!;
const app = $("app");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- settings ----------
const settings = new SettingsStore(loadSettings());
setLimits(settings.value.maxStrands, settings.value.maxCrossings);
const pal = () => paletteFor(settings.value);

// ---------- state: a shared link, else resume, else the trefoil ----------
const fromUrl = fromHash(location.hash);
const boot = decideBoot(fromUrl !== null, readResume(), readBootFlag());
const resumed = boot.use === "resume" ? fromHash(boot.resume.hash) : null;
if (boot.use === "resume") writeBootFlag("pending");
const start = fromUrl ?? resumed;
const store = new Store({
  base: start?.base ?? presetBase("3_1", PRESETS["3_1"]),
  cable: start?.cable ?? { on: false, q: 1 },
  seifert: false,
  pColor: false,
  view: boot.use === "resume" && resumed ? boot.resume.view : "3d",
  mode: "workbench",
  railOpen: true,
  tube: 0.075,
  selected: null,
  lastKind: "load",
});

// ---------- views ----------
const viewport = new Viewport3D($("gl"));
if (!viewport.ok) {
  store.setView("2d");
  ($("v3d") as HTMLButtonElement).disabled = true;
  $("status").textContent = "3D needs WebGL, which this browser doesn't offer. Showing the braid diagram.";
}
const readout = new ReadoutView($("readout"));

if (boot.use === "default" && boot.skippedAfterCrash) {
  const n = $("notice");
  n.innerHTML = `<span>Your last session didn't finish loading, so it wasn't restored.</span><button type="button">OK</button>`;
  n.hidden = false;
  n.querySelector("button")!.addEventListener("click", () => (n.hidden = true));
  writeBootFlag("ok");
}

let tablePromise: Promise<KnotTableJson> | null = null;
let loadedKnots: TableKnot[] | null = null;
function loadTableJson(): Promise<KnotTableJson> {
  tablePromise ??= import("../data/table.json?raw").then((m) => {
    const parsed = JSON.parse(m.default) as KnotTableJson;
    loadedKnots = parsed.knots;
    periodicTable.setTable(parsed.knots);
    knotDrawer.setTable(parsed.knots);
    quickSearch.setTable(parsed.knots);
    return parsed;
  });
  return tablePromise;
}

async function ensureTableKnots(): Promise<TableKnot[]> {
  if (loadedKnots) return loadedKnots;
  return (await loadTableJson()).knots;
}

const identifyView = new IdentifyView($("id-host"), {
  onHighlightTable: (names) => {
    void loadTableJson();
    store.highlightOnTable(names);
  },
  onOpenCard: (primary, compare) => {
    void loadTableJson();
    store.openDrawer(primary, compare ?? null);
  },
  onOpenTable: () => {
    void loadTableJson();
    store.setMode("table");
  },
  onOpenSettings: () => settingsView.open(),
});

const periodicTable = new PeriodicTableView($("table-view"), {
  onSelectKnot: (name) => {
    if (store.state.drawer.open && store.state.drawer.pickingCompare) {
      if (name !== store.state.drawer.primary) store.setCompare(name);
      return;
    }
    store.openDrawer(name);
  },
  onLoadKnot: (name) => {
    const k = loadedKnots?.find((x) => x.name === name);
    if (!k) return;
    if (PRESETS[k.name]) store.loadPreset(k.name);
    else store.loadTableKnot(k.name, k);
    store.closeDrawer();
    store.setMode("workbench");
  },
  onClearHighlight: () => store.clearHighlights(),
});

const knotDrawer = new KnotDrawer($("knot-drawer"), $("drawer-backdrop"), {
  onClose: () => store.closeDrawer(),
  onLoadWorkbench: (k) => {
    if (PRESETS[k.name]) store.loadPreset(k.name);
    else store.loadTableKnot(k.name, k);
    store.closeDrawer();
    store.setMode("workbench");
  },
  onConnectSum: (k) => {
    const err = store.connectSum(makeBraid(k.n, k.braid), false, false);
    if (err) {
      $("status").textContent = err;
    } else {
      store.closeDrawer();
      store.setMode("workbench");
    }
  },
  onHighlightTable: (name) => {
    store.closeDrawer();
    store.highlightOnTable([name]);
  },
  onSetCompare: (name) => store.setCompare(name),
  onPickCompare: (picking) => store.setPickingCompare(picking),
  onSwap: (primary, compare) => store.openDrawer(primary, compare),
});

const quickSearch = new QuickSearch($("quicksearch"), {
  loadTable: ensureTableKnots,
  onLoadKnot: (k) => {
    if (PRESETS[k.name]) store.loadPreset(k.name);
    else store.loadTableKnot(k.name, k);
    store.setMode("workbench");
  },
  onOpenCard: (name) => {
    void loadTableJson();
    store.openDrawer(name);
  },
  onHighlightTable: (name) => {
    void loadTableJson();
    store.highlightOnTable([name]);
  },
});

const panel = new Panel($("panel-body"), {
  store,
  onInfo: (key) => readoutInfo(key),
  onOpenTable: () => {
    void loadTableJson();
    store.setMode("table");
  },
});

function readoutInfo(key: string) {
  const btn = document.querySelector<HTMLButtonElement>(`#readout [data-info="${key}"]`);
  if (btn) btn.click();
  else {
    const ro = $("readout");
    const ex = document.createElement("div");
    ex.id = "explain";
    ex.textContent = EXPLAIN[key] ?? "";
    ro.querySelector("#explain")?.remove();
    if (ex.textContent) ro.appendChild(ex);
  }
}

// ---------- invariants worker ----------
const inv = new InvariantsClient(() => new InvWorker() as unknown as WorkerLike);
let currentJob = 0;
let currentColorings: ColoringSummary | null = null;
let lastDrawnCurveKind: "braid" | "torus" | "cable" = "braid";

function computePointColors(b: Braid, colorings: ColoringSummary | null): string[][] | null {
  if (!store.state.pColor || !colorings || colorings.primes.length === 0) return null;
  const first = colorings.primes[0];
  if (!first.sample || first.sample.length !== b.n) return null;
  const arcPalette = foxArcPalette(settings.value, first.p);
  const idxComps = traceBraidArcColors(b, first.p, first.sample);
  return idxComps.map((comp) => comp.map((ci) => arcPalette[ci % arcPalette.length]));
}

function syncLayerChips(s: State) {
  const seifBtn = $("layer-seifert");
  seifBtn.setAttribute("aria-pressed", String(s.seifert));

  const pBtn = $("layer-pcolor");
  const first = currentColorings?.primes[0] ?? null;
  const canColor = first !== null && first.sample.length > 0 && !s.cable.on;
  pBtn.setAttribute("aria-pressed", String(s.pColor && canColor));
  pBtn.setAttribute("aria-disabled", String(!canColor));
  if (first && !s.cable.on) {
    pBtn.textContent = `p-color arcs (mod ${first.p})`;
    pBtn.title = `Toggle Fox ${first.p}-colored arcs on the 3D knot`;
  } else if (s.cable.on) {
    pBtn.textContent = "p-color arcs";
    pBtn.title = "p-color arcs are shown on the base braid (turn off cable mode first)";
  } else {
    pBtn.textContent = "p-color arcs";
    pBtn.title = "No non-trivial Fox p-coloring for this knot (det = 1)";
  }
}

inv.onOutcome((jobId, o) => {
  if (jobId !== currentJob) return;
  if (o.kind === "result") {
    const s = store.state;
    const eff = store.effective();
    currentColorings = o.readout.colorings;
    readout.render(
      o.readout,
      { provenance: eff.provenance, cable: s.cable.on ? s.cable : null, lastKind: s.lastKind },
      o.phase === "full",
    );
    identifyView.render(o.readout, eff.provenance);
    syncLayerChips(s);
    if (s.pColor && lastDrawnCurveKind === "braid") {
      viewport.recolor(drawn.colors, computePointColors(eff.braid, currentColorings));
    }
  } else if (o.kind === "error") {
    $("status").textContent = `Invariants failed: ${o.message}`;
  } else if (o.kind === "timeout") {
    $("status").textContent = "Invariants took too long and were stopped.";
  }
});

function submitInvariants() {
  const eff = store.effective();
  currentJob = inv.submit(eff.braid, eff.provenance, {
    jones: settings.value.jonesBudget,
    signatureMaxSize: settings.value.signatureMax,
  });
}

// ---------- geometry worker ----------
let geo: Worker | null = null;
let geoJob = 0;
let relaxedCore: Float32Array | null = null;
let coreKey = "";
function geoWorker(): Worker {
  if (!geo) {
    geo = new GeoWorker();
    geo.onmessage = (ev: MessageEvent<FromGeo>) => onGeo(ev.data);
  }
  return geo;
}
function postGeo(m: ToGeo, transfer: Transferable[] = []) {
  geoWorker().postMessage(m, transfer);
}

let drawn: { colors: string[]; ids: number[] } = { colors: [pal()[0]], ids: [0] };
let firstFrameOfJob = true;
let jobFraming: boolean | "follow" = true;
let cableShown = false;

function colorsFor(ids: number[]): string[] {
  const p = pal();
  return ids.map((i) => p[i % p.length]);
}

function onGeo(m: FromGeo) {
  if (m.jobId !== geoJob) return;
  if (m.type === "frame") {
    if (!reduceMotion || m.done) {
      const ptsCols = store.state.pColor ? computePointColors(store.effective().braid, currentColorings) : null;
      viewport.draw({
        components: m.components,
        colors: drawn.colors,
        pointColors: ptsCols,
        refit: firstFrameOfJob ? jobFraming : "follow",
      });
      firstFrameOfJob = false;
    }
    if (m.done) {
      $("status").textContent = "";
      if (m.components.length === 1) {
        relaxedCore = m.components[0];
        coreKey = `relax-${geoJob}`;
        if (store.state.cable.on) requestCable();
      }
    } else $("status").textContent = "settling…";
  } else if (m.type === "cable") {
    if (!m.ok) {
      $("status").textContent = "cable framing check failed; relaxing the cable braid instead";
      startRelax(stackedCurve(store.effective().braid), "follow");
      return;
    }
    lastDrawnCurveKind = "cable";
    viewport.draw({ components: m.strands, colors: [pal()[0]], pointColors: null, ghost: relaxedCore ? [relaxedCore] : [], refit: "follow" });
    cableShown = true;
    $("status").textContent = "";
  }
}

function startRelax(curve: Curve, refit: boolean | "follow") {
  geoJob++;
  cableShown = false;
  lastDrawnCurveKind = "braid";
  firstFrameOfJob = true;
  jobFraming = refit;
  drawn = { colors: colorsFor(curve.componentIds), ids: curve.componentIds };
  relaxedCore = null;
  const ptsCols = store.state.pColor ? computePointColors(store.effective().braid, currentColorings) : null;
  viewport.draw({ components: curve.components, colors: drawn.colors, pointColors: ptsCols, refit });
  firstFrameOfJob = false;
  const comps = curve.components.map((c) => c.slice());
  postGeo({ type: "relax", jobId: geoJob, components: comps, maxSteps: settings.value.relaxSteps }, comps.map((c) => c.buffer));
  $("status").textContent = "settling…";
}

function showStatic(curve: Curve, refit: boolean | "follow", key: string, kind: "braid" | "torus") {
  geoJob++;
  cableShown = false;
  lastDrawnCurveKind = kind;
  drawn = { colors: colorsFor(curve.componentIds), ids: curve.componentIds };
  const ptsCols = kind === "braid" && store.state.pColor ? computePointColors(store.effective().braid, currentColorings) : null;
  viewport.draw({ components: curve.components, colors: drawn.colors, pointColors: ptsCols, refit });
  $("status").textContent = "";
  relaxedCore = curve.components.length === 1 ? curve.components[0] : null;
  coreKey = key;
  if (store.state.cable.on && relaxedCore) requestCable();
}

function requestCable() {
  if (!relaxedCore) return;
  const { q } = store.state.cable;
  const eps = Math.max(0.09, store.state.tube * 1.5);
  $("status").textContent = "framing the cable…";
  postGeo({ type: "cable", jobId: geoJob, coreKey: `${coreKey}|${eps}`, core: relaxedCore.slice(), q, eps });
}

function presetCurve(s: State): Curve | null {
  if (s.base.source.kind !== "preset") return null;
  const rec = PRESETS[s.base.source.name];
  if (!rec) return null;
  const mir = s.base.provenance.kind === "table" && s.base.provenance.mirrored;
  const comps = rec.components.map((c) => {
    const a = Float32Array.from(c);
    if (mir) for (let i = 2; i < a.length; i += 3) a[i] = -a[i];
    return a;
  });
  return { components: comps, componentIds: rec.ids };
}

function updateGeometry(s: State, prev: State | null) {
  if (!viewport.ok) return;
  const baseChanged = !prev || prev.base !== s.base;
  const seifChanged = !prev || prev.seifert !== s.seifert;
  const cableChanged = !prev || prev.cable.on !== s.cable.on;
  const pColorChanged = !prev || prev.pColor !== s.pColor;
  const qChanged = prev && prev.cable.q !== s.cable.q;

  const opened =
    !prev ||
    (baseChanged && s.lastKind === "load" && !(s.base.source.kind === "torus" && prev.base.source.kind === "torus"));
  const refit: boolean | "follow" = opened ? true : "follow";

  if (s.seifert) {
    if (!(baseChanged || seifChanged || cableChanged || qChanged || pColorChanged)) return;
    if (pColorChanged && !baseChanged && !seifChanged && !cableChanged && !qChanged && lastDrawnCurveKind === "braid") {
      viewport.recolor(drawn.colors, computePointColors(store.effective().braid, currentColorings));
      return;
    }
    geoJob++;
    lastDrawnCurveKind = "braid";
    const b = store.effective().braid;
    const curve = stackedCurve(b);
    drawn = { colors: colorsFor(curve.componentIds), ids: curve.componentIds };
    const surf = b.word.length <= 160 ? seifertSurface(b) : null;
    const ptsCols = s.pColor && !s.cable.on ? computePointColors(b, currentColorings) : null;
    viewport.draw({ components: curve.components, colors: drawn.colors, pointColors: ptsCols, surface: surf, refit });
    $("status").textContent = surf
      ? "Seifert surface on the braid layout: one disk per strand, one band per crossing"
      : `Too many crossings to draw the Seifert surface (${b.word.length}; limit 160). Showing the braid layout.`;
    return;
  }

  // If only pColor toggled on an existing braid curve, recolor instantly without re-relaxing
  if (pColorChanged && !baseChanged && !seifChanged && !cableChanged && !qChanged) {
    if (s.base.source.kind === "torus") {
      if (s.pColor) startRelax(stackedCurve(s.base.braid), "follow");
      else showStatic(torusCurve(s.base.source.p, s.base.source.q), "follow", `torus-${s.base.source.p}-${s.base.source.q}`, "torus");
      return;
    }
    if (lastDrawnCurveKind === "braid") {
      viewport.recolor(drawn.colors, computePointColors(store.effective().braid, currentColorings));
      return;
    }
  }

  if (baseChanged || seifChanged || cableChanged) {
    const pc = presetCurve(s);
    if (pc) {
      showStatic(
        pc,
        refit,
        `preset-${s.base.source.kind === "preset" ? s.base.source.name : ""}-${s.base.provenance.kind === "table" && s.base.provenance.mirrored}`,
        "braid",
      );
    } else if (s.base.source.kind === "torus") {
      if (s.pColor && !s.cable.on) startRelax(stackedCurve(s.base.braid), refit);
      else showStatic(torusCurve(s.base.source.p, s.base.source.q), refit, `torus-${s.base.source.p}-${s.base.source.q}`, "torus");
    } else {
      startRelax(stackedCurve(s.base.braid), refit);
    }
    return;
  }
  if (qChanged && s.cable.on) requestCable();
}

// ---------- 2D ----------
const svgHost = $("svgwrap");
const panzoom = new PanZoom(svgHost);
let fitKey = "";
let fittedBase: unknown = null;
function update2D(s: State) {
  if (s.view !== "2d") return;
  const b = s.cable.on ? store.effective().braid : s.base.braid;
  const sel = !s.cable.on && s.selected?.kind === "chip" ? s.selected.index : null;
  const { svg, w, h } = renderDiagram(
    svgHost,
    b,
    sel,
    (i) => {
      if (!s.cable.on) store.select({ kind: "chip", index: i });
    },
    pal(),
    settings.value.textScale,
  );
  const key = `${b.n}|${s.cable.on}`;
  const loaded = s.lastKind === "load" && s.base !== fittedBase;
  const refit = key !== fitKey || loaded;
  fitKey = key;
  if (loaded) fittedBase = s.base;
  panzoom.attach(svg, w, h, refit);
}
$("fit2d").addEventListener("click", () => panzoom.fit());

// "Report a problem" opens a GitHub issue carrying the current knot link.
document.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a#report");
  if (!a) return;
  const body = `**Link to the knot:** ${location.href}\n\n**Phone or computer, and browser:** \n\n**What happened:** \n\n**What you expected:** \n`;
  a.href = `${a.href.split("?")[0]}?body=${encodeURIComponent(body)}`;
});

// ---------- chrome ----------
function titleFor(s: State): [string, string] {
  const src = s.base.source;
  const pv = s.base.provenance;
  let name: string, sub: string;
  if (src.kind === "preset") {
    const mir = pv.kind === "table" && pv.mirrored;
    name = `${mir ? "mirror " : ""}${knotHTML(src.name)}`;
    sub = COMMON_NAMES[src.name] ?? "";
  } else if (src.kind === "torus") {
    name = `T(${src.p}, ${src.q})`;
    sub = components(s.base.braid) > 1 ? `torus link, ${components(s.base.braid)} components` : "torus knot";
  } else {
    name = pv.kind === "table" ? `${pv.mirrored ? "mirror " : ""}${knotHTML(pv.name)}` : "braid";
    sub = `${s.base.braid.n} strands, ${s.base.braid.word.length} crossings`;
  }
  if (s.cable.on) {
    name = `(2, ${s.cable.q}) cable of ${name}`;
    sub = "";
  }
  if (s.base.label) {
    sub = name;
    name = s.base.label.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  }
  return [name, sub];
}

function currentTableName(s: State): string | null {
  if (s.base.source.kind === "preset") return s.base.source.name;
  if (s.base.provenance.kind === "table") return s.base.provenance.name;
  return null;
}

function updateChrome(s: State, prev: State | null) {
  app.dataset.mode = s.mode;
  app.dataset.view = s.view;
  app.dataset.rail = s.railOpen ? "open" : "closed";

  $("mode-wb").setAttribute("aria-selected", String(s.mode === "workbench"));
  $("mode-wb").setAttribute("aria-pressed", String(s.mode === "workbench"));
  $("mode-pt").setAttribute("aria-selected", String(s.mode === "table"));
  $("mode-pt").setAttribute("aria-pressed", String(s.mode === "table"));
  $("table-view").hidden = s.mode !== "table";

  const [name, sub] = titleFor(s);
  $("name").innerHTML = name;
  $("subtitle").textContent = sub;
  $("v3d").setAttribute("aria-pressed", String(s.view === "3d"));
  $("v2d").setAttribute("aria-pressed", String(s.view === "2d"));

  const railBtn = $("rail-toggle");
  railBtn.setAttribute("aria-expanded", String(s.railOpen));
  railBtn.textContent = s.railOpen ? "›" : "‹";
  railBtn.title = s.railOpen ? "Collapse inspector rail (])" : "Expand inspector rail (])";

  syncLayerChips(s);
  periodicTable.setActiveKnot(currentTableName(s));
  periodicTable.setComparePrompt(s.drawer.open && s.drawer.pickingCompare ? s.drawer.primary : null);

  if (!prev || prev.highlightedKnots !== s.highlightedKnots || (prev.mode !== "table" && s.mode === "table")) {
    periodicTable.setHighlights(s.highlightedKnots, s.mode === "table" && s.highlightedKnots.length > 0);
  }
  if (!prev || prev.drawer !== s.drawer) {
    knotDrawer.sync(s.drawer);
  }

  const h = `#${toHash(s)}`;
  if (location.hash !== h) {
    try {
      history.replaceState(null, "", h);
    } catch {
      /* some frames refuse */
    }
  }
  document.title = s.mode === "table" ? "Periodic Table · Knot Explorer" : `${$("name").textContent} · Knot Explorer`;
}

function cyclePreset(dir: 1 | -1) {
  const s = store.state;
  const cur = currentTableName(s);
  let i = cur ? CURATED.indexOf(cur) : -1;
  i = i === -1 ? (dir === 1 ? 0 : CURATED.length - 1) : (i + dir + CURATED.length) % CURATED.length;
  store.loadPreset(CURATED[i]);
}

$("mode-wb").addEventListener("click", () => {
  store.setMode("workbench");
  setTimeout(() => viewport.resize(), 30);
});
$("mode-pt").addEventListener("click", () => {
  void loadTableJson();
  store.setMode("table");
});

const THEME_CYCLE: Theme[] = ["light", "dark", "contrast"];
const THEME_ICONS: Record<Theme, { glyph: string; label: string }> = {
  light: { glyph: "☀", label: "Theme: Paper (click for Calm Dark)" },
  dark: { glyph: "☾", label: "Theme: Calm Dark (click for High Contrast)" },
  contrast: { glyph: "◐", label: "Theme: High Contrast (click for Paper)" },
};
$("theme-btn").addEventListener("click", () => {
  const cur = settings.value.theme;
  const next = THEME_CYCLE[(THEME_CYCLE.indexOf(cur) + 1) % THEME_CYCLE.length];
  settings.update({ theme: next });
});

$("prev").addEventListener("click", () => cyclePreset(-1));
$("next").addEventListener("click", () => cyclePreset(1));
$("v3d").addEventListener("click", () => store.setView("3d"));
$("v2d").addEventListener("click", () => store.setView("2d"));
$("rail-toggle").addEventListener("click", () => {
  store.toggleRail();
  setTimeout(() => viewport.resize(), 30);
});
$("layer-seifert").addEventListener("click", () => store.setSeifert(!store.state.seifert));
$("layer-pcolor").addEventListener("click", () => {
  const btn = $("layer-pcolor");
  if (btn.getAttribute("aria-disabled") === "true") {
    $("status").textContent = store.state.cable.on
      ? "Turn off cable mode to view Fox p-colored arcs on the base braid."
      : "No non-trivial Fox p-coloring exists for this knot (det = 1).";
    return;
  }
  store.setPColor(!store.state.pColor);
});
$("gear").addEventListener("click", () => settingsView.open());

window.addEventListener("keydown", (e) => {
  const t = e.target as HTMLElement;
  if (t.closest?.("dialog")) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    quickSearch.focus();
    e.preventDefault();
    return;
  }
  if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA") return;
  if (e.key === "/" && !e.ctrlKey && !e.metaKey) {
    quickSearch.focus();
    e.preventDefault();
  } else if (e.key === "]" && !e.ctrlKey && !e.metaKey) {
    store.toggleRail();
    setTimeout(() => viewport.resize(), 30);
    e.preventDefault();
  } else if ((e.ctrlKey || e.metaKey) && e.key === "ArrowRight") {
    cyclePreset(1);
    e.preventDefault();
  } else if ((e.ctrlKey || e.metaKey) && e.key === "ArrowLeft") {
    cyclePreset(-1);
    e.preventDefault();
  } else if ((e.ctrlKey || e.metaKey) && (e.key === "z" || e.key === "Z")) {
    if (e.shiftKey) store.redo();
    else store.undo();
    e.preventDefault();
  } else if (e.key === "Escape") {
    if (store.state.drawer.open) store.closeDrawer();
    else if (identifyView.isOpen()) identifyView.close();
    else store.select(null);
  } else if (e.key === "," && !e.ctrlKey && !e.metaKey) {
    settingsView.open();
    e.preventDefault();
  } else if (store.state.mode === "workbench" && store.state.view === "2d" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (e.key === "0") panzoom.fit();
    else if (e.key === "+" || e.key === "=") panzoom.zoomBy(1.25);
    else if (e.key === "-" || e.key === "_") panzoom.zoomBy(0.8);
    else return;
    e.preventDefault();
  }
});

window.addEventListener("hashchange", () => {
  const h = fromHash(location.hash);
  if (h && `#${toHash(store.state)}` !== location.hash) store.loadLink(h);
});

// ---------- phone bottom sheet ----------
const SHEET = ["30vh", "56vh", "86vh"];
let sheet = 0;
const phone = matchMedia("(max-width: 899px)");
function syncInset() {
  const panelEl = $("panel");
  const inset = phone.matches && store.state.railOpen && store.state.mode === "workbench" ? panelEl.getBoundingClientRect().height : 0;
  viewport.setBottomInset(Math.min(inset, ($("stage").clientHeight || 0) * 0.6));
}
function setSheet(i: number) {
  sheet = Math.max(0, Math.min(2, i));
  app.style.setProperty("--sheet-h", SHEET[sheet]);
  setTimeout(syncInset, 270);
}
phone.addEventListener("change", () => setTimeout(syncInset, 50));
$("grab").addEventListener("click", () => setSheet((sheet + 1) % 3));
let dragY: number | null = null;
$("grab").addEventListener("pointerdown", (e) => (dragY = e.clientY));
window.addEventListener("pointerup", (e) => {
  if (dragY === null) return;
  const dy = e.clientY - dragY;
  dragY = null;
  if (Math.abs(dy) > 30) setSheet(sheet + (dy < 0 ? 1 : -1));
});
setSheet(0);

// ---------- subscriptions ----------
function onState(s: State, prev: State | null) {
  updateChrome(s, prev);
  if (prev && (prev.railOpen !== s.railOpen || prev.mode !== s.mode)) setTimeout(syncInset, 30);
  panel.update(s, prev);
  const effChanged = !prev || prev.base !== s.base || prev.cable !== s.cable;
  if (effChanged) {
    currentColorings = null;
    submitInvariants();
  }
  updateGeometry(s, prev);
  if (prev && prev.tube !== s.tube) {
    viewport.setTube(s.tube);
    if (s.cable.on) requestCable();
  }
  if (!prev || prev.view !== s.view || prev.base !== s.base || prev.selected !== s.selected || prev.cable !== s.cable) {
    update2D(s);
  }
}
store.subscribe(onState);

// ---------- settings: apply ----------
function applySettings(v: Settings, prev: Settings | null) {
  const root = document.documentElement;
  if (v.theme === "light") delete root.dataset.theme;
  else root.dataset.theme = v.theme;
  const tBtn = $("theme-btn");
  tBtn.textContent = THEME_ICONS[v.theme].glyph;
  tBtn.title = THEME_ICONS[v.theme].label;
  tBtn.setAttribute("aria-label", THEME_ICONS[v.theme].label);

  root.style.setProperty("--ui-scale", String(v.textScale));
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[v.theme]);
  setLimits(v.maxStrands, v.maxCrossings);
  viewport.setLook({ ...QUALITY[v.quality], shadows: v.shadows, ...SCENE_BY_THEME[v.theme] });
  readout.palette = pal();
  if (!prev) return;
  if (prev.theme !== v.theme || prev.palette !== v.palette) {
    submitInvariants();
    const ptsCols = store.state.pColor && lastDrawnCurveKind === "braid" ? computePointColors(store.effective().braid, currentColorings) : null;
    viewport.recolor(cableShown ? [pal()[0]] : colorsFor(drawn.ids), ptsCols);
  }
  if (prev.theme !== v.theme || prev.palette !== v.palette || prev.textScale !== v.textScale) {
    update2D(store.state);
    setTimeout(syncInset, 30);
  }
  if (prev.jonesBudget !== v.jonesBudget || prev.signatureMax !== v.signatureMax) submitInvariants();
  if (prev.maxStrands !== v.maxStrands || prev.maxCrossings !== v.maxCrossings) panel.update(store.state, store.state);
}
settings.subscribe(applySettings);
applySettings(settings.value, null);

// ---------- library and settings dialog ----------
const offline = initOffline({ notice: $("notice"), onInstallChange: () => settingsView.syncApp() });
const settingsView: SettingsView = new SettingsView(settings, {
  install: () => offline.installState(),
  onInstall: () => offline.install(),
  storage: () => offline.storageNote(),
  version: __APP_VERSION__,
});
const library = new LibraryView({
  current: () => ({ link: toHash(store.state), title: $("name").textContent?.trim() || "" }),
  open: (k) => {
    const parsed = fromHash(k.link);
    if (parsed) {
      store.loadLink(parsed, k.name);
      store.setMode("workbench");
    } else $("status").textContent = `Couldn't open "${k.name}".`;
  },
  settings,
  openSettings: () => settingsView.open(),
});
panel.mountLibrary(library.el);

// ---------- resume ----------
let resumeTimer: ReturnType<typeof setTimeout> | null = null;
store.subscribe((s) => {
  library.knotChanged(toHash(s), $("name").textContent?.trim() || "");
  if (resumeTimer) clearTimeout(resumeTimer);
  resumeTimer = setTimeout(() => writeResume({ hash: toHash(s), view: s.view, density: s.railOpen ? 2 : 0 }), 400);
});

onState(store.state, null);
library.suggestName($("name").textContent?.trim() || "");
if (boot.use === "resume") setTimeout(() => writeBootFlag("ok"), 1500);

// load the table after the first paint, then refresh identification
const idle = (f: () => void) =>
  "requestIdleCallback" in window
    ? (window as unknown as { requestIdleCallback: (f: () => void) => void }).requestIdleCallback(f)
    : setTimeout(f, 200);
idle(() => {
  loadTableJson().then((t) => {
    inv.setTable(t);
    submitInvariants();
  });
});

// expose a tiny hook for automated checks
(window as unknown as { __knot: unknown }).__knot = { store, makeBraid, cable2 };
export type { Braid };
