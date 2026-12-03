/** Orbit camera shared by every panel: drag to orbit, slow auto-rotation, perspective projection. */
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
   * Projects world coords (n*3) into a viewport of w x h at vertical offset oy.
   * out = [sx, sy, k] per node, k = perspective scale (1 at the cube centre).
   */
  project(coords: Float32Array, size: number, w: number, h: number, oy: number, out: Float32Array) {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const c = size / 2;
    const dist = 2.4 * size;
    // Fit a sphere of radius 0.72*size (the cube's half diagonal is 0.87, but bodies are uniform in
    // the cube so corners are sparse): fills the panel without shrinking for the worst orientation.
    const unit = (Math.min(w, h) * 0.5) / (0.72 * size);
    const cx0 = w / 2, cy0 = oy + h / 2;
    for (let i = 0, n = coords.length / 3; i < n; i++) {
      const x = coords[3 * i] - c, y = coords[3 * i + 1] - c, z = coords[3 * i + 2] - c;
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
