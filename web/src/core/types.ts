// Shapes returned by web/server (see web/README.md). Nothing here is algorithm logic.
export interface AlgoMeta { id: string; label: string; core: boolean }

export interface ParamSpec {
  label: string;
  type: 'int' | 'float' | 'choice';
  min?: number; max?: number; step?: number;
  default?: number | string;
  options?: string[];
  randomize?: boolean;
}

export interface Meta {
  algorithms: AlgoMeta[];
  default_algorithms: string[];
  hazard_modes: string[];
  distance_bands: string[];
  default_distance: string;
  universe_defaults: Record<string, number | string>;
  params: Record<string, ParamSpec>;
}

export type UniverseParams = Record<string, number | string>;

export interface UniverseData {
  n: number; edge_count: number; size: number;
  coords: number[][];
  edges: number[][];          // [a, b, cost, hazard], a < b
  blocked: number[];
}

/** [node, g, frontier size after the expansion, children pushed] */
export type TraceEntry = [number, number, number, number[]];

export interface AlgoResult {
  label: string; found: boolean; cost: number | null; hops: number;
  expanded: number; generated: number; max_frontier: number; time_ms: number;
  path: number[]; trace: TraceEntry[];
}

export interface RunResponse {
  start: number; goal: number; straight_dist: number;
  reference: { algo: string; found: boolean; cost: number | null; expanded: number };
  results: Record<string, AlgoResult>;
}

export interface RunRequest {
  universe: UniverseParams;
  start?: number | null; goal?: number | null;
  distance?: string; algorithms: string[]; trace?: boolean;
}

export interface Preset {
  id: string; title: string; caption: string;
  universe: UniverseParams;
  start?: number; goal?: number; distance?: string;
  algorithms: string[];
  mode: 'race' | 'single';
  effects: string[];
  expect?: Record<string, { found: boolean; cost?: number; expanded: number }>;
}
