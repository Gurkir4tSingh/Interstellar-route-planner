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
import { accent } from './theme';
import { FLASH_STEPS, type CostLookup, type RunModel } from './playback';

const HAZARD_CUTS = [1.5, 2, 3];                       // bucket edges by hazard multiplier
const BUCKET_ALPHA = [0.34, 0.25, 0.17, 0.11];
const LOD_N = 800;                                      // above this: crosses instead of polygons
const MARKER = 2;                                       // start ship / goal ring size multiplier (findable at 1080p)
const DIM_TO = 0.3;                                     // everything but the route dims to this alpha once a route is found
const FIT_FILL = 0.85;                                  // the cloud fills this share of the free area (width and height)
const FIT_TAU = 0.28;                                   // seconds: how quickly the fit follows the rotating cloud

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
  scale: number;              // ui scale (rem relative to the 1080p design), for marker size
  /** presentation reveals: share of edges drawn (0..1) and opacity of the bodies/obstacles (0..1) */
  edgeReveal?: number;
  bodyAlpha?: number;
  obstacleAlpha?: number;     // defaults to bodyAlpha; lets obstacles be "marked" after the bodies appear
  obstaclesAsBodies?: boolean; // draw obstacles like ordinary bodies (before the "obstacles are removed" beat)
  zoom?: number;              // this panel's zoom (1 = fitted); defaults to the camera's
}

export class UniverseView {
  private proj: Float32Array;
  private raw: Float32Array;
  private lists: Int32Array[];
  /** eased auto-fit: pixels per world unit and the world-space centre of the projected cloud */
  private fit = { s: 1, cx: 0, cy: 0, t: 0, ready: false };
  private box: [number, number, number, number] = [0, 0, 0, 0];

  constructor(readonly scene: Scene) {
    this.proj = new Float32Array(scene.n * 3);
    this.raw = new Float32Array(scene.n * 3);
    this.lists = [0, 1, 2, 3].map(() => new Int32Array(scene.n));
  }

  /** screen bounding box [left, top, right, bottom] of all bodies in the last render (css px, canvas space) */
  bounds(): [number, number, number, number] { return this.box; }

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

