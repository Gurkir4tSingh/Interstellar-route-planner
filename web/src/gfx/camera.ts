/**
 * Orbit camera shared by every panel: drag to orbit, slow auto-rotation.
 * It only rotates and projects. Fitting the picture to a panel is done per panel by the universe view,
 * from the projected 2D bounding box of the bodies. Zoom belongs to the zoom target (see zoom.ts).
 */
import { clampZoom, type ZoomTarget } from './zoom';

const DIST_FACTOR = 3.5;                 // camera distance in bounding-sphere radii (mild perspective)

export type WheelMode = 'always' | 'ctrl';

export interface BindOptions {
  onClick?: (x: number, y: number, ev: PointerEvent) => void;
  /**
   * 'always' (demo): the wheel over the element zooms it and never scrolls the page.
   * 'ctrl' (presentation): the plain wheel is left alone so the page keeps scrolling; only Ctrl+wheel
   * zooms (browsers send trackpad pinch as ctrl+wheel), and only then is the event cancelled.
   */
  wheel?: WheelMode | (() => WheelMode);
  /** what the wheel / pinch zooms; defaults to the camera itself */
  target?: ZoomTarget;
}

export class Camera implements ZoomTarget {
  yaw = 0.7;
  pitch = 0.5;
  /** 1 = fitted. Used when no other zoom target is given (presentation scenes). */
  zoom = 1;
  autoRotate = true;
  dragging = false;
  private readonly rate = 0.07;           // rad/s

  tick(dt: number) {
    if (this.autoRotate && !this.dragging) this.yaw += this.rate * dt;
  }

  /**
   * Rotates world coords (n*3) about the bounding-sphere centre and projects with mild perspective.
   * out = [x, y, k] per body in WORLD units (not pixels): x right, y down, k = perspective scale
   * (1 at the centre). The caller scales and positions them.
   */
  project(coords: Float32Array, centre: readonly number[], radius: number, out: Float32Array) {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const dist = DIST_FACTOR * Math.max(radius, 1e-6);
    for (let i = 0, n = coords.length / 3; i < n; i++) {
      const x = coords[3 * i] - centre[0], y = coords[3 * i + 1] - centre[1], z = coords[3 * i + 2] - centre[2];
      const x1 = cy * x + sy * z;
      const z1 = -sy * x + cy * z;
      const y2 = cp * y - sp * z1;
      const z2 = sp * y + cp * z1;
      const k = dist / (dist + z2);
      out[3 * i] = x1 * k;
      out[3 * i + 1] = y2 * k;
      out[3 * i + 2] = k;
    }
  }

  /**
   * Pointer handling on a canvas: one pointer orbits (a press that barely moves is a click), two
   * pointers pinch-zoom the target, the wheel zooms it according to `opts.wheel`.
   */
  bind(el: HTMLElement, opts: BindOptions = {}) {
    const target = opts.target ?? this;
    const modeOf = (): WheelMode => (typeof opts.wheel === 'function' ? opts.wheel() : opts.wheel ?? 'always');
    const pts = new Map<number, { x: number; y: number }>();
    let moved = 0, pinch0 = 0, zoom0 = 1, wasPinch = false;
    const dist2 = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };

    el.addEventListener('pointerdown', (e) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture(e.pointerId);
      if (pts.size === 1) { moved = 0; wasPinch = false; this.dragging = true; }
      if (pts.size === 2) { pinch0 = dist2() || 1; zoom0 = target.zoom; wasPinch = true; }
    });
    el.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size >= 2) { target.zoom = clampZoom(zoom0 * (dist2() / pinch0)); return; }
      moved += Math.abs(dx) + Math.abs(dy);
      this.yaw += dx * 0.008;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + dy * 0.008));
    });
    const end = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      if (pts.size === 0) {
        this.dragging = false;
        if (moved < 5 && !wasPinch && opts.onClick) {
          const r = el.getBoundingClientRect();
          opts.onClick(e.clientX - r.left, e.clientY - r.top, e);
        }
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);

    // passive:false is required, or preventDefault() is ignored and the page scrolls anyway
    el.addEventListener('wheel', (e) => {
      if (modeOf() === 'ctrl' && !e.ctrlKey) {
        window.dispatchEvent(new CustomEvent('plainwheel', { detail: { x: e.clientX, y: e.clientY } }));
        return;                                              // not cancelled: the presentation keeps scrolling
      }
      e.preventDefault();
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      target.zoom = clampZoom(target.zoom * Math.exp(-px * (e.ctrlKey ? 0.01 : 0.0015)));   // ctrl+wheel = trackpad pinch
    }, { passive: false });
  }
}
