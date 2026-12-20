// Knot Explorer entry point: wires the store, the 3D and 2D views, the panel,
// the readout and both workers together.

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
import { Panel } from "./panel";
import { PRESETS, State, Store, fromHash, presetBase, toHash } from "./store";
import { COMMON_NAMES, knotHTML } from "./format";
import { EXPLAIN } from "./explain";
import { loadSettings, paletteFor, QUALITY, SCENE_BY_THEME, Settings, SettingsStore, THEME_COLOR } from "./settings";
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
if (boot.use === "resume") writeBootFlag("pending"); // cleared once the resumed knot has drawn
const start = fromUrl ?? resumed;
const phoneDefault = matchMedia("(max-width: 899px)").matches ? 1 : 2;
const store = new Store({
  base: start?.base ?? presetBase("3_1", PRESETS["3_1"]),
  cable: start?.cable ?? { on: false, q: 1 },
  seifert: false,
  view: boot.use === "resume" && resumed ? boot.resume.view : "3d",
  density: boot.use === "resume" && resumed ? boot.resume.density : phoneDefault,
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
  // a notice that stays until dismissed: the status line is overwritten too quickly
  const n = $("notice");
  n.innerHTML = `<span>Your last session didn't finish loading, so it wasn't restored.</span><button type="button">OK</button>`;
  n.hidden = false;
  n.querySelector("button")!.addEventListener("click", () => (n.hidden = true));
  writeBootFlag("ok");
}

let tablePromise: Promise<KnotTableJson> | null = null;
function loadTableJson(): Promise<KnotTableJson> {
  tablePromise ??= import("../data/table.json?raw").then((m) => JSON.parse(m.default) as KnotTableJson);
  return tablePromise;
}

const panel = new Panel($("panel-body"), {
  store,
  loadTable: async () => (await loadTableJson()).knots as TableKnot[],
  onInfo: (key) => readoutInfo(key),
});
function readoutInfo(key: string) {
  // the panel's "i" buttons open the same explanations as the readout
  const btn = document.querySelector<HTMLButtonElement>(`#readout [data-info="${key}"]`);
  if (btn) btn.click();
  else {
    const ro = $("readout");
    ro.hidden = false;
    const ex = document.createElement("div");
    ex.id = "explain";
    ex.textContent = EXPLAIN[key];
    ro.querySelector("#explain")?.remove();
    ro.appendChild(ex);
  }
}

// ---------- invariants worker ----------
const inv = new InvariantsClient(() => new InvWorker() as unknown as WorkerLike);
let currentJob = 0;
inv.onOutcome((jobId, o) => {
  if (jobId !== currentJob) return;
  if (o.kind === "result") {
    const s = store.state;
    const eff = store.effective();
    readout.render(o.readout, { provenance: eff.provenance, cable: s.cable.on ? s.cable : null, lastKind: s.lastKind }, o.phase === "full");
  } else if (o.kind === "error") {
    $("status").textContent = `Invariants failed: ${o.message}`;
  } else if (o.kind === "timeout") {
    $("status").textContent = "Invariants took too long and were stopped.";
  }
});
function submitInvariants() {
  const eff = store.effective();
  currentJob = inv.submit(eff.braid, eff.provenance, { jones: settings.value.jonesBudget, signatureMaxSize: settings.value.signatureMax });
}

// ---------- geometry worker ----------
let geo: Worker | null = null;
let geoJob = 0;
let relaxedCore: Float32Array | null = null; // final single-component curve, for cabling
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
let cableShown = false; // the 3D view currently shows cable strands (one colour)

function colorsFor(ids: number[]): string[] {
  const p = pal();
  return ids.map((i) => p[i % p.length]);
}

function onGeo(m: FromGeo) {
  if (m.jobId !== geoJob) return;
  if (m.type === "frame") {
    if (!reduceMotion || m.done) {
      // the first frame uses the job's framing; later frames, including the settled
      // one, follow the user's own angle and zoom instead of snapping back
      viewport.draw({ components: m.components, colors: drawn.colors, refit: firstFrameOfJob ? jobFraming : "follow" });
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
      // framing guard failed: relax the cable braid itself instead
      $("status").textContent = "cable framing check failed; relaxing the cable braid instead";
      startRelax(stackedCurve(store.effective().braid), "follow");
      return;
    }
    viewport.draw({ components: m.strands, colors: [pal()[0]], ghost: relaxedCore ? [relaxedCore] : [], refit: "follow" });
    cableShown = true;
    $("status").textContent = "";
  }
}

function startRelax(curve: Curve, refit: boolean | "follow") {
  geoJob++;
  cableShown = false;
  firstFrameOfJob = true;
  jobFraming = refit;
  drawn = { colors: colorsFor(curve.componentIds), ids: curve.componentIds };
  relaxedCore = null;
  viewport.draw({ components: curve.components, colors: drawn.colors, refit });
  firstFrameOfJob = false;
  const comps = curve.components.map((c) => c.slice());
  postGeo({ type: "relax", jobId: geoJob, components: comps, maxSteps: settings.value.relaxSteps }, comps.map((c) => c.buffer));
  $("status").textContent = "settling…";
}

function showStatic(curve: Curve, refit: boolean | "follow", key: string) {
  geoJob++;
  cableShown = false;
  drawn = { colors: colorsFor(curve.componentIds), ids: curve.componentIds };
  viewport.draw({ components: curve.components, colors: drawn.colors, refit });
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

/** Precomputed preset curve, mirrored if needed, when the base word is exactly the preset's. */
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
  const viewChanged = !prev || prev.seifert !== s.seifert || prev.cable.on !== s.cable.on;
  const qChanged = prev && prev.cable.q !== s.cable.q;
  // Frame from scratch only when a different knot was opened. Sliders (torus p and
  // q, cable q), toggles and moves keep the user's angle and zoom.
  const opened = !prev || (baseChanged && s.lastKind === "load" && !(s.base.source.kind === "torus" && prev.base.source.kind === "torus"));
  const refit: boolean | "follow" = opened ? true : "follow";
  if (s.seifert) {
    if (!(baseChanged || viewChanged || qChanged)) return;
    geoJob++;
    const b = store.effective().braid;
    const curve = stackedCurve(b);
    drawn = { colors: colorsFor(curve.componentIds), ids: curve.componentIds };
    const surf = b.word.length <= 160 ? seifertSurface(b) : null;
    viewport.draw({ components: curve.components, colors: drawn.colors, surface: surf, refit });
    $("status").textContent = surf
      ? "Seifert surface on the braid layout: one disk per strand, one band per crossing"
      : `Too many crossings to draw the Seifert surface (${b.word.length}; the limit is 160). Showing the braid layout it would sit on.`;
    return;
  }
  if (baseChanged || viewChanged) {
    const pc = presetCurve(s);
    if (pc) showStatic(pc, refit, `preset-${s.base.source.kind === "preset" ? s.base.source.name : ""}-${s.base.provenance.kind === "table" && s.base.provenance.mirrored}`);
    else if (s.base.source.kind === "torus") showStatic(torusCurve(s.base.source.p, s.base.source.q), refit, `torus-${s.base.source.p}-${s.base.source.q}`);
    else startRelax(stackedCurve(s.base.braid), refit);
    return;
  }
  if (qChanged && s.cable.on) requestCable();
}

// ---------- 2D ----------
const svgHost = $("svgwrap");
const panzoom = new PanZoom(svgHost);
// The view resets when a different knot is loaded, the strand count changes or the
// cable is toggled; edits and moves keep the current zoom and position.
let fitKey = "";
let fittedBase: unknown = null;
function update2D(s: State) {
  if (s.view !== "2d") return;
  const b = s.cable.on ? store.effective().braid : s.base.braid;
  const sel = !s.cable.on && s.selected?.kind === "chip" ? s.selected.index : null;
  const { svg, w, h } = renderDiagram(svgHost, b, sel, (i) => {
    if (!s.cable.on) store.select({ kind: "chip", index: i });
  }, pal(), settings.value.textScale);
  const key = `${b.n}|${s.cable.on}`;
  const loaded = s.lastKind === "load" && s.base !== fittedBase;
  const refit = key !== fitKey || loaded;
  fitKey = key;
  if (loaded) fittedBase = s.base;
  panzoom.attach(svg, w, h, refit);
}
$("fit2d").addEventListener("click", () => panzoom.fit());

// "Report a problem" opens a GitHub issue that already carries the knot being viewed.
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
    // a saved knot: the user's name leads (escaped: it is user text); what it is follows
    sub = name;
    name = s.base.label.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  }
  return [name, sub];
}

