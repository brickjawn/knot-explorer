// Pan and zoom for the 2D diagram.
// Touch: two fingers pinch to zoom and drag to move; one finger still moves the
// diagram (as scrolling did before) and a tap still selects a crossing.
// Mouse: the wheel zooms around the pointer (a trackpad pinch arrives as a
// ctrl-wheel and does the same), dragging moves. A drag never counts as a tap.
// The view is a plain transform on the SVG: translate(tx, ty) scale(s).

export interface View {
  s: number;
  tx: number;
  ty: number;
}

export interface Box {
  w: number; // content (diagram) size at scale 1
  h: number;
  cw: number; // visible area
  ch: number;
}

export const MIN_S = 0.2;
export const MAX_S = 5;
const KEEP = 72; // px of diagram that always stays on screen
const TAP_SLOP = 6; // px a pointer may move and still count as a tap

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/**
 * `whole`: the entire diagram, centred on both axes (the Fit button).
 * Otherwise the first view of a knot: the same, except a long braid stays legible
 * (at least 0.6x) and starts top-aligned, to be moved through.
 */
export function fitView(b: Box, whole = false): View {
  let s = Math.min(b.cw / b.w, b.ch / b.h, 2.5);
  if (!whole && s < 0.6) s = Math.min(b.cw / b.w, 0.6);
  s = clamp(s, MIN_S, MAX_S);
  const tx = (b.cw - b.w * s) / 2;
  const ty = b.h * s <= b.ch ? (b.ch - b.h * s) / 2 : 0;
  return clampView({ s, tx, ty }, b);
}

/** Keep at least KEEP px of the diagram inside the visible area on each axis. */
export function clampView(v: View, b: Box): View {
  const s = clamp(v.s, MIN_S, MAX_S);
  const keepX = Math.min(KEEP, b.w * s), keepY = Math.min(KEEP, b.h * s);
  return {
    s,
    tx: clamp(v.tx, keepX - b.w * s, b.cw - keepX),
    ty: clamp(v.ty, keepY - b.h * s, b.ch - keepY),
  };
}

/** Scale by `factor` keeping the diagram point under (px, py) fixed. */
export function zoomAt(v: View, factor: number, px: number, py: number, b: Box): View {
  const s = clamp(v.s * factor, MIN_S, MAX_S);
  const k = s / v.s;
  return clampView({ s, tx: px - (px - v.tx) * k, ty: py - (py - v.ty) * k }, b);
}

/**
 * Two-finger gesture: the diagram point that was under the start midpoint follows
 * the current midpoint, and the scale follows the finger spread.
 */
export function pinch(start: View, m0: [number, number], d0: number, m1: [number, number], d1: number, b: Box): View {
  const s = clamp(start.s * (d1 / Math.max(d0, 1)), MIN_S, MAX_S);
  const qx = (m0[0] - start.tx) / start.s, qy = (m0[1] - start.ty) / start.s;
  return clampView({ s, tx: m1[0] - qx * s, ty: m1[1] - qy * s }, b);
}

type Pt = { x: number; y: number };

export class PanZoom {
  view: View = { s: 1, tx: 0, ty: 0 };
  private box: Box = { w: 1, h: 1, cw: 1, ch: 1 };
  private target: SVGSVGElement | null = null;
  private pts = new Map<number, Pt>();
  private gesture: { view: View; m: [number, number]; d: number } | null = null;
  private drag: { view: View; x: number; y: number } | null = null;
  private moved = false; // the current press turned into a move; swallow its click
  private pendingFit = false; // asked to fit while hidden: fit once there is room

  constructor(private host: HTMLElement) {
    host.addEventListener("pointerdown", this.down);
    host.addEventListener("pointermove", this.move);
    host.addEventListener("pointerup", this.up);
    host.addEventListener("pointercancel", this.up);
    host.addEventListener("wheel", this.wheel, { passive: false });
    // capture phase: runs before the crossing's own click handler
    host.addEventListener("click", (e) => {
      if (this.moved) {
        e.stopPropagation();
        e.preventDefault();
        this.moved = false;
      }
    }, true);
    // double-click on empty space fits; on a crossing it stays a plain selection
    host.addEventListener("dblclick", (e) => {
      if (!(e.target as Element).closest(".hit")) this.fit();
    });
    new ResizeObserver(() => {
      if (!this.target || this.host.clientWidth === 0) return;
      this.measure();
      this.apply(this.pendingFit ? fitView(this.box) : clampView(this.view, this.box));
      this.pendingFit = false;
    }).observe(host);
  }

