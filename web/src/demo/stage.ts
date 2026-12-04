import { frozen, FROZEN_NOW } from '@/core/testmode';
import type { RunResponse, UniverseData } from '@/core/types';
import { Camera, type WheelMode } from '@/gfx/camera';
import { fitAllZooms, registerZoomTargets } from '@/gfx/zoom';
import { RunModel } from '@/gfx/playback';
import { uiScale } from '@/gfx/theme';
import { Scene } from '@/gfx/universeView';
import { Panel } from './panel';

export interface StageOptions {
  /** clicking a panel expands it (demo). The presentation turns this off. */
  expandOnClick?: boolean;
  /**
   * 'always': the wheel over a panel zooms that panel and never scrolls the page.
   * 'ctrl': only Ctrl+wheel / pinch zooms; the plain wheel scrolls the page.
   * Default (demo): 'always' on wide layouts; in the narrow stacked layout (< 900px, where the page
   * scrolls) 'ctrl', so the plain wheel and one-finger touch scroll and Ctrl+wheel / pinch zoom.
   */
  wheel?: WheelMode;
}

export interface StageEvents {
  onFrame?: (pos: number, total: number, playing: boolean) => void;
  onPick?: (node: number) => void;
  /** true in CLICK start/goal mode: a click picks a body (a miss does nothing); otherwise a click expands the panel */
  wantsPick?: () => boolean;
}

const WIDE_PANEL = 1.6;           // preferred panel aspect (w/h) when choosing the grid

/**
 * Choose columns for n panels in a W x H stage: maximise the smaller dimension of a panel, treating
 * the preferred aspect as wider than tall. Gives 3x2 for six panels when the stage is wide, 2x3 when
 * it is medium, 2x2 for four.
 */
export function bestGrid(n: number, W: number, H: number, gap: number): { cols: number; rows: number } {
  let best = { cols: 1, rows: n, score: -1 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const cw = (W - gap * (cols - 1)) / cols, ch = (H - gap * (rows - 1)) / rows;
    const score = Math.min(cw / WIDE_PANEL, ch);
    if (score > best.score + 1e-6) best = { cols, rows, score };
  }
  return { cols: best.cols, rows: best.rows };
}

/**
 * The grid of panels plus the shared clock. One `pos` drives every panel, so in race mode every
 * algorithm advances one expansion per tick and the finish order is visible.
 */
export class Stage {
  readonly camera = new Camera();
  pos = 0;
  playing = false;
  speed = 20;                      // expansions per second
  total = 0;
  panels: Panel[] = [];
  scene: Scene | null = null;
  start: number | null = null;
  goal: number | null = null;
  /** id of the algorithm whose panel fills the stage, or null for the grid */
  expandedId: string | null = null;
  private last = performance.now();
  private run: RunResponse | null = null;
  private effect = false;
  private algos: { id: string; label: string }[] = [];
  private readonly narrow = window.matchMedia('(max-width: 899px)');
  /** offscreen stages skip rendering (the presentation embeds several) */
  private visible = true;

  constructor(readonly host: HTMLElement, readonly ev: StageEvents = {}, readonly opts: StageOptions = {}) {
    new ResizeObserver(() => this.layoutGrid()).observe(host);
    registerZoomTargets(() => this.panels);
    new IntersectionObserver((e) => { this.visible = e.some((x) => x.isIntersecting); }).observe(host);
    this.narrow.addEventListener('change', () => this.layoutGrid());
    requestAnimationFrame(this.frame);
  }

  setScene(U: UniverseData | null) {
    this.scene = U ? new Scene(U) : null;
    this.run = null;
    this.rebuild();
  }

  /** which algorithms get a panel (all selected in race mode, one in single mode) */
  setAlgorithms(algos: { id: string; label: string }[]) {
    this.algos = algos;
    this.rebuild();
  }

  setEffect(effect: boolean) { this.effect = effect; this.rebuild(); }

  setRun(run: RunResponse | null, effect: boolean) {
    this.run = run; this.effect = effect;
    this.rebuild();
    this.pos = 0;
    this.playing = !!run;
  }

