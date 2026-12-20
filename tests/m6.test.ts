// M6: settings, library, import and the boot decision.
import { DEFAULTS, paletteFor, RANGES, sanitizeSettings, PALETTES_BY_THEME } from "../src/ui/settings";
import { decideBoot, makeExport, mergeLibrary, parseImport, sanitizeResume, validateKnot, SavedKnot, MAX_LIBRARY } from "../src/ui/library";
import { LIMITS, setLimits, USER_MAX_CROSSINGS, USER_MAX_STRANDS, insertGenerator } from "../src/engine/moves";
import { makeBraid } from "../src/engine/braid";

describe("settings are clamped to hard ceilings", () => {
  it("returns defaults for junk", () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULTS);
    expect(sanitizeSettings("x")).toEqual(DEFAULTS);
    expect(sanitizeSettings({ theme: "neon", quality: 7, shadows: "yes" })).toEqual(DEFAULTS);
  });
  it("never exceeds a ceiling or drops below a floor", () => {
    const s = sanitizeSettings({ jonesBudget: 1e12, signatureMax: 9999, maxStrands: 99, maxCrossings: 1e6, relaxSteps: 1e9, textScale: 50 });
    expect(s.jonesBudget).toBe(RANGES.jonesBudget[1]);
    expect(s.signatureMax).toBe(RANGES.signatureMax[1]);
    expect(s.maxStrands).toBe(USER_MAX_STRANDS);
    expect(s.maxCrossings).toBe(USER_MAX_CROSSINGS);
    expect(s.relaxSteps).toBe(2500);
    expect(s.textScale).toBe(1.4);
    const lo = sanitizeSettings({ jonesBudget: -5, relaxSteps: 0, textScale: 0 });
    expect(lo.jonesBudget).toBe(RANGES.jonesBudget[0]);
    expect(lo.relaxSteps).toBe(500);
    expect(lo.textScale).toBe(0.85);
  });
  it("rejects NaN, Infinity and numeric strings it can't read; drops unknown keys", () => {
    const s = sanitizeSettings({ jonesBudget: NaN, signatureMax: Infinity, maxStrands: "4", evil: "<script>" });
    expect(s.jonesBudget).toBe(DEFAULTS.jonesBudget);
    expect(s.signatureMax).toBe(DEFAULTS.signatureMax);
    expect(s.maxStrands).toBe(4);
    expect("evil" in s).toBe(false);
  });
  it("every theme and palette has eight distinct colours", () => {
    for (const t of Object.values(PALETTES_BY_THEME)) for (const p of Object.values(t)) expect(new Set(p).size).toBe(8);
    expect(paletteFor({ theme: "dark", palette: "standard" })[0]).toBe("#E7E1D4");
  });
  it("lowered limits block building but never rise above the ceilings", () => {
    setLimits(3, 12);
    expect(insertGenerator(makeBraid(3, Array(12).fill(1)), 0, 1)).toBeNull();
    setLimits(100, 1000);
    expect(LIMITS).toEqual({ strands: USER_MAX_STRANDS, crossings: USER_MAX_CROSSINGS });
  });
});