  /**
   * Projects every body and fits the picture to the panel: the projected 2D bounding box of the
   * bodies is scaled to FIT_FILL of the free area (w x h below the HUD band) and centred in it.
   * Rotation changes that box, so the scale and centre are eased (no jumps). Wheel zoom multiplies on top.
   */
  private fitTo(cam: Camera, w: number, h: number, oy: number, time: number, zoom: number) {
    const sc = this.scene, R = this.raw, P = this.proj, n = sc.n;
    cam.project(sc.coords, sc.centre, sc.radius, R);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = R[3 * i], y = R[3 * i + 1];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const bw = Math.max(x1 - x0, 1e-6), bh = Math.max(y1 - y0, 1e-6);
    const target = Math.min((FIT_FILL * w) / bw, (FIT_FILL * h) / bh);
    const fit = this.fit;
    const dt = Math.max(0, Math.min(0.1, time - fit.t));
    const a = fit.ready ? 1 - Math.exp(-dt / FIT_TAU) : 1;           // first frame snaps, then ease
    fit.s = Math.exp(Math.log(fit.ready ? fit.s : target) + (Math.log(target) - Math.log(fit.ready ? fit.s : target)) * a);
    fit.cx = fit.ready ? fit.cx + ((x0 + x1) / 2 - fit.cx) * a : (x0 + x1) / 2;
    fit.cy = fit.ready ? fit.cy + ((y0 + y1) / 2 - fit.cy) * a : (y0 + y1) / 2;
    fit.t = time; fit.ready = true;
    const k = fit.s * zoom, ox = w / 2, oyc = oy + h / 2;
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (let i = 0; i < n; i++) {
      const sx = ox + (R[3 * i] - fit.cx) * k, sy = oyc + (R[3 * i + 1] - fit.cy) * k;
      P[3 * i] = sx; P[3 * i + 1] = sy; P[3 * i + 2] = R[3 * i + 2];
      if (sx < l) l = sx; if (sx > r) r = sx;
      if (sy < t) t = sy; if (sy > b) b = sy;
    }
    this.box = [l, t, r, b];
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
    this.fitTo(cam, w, h, oy, f.time, f.zoom ?? cam.zoom);                               // viewport is [oy, oy + h) inside the canvas
    const lod = n > LOD_N;
    const r0 = Math.max(2.2, Math.min(11, 5.2 * Math.pow(300 / n, 0.25) * (Math.min(w, h) / 380)));
    const mk = MARKER * Math.max(0.85, Math.min(1.35, f.scale));
    const m = f.model;
    const t = m ? m.done(f.pos) : 0;
    // A found route dims everything else to ~30% so the route reads at a glance; no route stays lit.
    const emph = m && m.found ? Math.max(0, Math.min(1, (f.pos - m.L) / 2)) : 0;
    const dim = 1 - (1 - DIM_TO) * emph;
    const routeLit = !!m && m.found && f.pos >= m.L;
    const acc = accent();

    ctx.save();
    ctx.beginPath(); ctx.rect(0, oy, w, h); ctx.clip();       // zoomed content never spills over the HUD band
    ctx.strokeStyle = '#fff';
    ctx.fillStyle = '#000';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. edges (hazard -> opacity / dash)
    ctx.lineWidth = 1;
    const step = n > 1500 ? 2 : 1;
    const reveal = f.edgeReveal ?? 1;
    for (const b of sc.buckets) {
      ctx.globalAlpha = b.alpha * dim;
      ctx.setLineDash(b.dash ? [3, 5] : []);
      ctx.beginPath();
      const upto = Math.floor(b.a.length * reveal);
      for (let i = 0; i < upto; i += step) {
        const a = b.a[i], c = b.b[i];
        ctx.moveTo(P[3 * a], P[3 * a + 1]);
        ctx.lineTo(P[3 * c], P[3 * c + 1]);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // 2. search tree: every edge considered so far
    if (m && t > 0) {
      ctx.globalAlpha = 0.6 * dim;
      ctx.beginPath();
      for (let k = 0; k < m.treeStep.length && m.treeStep[k] < t; k++) {
        const a = m.treeA[k], c = m.treeB[k];
        ctx.moveTo(P[3 * a], P[3 * a + 1]);
        ctx.lineTo(P[3 * c], P[3 * c + 1]);
      }
      ctx.stroke();
    }

    // 3. bodies grouped by state: 0 unseen, 1 frontier, 2 expanded, 3 obstacle
    const bodyA = f.bodyAlpha ?? 1;
    const cnt = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      let g = 0;
      if (sc.blocked[i] && !f.obstaclesAsBodies) g = 3;
      else if (m) {
        const es = m.expandStep[i];
        if (es >= 0 && es < t) g = 2;
        else if (m.discoverStep[i] <= t) g = 1;
      }
      this.lists[g][cnt[g]++] = i;
    }

    ctx.globalAlpha = 0.5 * dim * Math.max(bodyA, 0); ctx.lineWidth = 1;
    ctx.beginPath(); for (let j = 0; j < cnt[0]; j++) this.poly(ctx, this.lists[0][j], r0 * 0.8, lod); ctx.stroke();

    ctx.globalAlpha = 0.55 * dim * (f.bodyAlpha === undefined ? 1 : Math.max(0, (f.obstacleAlpha ?? bodyA))); ctx.setLineDash([2, 3]);           // obstacles: dashed outline + X
    ctx.beginPath();
    for (let j = 0; j < cnt[3]; j++) {
      const i = this.lists[3][j], x = P[3 * i], y = P[3 * i + 1], r = r0 * 0.8;
      if (!lod) this.poly(ctx, i, r, false);
      ctx.moveTo(x - r * 0.6, y - r * 0.6); ctx.lineTo(x + r * 0.6, y + r * 0.6);
      ctx.moveTo(x + r * 0.6, y - r * 0.6); ctx.lineTo(x - r * 0.6, y + r * 0.6);
    }
    ctx.stroke(); ctx.setLineDash([]);

    ctx.globalAlpha = 0.42 * dim;                                      // expanded: dim outline + dot
    ctx.beginPath(); for (let j = 0; j < cnt[2]; j++) this.poly(ctx, this.lists[2][j], r0 * 0.8, lod); ctx.stroke();
    ctx.globalAlpha = 0.85 * dim; ctx.fillStyle = '#fff';
    ctx.beginPath();
    for (let j = 0; j < cnt[2]; j++) {
      const i = this.lists[2][j];
      ctx.moveTo(P[3 * i] + 1.6, P[3 * i + 1]); ctx.arc(P[3 * i], P[3 * i + 1], 1.6, 0, Math.PI * 2);
    }
    ctx.fill(); ctx.fillStyle = '#000';

    ctx.globalAlpha = dim; ctx.lineWidth = 1.6;                        // frontier: bright, larger outline
    ctx.beginPath(); for (let j = 0; j < cnt[1]; j++) this.poly(ctx, this.lists[1][j], r0 * 1.15, lod); ctx.stroke();

    // no route: outline the boundary of the exhausted region (dashed hull of the expanded set), stay monochrome
    if (m && !m.found && f.pos >= m.L && cnt[2] > 0) {
      const hull = this.hull(this.lists[2], cnt[2]);
      ctx.globalAlpha = Math.min(1, (f.pos - m.L) / 2); ctx.lineWidth = 1.8; ctx.setLineDash([9, 7]);
      ctx.beginPath();
      if (hull.length >= 3) {
        ctx.moveTo(hull[0][0], hull[0][1]);
        for (let j = 1; j < hull.length; j++) ctx.lineTo(hull[j][0], hull[j][1]);
        ctx.closePath();
      } else if (hull.length === 2) { ctx.moveTo(hull[0][0], hull[0][1]); ctx.lineTo(hull[1][0], hull[1][1]); }
      else ctx.arc(hull[0][0], hull[0][1], r0 * 2, 0, Math.PI * 2);
      ctx.stroke(); ctx.setLineDash([]);
    }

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
        ctx.globalAlpha = f.pathAlpha; ctx.lineWidth = 3;
        ctx.strokeStyle = acc; ctx.shadowColor = acc; ctx.shadowBlur = 10;      // the route: accent line + soft glow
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
      ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; ctx.strokeStyle = '#fff';
      shipX = px; shipY = py;
    }

    // 6. goal: pulsing ring
    if (f.goal !== null) {
      const gx = P[3 * f.goal], gy = P[3 * f.goal + 1];
      const pulse = 0.5 + 0.5 * Math.sin(f.time * 4);
      ctx.globalAlpha = 1; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(gx, gy, r0 * (mk * 1.7 + mk * 0.7 * pulse), 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.arc(gx, gy, r0 * mk * 0.9, 0, Math.PI * 2); ctx.stroke();
    }
    // start marker stays behind when the ship leaves
    if (f.start !== null) {
      ctx.globalAlpha = 0.9; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(P[3 * f.start], P[3 * f.start + 1], r0 * mk * 0.5, 0, Math.PI * 2); ctx.stroke();
    }
    // ship: small triangle, accent while it flies the found route
    if (haveShip) {
      const s = r0 * mk * 1.9;
      ctx.save();
      ctx.translate(shipX, shipY); ctx.rotate(heading);
      ctx.globalAlpha = 1; ctx.lineWidth = 1.8; ctx.fillStyle = '#000';
      if (routeLit) ctx.strokeStyle = acc;
      ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * 0.8, s * 0.7); ctx.lineTo(-s * 0.45, 0); ctx.lineTo(-s * 0.8, -s * 0.7); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.restore();                                            // clip
  }

  /** convex hull (screen space) of the listed bodies: Andrew's monotone chain */
  private hull(list: Int32Array, count: number): [number, number][] {
    const pts: [number, number][] = [];
    for (let j = 0; j < count; j++) pts.push([this.proj[3 * list[j]], this.proj[3 * list[j] + 1]]);
    if (pts.length < 3) return pts;
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower: [number, number][] = [], upper: [number, number][] = [];
    for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
    for (const p of [...pts].reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
  }

  /** screen polyline of the found path (for the shatter effect) */
  pathPoints(path: number[]): [number, number][] {
    return path.map((v) => [this.proj[3 * v], this.proj[3 * v + 1]] as [number, number]);
  }
}
