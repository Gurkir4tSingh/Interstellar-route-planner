import type { AlgoResult } from '@/core/types';
import { RunModel } from '@/gfx/playback';
import { corners, SceneCanvas } from '@/gfx/sceneCanvas';
import { uiScale } from '@/gfx/theme';
import { Scene, UniverseView } from '@/gfx/universeView';
import { buildText, drawOn } from './common';
import type { SectionModule } from './types';

/** Title: the project's subject, a rotating universe with its optimal route. Not pinned. */
export const title: SectionModule = async (ctx) => {
  const text = buildText(ctx, { cap: 52 });
  const h = ctx.text.querySelector<HTMLElement>('.heading')!;
  const presetId = ctx.cfg.preset ?? ctx.data.presets[0].id;
  const run = ctx.data.runs[presetId];
  const scene = new Scene(await ctx.data.universe(presetId));
  const view = new UniverseView(scene);
  // the route only: a model with no search trace, so nothing but the accent route is drawn
  const route: AlgoResult = { ...run.results.ucs, trace: [], expanded: 0 };
  const model = new RunModel(route, scene.n, run.start, scene);

  let started = performance.now();
  const sc: SceneCanvas = new SceneCanvas(ctx.visual, (c, w, hgt, now) => {
    const secs = (now - started) / 1000;
    const pos = Math.max(0, Math.min(model.total, secs * 3));                             // the ship flies the route, holds, loops
    if (secs > model.total / 3 + 2.5) started = now;
    view.render(c, w, hgt, 0, sc.camera, { pos, model, start: run.start, goal: run.goal, time: now / 1000, pathAlpha: 1, scale: uiScale() });
    corners(c, w, hgt);
  });

  text.setStatsVisible(false, false);
  if (ctx.reduced) text.setStatsVisible(true, false);
  else {
    drawOn(h, 1.4);
    window.setTimeout(() => text.setStatsVisible(true, true), 700);     // once, then it runs to completion
  }
  return { update() { /* not pinned */ } };
};
