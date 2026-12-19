# Knot Explorer

[![Test and deploy](https://github.com/brickjawn/knot-explorer/actions/workflows/pages.yml/badge.svg)](https://github.com/brickjawn/knot-explorer/actions/workflows/pages.yml)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-1E3550.svg)](LICENSE)

**Try it: https://brickjawn.github.io/knot-explorer/**

An interactive knot theory explorer. A knot sits on screen as a smooth tube you can turn in your hands. Edit its braid word and watch the invariants respond: some change, some refuse to, and that difference is most of knot theory.

![The trefoil in the 3D view, with its invariants in the corner](docs/img/desktop-trefoil.png)

## Features

- **18 curated knots** from the unknot to the Conway knot, **every prime knot up to 12 crossings** (2,978 of them), and the **torus family T(p, q)** on two sliders.
- **Braid editing.** Tap a crossing and the app offers only the moves that apply there:
  - Green moves are isotopies: braid relations, cancelling a pair, conjugation, adding or removing a strand. They change the picture but never the knot, and the readout says so.
  - Orange edits change the knot: flip, insert or delete a crossing, or mirror.
- **Live invariants:**
  - Alexander and Conway polynomials, Jones polynomial, signature, determinant, and a genus bound.
  - Linking numbers for links.
  - A chirality badge that only claims what it can prove.
  - Identification against the knot table, which reports "invariants match", never "this is".
- **Constructions:**
  - Connected sums, including the square knot as K # mirror(K).
  - (2, q) cables drawn around the knot with the correct framing.
  - Seifert surfaces from Seifert's algorithm.
- **2D braid diagram** alongside the 3D view, with colour and dash patterns for link components. Pinch, drag and scroll to zoom and move.
- **Shareable links:** the address bar always holds the current knot.
- **Your knots:** save knots with a name and a note, export them with your settings as JSON, and import them on another device. Only the braid word is stored; every invariant is recomputed when a knot opens.
- **Settings:** light, calm dark and high-contrast themes, a colourblind-safe palette, text size, 3D quality, and advanced math limits, each with a hard ceiling.
- **Works offline and installs as an app.** The app picks up where you left off, and a new version waits for you to tap Reload.
- **Works on phones:** the controls fold into a bottom sheet.

| Cable | Seifert surface | Braid diagram |
|---|---|---|
| ![(2,5) cable of the trefoil](docs/img/cable.png) | ![Seifert surface of the knot 5₂](docs/img/seifert.png) | ![Braid diagram of the trefoil](docs/img/diagram.png) |

## Controls

| Control | What it does |
|---|---|
| Drag, pinch, scroll (3D view) | Orbit and zoom |
| 3D / 2D | Switch between the tube and the braid diagram |
| Pinch, drag, scroll (2D view) | Zoom and move the diagram; Fit, double-click, or 0 shows the whole diagram centred; + and − zoom |
| Settings button, or , | Themes, colours, text size, quality, limits, install |
| Your knots | Save, open, delete (with undo), export, import |
| ‹ › or Ctrl+← / Ctrl+→ | Previous or next preset |
| Simple / Advanced / Full, or H | Detail level: just the knot; plus controls; plus invariants and constructions |
| Knots list, Browse every knot | Load a curated preset or any table knot |
| p, q sliders | Torus knot or link T(p, q) |
| Chips σᵢ | Select a crossing; the tray below shows the valid moves |
| + between chips | Insert a crossing, or add a strand at the end (a Markov stabilization) |
| rotate ⟲ ⟳, + strand, − strand | Conjugation, stabilization, destabilization |
| mirror, undo, redo (Ctrl+Z, Ctrl+Shift+Z) | Mirror image and history |
| Braid word field | Type `1,1,-2` or `s1 s1 S2` (capital S is the inverse); `n=4; ...` sets the strand count |
| Connected sum, K # mirror K | Sum with a preset, or with the knot's own mirror |
| (2, q) cable, q slider | Cable the current knot |
| Seifert surface | Show the surface from Seifert's algorithm |
| i | A two-line explanation of that quantity |

## How it works

Everything is derived from one braid word.

- **Jones polynomial:** the Kauffman bracket, computed as a Temperley-Lieb state. This is skipped for very wide braids, using a fixed cost estimate so every device makes the same call.
- **Alexander and Conway:** the reduced Burau matrix, with the exact Conway normalization for knots and links.
- **Signature:** the Seifert matrix of the braid's canonical surface (J. Collins' algorithm), with exact integer arithmetic.
- **3D shape:**
  - The closed braid is laid out on a cylinder, then relaxed by a guarded energy descent.
  - No point moves more than 0.4 of the smallest gap between strands in one step, so strands can never pass through each other.
  - The invariants and the relaxation run in Web Workers.

**Correctness is tested, not assumed.** At build time the engine recomputes Jones, Conway, signature and determinant for all 2,978 KnotInfo knots up to 12 crossings, and any mismatch fails the build. The test suite also covers:
- The Conway and Jones skein relations.
- Seifert's cable formula and Litherland's cable signature.
- Isotopy invariance on random braids.
- Geometric checks that the 3D picture has the same handedness as the math.

## Development

Requires Node 20 or later.

```sh
npm ci
npm run dev            # http://localhost:5173/knot-explorer/
npm test               # all tests, including the 2,978-knot check
npm run build          # static site in dist/
npm run build:single   # one self-contained HTML file in dist-single/
```

The knot table is committed, so Python is only needed to refresh it from KnotInfo:

```sh
pip install database_knotinfo   # or, on Arch-based systems: pacman -S python-database-knotinfo
npm run export                  # data/knotinfo_raw.json
npm run table                   # convention check, writes src/data/table.json
npm run presets                 # relaxed shapes for the curated presets
```

### Project layout

```
src/engine/     math: braids, moves, Burau, Jones, Seifert matrix, chirality, identification
src/geometry/   3D layout, relaxation, torus curves, cables, Seifert surface mesh
src/worker/     invariants and geometry workers
src/ui/         three.js view, 2D diagram, panel, readout, app state
scripts/        KnotInfo export, convention check, preset precompute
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

Use **Report a problem** at the bottom of the controls panel. It opens a GitHub issue with a link to the knot you were looking at, so the problem can be reproduced. Or open an [issue](https://github.com/brickjawn/knot-explorer/issues) directly.

## Credits

- Knot data: C. Livingston and A. H. Moore, *KnotInfo: Table of Knot Invariants*, [knotinfo.org](https://knotinfo.org), via the `database_knotinfo` package.
- Seifert matrices: J. Collins, "An algorithm for computing the Seifert matrix of a link from a braid representation".
- Fonts: Instrument Sans and JetBrains Mono (SIL Open Font License).
- Rendering: [three.js](https://threejs.org).

## License

GPL-3.0. See [LICENSE](LICENSE).
