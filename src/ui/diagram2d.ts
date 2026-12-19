// 2D braid diagram. Strands run top to bottom and return on the
// right as nested closure arcs. For a positive generator the strand coming from
// the right passes over: with strands oriented downward that is a right-handed
// (positive) crossing, matching the engine and the 3D view.
// Tapping a crossing selects that generator. Components get distinct colours and
// dash patterns, so they can be told apart without colour.

import type { Braid } from "../engine/braid";
import { componentOfStrand } from "../engine/braid";

const DX = 52; // strand spacing
const DY = 46; // row height
const PAD = 28;
const DASH = ["", "7 5", "2 5", "10 4 2 4", "4 3", "12 6"];

/** Natural on-screen size of the diagram, in CSS px, before any zoom. */
const UNIT = 0.9;

export function renderDiagram(
  host: HTMLElement,
  b: Braid,
  selected: number | null,
  onPick: (index: number) => void,
  palette: readonly string[],
  labelScale = 1,
): { svg: SVGSVGElement; w: number; h: number } {
  const n = b.n;
  const word = Array.from(b.word);
  const rows = Math.max(word.length, 1);
  const top = PAD + 10, bottom = top + rows * DY;
  const xs = (k: number) => PAD + k * DX;
  const right = xs(n - 1);
  const arcGap = 22;
  const W = right + arcGap * (n + 1) + PAD;
  const H = bottom + PAD + 14;
  const comp = componentOfStrand(b);
  const at = Array.from({ length: n }, (_, k) => k); // at[position] = starting strand
  const colour = (strand: number) => palette[comp[strand] % palette.length];
  const dash = (strand: number) => DASH[comp[strand] % DASH.length];

  const under: string[] = [];
  const over: string[] = [];
  const hits: string[] = [];
  const seg = (d: string, strand: number, list: string[], halo = false) => {
    if (halo) list.push(`<path d="${d}" fill="none" stroke="var(--paper)" stroke-width="11" stroke-linecap="round"/>`);
    list.push(`<path d="${d}" fill="none" stroke="${colour(strand)}" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="${dash(strand)}"/>`);
  };

  word.forEach((g, r) => {
    const y0 = top + r * DY, y1 = y0 + DY;
    const i = Math.abs(g) - 1;
    for (let p = 0; p < n; p++) {
      if (p === i || p === i + 1) continue;
      seg(`M${xs(p)},${y0} L${xs(p)},${y1}`, at[p], under);
    }
    const left = at[i], rightS = at[i + 1];
    const ym = (y0 + y1) / 2;
    const dLR = `M${xs(i)},${y0} C${xs(i)},${ym} ${xs(i + 1)},${ym} ${xs(i + 1)},${y1}`; // left strand goes right
    const dRL = `M${xs(i + 1)},${y0} C${xs(i + 1)},${ym} ${xs(i)},${ym} ${xs(i)},${y1}`; // right strand goes left
    // positive: the strand coming from the right (i+1 -> i) is over
    const pos = g > 0;
    const sel = selected === r;
    if (pos) {
      seg(dLR, left, under);
      seg(dRL, rightS, over, true);
    } else {
      seg(dRL, rightS, under);
      seg(dLR, left, over, true);
    }
    const cx = (xs(i) + xs(i + 1)) / 2;
    hits.push(
      `<rect class="hit" data-i="${r}" x="${cx - DX / 2 - 4}" y="${y0}" width="${DX + 8}" height="${DY}" rx="8" fill="${sel ? "color-mix(in srgb, var(--accent) 15%, transparent)" : "transparent"}" stroke="${sel ? "var(--accent)" : "none"}" stroke-width="1.2"/>`,
    );
    [at[i], at[i + 1]] = [at[i + 1], at[i]];
  });
  if (word.length === 0) for (let p = 0; p < n; p++) seg(`M${xs(p)},${top} L${xs(p)},${bottom}`, at[p], under);

  // closure arcs: bottom of position p back to top of position p, nested on the right
  for (let p = 0; p < n; p++) {
    const ox = right + arcGap * (n - p);
    const strand = at[p];
    const d = `M${xs(p)},${bottom} C${xs(p)},${bottom + 16 + 8 * (n - p)} ${ox},${bottom + 16 + 8 * (n - p)} ${ox},${bottom - 10} L${ox},${top + 10} C${ox},${top - 16 - 8 * (n - p)} ${xs(p)},${top - 16 - 8 * (n - p)} ${xs(p)},${top}`;
    seg(d, strand, under);
  }
  // generator labels on the left
  const labels = word.map((g, r) => {
    const y = top + r * DY + DY / 2 + 4;
    return `<text x="${PAD - 4}" y="${y}" font-family="var(--mono)" font-size="${12 * labelScale}" fill="var(--ink-faint)" text-anchor="end">σ<tspan font-size="${9 * labelScale}" dy="${3 * labelScale}">${Math.abs(g)}</tspan>${g < 0 ? `<tspan font-size="${9 * labelScale}" dy="${-8 * labelScale}">−1</tspan>` : ""}</text>`;
  });

  const w = (W + 24) * UNIT, h = (H + 40) * UNIT;
  host.innerHTML = `<svg viewBox="0 ${-20} ${W + 24} ${H + 40}" width="${w}" height="${h}" role="img" aria-label="Braid diagram with ${n} strands and ${word.length} crossings">
    <g transform="translate(30,0)">${under.join("")}${over.join("")}${hits.join("")}</g>
    <g>${labels.join("")}</g>
  </svg>`;
  host.querySelectorAll<SVGRectElement>("rect.hit").forEach((el) =>
    el.addEventListener("click", () => onPick(Number(el.dataset.i))),
  );
  return { svg: host.querySelector("svg")!, w, h };
}
