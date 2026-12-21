// User settings. Every value is clamped to a range with a hard ceiling,
// whether it comes from the UI, from localStorage or from an imported file, so no
// setting can push the app past the limits the engine was checked at. Performance
// settings only trade quality for speed; none of them touches the crossing-safe
// guard in the relaxation.

import { USER_MAX_CROSSINGS, USER_MAX_STRANDS } from "../engine/moves";

export type Theme = "light" | "dark" | "contrast";
export type PaletteKind = "standard" | "colorblind";
export type Quality = "high" | "balanced" | "low";

export interface Settings {
  theme: Theme;
  palette: PaletteKind;
  textScale: number;
  quality: Quality;
  shadows: boolean;
  relaxSteps: number;
  jonesBudget: number;
  signatureMax: number;
  maxStrands: number;
  maxCrossings: number;
}

/** Ranges: [min, max, step]. The max of each is the hard ceiling. */
export const RANGES = {
  textScale: [0.85, 1.4, 0.05],
  relaxSteps: [500, 2500, 100], // 2500 is MAX_STEPS in relax.ts
  jonesBudget: [1e6, 6e7, 1e6], // 4x the interim budget; the 4 s worker timeout still applies
  signatureMax: [40, 200, 10],
  maxStrands: [3, USER_MAX_STRANDS, 1],
  maxCrossings: [12, USER_MAX_CROSSINGS, 2],
} as const satisfies Record<string, readonly [number, number, number]>;

export const DEFAULTS: Settings = {
  theme: "light",
  palette: "standard",
  textScale: 1,
  quality: "high",
  shadows: true,
  relaxSteps: 2500,
  jonesBudget: 1.5e7,
  signatureMax: 160,
  maxStrands: USER_MAX_STRANDS,
  maxCrossings: USER_MAX_CROSSINGS,
};

const THEMES: readonly Theme[] = ["light", "dark", "contrast"];
const PALETTES: readonly PaletteKind[] = ["standard", "colorblind"];
const QUALITIES: readonly Quality[] = ["high", "balanced", "low"];

function num(v: unknown, key: keyof typeof RANGES): number {
  const [lo, hi, step] = RANGES[key];
  const d = DEFAULTS[key] as number;
  const x = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(x)) return d;
  const snapped = lo + Math.round((Math.min(hi, Math.max(lo, x)) - lo) / step) * step;
  return Math.min(hi, Math.max(lo, Number(snapped.toFixed(4))));
}

function pick<T extends string>(v: unknown, allowed: readonly T[], d: T): T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : d;
}

/** Any input in, a valid Settings out. Unknown keys are dropped. */
export function sanitizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    theme: pick(r.theme, THEMES, DEFAULTS.theme),
    palette: pick(r.palette, PALETTES, DEFAULTS.palette),
    textScale: num(r.textScale, "textScale"),
    quality: pick(r.quality, QUALITIES, DEFAULTS.quality),
    shadows: typeof r.shadows === "boolean" ? r.shadows : DEFAULTS.shadows,
    relaxSteps: num(r.relaxSteps, "relaxSteps"),
    jonesBudget: num(r.jonesBudget, "jonesBudget"),
    signatureMax: num(r.signatureMax, "signatureMax"),
    maxStrands: num(r.maxStrands, "maxStrands"),
    maxCrossings: num(r.maxCrossings, "maxCrossings"),
  };
}

/** Render knobs for each quality level: pixel-ratio cap, tube sides, samples per point, shadow map. */
export const QUALITY = {
  high: { pixelRatio: 2, radial: 14, perPoint: 5, shadowMap: 1024 },
  balanced: { pixelRatio: 1.5, radial: 10, perPoint: 4, shadowMap: 1024 },
  low: { pixelRatio: 1, radial: 7, perPoint: 3, shadowMap: 512 },
} as const;

// ---------- colours ----------

/** Component colours per theme and palette. Index 0 is the knot ink. */
export const PALETTES_BY_THEME: Record<Theme, Record<PaletteKind, readonly string[]>> = {
  light: {
    standard: ["#1E3550", "#B5562D", "#6B7A3A", "#6E4A6B", "#2F6F73", "#8A6A2F", "#5B4B8A", "#3D3D3D"],
    // Okabe-Ito hues, darkened where needed to hold up on paper
    colorblind: ["#1E3550", "#C85200", "#0072B2", "#007A5A", "#B4569A", "#A66F00", "#3C8DBC", "#5A5A5A"],
  },
  dark: {
    standard: ["#E7E1D4", "#E58B5E", "#A9B86F", "#C69BC2", "#6FB6B9", "#D6B06C", "#A99CE6", "#B4B4B4"],
    colorblind: ["#E7E1D4", "#E69F00", "#56B4E9", "#21B88C", "#E08FC4", "#F0E442", "#FF7F50", "#A0A0A0"],
  },
  contrast: {
    standard: ["#000000", "#A33A00", "#2F5200", "#6B1A68", "#005A70", "#6E4A00", "#3A2A8A", "#4A4A4A"],
    colorblind: ["#000000", "#A84300", "#005A99", "#006047", "#8F2D78", "#7A5200", "#1F6E9E", "#4A4A4A"],
  },
};

