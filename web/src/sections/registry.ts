/**
 * The presentation, as data. One entry per section, in the order of the grading rubric.
 *
 *   To add a section:   add a config object here + a `<!-- section: id -->` block in content/presentation.md.
 *   To add a new kind:  write a module (see sections/types.ts) and register it in KINDS below.
 *   Results sections:   generated, one per experiment in results/summary.json (the 'experiments-auto'
 *                       entry). Give one its own copy with a block id `result-<experiment>`.
 *   To cut time:        add `enabled: false` to a section (or `exclude: ['distance']` to the results
 *                       entry to drop individual experiments). Beats, numbering and the timer adapt.
 */
import { chartSection } from './chartSection';
import { heuristic } from './heuristic';
import { methodology } from './methodology';
import { problem } from './problem';
import { race } from './race';
import { textOnly } from './textOnly';
import { title } from './title';
import type { SectionConfig, SectionModule } from './types';

export const SECTIONS: SectionConfig[] = [
  { id: 'title', kind: 'title', preset: 'greedy-trap-440' },
  // 1. Problem definition & formulation
  { id: 'problem', kind: 'problem', preset: 'greedy-trap-440', beats: ['scatter', 'assemble', 'edges', 'obstacles', 'edge-cost', 'formulation'], pin: 4.5 },
  // 2. Algorithms & heuristic design
  { id: 'heuristic', kind: 'heuristic', preset: 'p100-11894', beats: ['goal', 'node', 'h-line', 'h-star', 'consistency'], pin: 4 },
  { id: 'algorithms', kind: 'race', preset: 'p100-11894', beats: ['start', 'greedy', 'astar', 'end'], pin: 3.5 },
  // 3. Experimental methodology
  { id: 'methodology', kind: 'methodology', beats: ['table'], pin: 1.6 },
  // 4. Results: one section per experiment in summary.json
  { id: 'results', kind: 'experiments-auto' },
  // 5. Analysis & trade-offs
  { id: 'analysis-hazard', kind: 'chart', experiment: 'hazard', metric: 'mean_expanded_pct_of_ucs', pin: 1.6 },
  { id: 'analysis-greedy', kind: 'race', preset: 'heavy-hazard', beats: ['trap'], pin: 3 },
  { id: 'analysis-inadmissible', kind: 'race', preset: 'inadmissible-heuristic', beats: ['demo'], pin: 3 },
  { id: 'analysis-failures', kind: 'race', preset: 'unreachable', beats: ['unreachable'], pin: 2.5 },
  // 6. Conclusions & limitations
  { id: 'conclusions', kind: 'text' },
];

export const KINDS: Record<string, SectionModule> = {
  title, problem, heuristic, race, methodology,
  experiment: chartSection,      // generated results sections
  chart: chartSection,           // a fixed experiment + metric, used in the analysis
  text: textOnly,
};

/**
 * The sections actually shown: drops `enabled: false` entries and replaces the 'experiments-auto'
 * entry by one results section per experiment in summary.json (minus its `exclude` list).
 */
export function expandAuto(cfgs: SectionConfig[], summary: Record<string, unknown>[]): SectionConfig[] {
  const experiments = [...new Set(summary.map((r) => String(r.experiment)))];
  return cfgs.filter((c) => c.enabled !== false).flatMap((c) =>
    c.kind === 'experiments-auto'
      ? experiments.filter((e) => !c.exclude?.includes(e)).map((e) => ({ id: `result-${e}`, kind: 'experiment', experiment: e, pin: 1.6 }))
      : [c]);
}