const DENSITY = ["Simple", "Advanced", "Full"];
function updateChrome(s: State) {
  app.dataset.density = String(s.density);
  app.dataset.view = s.view;
  const [name, sub] = titleFor(s);
  $("name").innerHTML = name;
  $("subtitle").textContent = sub;
  $("density").textContent = DENSITY[s.density];
  $("v3d").setAttribute("aria-pressed", String(s.view === "3d"));
  $("v2d").setAttribute("aria-pressed", String(s.view === "2d"));
  $("readout").hidden = s.density < 2;
  const h = `#${toHash(s)}`;
  if (location.hash !== h) {
    try {
      history.replaceState(null, "", h);
    } catch {
      /* some frames refuse; the hash is a convenience */
    }
  }
  document.title = `${$("name").textContent} · Knot Explorer`;
}

function cyclePreset(dir: 1 | -1) {
  const s = store.state;
  const cur = s.base.source.kind === "preset" ? s.base.source.name : s.base.provenance.kind === "table" ? s.base.provenance.name : null;
  let i = cur ? CURATED.indexOf(cur) : -1;
  i = i === -1 ? (dir === 1 ? 0 : CURATED.length - 1) : (i + dir + CURATED.length) % CURATED.length;
  store.loadPreset(CURATED[i]);
}