  private rebuild() {
    for (const p of this.panels) p.destroy();
    this.panels = this.algos.map((a) => new Panel(a.id, a.label));
    if (this.expandedId && !this.panels.some((p) => p.algo === this.expandedId)) this.expandedId = null;
    for (const p of this.panels) {
      this.host.append(p.el);
      p.setScene(this.scene);
      this.camera.bind(p.canvas, { wheel: this.opts.wheel ?? (() => (this.narrow.matches ? 'ctrl' : 'always')), target: p, onClick: (x, y) => {
        if (this.ev.wantsPick?.()) {                  // CLICK start/goal mode: clicks only pick bodies (Alt+1..6 still expands)
          const i = p.pick(x, y);
          if (i >= 0) this.ev.onPick?.(i);
          return;
        }
        if (this.opts.expandOnClick !== false) this.toggleExpand(p.algo);
      } });
      const res = this.run?.results[p.algo];
      if (res && this.scene && this.run) {
        const ref = this.run.reference;
        const ratio = res.found && ref.found && ref.cost ? (res.cost as number) / ref.cost : null;
        p.setModel(new RunModel(res, this.scene.n, this.run.start, this.scene), ratio, this.effect);
      } else if (this.run) {
        p.setNotRun(true);        // ticked after the run: say so instead of sitting at READY
      }
    }
    if (this.run) { this.start = this.run.start; this.goal = this.run.goal; }
    this.total = Math.max(0, ...this.panels.map((p) => p.model?.total ?? 0));
    this.pos = Math.min(this.pos, this.total);
    this.layoutGrid();
  }

  // ---- expand / grid -------------------------------------------------------------------------
  expand(id: string | null) { this.expandedId = id; this.layoutGrid(); }
  toggleExpand(id: string) { this.expand(this.expandedId === id ? null : id); }
  /** Alt+1..6 */
  expandIndex(i: number) { const p = this.panels[i]; if (p) this.expand(p.algo); }

  private layoutGrid() {
    const vis = this.panels.filter((p) => !this.expandedId || p.algo === this.expandedId);
    for (const p of this.panels) { p.el.hidden = !vis.includes(p); p.setExpanded(p.algo === this.expandedId); p.el.classList.toggle('expanded', p.algo === this.expandedId); }
    const stack = this.narrow.matches;                       // under ~900px: one column, the page scrolls
    this.host.classList.toggle('stack', stack);
    if (!vis.length) return;
    if (stack) { this.host.style.gridTemplateColumns = ''; this.host.style.gridTemplateRows = ''; return; }
    const cs = getComputedStyle(this.host);
    const gap = parseFloat(cs.columnGap) || 12 * uiScale();
    const W = this.host.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const H = this.host.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const { cols, rows } = bestGrid(vis.length, W, H, gap);
    this.host.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    this.host.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
  }

  setPair(start: number | null, goal: number | null) { this.start = start; this.goal = goal; }

  /** F: reset every zoom to the fitted view */
  fit() { fitAllZooms(); }

  // ---- playback -------------------------------------------------------------------------------
  play() { if (this.pos >= this.total) this.pos = 0; this.playing = this.total > 0; this.syncFx(); }
  pause() { this.playing = false; }
  toggle() { this.playing ? this.pause() : this.play(); }
  reset() { this.seek(0); this.playing = false; }

  seek(p: number) {
    this.pos = Math.max(0, Math.min(this.total, p));
    this.syncFx();
  }

  /**
   * Scroll-linked playback (presentation): set the clock from a 0..1 progress. Moving forward past a
   * panel's end fires its effects (e.g. the shatter); moving backward just re-syncs them.
   */
  scrub(progress: number) {
    const prev = this.pos, now = frozen() ? FROZEN_NOW : performance.now();
    this.pos = Math.max(0, Math.min(this.total, progress * this.total));
    if (this.pos > prev) for (const p of this.panels) p.crossed(prev, this.pos, now);
    else this.syncFx();
  }

  /** one expansion forward/back, snapped to whole steps */
  step(d: number) {
    this.playing = false;
    this.seek(d > 0 ? Math.floor(this.pos) + 1 : Math.ceil(this.pos) - 1);
  }

  private syncFx() { const now = frozen() ? FROZEN_NOW : performance.now(); for (const p of this.panels) p.sync(this.pos, now); }

  private frame = (now: number) => {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!this.visible) { requestAnimationFrame(this.frame); return; }
    const clock = frozen() ? FROZEN_NOW : now;          // tests pin the clock so renders are reproducible
    if (!frozen()) this.camera.tick(dt);
    if (this.playing) {
      const prev = this.pos;
      this.pos = Math.min(this.total, this.pos + dt * this.speed);
      for (const p of this.panels) p.crossed(prev, this.pos, clock);
      if (this.pos >= this.total) this.playing = false;
    }
    for (const p of this.panels) p.render(this.pos, this.camera, clock, this.start, this.goal);
    this.ev.onFrame?.(this.pos, this.total, this.playing);
    requestAnimationFrame(this.frame);
  };
}