/** Colours the 3D scene needs, which CSS variables can't reach. */
export const SCENE_BY_THEME: Record<Theme, { ghost: string; shadow: number; surfaceFront: string; surfaceBack: string }> = {
  light: { ghost: "#8794A3", shadow: 0.13, surfaceFront: "#E9B48F", surfaceBack: "#9FB3C9" },
  dark: { ghost: "#7E8794", shadow: 0.32, surfaceFront: "#C98B66", surfaceBack: "#6F87A3" },
  contrast: { ghost: "#5A5A5A", shadow: 0.18, surfaceFront: "#E59A6A", surfaceBack: "#7E9CC0" },
};

export const THEME_COLOR: Record<Theme, string> = { light: "#F3EFE6", dark: "#1B2027", contrast: "#FFFFFF" };

export function paletteFor(s: Pick<Settings, "theme" | "palette">): readonly string[] {
  return PALETTES_BY_THEME[s.theme][s.palette];
}

/** High-contrast distinct arc colors for Fox p-colorings in 3D view. */
const FOX_BASE: Record<Theme, Record<PaletteKind, readonly string[]>> = {
  light: {
    standard: ["#C83E2B", "#1D5FB8", "#2B8A3E", "#8A3AB9", "#D97706", "#0D7D82", "#B8296B"],
    colorblind: ["#D55E00", "#0072B2", "#009E73", "#CC79A7", "#E69F00", "#56B4E9", "#333333"],
  },
  dark: {
    standard: ["#F97066", "#60A5FA", "#4ADE80", "#C084FC", "#FBBF24", "#2DD4BF", "#F472B6"],
    colorblind: ["#FB923C", "#56B4E9", "#34D399", "#F472B6", "#FACC15", "#93C5FD", "#E2E8F0"],
  },
  contrast: {
    standard: ["#B81400", "#0044AA", "#006622", "#6A0099", "#9A4E00", "#005E66", "#99004D"],
    colorblind: ["#B83800", "#004B87", "#006644", "#8A1D6B", "#8A5600", "#006E99", "#000000"],
  },
};

export function foxArcPalette(s: Pick<Settings, "theme" | "palette">, p: number): string[] {
  const base = FOX_BASE[s.theme][s.palette];
  if (p <= base.length) return base.slice(0, p);
  const out = [...base];
  const dark = s.theme === "dark";
  const l = dark ? 68 : s.theme === "contrast" ? 34 : 44;
  const sat = s.theme === "contrast" ? 90 : 74;
  for (let i = base.length; i < p; i++) {
    const hue = Math.round(((i * 137.508) % 360));
    out.push(hslToHex(hue, sat, l));
  }
  return out;
}

function hslToHex(h: number, s: number, l: number): string {
  const sl = s / 100;
  const ll = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sl * Math.min(ll, 1 - ll);
  const f = (n: number) => ll - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const hex = (x: number) => Math.round(255 * x).toString(16).padStart(2, "0");
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`;
}

// ---------- storage ----------

export const SETTINGS_KEY = "knot-explorer:settings:v1";

/** localStorage, or null where the browser refuses it (some embeds, private modes). */
export function storage(): Storage | null {
  try {
    const s = window.localStorage;
    const k = "knot-explorer:probe";
    s.setItem(k, "1");
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
}

export function loadSettings(): Settings {
  const st = storage();
  if (!st) return { ...DEFAULTS };
  try {
    return sanitizeSettings(JSON.parse(st.getItem(SETTINGS_KEY) ?? "{}"));
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s: Settings): boolean {
  const st = storage();
  if (!st) return false;
  try {
    st.setItem(SETTINGS_KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

type Listener = (s: Settings, prev: Settings) => void;

/** Holds the current settings, persists every change, and notifies listeners. */
export class SettingsStore {
  private listeners: Listener[] = [];
  constructor(public value: Settings) {}
  subscribe(f: Listener): void {
    this.listeners.push(f);
  }
  update(patch: Partial<Settings>): void {
    const prev = this.value;
    this.value = sanitizeSettings({ ...prev, ...patch });
    saveSettings(this.value);
    for (const f of this.listeners) f(this.value, prev);
  }
  reset(): void {
    this.update({ ...DEFAULTS });
  }
}
