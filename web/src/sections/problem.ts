import type { AlgoResult } from '@/core/types';
import { mulberry32 } from '@/gfx/asteroid';
import { RunModel } from '@/gfx/playback';
import { corners, label, SceneCanvas } from '@/gfx/sceneCanvas';
import { uiScale } from '@/gfx/theme';
import { Scene, UniverseView } from '@/gfx/universeView';
import { beatAt, buildText, clamp01, ease, uniformMarks } from './common';
import type { SectionModule } from './types';

/**
 * Problem formulation, one beat per idea:
 *   scatter -> assemble (bodies fly into the real positions) -> edges draw in (the actions) ->
 *   obstacles are marked and removed -> one real edge: distance x hazard = cost -> the optimal route.
 * Every number is read from the real universe returned by the Python backend.
 */
export const problem: SectionModule = async (ctx) => {
  const names = ctx.cfg.beats ?? [];
  const N = names.length;
  const marks = uniformMarks(N);
  const text = buildText(ctx);
  const presetId = ctx.cfg.preset!;
  const run = ctx.data.runs[presetId];
  const U = await ctx.data.universe(presetId);
  const scene = new Scene(U);
  const view = new UniverseView(scene);

  // where each body is when scattered: random points on a sphere around the real centre
  const home = Float32Array.from(scene.coords);
  const scatter = new Float32Array(home.length);
  const rnd = mulberry32(440);
  for (let i = 0; i < scene.n; i++) {
    const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = scene.radius * (0.9 + rnd() * 1.3), s = Math.sqrt(1 - u * u);
    scatter[3 * i] = scene.centre[0] + r * s * Math.cos(a);
    scatter[3 * i + 1] = scene.centre[1] + r * s * Math.sin(a);
    scatter[3 * i + 2] = scene.centre[2] + r * u;
  }

  // the route (UCS optimum) as a trace-free model, for the last beat
  const ucs = run.results.ucs;
  const route: AlgoResult = { ...ucs, trace: [], expanded: 0 };
  const model = new RunModel(route, scene.n, run.start, scene);

  // the link used for "distance x hazard = cost": the most hazardous link on the route
  let best: { a: number; b: number; dist: number; hz: number; cost: number } | null = null;
  for (let i = 0; i + 1 < ucs.path.length; i++) {
    const a = ucs.path[i], b = ucs.path[i + 1];
    const cost = scene.edgeCost(a, b);
    const dist = Math.hypot(home[3 * a] - home[3 * b], home[3 * a + 1] - home[3 * b + 1], home[3 * a + 2] - home[3 * b + 2]);
    if (!best || cost / dist > best.hz) best = { a, b, dist, hz: cost / dist, cost };
  }
  text.setSceneTokens(best ? { dist: best.dist.toFixed(1), hazard: best.hz.toFixed(3), cost: best.cost.toFixed(1) } : {});

  let p = ctx.reduced || ctx.narrow ? 1 : 0;
  let lastAssemble = -1;
  const sc: SceneCanvas = new SceneCanvas(ctx.visual, (c, w, h, now) => {
    const seg = (i: number) => clamp01(p * (N - 1) - (i - 1));       // animation i plays between beat i-1 and beat i
    const e1 = ease(seg(1));
    if (e1 !== lastAssemble) {                                        // bodies fly from scattered to real positions
      lastAssemble = e1;
      for (let k = 0; k < home.length; k++) scene.coords[k] = scatter[k] + (home[k] - scatter[k]) * e1;
    }
    const routeP = seg(5);
    view.render(c, w, h, 0, sc.camera, {
      pos: routeP * model.total, model: routeP > 0 ? model : null,
      start: routeP > 0 ? run.start : null, goal: routeP > 0 ? run.goal : null,
      time: now / 1000, pathAlpha: 1, scale: uiScale(),
      edgeReveal: ease(seg(2)), obstaclesAsBodies: seg(3) < 0.5,
    });

    // beat 4: one real link, annotated with its real numbers
    const a4 = ease(seg(4)) * (1 - ease(seg(5)));
    if (best && a4 > 0.02) {
      const [x1, y1] = view.screen(best.a), [x2, y2] = view.screen(best.b);
      c.save();
      c.globalAlpha = a4; c.strokeStyle = '#fff'; c.lineWidth = 4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
      for (const [x, y] of [[x1, y1], [x2, y2]]) { c.fillStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill(); c.stroke(); }
      c.restore();
      const s = uiScale();
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const up = my > h / 2 ? -1 : 1;
      label(c, `DISTANCE ${best.dist.toFixed(1)}`, mx, my + up * 30 * s, 20 * s, 'center', a4);
      label(c, `x HAZARD ${best.hz.toFixed(3)}`, mx, my + up * 56 * s, 20 * s, 'center', a4);
      label(c, `= COST ${best.cost.toFixed(1)}`, mx, my + up * 82 * s, 22 * s, 'center', a4);
    }
    corners(c, w, h);
  });

  return {
    marks,
    update(prog) { p = prog; text.showBeat(names[beatAt(marks, prog)] ?? null); },
  };
};
