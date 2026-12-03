import { SCRAMBLE_CHARS } from '@/type/hershey';

/**
 * Vector "asteroid breaking apart": the path polyline is cut into short segments that fly outward,
 * spin and fade. Used when an algorithm's cost is far above optimal (the greedy trap).
 */
interface Frag { mx: number; my: number; hx: number; hy: number; vx: number; vy: number; w: number }

export class Shatter {
  static readonly LIFE_MS = 1500;
  private frags: Frag[] = [];

  constructor(pts: [number, number][], readonly born: number) {
    if (pts.length < 2) return;
    let cx = 0, cy = 0;
    for (const [x, y] of pts) { cx += x; cy += y; }
    cx /= pts.length; cy /= pts.length;
    const pieces = 3;
    for (let i = 0; i + 1 < pts.length; i++) {
      for (let k = 0; k < pieces; k++) {
        const a = k / pieces, b = (k + 1) / pieces;
        const x0 = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * a, y0 = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * a;
        const x1 = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * b, y1 = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * b;
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
        let dx = mx - cx, dy = my - cy;
        const d = Math.hypot(dx, dy) || 1;
        dx /= d; dy /= d;
        const sp = 70 + Math.random() * 170;
        this.frags.push({
          mx, my, hx: (x1 - x0) / 2, hy: (y1 - y0) / 2,
          vx: dx * sp + (Math.random() - 0.5) * 60, vy: dy * sp + (Math.random() - 0.5) * 60,
          w: (Math.random() - 0.5) * 7,
        });
      }
    }
  }

  /** draws the fragments; returns false once everything has faded */
  draw(ctx: CanvasRenderingContext2D, now: number): boolean {
    const age = now - this.born;
    if (age > Shatter.LIFE_MS) return false;
    const u = age / 1000;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - Math.pow(age / Shatter.LIFE_MS, 1.6));
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath();
    for (const f of this.frags) {
      const x = f.mx + f.vx * u, y = f.my + f.vy * u, a = f.w * u;
      const c = Math.cos(a), s = Math.sin(a);
      ctx.moveTo(x - (f.hx * c - f.hy * s), y - (f.hx * s + f.hy * c));
      ctx.lineTo(x + (f.hx * c - f.hy * s), y + (f.hx * s + f.hy * c));
    }
    ctx.stroke();
    ctx.restore();
    return true;
  }
}

/** Scramble/decode: letters and digits resolve left to right, everything else is fixed. */
export function decodeText(final: string, progress: number): string {
  const p = Math.max(0, Math.min(1, progress));
  const settled = Math.floor(final.length * p);
  let out = '';
  for (let i = 0; i < final.length; i++) {
    const ch = final[i];
    out += i < settled || !/[A-Z0-9]/.test(ch) ? ch : SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)];
  }
  return out;
}
