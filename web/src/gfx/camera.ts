/** Orbit camera shared by every panel: drag to orbit, slow auto-rotation, auto-fit perspective projection. */
export const FILL = 0.9;                 // the bounding sphere fills this share of the panel's smaller dimension
const DIST_FACTOR = 3.5;                 // camera distance in bounding-sphere radii (mild perspective)

export class Camera {
  yaw = 0.7;
  pitch = 0.5;
  autoRotate = true;
  dragging = false;
  private readonly rate = 0.07;           // rad/s

  tick(dt: number) {
    if (this.autoRotate && !this.dragging) this.yaw += this.rate * dt;
  }

  /**
   * Projects world coords (n*3) into a w x h viewport at vertical offset oy.
   * The bounding sphere (centre, radius) is fitted every call, so panel resizes and panel-count
   * changes need no extra handling: its silhouette is exactly FILL of min(w, h) at any orientation.
   * out = [sx, sy, k] per node, k = perspective scale (1 at the sphere centre).
   */
  project(coords: Float32Array, centre: readonly number[], radius: number, w: number, h: number, oy: number, out: Float32Array) {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const R = Math.max(radius, 1e-6);
    const dist = DIST_FACTOR * R;
    // sphere silhouette radius on screen = unit * dist * R / sqrt(dist^2 - R^2)  ==  FILL * min(w, h) / 2
    const unit = (FILL * Math.min(w, h) * 0.5 * Math.sqrt(dist * dist - R * R)) / (dist * R);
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

  /** Drag-to-orbit on an element. A press that barely moves is reported as a click. */
  bind(el: HTMLElement, onClick?: (x: number, y: number, ev: PointerEvent) => void) {
    let lx = 0, ly = 0, moved = 0, down = false;
    el.addEventListener('pointerdown', (e) => {
      down = true; moved = 0; lx = e.clientX; ly = e.clientY;
      this.dragging = true;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      this.yaw += dx * 0.008;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + dy * 0.008));
    });
    const end = (e: PointerEvent) => {
      if (!down) return;
      down = false; this.dragging = false;
      if (moved < 5 && onClick) {
        const r = el.getBoundingClientRect();
        onClick(e.clientX - r.left, e.clientY - r.top, e);
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }
}