describe("saved knots hold only a definition", () => {
  const ok = { id: "abc", n: 3, word: [1, -2, 1], name: "mine", note: "n", t: "2026-12-19T10:00:00Z" };
  it("converts a schema 1 record to a link token and recomputes its size", () => {
    expect(validateKnot(ok)).toEqual({ id: "abc", link: "b-3-1-m2-1", n: 3, c: 3, name: "mine", note: "n", t: "2026-12-19T10:00:00.000Z" });
  });
  it("keeps large knots as short tokens: a cable of T(4, 15)", () => {
    const k = validateKnot({ id: "big", link: "t-4-15-c-7", name: "cable", t: "2026-12-20T00:00:00Z" })!;
    expect(k.n).toBe(8);
    expect(k.c).toBeGreaterThan(48); // over the building limit, still saved and reopened
  });
  it("rejects schema 1 words that don't fit the strand count or the ceilings", () => {
    expect(validateKnot({ ...ok, word: [3] })).toBeNull(); // sigma_3 needs 4 strands
    expect(validateKnot({ ...ok, word: [0] })).toBeNull();
    expect(validateKnot({ ...ok, word: [1.5] })).toBeNull();
    expect(validateKnot({ ...ok, n: 9 })).toBeNull();
    expect(validateKnot({ ...ok, word: Array(49).fill(1) })).toBeNull();
    expect(validateKnot({ ...ok, word: "1,2" })).toBeNull();
  });
  it("rejects tokens that a shared link would reject", () => {
    for (const link of ["t-100-1000", "t-4-0", "p-99-1", "b-9-1", "b-3-5", "<script>", "", "b-3-1-c-2"]) {
      const k = validateKnot({ link, name: "x" });
      if (link === "b-3-1-c-2") expect(k?.link).toBe("b-3-1-c-2"); // an even q is ignored, as in a link
      else expect(k).toBeNull();
    }
  });
  it("strips extra fields such as precomputed invariants, and cleans text", () => {
    const k = validateKnot({ ...ok, jones: [[0, "1"]], chirality: "amphicheiral", c: 999, name: "a\u0000b".padEnd(200, "x") })!;
    expect(Object.keys(k).sort()).toEqual(["c", "id", "link", "n", "name", "note", "t"]);
    expect(k.c).toBe(3);
    expect(k.name.length).toBe(60);
    expect(k.name.includes("\u0000")).toBe(false);
  });
  it("replaces an unsafe id", () => {
    expect(validateKnot({ ...ok, id: '"><img src=x>' })!.id).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("import merges, never overwrites", () => {
  const a: SavedKnot = { id: "a", link: "b-2-1-1-1", n: 2, c: 3, name: "trefoil", note: "", t: "2026-01-01T00:00:00.000Z" };
  const b: SavedKnot = { id: "b", link: "t-4-15-c-7", n: 8, c: 263, name: "big cable", note: "", t: "2026-01-02T00:00:00.000Z" };
  it("skips exact duplicates and keeps both on an id clash", () => {
    const clash = { ...b, id: "a" };
    const { library, report } = mergeLibrary([a], [a, clash]);
    expect(report).toEqual({ added: 1, duplicates: 1, renamed: 1, dropped: 0 });
    expect(library[0]).toBe(a);
    expect(library[1].id).not.toBe("a");
  });
  it("stops at the size limit", () => {
    const many = Array.from({ length: MAX_LIBRARY + 3 }, (_, i) => ({ ...a, id: `k${i}`, name: `k${i}` }));
    const { library, report } = mergeLibrary([], many);
    expect(library.length).toBe(MAX_LIBRARY);
    expect(report.dropped).toBe(3);
  });
  it("round-trips an export", () => {
    const file = JSON.stringify(makeExport({ ...DEFAULTS, theme: "dark" }, [a, b]));
    const p = parseImport(file);
    expect(p.ok && p.knots).toEqual([a, b]);
    expect(p.ok && p.settings?.theme).toBe("dark");
  });
  it("refuses other files, newer schemas and oversized input", () => {
    expect(parseImport("{").ok).toBe(false);
    expect(parseImport(JSON.stringify({ app: "other", schema: 1 })).ok).toBe(false);
    const newer = parseImport(JSON.stringify({ app: "knot-explorer", schema: 3, library: [] }));
    expect(newer.ok === false && newer.error).toMatch(/newer version/);
    expect(parseImport(" ".repeat(1_000_001)).ok).toBe(false);
  });
  it("counts invalid records and clamps imported settings", () => {
    const p = parseImport(JSON.stringify({ app: "knot-explorer", schema: 1, settings: { jonesBudget: 1e15 }, library: [a, { n: 2, word: [5] }, "x"] }));
    expect(p.ok && p.invalid).toBe(2);
    expect(p.ok && p.settings?.jonesBudget).toBe(RANGES.jonesBudget[1]);
  });
});

describe("boot: link, resume, crash guard", () => {
  const r = sanitizeResume({ hash: "p-4-1", view: "2d", density: 2 })!;
  it("a shared link beats resume", () => expect(decideBoot(true, r, null)).toEqual({ use: "link" }));
  it("resumes when the last launch finished", () => expect(decideBoot(false, r, "ok")).toEqual({ use: "resume", resume: r }));
  it("skips resume after a launch that never finished", () =>
    expect(decideBoot(false, r, "pending")).toEqual({ use: "default", skippedAfterCrash: true }));
  it("rejects a resume record with unexpected characters", () => {
    expect(sanitizeResume({ hash: "p-3-1<script>" })).toBeNull();
    expect(sanitizeResume({ hash: "b-3-1-m2", view: "x", density: 9 })).toEqual({ hash: "b-3-1-m2", view: "3d", density: 1 });
  });
});
