/**
 * Asteroids-style vector renderer for the 3D universe. Pure black and white, thin strokes.
 *  - bodies: seeded asteroid polygons; obstacles: dashed outline + X
 *  - edges: hairlines, fainter and dashed as hazard grows
 *  - search overlay: tree edges, frontier (bright outline), expanded (dim outline + dot), flash ring
 *  - start = triangle ship, goal = pulsing ring
 */
import type { UniverseData } from '@/core/types';
import { asteroidShape } from './asteroid';
import type { Camera } from './camera';
import { FLASH_STEPS, type CostLookup, type RunModel } from './playback';

const HAZARD_CUTS = [1.5, 2, 3];                       // bucket edges by hazard multiplier
const BUCKET_ALPHA = [0.34, 0.25, 0.17, 0.11];
const LOD_N = 800;                                      // above this: crosses instead of polygons
const MARKER = 2;                                       // start ship / goal ring size multiplier (findable at 1080p)

interface Bucket { a: Int32Array; b: Int32Array; alpha: number; dash: boolean }

/** Static geometry shared by every panel of a universe. */
export class Scene implements CostLookup {
  readonly n: number;
  readonly size: number;
  readonly coords: Float32Array;
  readonly blocked: Uint8Array;
  /** bounding sphere of the bodies: the camera orbits and fits this */
  readonly centre: [number, number, number];
  readonly radius: number;
  readonly buckets: Bucket[];
  private readonly costs = new Map<number, number>();

  constructor(U: UniverseData) {
    this.n = U.n;
    this.size = U.size;
    this.coords = new Float32Array(U.n * 3);
    U.coords.forEach((c, i) => this.coords.set(c, 3 * i));
    this.blocked = new Uint8Array(U.n);
    for (const b of U.blocked) this.blocked[b] = 1;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const c of U.coords) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], c[a]); hi[a] = Math.max(hi[a], c[a]); }
    this.centre = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    let r2 = 0;
    for (const c of U.coords) r2 = Math.max(r2, (c[0] - this.centre[0]) ** 2 + (c[1] - this.centre[1]) ** 2 + (c[2] - this.centre[2]) ** 2);
    this.radius = Math.sqrt(r2);
    const lists: number[][] = BUCKET_ALPHA.map(() => []);
    for (const [a, b, c, hz] of U.edges) {
      this.costs.set(a * U.n + b, c);
      let k = 0;
      while (k < HAZARD_CUTS.length && hz >= HAZARD_CUTS[k]) k++;
      lists[k].push(a, b);
    }
    this.buckets = lists.map((l, k) => {
      const a = new Int32Array(l.length / 2), b = new Int32Array(l.length / 2);
      for (let i = 0; i < a.length; i++) { a[i] = l[2 * i]; b[i] = l[2 * i + 1]; }
      return { a, b, alpha: BUCKET_ALPHA[k], dash: k === BUCKET_ALPHA.length - 1 };
    });
  }

  edgeCost(a: number, b: number) {
    const c = this.costs.get(a < b ? a * this.n + b : b * this.n + a);
    if (c === undefined) throw new Error(`no edge ${a}-${b}`);
    return c;
  }
}

export interface ViewFrame {
  pos: number;
  model: RunModel | null;
  start: number | null;
  goal: number | null;
  time: number;               // seconds, for pulses
  pathAlpha: number;          // 0 hides the path (e.g. while it shatters)
}

export class UniverseView {
  private proj: Float32Array;
  private lists: Int32Array[];

  constructor(readonly scene: Scene) {
    this.proj = new Float32Array(scene.n * 3);
    this.lists = [0, 1, 2, 3].map(() => new Int32Array(scene.n));
  }

  /** screen position (css px, canvas space) of a node from the last render */
  screen(i: number): [number, number] { return [this.proj[3 * i], this.proj[3 * i + 1]]; }

