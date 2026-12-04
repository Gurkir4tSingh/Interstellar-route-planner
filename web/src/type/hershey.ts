/**
 * Vector stroke text (Hershey Simplex Roman, public domain) for headings and HUD numbers.
 * Sizes are CAP HEIGHT in px. Use >= 28 so strokes survive 1080p video compression.
 * Digits and "." "," ":" sit in fixed-width cells so ticking numbers never jitter.
 */
import font from './hershey-simplex.json';

type Poly = [number, number][];
interface Glyph { polys: Poly[]; minX: number; maxX: number }

const CAP_TOP = font.capTop;                 // 1
const BASE = font.baseline;                  // 22
export const CAP_UNITS = BASE - CAP_TOP;     // 21 glyph units = cap height
const GAP = 5;                               // gap between glyphs, units
const SPACE = 12;
const DIGIT_CELL = 16;
const NARROW_CELL = 8;                       // . , :

function parse(d: string): Poly[] {
  const polys: Poly[] = [];
  let cur: Poly | null = null;
  for (const tok of d.match(/[ML]|-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?/g) ?? []) {
    if (tok === 'M') { cur = []; polys.push(cur); }
    else if (tok !== 'L') { const [x, y] = tok.split(',').map(Number); cur!.push([x, y - CAP_TOP]); }
  }
  return polys;
}

const glyphs = new Map<string, Glyph>();
for (const [ch, g] of Object.entries(font.glyphs as Record<string, { d: string; o: number }>)) {
  const polys = parse(g.d);
  const xs = polys.flat().map((p) => p[0]);
  glyphs.set(ch, { polys, minX: Math.min(...xs), maxX: Math.max(...xs) });
}
// Hershey is ASCII only. Custom glyphs we draw ourselves (a dot is a near-zero-length stroke with round caps):
glyphs.set('·', { polys: parse('M2,11 L2,11.4'), minX: 2, maxX: 2.4 });      // middle dot

interface Laid { path: string; width: number; polys: Poly[] }
const cache = new Map<string, Laid>();

function layout(text: string): Laid {
  const hit = cache.get(text);
  if (hit) return hit;
  let x = 0;
  const polys: Poly[] = [];
  for (const ch of text) {
    const g = glyphs.get(ch);
    if (!g) { x += SPACE; continue; }
    const w = g.maxX - g.minX;
    const cell = /[0-9]/.test(ch) ? DIGIT_CELL : /[.,:]/.test(ch) ? NARROW_CELL : w;
    const dx = x + (cell - w) / 2 - g.minX;
    for (const p of g.polys) polys.push(p.map(([px, py]) => [px + dx, py] as [number, number]));
    x += cell + GAP;
  }
  const out: Laid = {
    width: Math.max(0, x - GAP), polys,
    path: polys.map((p) => 'M' + p.map(([a, b]) => `${a},${b}`).join('L')).join(''),
  };
  if (cache.size > 800) cache.clear();
  cache.set(text, out);
  return out;
}

const p2d = new Map<string, Path2D>();
function path2d(text: string): Path2D {
  let p = p2d.get(text);
  if (!p) {
    p = new Path2D(layout(text).path);
    if (p2d.size > 800) p2d.clear();
    p2d.set(text, p);
  }
  return p;
}

/** Width in px of `text` at cap height `capH`. */
export function textWidth(text: string, capH: number): number {
  return layout(text).width * (capH / CAP_UNITS);
}

/** Draw stroke text on a canvas. (x, y) is the top-left of the cap height box. */
export function drawStrokeText(
  ctx: CanvasRenderingContext2D, text: string, x: number, y: number, capH: number,
  opts: { align?: 'left' | 'right' | 'center'; lineWidth?: number; alpha?: number; halo?: number } = {},
): number {
  const s = capH / CAP_UNITS;
  const w = layout(text).width * s;
  const ox = opts.align === 'right' ? x - w : opts.align === 'center' ? x - w / 2 : x;
  const lw = opts.lineWidth ?? 2;
  ctx.save();
  ctx.translate(ox, y);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (opts.alpha !== undefined) ctx.globalAlpha *= opts.alpha;
  ctx.setLineDash([]);
  const path = path2d(text);
  if (opts.halo) {                       // black outline so text stays legible over line art
    const ink = ctx.strokeStyle;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = (lw + opts.halo) / s;
    ctx.stroke(path);
    ctx.strokeStyle = ink;
  }
  ctx.lineWidth = lw / s;
  ctx.stroke(path);
  ctx.restore();
  return w;
}

/** An <svg> element with stroke text, for headings and section titles. */
export function strokeTextSVG(text: string, capH: number, opts: { lineWidth?: number } = {}): SVGSVGElement {
  const { path, width } = layout(text);
  const pad = 2;
  const s = capH / CAP_UNITS;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `${-pad} ${-pad} ${width + 2 * pad} ${CAP_UNITS + 2 * pad}`);
  svg.setAttribute('width', String((width + 2 * pad) * s));
  svg.setAttribute('height', String((CAP_UNITS + 2 * pad) * s));
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', text);
  svg.classList.add('stroke-text');
  const el = document.createElementNS(ns, 'path');
  el.setAttribute('d', path);
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', 'currentColor');
  el.setAttribute('stroke-width', String(opts.lineWidth ?? 2));
  el.setAttribute('stroke-linecap', 'round');
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(el);
  return svg;
}

/** Characters used for scramble/decode effects (all exist in the font). */
export const SCRAMBLE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