  /** Take over a freshly rendered SVG of natural size w x h. `refit` resets the view. */
  attach(svg: SVGSVGElement, w: number, h: number, refit: boolean): void {
    this.target = svg;
    this.box.w = w;
    this.box.h = h;
    if (this.host.clientWidth === 0) {
      this.pendingFit ||= refit;
      this.apply(this.view); // a new SVG: carry the current transform over until there is room
      return;
    }
    this.measure();
    this.apply(refit || this.pendingFit ? fitView(this.box) : clampView(this.view, this.box));
    this.pendingFit = false;
  }

  /** Recentre: the whole diagram, centred. */
  fit(): void {
    if (!this.target) return;
    this.measure();
    this.apply(fitView(this.box, true));
  }

  zoomBy(factor: number): void {
    if (this.target) this.apply(zoomAt(this.view, factor, this.box.cw / 2, this.box.ch / 2, this.box));
  }

  private measure(): void {
    const cs = getComputedStyle(this.host);
    const px = (v: string) => parseFloat(v) || 0;
    this.box.cw = Math.max(1, this.host.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight));
    this.box.ch = Math.max(1, this.host.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom));
  }

  private apply(v: View): void {
    this.view = v;
    if (this.target) this.target.style.transform = `translate(${v.tx}px, ${v.ty}px) scale(${v.s})`;
  }

  private local(e: PointerEvent | WheelEvent): [number, number] {
    // coordinates relative to the content box, which is where the SVG's origin sits
    const r = this.host.getBoundingClientRect();
    const cs = getComputedStyle(this.host);
    return [e.clientX - r.left - (parseFloat(cs.paddingLeft) || 0), e.clientY - r.top - (parseFloat(cs.paddingTop) || 0)];
  }

  private spread(): { m: [number, number]; d: number } {
    const [a, b] = [...this.pts.values()];
    return { m: [(a.x + b.x) / 2, (a.y + b.y) / 2], d: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  private down = (e: PointerEvent) => {
    if (!this.target || (e.pointerType === "mouse" && e.button !== 0)) return;
    const [x, y] = this.local(e);
    this.pts.set(e.pointerId, { x, y });
    this.moved = false;
    if (this.pts.size === 2) {
      const { m, d } = this.spread();
      this.gesture = { view: this.view, m, d };
      this.drag = null;
      this.moved = true; // a two-finger touch is never a tap
    } else if (this.pts.size === 1) {
      this.drag = { view: this.view, x, y };
    }
  };

  private move = (e: PointerEvent) => {
    const p = this.pts.get(e.pointerId);
    if (!p) return;
    [p.x, p.y] = this.local(e);
    if (this.gesture && this.pts.size >= 2) {
      const { m, d } = this.spread();
      this.apply(pinch(this.gesture.view, this.gesture.m, this.gesture.d, m, d, this.box));
    } else if (this.drag) {
      const dx = p.x - this.drag.x, dy = p.y - this.drag.y;
      if (!this.moved && Math.hypot(dx, dy) < TAP_SLOP) return;
      if (!this.moved) {
        this.moved = true;
        try {
          this.host.setPointerCapture(e.pointerId);
        } catch {
          /* capture is a nicety */
        }
      }
      this.host.classList.add("dragging");
      this.apply(clampView({ s: this.drag.view.s, tx: this.drag.view.tx + dx, ty: this.drag.view.ty + dy }, this.box));
    }
  };

  private up = (e: PointerEvent) => {
    this.pts.delete(e.pointerId);
    this.host.classList.remove("dragging");
    if (this.pts.size < 2) this.gesture = null;
    if (this.pts.size === 1) {
      // one finger left after a pinch: carry on moving from here
      const [p] = [...this.pts.values()];
      this.drag = { view: this.view, x: p.x, y: p.y };
    } else if (this.pts.size === 0) this.drag = null;
  };

  private wheel = (e: WheelEvent) => {
    if (!this.target) return;
    e.preventDefault();
    const [x, y] = this.local(e);
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const dy = clamp(e.deltaY * unit, -200, 200);
    // a trackpad pinch (ctrl-wheel) sends small deltas, so it gets a stronger factor
    const factor = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0022));
    this.apply(zoomAt(this.view, factor, x, y, this.box));
  };
}
