// Display formatting: polynomials with superscripts, generator names, preset names.

import type { Laurent } from "../engine/laurent";

const SUP: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻", "/": "ᐟ",
};
const SUB: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉" };

export const sup = (s: string) => [...s].map((c) => SUP[c] ?? c).join("");
export const sub = (s: string) => [...s].map((c) => SUB[c] ?? c).join("");

/**
 * Pretty polynomial. `unit` 2 means keys are doubled exponents (half-integer powers).
 * Highest power first, the way Jones and Alexander are usually written.
 */
export function poly(p: Laurent, v = "t", unit = 1): string {
  if (p.isZero()) return "0";
  const terms = p.entries().reverse();
  return terms
    .map(([k, c], i) => {
      const neg = c < 0n;
      const a = neg ? -c : c;
      let e: string;
      if (k % unit === 0) e = String(k / unit);
      else e = `${k}/${unit}`;
      let m: string;
      if (k === 0) m = String(a);
      else {
        const base = e === "1" ? v : `${v}${sup(e)}`;
        m = a === 1n ? base : `${a}${base}`;
      }
      if (i === 0) return neg ? `−${m}` : m;
      return neg ? ` − ${m}` : ` + ${m}`;
    })
    .join("");
}

export function gen(g: number): string {
  return `σ${sub(String(Math.abs(g)))}${g < 0 ? "⁻¹" : ""}`;
}

/** KnotInfo "11n_34" -> "11n34"; Rolfsen names stay. */
export function knotName(name: string): string {
  return name.replace(/^(\d+[an])_(\d+)$/, "$1$2");
}

/** Pretty Rolfsen-style subscript: "5_2" -> "5₂", "11n_34" -> "11n₃₄". */
export function knotLabel(name: string): string {
  const m = name.match(/^(\d+)([an]?)_(\d+)$/);
  if (!m) return name;
  return `${m[1]}${m[2]}${sub(m[3])}`;
}

export const COMMON_NAMES: Record<string, string> = {
  "0_1": "unknot",
  "3_1": "trefoil",
  "4_1": "figure-eight",
  "5_1": "cinquefoil, T(2,5)",
  "5_2": "three-twist knot",
  "6_1": "stevedore",
  "7_1": "T(2,7)",
  "7_4": "endless knot",
  "8_17": "negative amphicheiral",
  "8_19": "T(3,4)",
  "8_20": "",
  "9_42": "chiral, symmetric Jones",
  "10_48": "chirality invisible to σ and V",
  "10_124": "T(3,5)",
  "10_132": "shares Δ with 5₁",
  "11n_34": "Conway knot",
  "11n_42": "Kinoshita-Terasaka",
  "12n_242": "pretzel P(−2,3,7)",
};

const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** HTML label with a real subscript: "8_19" -> 8<sub>19</sub>, "11n_34" -> 11n<sub>34</sub>. */
export function knotHTML(name: string): string {
  const m = name.match(/^(\d+)([an]?)_(\d+)$/);
  if (!m) return escHtml(name);
  return `${m[1]}${m[2]}<sub>${m[3]}</sub>`;
}

/** Generator as HTML: sigma with a real subscript and an inverse superscript. */
export function genHTML(g: number): string {
  return `σ<sub>${Math.abs(g)}</sub>${g < 0 ? "<sup>−1</sup>" : ""}`;
}

/** Signed integer with a true minus sign. */
export const num = (x: number | bigint) => (Number(x) < 0 ? `−${-Number(x)}` : String(x));
