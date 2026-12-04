import { gsap } from 'gsap';
import { resolveTokens } from '@/core/tokens';
import { decodeText } from '@/gfx/effects';
import { uiScale } from '@/gfx/theme';
import { strokeTextSVG, textWidth } from '@/type/hershey';
import type { SectionCtx } from './types';

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const ease = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };

/** escape, then the few inline marks the copy file supports: **bold**, \* (literal asterisk), TODO */
export function inline(s: string): string {
  const esc = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\\\*/g, '*');
}

/** Heading in the stroke font, wrapped to the column width. capH in px at the 1080p design size. */
export function heading(title: string, capH: number, maxW: number): HTMLElement {
  const s = uiScale();
  const cap = Math.max(20, capH * s);
  const words = title.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (cur && textWidth(t, cap) > maxW) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  const box = document.createElement('h1');
  box.className = 'heading';
  box.setAttribute('aria-label', title);
  for (const l of lines) box.append(strokeTextSVG(l, cap, { lineWidth: 2 }));
  return box;
}

/** draw a stroke-text heading on, stroke by stroke */
export function drawOn(h: HTMLElement, seconds = 1.1) {
  const paths = h.querySelectorAll<SVGPathElement>('path');
  paths.forEach((p, i) => {
    p.setAttribute('pathLength', '1');
    p.style.strokeDasharray = '1'; p.style.strokeDashoffset = '1';
    gsap.to(p, { strokeDashoffset: 0, duration: seconds, delay: i * 0.12, ease: 'power1.inOut' });
  });
}

/** How long a stat's scramble takes to settle. Fixed and time-based, never tied to scroll position. */
export const DECODE_MS = 600;

/**
 * A big number from real data. It is hidden until the beat that reveals it, then scrambles and decodes
 * into place over DECODE_MS and ALWAYS finishes (a timer backstop settles it even if the tab throttles
 * animation frames). Backward arrival and reduced motion show the final value immediately: a frozen
 * scramble is never visible. `data-final` / `data-shown` expose the text for tests.
 */
export class StatWidget {
  readonly el = document.createElement('div');
  private val = document.createElement('div');
  private readonly final: string;
  private raf = 0;
  private timer = 0;

  constructor(label: string, raw: string, ctx: SectionCtx) {
    this.final = resolveTokens(raw, ctx.data.tokens).toUpperCase();
    this.el.className = 'stat pending';
    this.el.dataset.final = this.final;
    this.el.dataset.shown = '';
    const l = document.createElement('div');
    l.className = 'stat-label'; l.textContent = label;
    this.val.className = 'stat-value';
    this.el.append(l, this.val);
  }

  private paint(text: string) {
    this.el.dataset.shown = text;
    this.val.replaceChildren(strokeTextSVG(text, Math.max(22, 34 * uiScale()), { lineWidth: 2 }));
  }

  private cancel() { cancelAnimationFrame(this.raf); window.clearTimeout(this.timer); }

  /** not yet revealed: invisible (it keeps its space, so the layout does not jump) */
  hide() {
    this.cancel();
    this.el.classList.add('pending');
    this.el.dataset.shown = '';
    this.val.replaceChildren();
  }

  /** reveal: animate = scramble to the final value over DECODE_MS, otherwise show it immediately */
  show(animate: boolean) {
    this.cancel();
    this.el.classList.remove('pending');
    if (!animate) { this.paint(this.final); return; }
    const t0 = performance.now();
    const step = () => {
      const p = (performance.now() - t0) / DECODE_MS;
      if (p >= 1) { this.paint(this.final); return; }
      this.paint(decodeText(this.final, p));
      this.raf = requestAnimationFrame(step);
    };
    step();
    this.timer = window.setTimeout(() => { this.cancel(); this.paint(this.final); }, DECODE_MS + 150);   // backstop
  }
}

export interface TextParts {
  stats: StatWidget[];
  caption: HTMLElement;
  /** show the caption of a beat; {{scene.x}} placeholders are filled from `scene` */
  showBeat(name: string | null): void;
  setSceneTokens(t: Record<string, string>): void;
  /**
   * Reveal or hide all stats. visible=true with animate=true scrambles them into place (~600 ms, always
   * completes); animate=false shows the final values at once. visible=false hides them again.
   */
  setStatsVisible(visible: boolean, animate: boolean): void;
}

/** Builds the left column: kicker, stroke heading, copy, stats, beat caption. */
export function buildText(ctx: SectionCtx, opts: { cap?: number } = {}): TextParts {
  const { copy, text } = ctx;
  const kicker = document.createElement('p');
  kicker.className = 'kicker'; kicker.textContent = copy.kicker;
  const colW = Math.min(text.clientWidth || 520, 720);
  const h = heading(copy.title, opts.cap ?? 32, colW);
  text.append(kicker, h);

  const body = document.createElement('div');
  body.className = 'copy';
  for (const b of copy.blocks) {
    if (b.kind === 'ul') {
      const ul = document.createElement('ul');
      for (const li of b.lines) { const e = document.createElement('li'); e.innerHTML = inline(li); ul.append(e); }
      body.append(ul);
    } else {
      const p = document.createElement('p');
      p.innerHTML = inline(b.lines[0]);
      if (/^TODO/.test(b.lines[0])) p.classList.add('todo');
      body.append(p);
    }
  }
  text.append(body);

  const statsBox = document.createElement('div');
  statsBox.className = 'stats';
  const stats = copy.stats.map((s) => new StatWidget(s.label, s.raw, ctx));
  for (const s of stats) statsBox.append(s.el);
  if (stats.length) text.append(statsBox);

  const caption = document.createElement('p');
  caption.className = 'beat-caption';
  text.append(caption);

  let scene: Record<string, string> = {};
  let current: string | null = null;
  const render = () => {
    const raw = current ? copy.beats[current] : '';
    caption.innerHTML = inline((raw ?? '').replace(/\{\{scene\.(\w+)\}\}/g, (_m, k: string) => scene[k] ?? `TODO(scene.${k})`));
    caption.classList.toggle('todo', /TODO/.test(raw ?? ''));
  };
  return {
    stats, caption,
    showBeat(name) {
      if (name === current) return;
      current = name;
      render();
      if (!ctx.reduced) gsap.fromTo(caption, { opacity: 0.2 }, { opacity: 1, duration: 0.35, ease: 'power1.out' });
    },
    setSceneTokens(t) { scene = t; render(); },
    setStatsVisible(visible, animate) { for (const st of stats) (visible ? st.show(animate && !ctx.reduced) : st.hide()); },
  };
}

/**
 * Which beat's caption to show at scroll progress p. marks[i] is where beat i is complete, so the
 * beat being animated (arriving) is the first one not yet complete.
 */
export function beatAt(marks: number[], p: number): number {
  // tolerance: after a keyboard glide the scroll can land a few px off the exact mark
  for (let i = 0; i < marks.length; i++) if (p <= marks[i] + 0.004) return i;
  return marks.length - 1;
}

export const uniformMarks = (n: number) => Array.from({ length: n }, (_, i) => (n === 1 ? 1 : i / (n - 1)));
