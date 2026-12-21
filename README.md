# Knot Explorer

[![Test and deploy](https://github.com/crocboot/knot-explorer/actions/workflows/pages.yml/badge.svg)](https://github.com/crocboot/knot-explorer/actions/workflows/pages.yml)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-1E3550.svg)](LICENSE)

**Try it: https://crocboot.github.io/knot-explorer/**

An interactive knot theory studio and Periodic Table of Knots. A knot sits on a full-bleed 3D canvas as a smooth tube you can turn in your hands. Edit its braid word and watch the invariants respond: some change, some refuse to, and that difference is most of knot theory.

![The trefoil in the full-bleed 3D studio workbench, with the live Identify pill, layer chips, bottom-left invariants HUD, and collapsible inspector rail](docs/img/desktop-trefoil.png)

## Features

- **Full-bleed 3D studio & Periodic Table switcher.** A slim top bar switches between **Workbench** and **Periodic Table**, with global **Quick-Jump search** (`/` or `Ctrl+K`) across all **2,978 prime knots up to 12 crossings**, plus 1-click theme switching and settings.
- **Periodic Table of Knots (`0–9` crossings, 85 silhouette tiles):**
  - Minimal precomputed knot silhouettes with over/under crossing gaps on every tile.
  - A dedicated visual column gap separates the non-alternating knots `8₁₉–8₂₁` (row 8) and `9₄₂–9₄₉` (row 9) from the alternating block.
  - Four high-contrast interactive lenses tuned for both Paper and Calm Dark themes: **Family** (Unknot, Torus, Twist, Alternating, Non-alternating), **Chirality**, **Fox *p*-coloring**, and **Heatmap** (`det(K)`, `|σ|`, genus `g`, braid index).
  - An expandable **10–12 crossings explorer** below row 9 covers the remaining 2,893 prime knots.
- **Slide-over Knot Cards & side-by-side `+ Compare`:**
  - Click any table tile, Identify match, or Quick-Jump hit to open a stat-card drawer with silhouette, invariants, Fox *p*-colorings, `Δ(t)`, `∇(z)`, `V(t)`, and minimal braid word.
  - Click **`+ Compare`** to split the drawer into two side-by-side cards (for example `5₁` vs `5₂`, or `5₁` vs `10₁₃₂`) with `=` / `≠` row diffing.
- **Independent 3D view layers:**
  - Toggle **`Seifert surface`** and **`p-color arcs`** independently—or together—directly on the 3D canvas.
- **Live 4-outcome Identify pill:**
  - Floating top-left in the Workbench, classifying live braids into **Prime**, **Composite** (connected-sum factorizations such as the square knot `3₁ # mirror 3₁` and granny knot `3₁ # 3₁`), **Link**, or **Unresolved**.
  - Expands an inline popover with actions to **Highlight on Table**, open a **Knot Card**, or **Compare** candidates/factors. Identification always reports *"invariants match"*, never *"this is"*.
- **Collapsible right-hand inspector rail:**
  - Interactive braid word strip and text loader (`1,1,-2` or `s1 s1 S2`).
  - Single-row green equivalence moves (**Twist R1**, **Poke R2**, **Slide R3**, **Rotate**) and single-row orange edits (**Flip**, **Delete**, **Insert**, **Mirror**), with compact inline hover/focus hints when a move is unavailable.
  - Collapsible sections for **Torus `T(p, q)` & Presets**, **Constructions** (connected sum, `K # mirror K`, `(2, q)` cables), **Display** thickness, and **Saved Knots**.
- **Floating bottom-left invariants HUD:**
  - Chirality badge (claiming only what it can prove), diagram counts, Alexander `Δ(t)` and Conway `∇(z)`, Jones `V(t)`, signature `σ`, determinant `det`, dividing-primes-only **Fox *p*-colorings** (e.g. `p = 3 (9 colorings)`), linking numbers for links, and a clearly labeled **diagram genus bound** `g ≤ …`.
- **2D braid diagram** alongside the 3D view, with colour and dash patterns for link components. Pinch, drag and scroll to zoom and move.
- **Shareable links & Saved Knots:** the address bar always holds the current knot. Save knots with a name and note, export/import as JSON, and install offline as a PWA.
- **Themes & accessibility:** Paper (light), Calm Dark, and High Contrast themes, a colourblind-safe palette, text scaling, 3D quality, and math ceilings. On phones, the inspector folds into a bottom sheet.

| Periodic Table (`0–9` crossings) | Seifert surface + *p*-color arcs |
|---|---|
| ![Periodic Table of Knots with silhouettes and non-alternating gap](docs/img/periodic-table.png) | ![Seifert surface and Fox 7-colored arcs on 5₂](docs/img/seifert.png) |

| `(2, 5)` cable of the trefoil | 2D braid diagram |
|---|---|
| ![(2,5) cable of the trefoil](docs/img/cable.png) | ![Braid diagram of the trefoil](docs/img/diagram.png) |

## Controls

| Control | What it does |
|---|---|
| `Workbench` / `Periodic Table` | Switch between the full-bleed 3D/2D studio and the 85-knot atlas |
| Search box, `/` or `Ctrl+K` | Quick-Jump search across all 2,978 prime knots by name, common name, `T(p,q)`, or `det=N` |
| Theme button (`☀`/`☾`/`◐`), Settings `,` | Cycle Paper / Calm Dark / High Contrast themes, or open full settings |
| Drag, pinch, scroll (3D view) | Orbit and zoom |
| `3D` / `2D`, `Fit` (`0`), `+` / `−` | Switch between the 3D tube and pan/zoom 2D braid diagram |
| `Seifert surface`, `p-color arcs` | Toggle 3D layers independently (or together) over the knot |
| Top-left Identify pill | Open inline popover for Prime, Composite, Link, or Unresolved matches with Table & Knot Card actions |
| `›` / `‹` or `]` | Collapse or expand the right-hand inspector rail (100% full-bleed canvas when collapsed) |
| `‹ ›` or `Ctrl+←` / `Ctrl+→` | Previous or next curated preset |
| Crossing chips `σᵢ` & `+` gaps | Select a crossing or insertion position in the braid word |
| `Twist R1`, `Poke R2`, `Slide R3`, `Rotate` | Green isotopy moves (preserve knot type and invariants) |
| `Flip`, `Delete`, `Insert`, `Mirror` | Orange edit moves (change the knot or mirror it) |
| `Undo`, `Redo` (`Ctrl+Z`, `Ctrl+Shift+Z`) | Step through edit history |
| Braid word field | Type `1,1,-2` or `s1 s1 S2` (capital `S` is the inverse); `n=4; ...` sets strand count |
| `p`, `q` sliders | Torus knot or link `T(p, q)` |
| `Add as connected sum`, `K # mirror K`, `(2, q) cable` | Connected sums and framed cables |
| Table tile click / `+ Compare` | Open the slide-over Knot Card drawer; split side-by-side to compare any two knots |
| `i` | A two-line explanation of that invariant |

## How it works

Everything is derived from one braid word.

- **Jones polynomial:** the Kauffman bracket, computed as a Temperley-Lieb state. Skipped for very wide braids using a fixed cost estimate so every device makes the same call.
- **Alexander and Conway:** the reduced Burau matrix, with exact Conway normalization for knots and links.
- **Signature:** the Seifert matrix of the braid's canonical surface (J. Collins' algorithm), with exact integer arithmetic.
- **Fox *p*-colorings:** exact Gaussian elimination over $\mathbb{F}_p$ on $(M_\beta - I) \bmod p$ for every odd prime dividing $\det(K)$, returning exact total coloring counts ($p^{\text{nullity}}$) and per-vertex arc color assignments for the 3D `p-color arcs` layer.
- **4-outcome identification:** matches prime knots up to 12 crossings, checks 2- and 3-factor composite connected sums using multiplicative invariants ($\Delta$, $V$, $\det$) and additive signature ($\sigma$), recognizes classic links, and reports honest unresolved states.
- **3D shape:**
  - The closed braid is laid out on a cylinder, then relaxed by a guarded energy descent.
  - No point moves more than `0.4` of the smallest gap between strands in one step, so strands can never pass through each other.
  - Both invariants and relaxation run in Web Workers.

**Correctness is tested, not assumed.** At build time the engine recomputes Jones, Conway, signature and determinant for all 2,978 KnotInfo knots up to 12 crossings, and any mismatch fails the build. The test suite also covers:
- The Conway and Jones skein relations.
- Fox *p*-coloring nullity, crossing congruences, composite coloring counts, and isotopy invariance.
- 4-outcome identification (prime, composite, link, unresolved) and Periodic Table silhouettes.
- Seifert's cable formula and Litherland's cable signature.
- Isotopy invariance on random braids.
- Geometric checks that the 3D picture has the same handedness as the math.

## Development

Requires Node 20 or later.

```sh
npm ci
npm run dev            # http://localhost:5173/knot-explorer/
npm test               # all tests, including the 2,978-knot check
npm run typecheck      # tsc --noEmit
npm run build          # static site in dist/
npm run build:single   # one self-contained HTML file in dist-single/
```

The knot table, preset curves, and Periodic Table silhouettes are committed, so regeneration scripts are only needed after data updates:

```sh
pip install database_knotinfo   # or, on Arch-based systems: pacman -S python-database-knotinfo
npm run export                  # data/knotinfo_raw.json
npm run table                   # convention check, writes src/data/table.json
npm run presets                 # relaxed shapes for the curated presets
npm run silhouettes             # 85 SVG knot silhouettes (0–9 crossings) in src/data/silhouettes.json
```

### Project layout

```
src/engine/     math: braids, moves, Burau, Jones, Seifert matrix, Fox p-colorings, families, chirality, 4-outcome identification
src/geometry/   3D layout, relaxation, torus curves, cables, Seifert surface mesh
src/worker/     invariants and geometry Web Workers
src/ui/         three.js studio view, 2D diagram, inspector rail, Periodic Table, Identify popover, Knot Card + Compare drawer, Quick-Jump search
scripts/        KnotInfo export, convention check, preset & silhouette precompute
tests/          Vitest suites
docs/           convention exceptions, screenshots
```

## Deploying

`.github/workflows/pages.yml` runs the tests, builds the site and deploys it to GitHub Pages on every push to `main`. In the repository settings, set Pages to deploy from GitHub Actions. If you fork under another name, change `base` in `vite.config.ts`.

## Roadmap

Still open:
- A calibration run on a reference phone, which sets the final Jones budget.
- Cloud sync of the library is out of scope: saved knots stay on one device, and export is the backup.

## Reporting problems

Use **Report a problem** at the bottom of the inspector rail. It opens a GitHub issue with a link to the knot you were looking at, so the problem can be reproduced. Or open an [issue](https://github.com/crocboot/knot-explorer/issues) directly.

## Credits

- Knot data: C. Livingston and A. H. Moore, *KnotInfo: Table of Knot Invariants*, [knotinfo.org](https://knotinfo.org), via the `database_knotinfo` package.
- Seifert matrices: J. Collins, "An algorithm for computing the Seifert matrix of a link from a braid representation".
- Fonts: Instrument Sans and JetBrains Mono (SIL Open Font License).
- Rendering: [three.js](https://threejs.org).

## License

GPL-3.0. See [LICENSE](LICENSE).
