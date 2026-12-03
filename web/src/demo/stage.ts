import type { RunResponse, UniverseData } from '@/core/types';
import { Camera } from '@/gfx/camera';
import { RunModel } from '@/gfx/playback';
import { Scene } from '@/gfx/universeView';
import { Panel } from './panel';

export interface StageEvents {
  onFrame?: (pos: number, total: number, playing: boolean) => void;
  onPick?: (node: number) => void;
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
  private last = performance.now();
  private run: RunResponse | null = null;
  private effect = false;
  private algos: { id: string; label: string }[] = [];

  constructor(readonly host: HTMLElement, readonly ev: StageEvents = {}) {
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
    const n = this.panels.length;
    const cols = n <= 1 ? 1 : n <= 4 ? 2 : 3;
    this.host.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    this.host.style.gridTemplateRows = `repeat(${Math.max(1, Math.ceil(n / cols))}, minmax(0, 1fr))`;
    for (const p of this.panels) {
      this.host.append(p.el);
      p.setScene(this.scene);
      this.camera.bind(p.canvas, (x, y) => {
        const i = p.pick(x, y);
        if (i >= 0) this.ev.onPick?.(i);
      });
      const res = this.run?.results[p.algo];
      if (res && this.scene && this.run) {
        const ref = this.run.reference;
        const ratio = res.found && ref.found && ref.cost ? (res.cost as number) / ref.cost : null;
        p.setModel(new RunModel(res, this.scene.n, this.run.start, this.scene), ratio, this.effect);
      }
    }
    if (this.run) { this.start = this.run.start; this.goal = this.run.goal; }
    this.total = Math.max(0, ...this.panels.map((p) => p.model?.total ?? 0));
    this.pos = Math.min(this.pos, this.total);
  }

  setPair(start: number | null, goal: number | null) { this.start = start; this.goal = goal; }

  play() { if (this.pos >= this.total) this.pos = 0; this.playing = this.total > 0; this.syncFx(); }
  pause() { this.playing = false; }
  toggle() { this.playing ? this.pause() : this.play(); }
  reset() { this.seek(0); this.playing = false; }

  seek(p: number) {
    this.pos = Math.max(0, Math.min(this.total, p));
    this.syncFx();
  }

  /** one expansion forward/back, snapped to whole steps */
  step(d: number) {
    this.playing = false;
    this.seek(d > 0 ? Math.floor(this.pos) + 1 : Math.ceil(this.pos) - 1);
  }

  private syncFx() { const now = performance.now(); for (const p of this.panels) p.sync(this.pos, now); }

  private frame = (now: number) => {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.camera.tick(dt);
    if (this.playing) {
      const prev = this.pos;
      this.pos = Math.min(this.total, this.pos + dt * this.speed);
      for (const p of this.panels) p.crossed(prev, this.pos, now);
      if (this.pos >= this.total) this.playing = false;
    }
    for (const p of this.panels) p.render(this.pos, this.camera, now, this.start, this.goal);
    this.ev.onFrame?.(this.pos, this.total, this.playing);
    requestAnimationFrame(this.frame);
  };
}
