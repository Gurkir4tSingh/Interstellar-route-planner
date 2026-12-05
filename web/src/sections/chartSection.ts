import { renderChart, type ChartHandle } from '@/charts/chart';
import { buildSpec, DEFAULT_DEF, EXPERIMENTS, metricInfo, metricsFor, type Row } from '@/charts/defs';
import { buildText, clamp01 } from './common';
import type { SectionModule } from './types';

/**
 * One interactive results section per experiment in summary.json (kind "experiment", generated), or a
 * fixed experiment + metric used in the analysis (kind "chart"). The chart draws in as you scroll;
 * metric tabs and hover tooltips are live. Nothing here is specific to one experiment: charts/defs.ts
 * holds the per-experiment settings.
 */
export const chartSection: SectionModule = (ctx) => {
  const text = buildText(ctx);
  const experiment = ctx.cfg.experiment!;
  const rows = ctx.data.summary as Row[];
  const mine = rows.filter((r) => r.experiment === experiment);
  const def = EXPERIMENTS[experiment] ?? DEFAULT_DEF;
  const metrics = metricsFor(mine, def);
  let metric = ctx.cfg.metric && metrics.includes(ctx.cfg.metric) ? ctx.cfg.metric : metrics[0];

  const tabs = document.createElement('div');
  tabs.className = 'chart-tabs seg';
  const host = document.createElement('div');
  host.className = 'chart-host';
  ctx.visual.append(tabs, host);

  let chart: ChartHandle | null = null;
  let p = ctx.reduced || ctx.narrow ? 1 : 0;
  const draw = () => chart?.draw(clamp01(p / 0.7));
  const build = () => {
    chart?.destroy();
    chart = renderChart(host, buildSpec(rows, experiment, metric, def, ctx.data.label));
    draw();
    tabBtns.forEach(([m, b]) => b.classList.toggle('on', m === metric));
  };
  const tabBtns = metrics.map((m) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = metricInfo(m).label;
    b.onclick = () => { metric = m; build(); };
    tabs.append(b);
    return [m, b] as const;
  });
  build();
  text.decodeStats(p >= 1 ? 1 : 0);

  return {
    marks: [0, 0.7, 1],
    update(prog) { p = prog; draw(); text.decodeStats(clamp01((prog - 0.6) / 0.35)); },
  };
};
