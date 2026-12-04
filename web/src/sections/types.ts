import type { SectionCopy } from '@/core/content';
import type { TokenContext } from '@/core/tokens';
import type { Meta, Preset, RunResponse, UniverseData } from '@/core/types';

/** Everything the presentation loads once, shared by all sections. */
export interface PresentationData {
  meta: Meta;
  summary: Record<string, unknown>[];
  showcase: Record<string, unknown>;
  experiments: { conditions: { experiment: string; condition: string; params: Record<string, unknown>; algos: string[] }[]; seeds: number; timing_repeats: number; base: Record<string, unknown> };
  presets: Preset[];
  /** the run of every preset (with traces), keyed by preset id */
  runs: Record<string, RunResponse>;
  universe(presetId: string): Promise<UniverseData>;
  tokens: TokenContext;
  label(algoId: string): string;
}

/**
 * One entry per section, in presentation order. `kind` picks the module in sections/kinds.ts that
 * builds it; the rest is that kind's configuration. To add a section: add an entry here and a
 * matching block in content/presentation.md.
 */
export interface SectionConfig {
  id: string;
  kind: string;
  /** set `enabled: false` to drop the section from the presentation (e.g. to fit the time limit) */
  enabled?: boolean;
  /** kind 'experiments-auto' only: experiment ids to leave out of the generated results sections */
  exclude?: string[];
  /** preset (content/presets.json) whose universe/run the scene or race shows */
  preset?: string;
  /** algorithms shown in a race (default: the preset's) */
  algorithms?: string[];
  /** experiment id in summary.json (kind 'chart' / 'experiment') */
  experiment?: string;
  /** metric to show first (kind 'chart') */
  metric?: string;
  /** names of the beats whose captions are in the copy file, in order */
  beats?: string[];
  /** scroll distance in viewport heights while pinned (default: 0.9 per beat, min 1.2) */
  pin?: number;
}

export interface SectionCtx {
  cfg: SectionConfig;
  copy: SectionCopy;
  data: PresentationData;
  el: HTMLElement;
  /** left column (text) and right column (visual) */
  text: HTMLElement;
  visual: HTMLElement;
  reduced: boolean;
  /** true under ~900px wide: no pinning, scenes show their end state */
  narrow: boolean;
}

export interface SectionInstance {
  /** scroll progress (0..1) at which each beat is complete; default: evenly spaced */
  marks?: number[];
  /** called while the section is pinned, p = scroll progress 0..1 */
  update(p: number): void;
  destroy?(): void;
}

export type SectionModule = (ctx: SectionCtx) => Promise<SectionInstance> | SectionInstance;