  /** nearest free body within `radius` css px of the pointer, or -1 */
  pick(mx: number, my: number, radius = 18): number {
    let best = -1, bd = radius * radius;
    for (let i = 0; i < this.scene.n; i++) {
      if (this.scene.blocked[i]) continue;
      const dx = this.proj[3 * i] - mx, dy = this.proj[3 * i + 1] - my;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  private poly(ctx: CanvasRenderingContext2D, i: number, r: number, lod: boolean) {
    const x = this.proj[3 * i], y = this.proj[3 * i + 1];
    if (lod) { ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); return; }
    const s = asteroidShape(i);
    ctx.moveTo(x + s[0] * r, y + s[1] * r);
    for (let j = 2; j < s.length; j += 2) ctx.lineTo(x + s[j] * r, y + s[j + 1] * r);
    ctx.closePath();
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number, oy: number, cam: Camera, f: ViewFrame) {
    const sc = this.scene, P = this.proj, n = sc.n;
    cam.project(sc.coords, sc.centre, sc.radius, w, h, oy, P);       // viewport is [oy, oy + h) inside the canvas
    const lod = n > LOD_N;
    const r0 = Math.max(2.2, Math.min(11, 5.2 * Math.pow(300 / n, 0.25) * (Math.min(w, h) / 380)));
    const rOf = (i: number) => r0 * Math.min(1.35, Math.max(0.7, P[3 * i + 2]));
    const m = f.model;
    const t = m ? m.done(f.pos) : 0;

    ctx.strokeStyle = '#fff';
    ctx.fillStyle = '#000';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. edges (hazard -> opacity / dash)
    ctx.lineWidth = 1;
    const step = n > 1500 ? 2 : 1;
    for (const b of sc.buckets) {
      ctx.globalAlpha = b.alpha;
      ctx.setLineDash(b.dash ? [3, 5] : []);
      ctx.beginPath();
      for (let i = 0; i < b.a.length; i += step) {
        const a = b.a[i], c = b.b[i];
        ctx.moveTo(P[3 * a], P[3 * a + 1]);
        ctx.lineTo(P[3 * c], P[3 * c + 1]);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // 2. search tree: every edge considered so far
    if (m && t > 0) {
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      for (let k = 0; k < m.treeStep.length && m.treeStep[k] < t; k++) {
        const a = m.treeA[k], c = m.treeB[k];
        ctx.moveTo(P[3 * a], P[3 * a + 1]);
        ctx.lineTo(P[3 * c], P[3 * c + 1]);
      }
      ctx.stroke();
    }

    // 3. bodies grouped by state: 0 unseen, 1 frontier, 2 expanded, 3 obstacle
    const cnt = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      let g = 0;
      if (sc.blocked[i]) g = 3;
      else if (m) {
        const es = m.expandStep[i];
        if (es >= 0 && es < t) g = 2;
        else if (m.discoverStep[i] <= t) g = 1;
      }
      this.lists[g][cnt[g]++] = i;
    }

    ctx.globalAlpha = 0.5; ctx.lineWidth = 1;
    ctx.beginPath(); for (let j = 0; j < cnt[0]; j++) this.poly(ctx, this.lists[0][j], r0 * 0.8, lod); ctx.stroke();

    ctx.globalAlpha = 0.55; ctx.setLineDash([2, 3]);                 // obstacles: dashed outline + X
    ctx.beginPath();
    for (let j = 0; j < cnt[3]; j++) {
      const i = this.lists[3][j], x = P[3 * i], y = P[3 * i + 1], r = r0 * 0.8;
      if (!lod) this.poly(ctx, i, r, false);
      ctx.moveTo(x - r * 0.6, y - r * 0.6); ctx.lineTo(x + r * 0.6, y + r * 0.6);
      ctx.moveTo(x + r * 0.6, y - r * 0.6); ctx.lineTo(x - r * 0.6, y + r * 0.6);
    }
    ctx.stroke(); ctx.setLineDash([]);

    ctx.globalAlpha = 0.42;                                            // expanded: dim outline + dot
    ctx.beginPath(); for (let j = 0; j < cnt[2]; j++) this.poly(ctx, this.lists[2][j], r0 * 0.8, lod); ctx.stroke();
    ctx.globalAlpha = 0.85; ctx.fillStyle = '#fff';
    ctx.beginPath();
    for (let j = 0; j < cnt[2]; j++) {
      const i = this.lists[2][j];
      ctx.moveTo(P[3 * i] + 1.6, P[3 * i + 1]); ctx.arc(P[3 * i], P[3 * i + 1], 1.6, 0, Math.PI * 2);
    }
    ctx.fill(); ctx.fillStyle = '#000';

    ctx.globalAlpha = 1; ctx.lineWidth = 1.6;                          // frontier: bright, larger outline
    ctx.beginPath(); for (let j = 0; j < cnt[1]; j++) this.poly(ctx, this.lists[1][j], r0 * 1.15, lod); ctx.stroke();

    // 4. flash on fresh expansions + scanning ring on the current node
    if (m && t > 0) {
      for (let i = Math.max(0, t - FLASH_STEPS - 1); i < t; i++) {
        const u = m.res.trace[i][0];
        const age = f.pos - (i + 1);
        const a = 1 - Math.max(0, age) / FLASH_STEPS;
        if (a <= 0) continue;
        ctx.globalAlpha = a; ctx.lineWidth = 1.5;
        ctx.beginPath();
        this.poly(ctx, u, r0 * 0.9, lod);
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.fillStyle = '#000';
        ctx.moveTo(P[3 * u] + r0 * (1.4 + (1 - a) * 1.6), P[3 * u + 1]);
        ctx.arc(P[3 * u], P[3 * u + 1], r0 * (1.4 + (1 - a) * 1.6), 0, Math.PI * 2);
        ctx.stroke();
      }
      if (f.pos < m.L) {
        const u = m.res.trace[t][0];
        ctx.globalAlpha = 1; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.arc(P[3 * u], P[3 * u + 1], r0 * 2.1, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 5. path + ship
    let shipX = 0, shipY = 0, heading = 0, haveShip = false;
    if (f.start !== null) {
      shipX = P[3 * f.start]; shipY = P[3 * f.start + 1]; haveShip = true;
      const toward = m && m.found ? m.res.path[1] ?? f.goal : f.goal;
      if (toward !== null && toward !== undefined) heading = Math.atan2(P[3 * toward + 1] - shipY, P[3 * toward] - shipX);
    }
    if (m && m.found && f.pos >= m.L) {
      const e = m.ship(f.pos), path = m.res.path, i = Math.min(Math.floor(e), m.H);
      if (f.pathAlpha > 0) {
        ctx.globalAlpha = f.pathAlpha; ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(P[3 * path[0]], P[3 * path[0] + 1]);
        for (let j = 1; j <= i; j++) ctx.lineTo(P[3 * path[j]], P[3 * path[j] + 1]);
      }
      let px = P[3 * path[i]], py = P[3 * path[i] + 1];
      if (i < m.H) {
        const nx = P[3 * path[i + 1]], ny = P[3 * path[i + 1] + 1], fr = e - i;
        heading = Math.atan2(ny - py, nx - px);
        px += (nx - px) * fr; py += (ny - py) * fr;
      } else if (i > 0) {
        heading = Math.atan2(py - P[3 * path[i - 1] + 1], px - P[3 * path[i - 1]]);
      }
      if (f.pathAlpha > 0) { ctx.lineTo(px, py); ctx.stroke(); }
      shipX = px; shipY = py;
    }

    // 6. goal: pulsing ring
    if (f.goal !== null) {
      const gx = P[3 * f.goal], gy = P[3 * f.goal + 1];
      const pulse = 0.5 + 0.5 * Math.sin(f.time * 4);
      ctx.globalAlpha = 1; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(gx, gy, r0 * (MARKER * 1.7 + MARKER * 0.7 * pulse), 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.arc(gx, gy, r0 * MARKER * 0.9, 0, Math.PI * 2); ctx.stroke();
    }
    // start marker stays behind when the ship leaves
    if (f.start !== null) {
      ctx.globalAlpha = 0.9; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(P[3 * f.start], P[3 * f.start + 1], r0 * MARKER * 0.5, 0, Math.PI * 2); ctx.stroke();
    }
    // ship: small triangle
    if (haveShip) {
      const s = r0 * MARKER * 1.9;
      ctx.save();
      ctx.translate(shipX, shipY); ctx.rotate(heading);
      ctx.globalAlpha = 1; ctx.lineWidth = 1.8; ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * 0.8, s * 0.7); ctx.lineTo(-s * 0.45, 0); ctx.lineTo(-s * 0.8, -s * 0.7); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** screen polyline of the found path (for the shatter effect) */
  pathPoints(path: number[]): [number, number][] {
    return path.map((v) => [this.proj[3 * v], this.proj[3 * v + 1]] as [number, number]);
  }
}
