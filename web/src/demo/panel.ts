import { cost as fmtCost, fixed } from '@/core/format';
import type { Camera } from '@/gfx/camera';
import { decodeText, Shatter } from '@/gfx/effects';
import type { RunModel } from '@/gfx/playback';
import { Scene, UniverseView } from '@/gfx/universeView';
import { drawStrokeText, textWidth } from '@/type/hershey';

const HUD_H = 104;
const EXPLOSION_RATIO = 1.5;
const CALLOUT_MS = 2800;

/** One algorithm's canvas: universe view + arcade HUD + effects. */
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
      this.view.render(ctx, w, h - HUD_H, HUD_H, cam, { pos, model: m, start, goal, time: now / 1000, pathAlpha });
      if (this.shatter && !this.shatter.draw(ctx, now)) this.shatter = null;
    }
    this.hud(pos, now);
    this.chrome();
  }

  private hud(pos: number, now: number) {
    const { ctx, w } = this;
    const m = this.model;
    const pad = 16;
    const cap = w < 520 ? 24 : 28;
    ctx.strokeStyle = '#fff'; ctx.globalAlpha = 1;
    drawStrokeText(ctx, this.label.toUpperCase(), pad, 14, 32, { lineWidth: 2.2 });

    ctx.fillStyle = '#fff'; ctx.font = '500 20px "IBM Plex Mono", monospace'; ctx.textBaseline = 'top'; ctx.textAlign = 'right';
    let status = 'READY', front = '';
    if (m) {
      front = `FRONTIER ${m.frontierSize(pos)}`;
      status = pos < m.L ? 'SEARCHING' : `DONE @ ${m.L}`;
      if (pos >= m.L && m.found && this.ratio !== null) status += `  ${fixed(this.ratio, 2)}x`;
    }
    ctx.fillText(front, w - pad, 12);
    ctx.fillText(status, w - pad, 36);
    ctx.textAlign = 'left';

    const done = m ? m.done(pos) : 0;
    drawStrokeText(ctx, `EXP ${done}`, pad, 63, cap, { lineWidth: 2 });
    let right = '';
    if (m && !m.found && pos >= m.L) right = 'NO ROUTE';
    else if (m && m.found && pos >= m.L) right = `COST ${fmtCost(m.scoreCost(pos))}`;
    else if (m) right = 'COST -';
    drawStrokeText(ctx, right, w - pad, 63, cap, { align: 'right', lineWidth: 2 });

    // big call-out: "2.37x OPTIMAL" or "NO ROUTE", decoding in, then fading so the scene is visible
    const calloutAge = now - this.fxAt;
    if (m && this.fx === 'boom' && calloutAge < CALLOUT_MS) {
      const text = !m.found ? 'NO ROUTE' : `${fixed(this.ratio ?? 0, 2)}x OPTIMAL`;
      const shown = decodeText(text, (now - this.fxAt - 250) / 650);
      const capB = Math.min(52, Math.floor((w - 80) / (textWidth(text, 1))));
      const tw = textWidth(text, capB);
      const cx = w / 2, cy = HUD_H + (this.h - HUD_H) / 2;
      const fade = Math.min(1, (CALLOUT_MS - calloutAge) / 400);
      ctx.fillStyle = '#000'; ctx.globalAlpha = 0.9 * fade;
      ctx.fillRect(cx - tw / 2 - 22, cy - capB / 2 - 18, tw + 44, capB + 36);
      ctx.globalAlpha = fade; ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff';
      ctx.strokeRect(cx - tw / 2 - 22, cy - capB / 2 - 18, tw + 44, capB + 36);
      drawStrokeText(ctx, shown, cx, cy - capB / 2, capB, { align: 'center', lineWidth: 2.6 });
      ctx.globalAlpha = 1;
    }
  }

  /** panel border: HUD rule + corner brackets */
  private chrome() {
    const { ctx, w, h } = this;
    ctx.globalAlpha = 0.5; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, HUD_H - 0.5); ctx.lineTo(w, HUD_H - 0.5); ctx.stroke();
    ctx.globalAlpha = 1; ctx.lineWidth = 1.5;
    const b = 16, o = 1;
    ctx.beginPath();
    ctx.moveTo(o, b); ctx.lineTo(o, o); ctx.lineTo(b, o);
    ctx.moveTo(w - b, o); ctx.lineTo(w - o, o); ctx.lineTo(w - o, b);
    ctx.moveTo(o, h - b); ctx.lineTo(o, h - o); ctx.lineTo(b, h - o);
    ctx.moveTo(w - b, h - o); ctx.lineTo(w - o, h - o); ctx.lineTo(w - o, h - b);
    ctx.stroke();
  }
}
