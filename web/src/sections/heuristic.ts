import { api } from '@/core/api';
import { corners, label, SceneCanvas } from '@/gfx/sceneCanvas';
import { accent, uiScale } from '@/gfx/theme';
import { Scene, UniverseView } from '@/gfx/universeView';
import { beatAt, buildText, clamp01, ease, uniformMarks } from './common';
import type { SectionModule } from './types';

/**
 * Why straight-line distance is a good heuristic: h(n) is drawn from a real body to the goal, beside the
 * real cheapest remaining route (a separate UCS run from that body, computed by the Python backend).
 * h <= h* shows admissibility; h(n) <= cost(n, n') + h(n') on a real link shows consistency.
 */
export const heuristic: SectionModule = async (ctx) => {
  const names = ctx.cfg.beats ?? [];
  const N = names.length;
  const marks = uniformMarks(N);
  const text = buildText(ctx);
  const presetId = ctx.cfg.preset!;
  const preset = ctx.data.presets.find((x) => x.id === presetId)!;
  const run = ctx.data.runs[presetId];
  const scene = new Scene(await ctx.data.universe(presetId));
  const view = new UniverseView(scene);
  const path = run.results.ucs.path;
  const goal = run.goal;

  const n0 = path[1], n1 = path[2] ?? path[1];
  const dist = (a: number, b: number) =>
    Math.hypot(scene.coords[3 * a] - scene.coords[3 * b], scene.coords[3 * a + 1] - scene.coords[3 * b + 1], scene.coords[3 * a + 2] - scene.coords[3 * b + 2]);
  // h*(n0): the real cheapest remaining route, from the Python search
  const rest = await api.run({ universe: preset.universe, start: n0, goal, algorithms: ['ucs'], trace: false });
  const hstar = rest.results.ucs.cost as number;
  const restPath = rest.results.ucs.path;
  const h = dist(n0, goal), h1 = dist(n1, goal), c = scene.edgeCost(n0, n1);
  // never show a claim the numbers contradict: fail loudly instead
  if (h > hstar + 1e-6) throw new Error(`heuristic section: h (${h}) exceeds h* (${hstar}); admissibility is violated`);
  if (h > c + h1 + 1e-6) throw new Error(`heuristic section: consistency violated (${h} > ${c} + ${h1})`);
  text.setSceneTokens({ h: h.toFixed(1), hstar: hstar.toFixed(1), c: c.toFixed(1), h1: h1.toFixed(1) });

  let p = ctx.reduced || ctx.narrow ? 1 : 0;
  const sc: SceneCanvas = new SceneCanvas(ctx.visual, (g, w, hh, now) => {
    const seg = (i: number) => clamp01(p * (N - 1) - (i - 1));       // 1 node, 2 h line, 3 h*, 4 consistency
    view.render(g, w, hh, 0, sc.camera, { pos: 0, model: null, start: null, goal, time: now / 1000, pathAlpha: 1, scale: uiScale() });
    const s = uiScale();
    const P = (i: number) => view.screen(i);
    const px = 20 * s;
    const part = (a: [number, number], b: [number, number], t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

    // beat 1: the body n
    const a1 = ease(seg(1));
    if (a1 > 0) {
      const [x, y] = P(n0);
      g.save(); g.globalAlpha = a1; g.strokeStyle = '#fff'; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, 16 * s * (2 - a1), 0, 7); g.stroke();
      g.beginPath(); g.arc(x, y, 8 * s, 0, 7); g.stroke();
      g.restore();
      label(g, 'n', x - 24 * s, y - 20 * s, 26 * s, 'center', a1);
    }
    // beat 2: the straight line, drawing itself toward the goal
    const t2 = ease(seg(2));
    if (t2 > 0) {
      const A = P(n0), B = part(A, P(goal), t2);
      g.save(); g.strokeStyle = '#fff'; g.lineWidth = 2.4; g.setLineDash([10, 7]);
      g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke(); g.restore();
      const mid = part(A, P(goal), 0.5);
      label(g, `h = ${h.toFixed(1)}`, mid[0] + 18 * s, mid[1] - 6 * s, px * 1.15, 'left', t2);      // right of the line
    }
    // beat 3: the real cheapest remaining route (the found route: accent)
    const t3 = ease(seg(3));
    if (t3 > 0) {
      const pts = restPath.map((v) => P(v));
      const cut = t3 * (pts.length - 1), k = Math.min(Math.floor(cut), pts.length - 2), f = cut - k;
      g.save(); g.strokeStyle = accent(); g.shadowColor = accent(); g.shadowBlur = 10; g.lineWidth = 3; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i <= k; i++) g.lineTo(pts[i][0], pts[i][1]);
      const tip = part(pts[k], pts[k + 1], f);
      g.lineTo(tip[0], tip[1]); g.stroke(); g.restore();
      const at = pts[Math.floor(pts.length / 2)];
      label(g, `h* = ${hstar.toFixed(1)}`, at[0] - 18 * s, at[1] + 6 * s, px * 1.15, 'right', t3);   // left of the route
    }
    // beat 4: consistency on a real link n -> n'
    const t4 = ease(seg(4));
    if (t4 > 0) {
      const A = P(n0), B = P(n1), G = P(goal);
      g.save(); g.globalAlpha = t4; g.strokeStyle = '#fff'; g.lineWidth = 4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke();
      g.lineWidth = 2; g.setLineDash([3, 6]); g.beginPath(); g.moveTo(B[0], B[1]); g.lineTo(G[0], G[1]); g.stroke(); g.restore();
      label(g, "n'", B[0] + 16 * s, B[1] - 16 * s, 24 * s, 'left', t4);
      label(g, `cost = ${c.toFixed(1)}`, (A[0] + B[0]) / 2, (A[1] + B[1]) / 2 + 26 * s, px, 'center', t4);
      label(g, `h(n') = ${h1.toFixed(1)}`, (B[0] + G[0]) / 2 + 10 * s, (B[1] + G[1]) / 2 + 24 * s, px, 'left', t4);
    }
    corners(g, w, hh);
  });

  return {
    marks,
    update(prog) { p = prog; text.showBeat(names[beatAt(marks, prog)] ?? null); },
  };
};
