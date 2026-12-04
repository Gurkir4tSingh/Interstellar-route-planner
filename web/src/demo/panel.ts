import { fixed } from '@/core/format';
import type { Camera } from '@/gfx/camera';
import { decodeText, Shatter } from '@/gfx/effects';
import type { RunModel } from '@/gfx/playback';
import { accent, uiScale } from '@/gfx/theme';
import { Scene, UniverseView } from '@/gfx/universeView';
import type { ZoomTarget } from '@/gfx/zoom';
import { drawStrokeText, textWidth } from '@/type/hershey';

const EXPLOSION_RATIO = 1.5;
const CALLOUT_MS = 2800;
const HUD_CAP = 28;              // stroke-font cap height at the 1080p design size; scales with the root font size
const EXPANDED_BOOST = 1.35;     // HUD is larger when a panel fills the stage
const STAMP_CAP = 15;            // result stamp cap height at the 1080p design size
const HUD_FLOOR = 18;            // narrow panels shrink the one-line HUD down to this cap height before it wraps

const monoFont = (px: number) => `500 ${px}px "IBM Plex Mono", monospace`;
const displayName = (label: string) => label.replace(/^[^(]+/, (s) => s.toUpperCase());   // keep "(2x h)" as is

interface Layout {
  cap: number; mono: number; pad: number;
  lines: 1 | 2;                 // HUD line wraps (label+EXP / COST) when it cannot fit next to the status
  band: number;                 // height reserved at the top for the HUD: the universe is fitted below it
  leftW: number; statusW: number;
}

/** One algorithm's canvas. The HUD owns a reserved top band; the universe is fitted into the rest. */
export class Panel implements ZoomTarget {
  readonly el = document.createElement('div');
  readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  view: UniverseView | null = null;
  model: RunModel | null = null;
  expanded = false;
  /** wheel/pinch zoom of THIS panel only (1 = fitted) */
  zoom = 1;
  /** a run exists but this algorithm is not in it (ticked after the run): shown as NOT RUN, never as READY */
  notRun = false;
  private lastPos = 0;
  private ratio: number | null = null;
  private effect = false;
  private fx: 'idle' | 'boom' | 'settled' = 'idle';
  private fxAt = 0;
  private shatter: Shatter | null = null;
  private w = 0;
  private h = 0;
  private lay: Layout = { cap: 28, mono: 20, pad: 16, lines: 1, band: 60, leftW: 0, statusW: 0 };
  private ro: ResizeObserver;

  constructor(readonly algo: string, readonly label: string) {
    this.el.className = 'panel';
    this.canvas.className = 'panel-canvas';
    this.el.append(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.el);
  }

  destroy() { this.ro.disconnect(); this.el.remove(); }

  setScene(scene: Scene | null) { this.view = scene ? new UniverseView(scene) : null; }

  setModel(model: RunModel | null, ratio: number | null, effect: boolean) {
    this.model = model; this.ratio = ratio; this.effect = effect;
    this.fx = 'idle'; this.shatter = null;
    this.computeLayout();
  }

  setExpanded(b: boolean) { this.expanded = b; this.computeLayout(); }

  setNotRun(b: boolean) { this.notRun = b; this.computeLayout(); }

  private resize() {
    const r = this.el.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);          // sharp on retina/4K, capped for speed
    this.w = Math.max(1, Math.floor(r.width)); this.h = Math.max(1, Math.floor(r.height));
    this.canvas.width = Math.floor(this.w * dpr); this.canvas.height = Math.floor(this.h * dpr);
    this.canvas.style.width = `${this.w}px`; this.canvas.style.height = `${this.h}px`;
    this.computeLayout();
  }

  /** HUD sizes follow the root font size (fluid), and the top band is sized for the worst-case text. */
  private computeLayout() {
    const { ctx, w } = this;
    if (w < 40) return;
    const s = uiScale(), big = this.expanded ? EXPANDED_BOOST : 1;
    const mono = Math.max(13, 20 * s * (this.expanded ? 1.2 : 1));
    const pad = 16 * s;
    ctx.font = monoFont(mono);
    // widest text this run can show: its final values (digits are fixed-width, so this is exact)
    const m = this.model;
    const ratioTxt = this.ratio !== null ? `  ${fixed(this.ratio, 2)}x` : '';
    const statusTxt = this.notRun ? 'PRESS RUN SEARCH' : m ? `DONE @ ${m.L}${ratioTxt}` : 'DONE @ 99';
    const frontTxt = m ? `FRONTIER ${m.res.max_frontier}` : 'FRONTIER 99';
    const statusW = Math.max(ctx.measureText(statusTxt).width, ctx.measureText(frontTxt).width);
    let cap = Math.max(16, HUD_CAP * s * big);
    const costTxt = m && m.found ? (m.res.cost as number).toFixed(1) : '-';
    const worst = this.notRun
      ? `${displayName(this.label)}  NOT RUN`
      : `${displayName(this.label)}  EXP ${m ? m.L : 99}  COST ${costTxt}`;
    const avail = w - 2 * pad - statusW - 24 * s;
    let lines: 1 | 2 = 1;
    let leftW = textWidth(worst, cap);
    if (leftW > avail) {
      // narrow panel: keep ONE line and shrink it, down to a small floor; wrap only if even that cannot fit
      const floor = Math.max(14, HUD_FLOOR * s);
      const fit = (cap * avail) / leftW;
      if (fit >= floor) { cap = fit; leftW = avail; }
      else {
        lines = 2;
        cap = floor;
        const head = `${displayName(this.label)}  EXP 9999`;
        if (textWidth(head, cap) > avail) cap = Math.max(12, (cap * avail) / textWidth(head, cap));
        leftW = Math.min(avail, textWidth(head, cap));
      }
    }
    const left = lines * cap + (lines - 1) * 8 * s;
    const right = 2 * mono * 1.3;
    this.lay = { cap, mono, pad, lines, leftW, statusW, band: Math.round(1.3 * pad + Math.max(left, right)) };
  }

  /** for tests: where things are, so overlap can be asserted */
  layoutInfo() {
    const { w, h, lay } = this;
    const free = h - lay.band;
    const [l, t, r, b] = this.view ? this.view.bounds() : [0, 0, 0, 0];
    const m = this.model;
    const state = this.notRun ? 'notrun' : !m ? 'ready' : this.lastPos < m.L ? 'searching' : 'done';
    return { w, h, band: lay.band, cap: lay.cap, lines: lay.lines, leftW: lay.leftW, statusW: lay.statusW, pad: lay.pad,
      // the fitted cloud (screen bounding box) and how much of the free area it fills in its limiting dimension
      cloud: { l, t, r, b }, fill: this.view ? Math.max((r - l) / w, (b - t) / free) : 0,
      state, zoom: this.zoom, hidden: this.el.hidden };
  }

  private get boomed() { return this.effect && this.model?.found && (this.ratio ?? 0) > EXPLOSION_RATIO; }

  /** called while playing forward: fires the shatter when this panel's path completes */
  crossed(prev: number, pos: number, now: number) {
    const m = this.model;
    if (m && this.boomed && prev < m.total && pos >= m.total && this.view) {
      this.shatter = new Shatter(this.view.pathPoints(m.res.path), now);
      this.fx = 'boom'; this.fxAt = now;
    }
  }

  /** after a seek: no animation, just the end state if we are past the end */
  sync(pos: number, now: number) {
    const m = this.model;
    if (m && this.boomed && pos >= m.total) { if (this.fx === 'idle') { this.fx = 'settled'; this.fxAt = now - 5000; } }
    else { this.fx = 'idle'; this.shatter = null; }
  }

  pick(x: number, y: number) { return this.view ? this.view.pick(x, y) : -1; }

  render(pos: number, cam: Camera, now: number, start: number | null, goal: number | null) {
    const { ctx, w, h } = this;
    if (this.el.hidden || w < 40) return;
    this.lastPos = pos;
    const dpr = this.canvas.width / w;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.shadowBlur = 0;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    const m = this.model;
    const { band } = this.lay;
    if (this.view) {
      const age = now - this.fxAt;
      const pathAlpha = this.fx === 'idle' || !this.boomed ? 1 : this.shatter && age < Shatter.LIFE_MS ? 0 : 0.35;
      this.view.render(ctx, w, h - band, band, cam, { pos, model: m, start, goal, time: now / 1000, pathAlpha, scale: uiScale(), zoom: this.zoom });
      if (this.shatter && !this.shatter.draw(ctx, now)) this.shatter = null;
    }
    this.hud(pos, now);
    this.stamp(pos);
    this.corners();
  }

  /** mono text with a black halo so it reads over the line art */
  private mono(text: string, x: number, y: number, align: CanvasTextAlign) {
    const { ctx, lay } = this;
    ctx.font = monoFont(lay.mono); ctx.textBaseline = 'top'; ctx.textAlign = align;
    ctx.lineWidth = 6; ctx.lineJoin = 'round'; ctx.strokeStyle = '#000'; ctx.strokeText(text, x, y);
    ctx.fillStyle = '#fff'; ctx.globalAlpha = 1; ctx.fillText(text, x, y);
  }

  private hud(pos: number, now: number) {
    const { ctx, w, lay } = this;
    const m = this.model;
    const padY = lay.pad * 0.65;
    const s = uiScale();

    // top-right: status, then live frontier size
    // (a panel for an algorithm that is not in the run says NOT RUN: it never sits at READY after a run)
    let status = this.notRun ? 'NOT RUN' : 'READY';
    if (m) {
      status = pos < m.L ? 'SEARCHING' : `DONE @ ${m.L}`;
      if (pos >= m.L && m.found && this.ratio !== null) status += `  ${fixed(this.ratio, 2)}x`;
    }
    this.mono(status, w - lay.pad, padY, 'right');
    if (m) this.mono(`FRONTIER ${m.frontierSize(pos)}`, w - lay.pad, padY + lay.mono * 1.3, 'right');
    else if (this.notRun) this.mono('PRESS RUN SEARCH', w - lay.pad, padY + lay.mono * 1.3, 'right');

    // top-left: one line, "UCS  EXP 81  COST 2442.1". Narrow panels shrink it; it wraps only as a last resort.
    const done = m ? m.done(pos) : 0;
    let tail = '';
    if (m && pos >= m.L) tail = m.found ? `COST ${m.scoreCost(pos).toFixed(1)}` : 'COST -';
    else if (m) tail = 'COST -';
    const head = this.notRun ? `${displayName(this.label)}  NOT RUN` : `${displayName(this.label)}  EXP ${done}`;
    ctx.strokeStyle = '#fff'; ctx.globalAlpha = 1;
    const lw = Math.max(1.6, 2 * Math.min(1.3, s));
    if (lay.lines === 1) {
      drawStrokeText(ctx, tail ? `${head}  ${tail}` : head, lay.pad, padY, lay.cap, { lineWidth: lw, halo: 6 });
    } else {
      drawStrokeText(ctx, head, lay.pad, padY, lay.cap, { lineWidth: lw, halo: 6 });
      if (tail) drawStrokeText(ctx, tail, lay.pad, padY + lay.cap + 8 * s, lay.cap, { lineWidth: lw, halo: 6 });
    }

    // call-out for the cost-ratio effect: "2.37x OPTIMAL", decoding in, then fading so the scene is visible
    const calloutAge = now - this.fxAt;
    if (m && this.fx === 'boom' && calloutAge < CALLOUT_MS) {
      const text = `${fixed(this.ratio ?? 0, 2)}x OPTIMAL`;
      const shown = decodeText(text, (calloutAge - 250) / 650);
      const capB = Math.min(52 * Math.max(0.6, s), Math.floor((w - 80) / textWidth(text, 1)));
      const tw = textWidth(text, capB);
      const cx = w / 2, cy = lay.band + (this.h - lay.band) / 2;
      const fade = Math.min(1, (CALLOUT_MS - calloutAge) / 400);
      ctx.fillStyle = '#000'; ctx.globalAlpha = 0.9 * fade;
      ctx.fillRect(cx - tw / 2 - 22, cy - capB / 2 - 18, tw + 44, capB + 36);
      ctx.globalAlpha = fade; ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff';
      ctx.strokeRect(cx - tw / 2 - 22, cy - capB / 2 - 18, tw + 44, capB + 36);
      drawStrokeText(ctx, shown, cx, cy - capB / 2, capB, { align: 'center', lineWidth: 2.6 });
      ctx.globalAlpha = 1;
    }
  }

  /**
   * Result stamp, bottom-right. Found: accent box, black text. No route: inverted (white box,
   * black text), no colour.
   */
  private stamp(pos: number) {
    const m = this.model;
    if (!m) return;
    let text = '', bg = '';
    if (m.found && m.pathDone(pos)) { text = `ROUTE FOUND · COST ${(m.res.cost as number).toFixed(1)}`; bg = accent(); }
    else if (!m.found && pos >= m.L) { text = 'NO ROUTE'; bg = '#fff'; }
    if (!text) return;
    const { ctx, w, h, lay } = this;
    const s = uiScale();
    // small on purpose: the stamp flags the result, the route itself is the picture
    let cap = Math.max(11, STAMP_CAP * s * (this.expanded ? EXPANDED_BOOST : 1));
    const maxW = w - 2 * lay.pad;
    const padX = () => cap * 0.6, padY = () => cap * 0.4;
    if (textWidth(text, cap) + 2 * padX() > maxW) cap = Math.max(10, (cap * (maxW - 2 * cap * 0.6)) / textWidth(text, cap));
    const bw = textWidth(text, cap) + 2 * padX(), bh = cap + 2 * padY();
    const x = w - lay.pad * 0.6 - bw, y = h - lay.pad * 0.6 - bh;
    ctx.globalAlpha = 1; ctx.setLineDash([]);
    ctx.fillStyle = bg; ctx.fillRect(x, y, bw, bh);
    ctx.strokeStyle = '#000';
    drawStrokeText(ctx, text, x + padX(), y + padY(), cap, { lineWidth: Math.max(1.6, cap / 11) });
  }

  /** corner brackets, the only panel chrome */
  private corners() {
    const { ctx, w, h } = this;
    ctx.globalAlpha = 1; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.setLineDash([]);
    const b = 16, o = 1;
    ctx.beginPath();
    ctx.moveTo(o, b); ctx.lineTo(o, o); ctx.lineTo(b, o);
    ctx.moveTo(w - b, o); ctx.lineTo(w - o, o); ctx.lineTo(w - o, b);
    ctx.moveTo(o, h - b); ctx.lineTo(o, h - o); ctx.lineTo(b, h - o);
    ctx.moveTo(w - b, h - o); ctx.lineTo(w - o, h - o); ctx.lineTo(w - o, h - b);
    ctx.stroke();
  }
}
