import { fixed } from '@/core/format';
import type { Camera } from '@/gfx/camera';
import { decodeText, Shatter } from '@/gfx/effects';
import type { RunModel } from '@/gfx/playback';
import { Scene, UniverseView } from '@/gfx/universeView';
import { drawStrokeText, textWidth } from '@/type/hershey';

const EXPLOSION_RATIO = 1.5;
const CALLOUT_MS = 2800;
const HUD_CAP = 28;              // stroke-font cap height, px
const HUD_CAP_MIN = 24;          // below this the cost wraps to a second line instead of shrinking
const MONO = '500 20px "IBM Plex Mono", monospace';

/** One algorithm's canvas: the universe fills the panel; the HUD is overlaid on top of it. */
export class Panel {
  readonly el = document.createElement('div');
  readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  view: UniverseView | null = null;
  model: RunModel | null = null;
  private ratio: number | null = null;
  private effect = false;
  private fx: 'idle' | 'boom' | 'settled' = 'idle';
  private fxAt = 0;
  private shatter: Shatter | null = null;
  private w = 0;
  private h = 0;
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
  }

  private resize() {
    const r = this.el.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.max(1, Math.floor(r.width)); this.h = Math.max(1, Math.floor(r.height));
    this.canvas.width = Math.floor(this.w * dpr); this.canvas.height = Math.floor(this.h * dpr);
    this.canvas.style.width = `${this.w}px`; this.canvas.style.height = `${this.h}px`;
  }

  private get boomed() { return this.effect && this.model?.found && (this.ratio ?? 0) > EXPLOSION_RATIO; }

  /** called while playing forward: fires the shatter when this panel's path completes */
  crossed(prev: number, pos: number, now: number) {
    const m = this.model;
    if (!m) return;
    if (this.boomed && prev < m.total && pos >= m.total && this.view) {
      this.shatter = new Shatter(this.view.pathPoints(m.res.path), now);
      this.fx = 'boom'; this.fxAt = now;
    } else if (!m.found && prev < m.L && pos >= m.L) {
      this.fx = 'boom'; this.fxAt = now;       // reuse the decode for "NO ROUTE"
    }
  }

  /** after a seek: no animation, just the end state if we are past the end */
  sync(pos: number, now: number) {
    const m = this.model;
    if (!m) { this.fx = 'idle'; return; }
    const past = m.found ? pos >= m.total : pos >= m.L;
    const wants = m.found ? this.boomed : true;
    if (past && wants) { if (this.fx === 'idle') { this.fx = 'settled'; this.fxAt = now - 5000; } }
    else { this.fx = 'idle'; this.shatter = null; }
  }

  pick(x: number, y: number) { return this.view ? this.view.pick(x, y) : -1; }

  render(pos: number, cam: Camera, now: number, start: number | null, goal: number | null) {
    const { ctx, w, h } = this;
    const dpr = this.canvas.width / w;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1; ctx.setLineDash([]);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    const m = this.model;
    if (this.view) {
      const age = now - this.fxAt;
      const pathAlpha = this.fx === 'idle' || !this.boomed ? 1 : this.shatter && age < Shatter.LIFE_MS ? 0 : 0.35;
      this.view.render(ctx, w, h, 0, cam, { pos, model: m, start, goal, time: now / 1000, pathAlpha });
      if (this.shatter && !this.shatter.draw(ctx, now)) this.shatter = null;
    }
    this.hud(pos, now);
    this.corners();
  }

  /** mono text with a black halo so it reads over the line art */
  private mono(text: string, x: number, y: number, align: CanvasTextAlign) {
    const { ctx } = this;
    ctx.font = MONO; ctx.textBaseline = 'top'; ctx.textAlign = align;
    ctx.lineWidth = 6; ctx.lineJoin = 'round'; ctx.strokeStyle = '#000'; ctx.strokeText(text, x, y);
    ctx.fillStyle = '#fff'; ctx.globalAlpha = 1; ctx.fillText(text, x, y);
  }

  private hud(pos: number, now: number) {
    const { ctx, w, h } = this;
    const m = this.model;
    const pad = 16;

    // top-right status
    let status = 'READY';
    if (m) {
      status = pos < m.L ? 'SEARCHING' : `DONE @ ${m.L}`;
      if (pos >= m.L && m.found && this.ratio !== null) status += `  ${fixed(this.ratio, 2)}x`;
    }
    this.mono(status, w - pad, 16, 'right');
    ctx.font = MONO;
    const statusW = ctx.measureText(status).width;

    // top-left: one line, "UCS  EXP 81  COST 2442.1"
    const done = m ? m.done(pos) : 0;
    let tail = '';
    if (m && !m.found && pos >= m.L) tail = 'NO ROUTE';
    else if (m && m.found && pos >= m.L) tail = `COST ${m.scoreCost(pos).toFixed(1)}`;
    else if (m) tail = 'COST -';
    const name = this.label.replace(/^[^(]+/, (s) => s.toUpperCase());      // "A* (2x h)": keep the 2x h as is
    const head = `${name}  EXP ${done}`;
    const full = tail ? `${head}  ${tail}` : head;
    const avail = w - 2 * pad - statusW - 24;
    const nat = textWidth(full, HUD_CAP);
    ctx.strokeStyle = '#fff'; ctx.globalAlpha = 1;
    const cap = nat <= avail ? HUD_CAP : Math.max(HUD_CAP_MIN, (HUD_CAP * avail) / nat);
    if (textWidth(full, cap) <= avail) {
      drawStrokeText(ctx, full, pad, 12, cap, { lineWidth: 2, halo: 6 });
    } else {                                  // narrow panel: cost wraps under the label
      drawStrokeText(ctx, head, pad, 12, HUD_CAP_MIN, { lineWidth: 2, halo: 6 });
      drawStrokeText(ctx, tail, pad, 12 + HUD_CAP_MIN + 10, HUD_CAP_MIN, { lineWidth: 2, halo: 6 });
    }

    // bottom-left: frontier size (space complexity, live)
    if (m) this.mono(`FRONTIER ${m.frontierSize(pos)}`, pad, h - 36, 'left');

    // big call-out: "2.37x OPTIMAL" or "NO ROUTE", decoding in, then fading so the scene is visible
    const calloutAge = now - this.fxAt;
    if (m && this.fx === 'boom' && calloutAge < CALLOUT_MS) {
      const text = !m.found ? 'NO ROUTE' : `${fixed(this.ratio ?? 0, 2)}x OPTIMAL`;
      const shown = decodeText(text, (calloutAge - 250) / 650);
      const capB = Math.min(52, Math.floor((w - 80) / textWidth(text, 1)));
      const tw = textWidth(text, capB);
      const cx = w / 2, cy = h / 2;
      const fade = Math.min(1, (CALLOUT_MS - calloutAge) / 400);
      ctx.fillStyle = '#000'; ctx.globalAlpha = 0.9 * fade;
      ctx.fillRect(cx - tw / 2 - 22, cy - capB / 2 - 18, tw + 44, capB + 36);
      ctx.globalAlpha = fade; ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff';
      ctx.strokeRect(cx - tw / 2 - 22, cy - capB / 2 - 18, tw + 44, capB + 36);
      drawStrokeText(ctx, shown, cx, cy - capB / 2, capB, { align: 'center', lineWidth: 2.6 });
      ctx.globalAlpha = 1;
    }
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
