/** Orbit camera shared by every panel: drag to orbit, wheel/pinch to zoom, slow auto-rotation, auto-fit. */
export const FILL = 0.9;                 // the bounding sphere fills this share of the view's smaller dimension
const DIST_FACTOR = 3.5;                 // camera distance in bounding-sphere radii (mild perspective)
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 8;

export class Camera {
  yaw = 0.7;
  pitch = 0.5;
  /** 1 = fitted. Wheel/pinch change it, F resets it. Shared by every panel. */
  zoom = 1;
  autoRotate = true;
  dragging = false;
  /** in a scrolling single-column layout the wheel must scroll the page, so zoom needs Ctrl (or pinch) */
  wheelNeedsCtrl = false;
  private readonly rate = 0.07;           // rad/s

  tick(dt: number) {
    if (this.autoRotate && !this.dragging) this.yaw += this.rate * dt;
  }

  fit() { this.zoom = 1; }
  private setZoom(z: number) { this.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z)); }

  /**
   * Projects world coords (n*3) into a w x h viewport at vertical offset oy.
   * The bounding sphere (centre, radius) is fitted every call, so panel resizes and panel-count
   * changes need no extra handling: at zoom 1 its silhouette is exactly FILL of min(w, h) at any
   * orientation. out = [sx, sy, k] per node, k = perspective scale (1 at the sphere centre).
   */
  project(coords: Float32Array, centre: readonly number[], radius: number, w: number, h: number, oy: number, out: Float32Array) {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const R = Math.max(radius, 1e-6);
    const dist = DIST_FACTOR * R;
    // sphere silhouette radius on screen = unit * dist * R / sqrt(dist^2 - R^2)  ==  FILL * min(w, h) / 2
    const unit = (this.zoom * FILL * Math.min(w, h) * 0.5 * Math.sqrt(dist * dist - R * R)) / (dist * R);
    const cx0 = w / 2, cy0 = oy + h / 2;
    for (let i = 0, n = coords.length / 3; i < n; i++) {
      const x = coords[3 * i] - centre[0], y = coords[3 * i + 1] - centre[1], z = coords[3 * i + 2] - centre[2];
      const x1 = cy * x + sy * z;
      const z1 = -sy * x + cy * z;
      const y2 = cp * y - sp * z1;
      const z2 = sp * y + cp * z1;
      const k = dist / (dist + z2);
      out[3 * i] = cx0 + x1 * unit * k;
      out[3 * i + 1] = cy0 + y2 * unit * k;
      out[3 * i + 2] = k;
    }
  }

  /**
   * Pointer handling on a panel canvas: one pointer orbits (a press that barely moves is a click),
   * two pointers pinch-zoom, the wheel zooms.
   */
  bind(el: HTMLElement, onClick?: (x: number, y: number, ev: PointerEvent) => void) {
    const pts = new Map<number, { x: number; y: number }>();
    let moved = 0, pinch0 = 0, zoom0 = 1, wasPinch = false;
    const dist2 = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };

    el.addEventListener('pointerdown', (e) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture(e.pointerId);
      if (pts.size === 1) { moved = 0; wasPinch = false; this.dragging = true; }
      if (pts.size === 2) { pinch0 = dist2() || 1; zoom0 = this.zoom; wasPinch = true; }
    });
    el.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size >= 2) { this.setZoom(zoom0 * (dist2() / pinch0)); return; }
      moved += Math.abs(dx) + Math.abs(dy);
      this.yaw += dx * 0.008;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + dy * 0.008));
    });
    const end = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      if (pts.size === 0) {
        this.dragging = false;
        if (moved < 5 && !wasPinch && onClick) {
          const r = el.getBoundingClientRect();
          onClick(e.clientX - r.left, e.clientY - r.top, e);
        }
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);

    el.addEventListener('wheel', (e) => {
      if (this.wheelNeedsCtrl && !e.ctrlKey) return;       // let the page scroll
      e.preventDefault();
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      this.setZoom(this.zoom * Math.exp(-px * (e.ctrlKey ? 0.01 : 0.0015)));   // ctrl+wheel = trackpad pinch
    }, { passive: false });
  }
}
