/**
 * Chart registry. Results sections are generated from results/summary.json: one per experiment.
 *   - Add a METRIC (a column of summary.json) with one entry in METRICS. Any other numeric column that
 *     appears in summary.json shows up automatically with a generic format.
 *   - Customise an EXPERIMENT's charts with one entry in EXPERIMENTS. An experiment with no entry
 *     gets DEFAULT_DEF, so a new experiment in experiments.py works with no frontend edits.
 */
import type { ChartSpec } from './chart';

export interface Metric { label: string; fmt: (v: number) => string; range?: [number, number] }

const intFmt = (v: number) => (v >= 100 ? Math.round(v).toLocaleString('en-US') : v >= 10 ? v.toFixed(0) : v.toFixed(1));
const ratioFmt = (v: number) => `${v.toFixed(2)}x`;
const pctFmt = (v: number) => `${v.toFixed(0)}%`;
const fracFmt = (v: number) => `${(v * 100).toFixed(0)}%`;

export const METRICS: Record<string, Metric> = {
  mean_expanded: { label: 'NODES EXPANDED (MEAN)', fmt: intFmt },
  mean_expanded_pct_of_ucs: { label: 'EXPANSIONS AS % OF UCS', fmt: pctFmt },
  median_expanded: { label: 'NODES EXPANDED (MEDIAN)', fmt: intFmt },
  mean_cost_ratio: { label: 'ROUTE COST VS OPTIMAL', fmt: ratioFmt },
  max_cost_ratio: { label: 'WORST ROUTE COST VS OPTIMAL', fmt: ratioFmt },
  success_rate: { label: 'INSTANCES WITH A ROUTE FOUND', fmt: fracFmt, range: [0, 1] },
  solvable_rate: { label: 'INSTANCES SOLVABLE', fmt: fracFmt, range: [0, 1] },
  optimal_frac: { label: 'RUNS THAT FOUND THE OPTIMUM', fmt: fracFmt, range: [0, 1] },
  mean_generated: { label: 'NODES GENERATED (MEAN)', fmt: intFmt },
  mean_max_frontier: { label: 'PEAK FRONTIER (MEAN)', fmt: intFmt },
  mean_time_ms: { label: 'RUNTIME, MS (MEAN)', fmt: (v) => (v >= 10 ? v.toFixed(0) : v.toFixed(2)) },
  mean_hops: { label: 'HOPS (MEAN)', fmt: (v) => v.toFixed(1) },
  mean_straight: { label: 'STRAIGHT-LINE START-GOAL DISTANCE (MEAN)', fmt: intFmt },
};

export interface ExperimentDef {
  /** metric ids offered as tabs, first is shown initially */
  metrics: string[];
  kind: 'line' | 'bars';
  /** x axis = the experiment's conditions (default) or the algorithms (one series per condition) */
  xBy?: 'condition' | 'algo';
  /** metrics drawn on a log axis */
  log?: string[];
  xTitle?: string;
}

export const DEFAULT_DEF: ExperimentDef = {
  metrics: ['mean_expanded', 'mean_expanded_pct_of_ucs', 'mean_cost_ratio', 'success_rate'], kind: 'line',
};

