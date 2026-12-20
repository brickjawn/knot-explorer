// Saved knots, export and import, resume and the boot crash-guard.
//
// A saved knot is only its definition: the same short token a shared link uses
// (such as "t-4-15-c-7" or "b-3-1-m2-1"), plus a name, a note and a timestamp.
// No meshes, no invariants, no chirality badge. Opening it goes through the same
// parser as a shared link and recomputes everything, so a hand-edited or hostile
// file can at worst describe a different knot, never inject a wrong invariant.
// The token also keeps large knots small: a cable of T(4, 15) is 255 crossings
// as a braid word but 10 characters as a token.

import { USER_MAX_CROSSINGS, USER_MAX_STRANDS } from "../engine/moves";
import { cable2 } from "../engine/constructions";
import { fromHash } from "./store";
import { sanitizeSettings, Settings, storage } from "./settings";

export interface SavedKnot {
  id: string;
  link: string; // share-link token; the only part that defines the knot
  n: number; // strands and crossings as built, recomputed from the token on load
  c: number;
  name: string;
  note: string;
  t: string; // ISO timestamp of the save
}

export const LIBRARY_KEY = "knot-explorer:library:v1";
export const RESUME_KEY = "knot-explorer:resume:v1";
export const BOOT_KEY = "knot-explorer:boot:v1";
export const SCHEMA = 2; // 2: knots stored as link tokens; schema 1 files (braid words) still import
export const MAX_IMPORT_BYTES = 1_000_000;
export const MAX_LIBRARY = 500;
const NAME_MAX = 60;
const NOTE_MAX = 500;

// ---------- validation ----------

function cleanText(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  // drop control characters; keep ordinary text, including other scripts
  return v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").trim().slice(0, max);
}

const enc = (g: number) => (g < 0 ? `m${-g}` : String(g));

/** The token for a plain braid word, as in a shared link. */
export function braidLink(n: number, word: number[]): string {
  return `b-${n}-${word.map(enc).join("-") || "e"}`;
}

/**
 * A valid record or null. A schema 1 record (n and word) is checked against the
 * strand count and the ceilings, then converted to a token. Every token must
 * parse exactly as a shared link would; strand and crossing counts are recomputed.
 */
export function validateKnot(raw: unknown): SavedKnot | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  let link: string;
  if (typeof r.link === "string") {
    if (!/^[A-Za-z0-9-]{1,120}$/.test(r.link)) return null;
    link = r.link;
  } else {
    const n = r.n;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > USER_MAX_STRANDS) return null;
    if (!Array.isArray(r.word) || r.word.length > USER_MAX_CROSSINGS) return null;
    const word: number[] = [];
    for (const g of r.word) {
      if (typeof g !== "number" || !Number.isInteger(g) || g === 0 || Math.abs(g) > n - 1) return null;
      word.push(g);
    }
    link = braidLink(n, word);
  }
  const parsed = fromHash(link);
  if (!parsed) return null;
  const built = parsed.cable?.on ? cable2(parsed.base.braid, parsed.cable.q) : parsed.base.braid;
  const t = typeof r.t === "string" && !Number.isNaN(Date.parse(r.t)) ? new Date(r.t).toISOString() : new Date(0).toISOString();
  const id = typeof r.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(r.id) ? r.id : newId();
  return { id, link, n: built.n, c: built.word.length, name: cleanText(r.name, NAME_MAX) || "untitled", note: cleanText(r.note, NOTE_MAX), t };
}

