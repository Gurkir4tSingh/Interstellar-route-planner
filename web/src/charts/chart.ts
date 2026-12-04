/**
 * Vector charts redrawn from summary.json in the project's style: white strokes on black, no colour.
 * Series are told apart by dash pattern + marker (lines) or hatching (bars), and labelled directly.
 * draw(p) reveals the chart left to right, so scroll can draw it in. Hover shows exact values.
 */
export interface ChartSeries { id: string; label: string; values: (number | null)[] }

export interface ChartSpec {
  kind: 'line' | 'bars';
  xLabels: string[];
  series: ChartSeries[];
  yLabel: string;
  xTitle?: string;
  fmt: (v: number) => string;
  log?: boolean;
  yMin?: number;
  yMax?: number;
}

export interface ChartHandle { svg: SVGSVGElement; draw(p: number): void; destroy(): void }

const NS = 'http://www.w3.org/2000/svg';
const W = 1000, H = 560, ML = 118, MR = 150, MT = 26, MB = 96;
const PW = W - ML - MR, PH = H - MT - MB;
const DASH = ['', '11 7', '2 8', '15 6 3 6', '26 8'];
const MARKS = ['circle', 'square', 'triangle', 'diamond', 'cross'];
const FONT = 20;

const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, parent?: Element) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.append(e);
  return e;
};