export const EXPERIMENTS: Record<string, ExperimentDef> = {
  size: { metrics: ['mean_expanded', 'mean_expanded_pct_of_ucs', 'mean_cost_ratio', 'mean_time_ms'], kind: 'line', log: ['mean_expanded', 'mean_time_ms'], xTitle: 'BODIES IN THE UNIVERSE' },
  density: { metrics: ['success_rate', 'mean_expanded_pct_of_ucs', 'mean_expanded', 'mean_cost_ratio'], kind: 'line', xTitle: 'LINKS PER BODY (k)' },
  hazard: { metrics: ['mean_expanded_pct_of_ucs', 'mean_cost_ratio', 'mean_expanded'], kind: 'bars', xTitle: 'HAZARD DISTRIBUTION (n = 1000)' },
  obstacles: { metrics: ['success_rate', 'mean_expanded_pct_of_ucs', 'mean_expanded', 'mean_cost_ratio'], kind: 'line', xTitle: 'OBSTACLE FRACTION' },
  distance: { metrics: ['mean_expanded', 'mean_expanded_pct_of_ucs', 'mean_cost_ratio', 'mean_straight'], kind: 'bars', xTitle: 'START-GOAL DISTANCE' },
  heuristic: { metrics: ['mean_expanded_pct_of_ucs', 'mean_cost_ratio', 'optimal_frac', 'mean_expanded'], kind: 'bars', xBy: 'algo', xTitle: 'HEURISTIC (h = 0, d, 2d)' },
  hazard_range: { metrics: ['mean_expanded_pct_of_ucs', 'mean_cost_ratio', 'mean_expanded'], kind: 'line', xTitle: 'HAZARD MULTIPLIER: UNIFORM FROM 1 TO MAX' },
  size_x_hazard: { metrics: ['mean_expanded_pct_of_ucs', 'mean_cost_ratio', 'mean_expanded'], kind: 'bars', xTitle: 'SIZE | HAZARD' },
  density_x_obstacles: { metrics: ['success_rate', 'mean_expanded_pct_of_ucs', 'mean_cost_ratio'], kind: 'bars', xTitle: 'LINKS PER BODY | OBSTACLES' },
  heuristic_hazard: { metrics: ['mean_expanded_pct_of_ucs', 'mean_cost_ratio', 'optimal_frac'], kind: 'bars', xBy: 'algo', xTitle: 'HEURISTIC AT HAZARD MAX 10 AND 2' },
  heuristic_weight: { metrics: ['mean_expanded_pct_of_ucs', 'mean_cost_ratio', 'optimal_frac'], kind: 'bars', xBy: 'algo', xTitle: 'HEURISTIC WEIGHT w (h = w x d)' },
};

export type Row = Record<string, unknown>;

/** metric tabs for an experiment: its configured metrics, then any other numeric summary column */
export function metricsFor(rows: Row[], def: ExperimentDef): string[] {
  const present = (k: string) => rows.some((r) => typeof r[k] === 'number');
  const out = def.metrics.filter(present);
  const known = new Set([...Object.keys(METRICS), 'instances', ...def.metrics]);
  for (const k of Object.keys(rows[0] ?? {})) if (!known.has(k) && present(k)) out.push(k);
  return out;
}

export function metricInfo(id: string): Metric {
  return METRICS[id] ?? { label: id.replace(/_/g, ' ').toUpperCase(), fmt: (v) => (Number.isInteger(v) ? String(v) : v.toFixed(2)) };
}

const firstSeen = (vals: string[]) => [...new Set(vals)];

/** build a chart spec for one experiment and one metric, straight from summary.json rows */
export function buildSpec(rows: Row[], experiment: string, metric: string, def: ExperimentDef, label: (algoId: string) => string): ChartSpec {
  const mine = rows.filter((r) => r.experiment === experiment);
  const conditions = firstSeen(mine.map((r) => String(r.condition)));
  const algos = firstSeen(mine.map((r) => String(r.algo)));
  const val = (c: string, a: string) => {
    const r = mine.find((x) => x.condition === c && x.algo === a);
    const v = r?.[metric];
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  const byAlgo = def.xBy === 'algo';
  let series = byAlgo
    ? conditions.map((c) => ({ id: c, label: c, values: algos.map((a) => val(c, a)) }))
    : algos.map((a) => ({ id: a, label: label(a), values: conditions.map((c) => val(c, a)) }));
  // success/solvable rates are identical for every algorithm: draw one series instead of stacking them
  if (!byAlgo && series.length > 1 && series.every((s) => s.values.every((v, i) => v === series[0].values[i]))) {
    series = [{ id: 'all', label: 'ALL ALGORITHMS', values: series[0].values }];
  }
  const m = metricInfo(metric);
  return {
    kind: def.kind,
    xLabels: byAlgo ? algos.map(label) : conditions,
    series,
    yLabel: m.label,
    xTitle: def.xTitle ?? experiment.toUpperCase(),
    fmt: m.fmt,
    log: def.log?.includes(metric),
    yMin: m.range?.[0], yMax: m.range?.[1],
  };
}
