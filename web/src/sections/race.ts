import { Stage } from '@/demo/stage';
import { beatAt, buildText, uniformMarks } from './common';
import type { SectionModule } from './types';

/**
 * A synchronized multi-panel race on a preset, scrubbed by scroll: the same panels as the demo, driven
 * by the recorded traces from the Python backend (nothing is re-implemented here).
 *
 * Beats are named in the copy file. A beat named after an algorithm id lands where that algorithm's
 * panel finishes; "start" is 0 and everything else is spread over the remaining progress.
 */
export const race: SectionModule = async (ctx) => {
  const text = buildText(ctx);
  const presetId = ctx.cfg.preset!;
  const preset = ctx.data.presets.find((x) => x.id === presetId)!;
  const run = ctx.data.runs[presetId];
  const algos = (ctx.cfg.algorithms ?? preset.algorithms).filter((a) => a in run.results);

  const host = document.createElement('div');
  host.className = 'stage-host';
  ctx.visual.append(host);
  const stage = new Stage(host, {}, { expandOnClick: false, wheel: 'ctrl' });
  stage.setScene(await ctx.data.universe(presetId));
  stage.setAlgorithms(algos.map((id) => ({ id, label: ctx.data.label(id) })));
  stage.setRun(run, preset.effects.includes('costRatioExplosion'));
  stage.playing = false;
  stage.camera.autoRotate = !ctx.reduced;

  // where each beat completes, in scroll progress == playback progress
  const names = ctx.cfg.beats ?? [];
  const totals = Object.fromEntries(stage.panels.map((pn) => [pn.algo, pn.model?.total ?? 0]));
  const max = Math.max(1, ...Object.values(totals));
  const even = uniformMarks(names.length);
  const marks = names.map((n, i) => (n === 'start' ? 0 : n === 'end' ? 1 : n in totals ? totals[n] / max : even[i]));

  const show = (p: number) => text.showBeat(names.length ? names[beatAt(marks, p)] : null);
  if (ctx.reduced || ctx.narrow) { stage.scrub(1); show(1); }
  return {
    marks: names.length ? marks : [0, 1],
    update(p) { stage.scrub(p); show(p); },
  };
};