$("prev").addEventListener("click", () => cyclePreset(-1));
$("next").addEventListener("click", () => cyclePreset(1));
$("v3d").addEventListener("click", () => store.setView("3d"));
$("v2d").addEventListener("click", () => store.setView("2d"));
$("density").addEventListener("click", () => store.cycleDensity());
$("gear").addEventListener("click", () => settingsView.open());

window.addEventListener("keydown", (e) => {
  const t = e.target as HTMLElement;
  if (t.closest?.("dialog")) return;
  if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA") return;
  if ((e.key === "h" || e.key === "H") && !e.ctrlKey && !e.metaKey) {
    store.cycleDensity();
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
  } else if (e.key === "Escape") store.select(null);
  else if (e.key === "," && !e.ctrlKey && !e.metaKey) {
    settingsView.open();
    e.preventDefault();
  }
  else if (store.state.view === "2d" && !e.ctrlKey && !e.metaKey && !e.altKey) {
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
  const inset = phone.matches && store.state.density > 0 ? panelEl.getBoundingClientRect().height : 0;
  viewport.setBottomInset(Math.min(inset, (($("stage").clientHeight || 0) * 0.6)));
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
  updateChrome(s);
  if (prev && prev.density !== s.density) setTimeout(syncInset, 30);
  panel.update(s, prev);
  const effChanged = !prev || prev.base !== s.base || prev.cable !== s.cable;
  if (effChanged) submitInvariants();
  updateGeometry(s, prev);
  if (prev && prev.tube !== s.tube) {
    viewport.setTube(s.tube);
    if (s.cable.on) requestCable();
  }
  if (!prev || prev.view !== s.view || prev.base !== s.base || prev.selected !== s.selected || prev.cable !== s.cable) update2D(s);
}
store.subscribe(onState);

// ---------- settings: apply ----------
function applySettings(v: Settings, prev: Settings | null) {
  const root = document.documentElement;
  if (v.theme === "light") delete root.dataset.theme;
  else root.dataset.theme = v.theme;
  root.style.setProperty("--ui-scale", String(v.textScale));
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[v.theme]);
  setLimits(v.maxStrands, v.maxCrossings);
  viewport.setLook({ ...QUALITY[v.quality], shadows: v.shadows, ...SCENE_BY_THEME[v.theme] });
  readout.palette = pal();
  if (!prev) return;
  readout.palette = pal();
  if (prev.theme !== v.theme || prev.palette !== v.palette) {
    submitInvariants(); // re-renders the readout's colour swatches
    viewport.recolor(cableShown ? [pal()[0]] : colorsFor(drawn.ids));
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
    if (parsed) store.loadLink(parsed, k.name);
    else $("status").textContent = `Couldn't open "${k.name}".`;
  },
  settings,
  openSettings: () => settingsView.open(),
});
$("panel-body").insertBefore(library.el, $("panel-body").querySelector(".about"));

// ---------- resume ----------
let resumeTimer: ReturnType<typeof setTimeout> | null = null;
store.subscribe((s) => {
  library.knotChanged(toHash(s), $("name").textContent?.trim() || "");
  if (resumeTimer) clearTimeout(resumeTimer);
  resumeTimer = setTimeout(() => writeResume({ hash: toHash(s), view: s.view, density: s.density }), 400);
});

onState(store.state, null);
library.suggestName($("name").textContent?.trim() || "");
// the resumed knot drew without taking the page down: clear the crash guard
if (boot.use === "resume") setTimeout(() => writeBootFlag("ok"), 1500);


// load the table after the first paint, then refresh identification
const idle = (f: () => void) => ("requestIdleCallback" in window ? (window as unknown as { requestIdleCallback: (f: () => void) => void }).requestIdleCallback(f) : setTimeout(f, 300));
idle(() => {
  loadTableJson().then((t) => {
    inv.setTable(t);
    submitInvariants();
  });
});

// expose a tiny hook for automated checks
(window as unknown as { __knot: unknown }).__knot = { store, makeBraid, cable2 };
export type { Braid };
