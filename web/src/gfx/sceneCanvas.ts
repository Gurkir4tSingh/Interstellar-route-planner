import { Camera, type WheelMode } from './camera';
import { frozen, FROZEN_NOW } from '@/core/testmode';
import { registerZoomTargets } from './zoom';

/** A canvas that fills its host: DPR-aware (max 2), resize-safe, drawing only while on screen. */
export class SceneCanvas {
  readonly canvas = document.createElement('canvas');
  readonly ctx: CanvasRenderingContext2D;
  readonly camera = new Camera();
  w = 0;
  h = 0;
  private visible = true;
  private last = performance.now();

  constructor(readonly host: HTMLElement, private onDraw: (ctx: CanvasRenderingContext2D, w: number, h: number, now: number) => void, wheel: WheelMode = 'ctrl') {
    this.canvas.className = 'scene-canvas';
    host.append(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(host);
    new IntersectionObserver((e) => { this.visible = e.some((x) => x.isIntersecting); }).observe(host);
    this.camera.bind(this.canvas, { wheel });          // presentation scenes: plain wheel scrolls the page, Ctrl+wheel zooms
    registerZoomTargets(() => [this.camera]);
    requestAnimationFrame(this.frame);
  }

  private resize() {
    const r = this.host.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.max(1, Math.floor(r.width)); this.h = Math.max(1, Math.floor(r.height));
    this.canvas.width = Math.floor(this.w * dpr); this.canvas.height = Math.floor(this.h * dpr);
    this.canvas.style.width = `${this.w}px`; this.canvas.style.height = `${this.h}px`;
  }

  private frame = (now: number) => {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.visible && this.w > 1) {
      if (!frozen()) this.camera.tick(dt);
      const { ctx } = this;
      const dpr = this.canvas.width / this.w;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.shadowBlur = 0;
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, this.w, this.h);
      this.onDraw(ctx, this.w, this.h, frozen() ? FROZEN_NOW : now);
    }
    requestAnimationFrame(this.frame);
  };
}

/** corner brackets, the panel chrome */
export function corners(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();
  ctx.globalAlpha = 1; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.setLineDash([]);
  const b = 16, o = 1;
  ctx.beginPath();
  ctx.moveTo(o, b); ctx.lineTo(o, o); ctx.lineTo(b, o);
  ctx.moveTo(w - b, o); ctx.lineTo(w - o, o); ctx.lineTo(w - o, b);
  ctx.moveTo(o, h - b); ctx.lineTo(o, h - o); ctx.lineTo(b, h - o);
  ctx.moveTo(w - b, h - o); ctx.lineTo(w - o, h - o); ctx.lineTo(w - o, h - b);
  ctx.stroke();
  ctx.restore();
}

/** mono label with a black halo, for annotations over line art */
export function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, align: CanvasTextAlign = 'left', alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `500 ${px}px "IBM Plex Mono", monospace`; ctx.textBaseline = 'middle'; ctx.textAlign = align;
  ctx.lineJoin = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = '#000'; ctx.strokeText(text, x, y);
  ctx.fillStyle = '#fff'; ctx.fillText(text, x, y);
  ctx.restore();
}
