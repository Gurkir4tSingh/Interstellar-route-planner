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

  // Beats: 1 = empty chart, 2 = chart drawn (scroll-scrubbed), 3 = the stats are revealed (only if the
  // section has stats; without them the section has two beats, so no beat is a no-op).
  const hasStats = ctx.copy.stats.length > 0;
  const marks = hasStats ? [0, 0.6, 1] : [0, 1];
  const drawn = marks[1];

  let chart: ChartHandle | null = null;
  let p = ctx.reduced || ctx.narrow ? 1 : 0;
  const draw = () => chart?.draw(clamp01(p / drawn));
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

  // Stats are time-based, not scroll-scrubbed: reaching the last beat triggers the reveal once and it
  // runs to completion. Arriving from further on (scrolling backward) or reduced motion: final value now.
  let statsOn = false;
  let lastP = -1;
  const syncStats = (prog: number) => {
    if (!hasStats) return;
    const want = prog >= 1 - 0.004;
    if (want !== statsOn) {
      statsOn = want;
      text.setStatsVisible(want, want && prog >= lastP && lastP >= 0);
    }
    lastP = prog;
  };
  syncStats(p);

  return {
    marks,
    update(prog) { p = prog; draw(); syncStats(prog); },
  };
};