function niceTicks(lo: number, hi: number, target = 5): number[] {
  const span = hi - lo || 1;
  const raw = span / target, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

function marker(parent: Element, kind: string, x: number, y: number, r = 7) {
  const a = { fill: '#000', stroke: '#fff', 'stroke-width': 2 };
  if (kind === 'circle') return el('circle', { cx: x, cy: y, r, ...a }, parent);
  if (kind === 'square') return el('rect', { x: x - r, y: y - r, width: 2 * r, height: 2 * r, ...a }, parent);
  if (kind === 'triangle') return el('path', { d: `M${x},${y - r - 1} L${x + r + 1},${y + r} L${x - r - 1},${y + r} Z`, ...a }, parent);
  if (kind === 'diamond') return el('path', { d: `M${x},${y - r - 2} L${x + r + 2},${y} L${x},${y + r + 2} L${x - r - 2},${y} Z`, ...a }, parent);
  return el('path', { d: `M${x - r},${y - r} L${x + r},${y + r} M${x + r},${y - r} L${x - r},${y + r}`, fill: 'none', stroke: '#fff', 'stroke-width': 2.4 }, parent);
}

export function renderChart(host: HTMLElement, spec: ChartSpec): ChartHandle {
  const id = `c${Math.random().toString(36).slice(2, 8)}`;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': spec.yLabel, preserveAspectRatio: 'xMidYMid meet' });
  const defs = el('defs', {}, svg);
  const clip = el('clipPath', { id: `${id}clip` }, defs);
  const clipRect = el('rect', { x: ML - 20, y: 0, width: 0, height: H }, clip);
  // hatch patterns for bars
  const hatch = (n: number, d: string) => {
    const pt = el('pattern', { id: `${id}h${n}`, width: 10, height: 10, patternUnits: 'userSpaceOnUse' }, defs);
    el('path', { d, stroke: '#fff', 'stroke-width': 1.6, fill: 'none' }, pt);
  };
  hatch(1, 'M-2,12 L12,-2 M-2,2 L2,-2 M8,12 L12,8');
  hatch(2, 'M-2,-2 L12,12 M8,-2 L12,2 M-2,8 L2,12');
  hatch(3, 'M0,5 L10,5 M5,0 L5,10');
  hatch(4, 'M0,5 L10,5');

  // ---- scales ---------------------------------------------------------------------------------
  const all = spec.series.flatMap((s) => s.values).filter((v): v is number => v !== null && Number.isFinite(v));
  let lo = spec.yMin ?? (spec.kind === 'bars' || !all.length ? 0 : Math.min(...all));
  let hi = spec.yMax ?? (all.length ? Math.max(...all) : 1);
  if (spec.log) { lo = Math.max(spec.yMin ?? Math.min(...all.filter((v) => v > 0)) / 1.6, 1e-9); hi = hi * 1.5; }
  else if (spec.yMax === undefined) hi = hi + (hi - lo) * 0.1 || 1;
  if (spec.kind === 'line' && spec.yMin === undefined && !spec.log) lo = Math.max(0, lo - (hi - lo) * 0.08);
  const L = (v: number) => Math.log10(v);
  const yOf = (v: number) => MT + PH - ((spec.log ? (L(v) - L(lo)) / (L(hi) - L(lo)) : (v - lo) / (hi - lo)) * PH);
  const n = spec.xLabels.length;
  const xOf = (i: number) => ML + ((i + 0.5) * PW) / n;

  // ---- axes (static) --------------------------------------------------------------------------
  const axes = el('g', { class: 'axes' }, svg);
  const ticks = spec.log
    ? Array.from({ length: Math.ceil(L(hi)) - Math.floor(L(lo)) + 1 }, (_, k) => Math.pow(10, Math.floor(L(lo)) + k)).filter((v) => v >= lo * 0.999 && v <= hi * 1.001)
    : niceTicks(lo, hi);
  for (const t of ticks) {
    const y = yOf(t);
    el('line', { x1: ML, x2: ML + PW, y1: y, y2: y, stroke: '#fff', 'stroke-opacity': 0.2, 'stroke-width': 1 }, axes);
    const txt = el('text', { x: ML - 12, y: y + 7, 'text-anchor': 'end', 'font-size': FONT, fill: '#fff' }, axes);
    txt.textContent = spec.fmt(t);
  }
  el('path', { d: `M${ML},${MT} L${ML},${MT + PH} L${ML + PW},${MT + PH}`, fill: 'none', stroke: '#fff', 'stroke-width': 1.5 }, axes);
  const step = Math.ceil((n * 62) / PW);                       // thin x labels if they would collide
  spec.xLabels.forEach((lab, i) => {
    if (i % step) return;
    const t = el('text', { x: xOf(i), y: MT + PH + 32, 'text-anchor': 'middle', 'font-size': FONT, fill: '#fff' }, axes);
    t.textContent = lab;
  });
  if (spec.xTitle) { const t = el('text', { x: ML + PW / 2, y: H - 16, 'text-anchor': 'middle', 'font-size': FONT - 2, fill: '#fff', 'fill-opacity': 0.72 }, axes); t.textContent = spec.xTitle; }
  const yl = el('text', { x: 0, y: 0, transform: `translate(26,${MT + PH / 2}) rotate(-90)`, 'text-anchor': 'middle', 'font-size': FONT - 2, fill: '#fff', 'fill-opacity': 0.72 }, axes);
  yl.textContent = spec.yLabel;

  // ---- series (revealed by the clip) ------------------------------------------------------------
  const body = el('g', { 'clip-path': `url(#${id}clip)` }, svg);
  const labels = el('g', { class: 'end-labels', opacity: 0 }, svg);
  const ns = spec.series.length;

  if (spec.kind === 'line') {
    spec.series.forEach((s, si) => {
      let d = '', pen = false;
      s.values.forEach((v, i) => {
        if (v === null || !Number.isFinite(v) || (spec.log && v <= 0)) { pen = false; return; }
        d += `${pen ? 'L' : 'M'}${xOf(i)},${yOf(v)} `; pen = true;
      });
      el('path', { d, fill: 'none', stroke: '#fff', 'stroke-width': 2.4, 'stroke-dasharray': DASH[si % DASH.length], 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, body);
      s.values.forEach((v, i) => { if (v !== null && Number.isFinite(v) && !(spec.log && v <= 0)) marker(body, MARKS[si % MARKS.length], xOf(i), yOf(v)); });
    });
  } else {
    const gw = (PW / n) * 0.78, bw = gw / ns;
    spec.series.forEach((s, si) => {
      s.values.forEach((v, i) => {
        if (v === null || !Number.isFinite(v)) return;
        const x = xOf(i) - gw / 2 + si * bw, y = yOf(Math.max(v, lo)), h = MT + PH - y;
        if (si % 5) el('rect', { x, y, width: bw - 3, height: Math.max(0, h), fill: `url(#${id}h${si % 5})`, stroke: 'none' }, body);
        el('rect', { x, y, width: bw - 3, height: Math.max(0, h), fill: 'none', stroke: '#fff', 'stroke-width': 2 }, body);
        if (n * ns <= 16) {
          const t = el('text', { x: x + (bw - 3) / 2, y: y - 8, 'text-anchor': 'middle', 'font-size': FONT - 2, fill: '#fff' }, body);
          t.textContent = spec.fmt(v);
        }
      });
    });
  }

  // direct labels at the right edge (lines) / legend swatches (bars): no reliance on colour
  const last = spec.series.map((s, si) => {
    let li = s.values.length - 1;
    while (li > 0 && (s.values[li] === null)) li--;
    return { s, si, y: spec.kind === 'line' && s.values[li] !== null ? yOf(s.values[li] as number) : 0 };
  });
  if (spec.kind === 'line') {
    last.sort((a, b) => a.y - b.y);
    let prev = -1e9;
    for (const l of last) { l.y = Math.max(l.y, prev + 26); prev = l.y; }
    for (const l of last) {
      marker(labels, MARKS[l.si % MARKS.length], ML + PW + 22, l.y, 5);
      const t = el('text', { x: ML + PW + 38, y: l.y + 7, 'font-size': FONT - 1, fill: '#fff' }, labels);
      t.textContent = l.s.label;
    }
  } else {
    spec.series.forEach((s, si) => {
      const y = MT + 6 + si * 30;
      const sw = el('g', {}, labels);
      el('rect', { x: ML + PW + 14, y: y - 12, width: 22, height: 20, fill: si % 5 ? `url(#${id}h${si % 5})` : 'none', stroke: '#fff', 'stroke-width': 2 }, sw);
      const t = el('text', { x: ML + PW + 44, y: y + 5, 'font-size': FONT - 2, fill: '#fff' }, sw);
      t.textContent = s.label;
    });
  }

  // ---- hover: exact values -----------------------------------------------------------------------
  const hover = el('g', { opacity: 0, 'pointer-events': 'none' }, svg);
  const vline = el('line', { y1: MT, y2: MT + PH, stroke: '#fff', 'stroke-dasharray': '4 5', 'stroke-width': 1.2 }, hover);
  const tipBox = el('rect', { fill: '#000', stroke: '#fff', 'stroke-width': 1.5 }, hover);
  const tipText = el('text', { 'font-size': FONT - 2, fill: '#fff' }, hover);
  const catcher = el('rect', { x: ML, y: MT, width: PW, height: PH, fill: 'transparent' }, svg);
  const show = (e: PointerEvent) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.floor(((px - ML) / PW) * n)));
    const x = xOf(i);
    tipText.replaceChildren();
    const rows = [spec.xLabels[i], ...spec.series.map((s) => `${s.label}: ${s.values[i] === null ? '-' : spec.fmt(s.values[i] as number)}`)];
    rows.forEach((row, k) => { const ts = el('tspan', { x: 0, dy: k ? FONT : 0 }, tipText); ts.textContent = row; });
    const bw = Math.max(...rows.map((t) => t.length)) * 11.4 + 24, bh = rows.length * FONT + 18;
    const bx = x + 18 + bw > ML + PW + MR - 4 ? x - 18 - bw : x + 18, by = MT + 8;
    tipBox.setAttribute('x', String(bx)); tipBox.setAttribute('y', String(by));
    tipBox.setAttribute('width', String(bw)); tipBox.setAttribute('height', String(bh));
    tipText.setAttribute('transform', `translate(${bx + 12},${by + FONT + 2})`);
    vline.setAttribute('x1', String(x)); vline.setAttribute('x2', String(x));
    hover.setAttribute('opacity', '1');
  };
  catcher.addEventListener('pointermove', show as EventListener);
  catcher.addEventListener('pointerleave', () => hover.setAttribute('opacity', '0'));

  host.replaceChildren(svg);
  const smooth = (x: number) => Math.max(0, Math.min(1, x));
  return {
    svg,
    draw(p: number) {
      clipRect.setAttribute('width', String(smooth(p) * (PW + 60)));
      labels.setAttribute('opacity', String(smooth((p - 0.85) / 0.15)));
    },
    destroy() { svg.remove(); },
  };
}