export function newId(): string {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

const sameKnot = (a: SavedKnot, b: SavedKnot) => a.link === b.link && a.name === b.name && a.note === b.note;

export interface MergeReport {
  added: number;
  duplicates: number;
  renamed: number; // same id, different content: kept both under a new id
  dropped: number; // past the library size limit
}

/** Merge incoming into existing. Never overwrites or removes an existing record. */
export function mergeLibrary(existing: SavedKnot[], incoming: SavedKnot[]): { library: SavedKnot[]; report: MergeReport } {
  const out = existing.slice();
  const byId = new Map(out.map((k) => [k.id, k]));
  const report: MergeReport = { added: 0, duplicates: 0, renamed: 0, dropped: 0 };
  for (const k of incoming) {
    if (out.some((e) => sameKnot(e, k))) {
      report.duplicates++;
      continue;
    }
    if (out.length >= MAX_LIBRARY) {
      report.dropped++;
      continue;
    }
    let rec = k;
    if (byId.has(k.id)) {
      rec = { ...k, id: newId() };
      report.renamed++;
    }
    out.push(rec);
    byId.set(rec.id, rec);
    report.added++;
  }
  return { library: out, report };
}

// ---------- export and import ----------

export interface ExportFile {
  app: "knot-explorer";
  schema: number;
  exported: string;
  settings: Settings;
  library: SavedKnot[];
}

export function makeExport(settings: Settings, library: SavedKnot[]): ExportFile {
  return { app: "knot-explorer", schema: SCHEMA, exported: new Date().toISOString(), settings, library };
}

export type ParsedImport =
  | { ok: true; knots: SavedKnot[]; invalid: number; settings: Settings | null }
  | { ok: false; error: string };

/** Parse and validate an export file. Nothing here touches storage. */
export function parseImport(text: string): ParsedImport {
  if (text.length > MAX_IMPORT_BYTES) return { ok: false, error: "That file is larger than 1 MB, which is too big to be a Knot Explorer export." };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't valid JSON." };
  }
  if (!data || typeof data !== "object" || (data as { app?: unknown }).app !== "knot-explorer") {
    return { ok: false, error: "That file isn't a Knot Explorer export." };
  }
  const d = data as Record<string, unknown>;
  if (typeof d.schema !== "number" || !Number.isInteger(d.schema) || d.schema < 1) return { ok: false, error: "The file has no valid schema version." };
  if (d.schema > SCHEMA) return { ok: false, error: `The file comes from a newer version of Knot Explorer (schema ${d.schema}). Reload the app to update, then try again.` };
  const list = Array.isArray(d.library) ? d.library : [];
  const knots: SavedKnot[] = [];
  let invalid = 0;
  for (const raw of list.slice(0, MAX_LIBRARY * 2)) {
    const k = validateKnot(raw);
    if (k) knots.push(k);
    else invalid++;
  }
  invalid += Math.max(0, list.length - MAX_LIBRARY * 2);
  const settings = d.settings && typeof d.settings === "object" ? sanitizeSettings(d.settings) : null;
  return { ok: true, knots, invalid, settings };
}

// ---------- storage ----------

export function loadLibrary(): SavedKnot[] {
  const st = storage();
  if (!st) return [];
  try {
    const raw = JSON.parse(st.getItem(LIBRARY_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.map(validateKnot).filter((k): k is SavedKnot => k !== null) : [];
  } catch {
    return [];
  }
}

export function saveLibrary(lib: SavedKnot[]): boolean {
  const st = storage();
  if (!st) return false;
  try {
    st.setItem(LIBRARY_KEY, JSON.stringify(lib));
    return true;
  } catch {
    return false; // quota or refusal
  }
}

/** Ask the browser not to evict our data. Resolves to whether it agreed. */
export async function requestPersistence(): Promise<boolean | null> {
  try {
    if (!navigator.storage?.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

// ---------- resume and the crash guard ----------

export interface Resume {
  hash: string; // the same token as the shareable link
  view: "3d" | "2d";
  density: 0 | 1 | 2;
}

export function sanitizeResume(raw: unknown): Resume | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.hash !== "string" || r.hash.length > 400 || !/^[A-Za-z0-9_.-]*$/.test(r.hash)) return null;
  return {
    hash: r.hash,
    view: r.view === "2d" ? "2d" : "3d",
    density: r.density === 0 || r.density === 1 || r.density === 2 ? r.density : 1,
  };
}

export type BootDecision =
  | { use: "link" } // a shared link wins
  | { use: "resume"; resume: Resume }
  | { use: "default"; skippedAfterCrash: boolean };

/**
 * What to open at start. `bootFlag` is what the last launch left: "pending" means
 * it started restoring and never reported that it finished.
 */
export function decideBoot(hasLinkHash: boolean, resume: Resume | null, bootFlag: string | null): BootDecision {
  if (hasLinkHash) return { use: "link" };
  if (!resume) return { use: "default", skippedAfterCrash: false };
  if (bootFlag === "pending") return { use: "default", skippedAfterCrash: true };
  return { use: "resume", resume };
}

export function readResume(): Resume | null {
  const st = storage();
  if (!st) return null;
  try {
    return sanitizeResume(JSON.parse(st.getItem(RESUME_KEY) ?? "null"));
  } catch {
    return null;
  }
}

export function writeResume(r: Resume): void {
  try {
    storage()?.setItem(RESUME_KEY, JSON.stringify(r));
  } catch {
    /* resume is a convenience */
  }
}

export function readBootFlag(): string | null {
  try {
    return storage()?.getItem(BOOT_KEY) ?? null;
  } catch {
    return null;
  }
}

export function writeBootFlag(v: "pending" | "ok"): void {
  try {
    storage()?.setItem(BOOT_KEY, v);
  } catch {
    /* ignore */
  }
}
