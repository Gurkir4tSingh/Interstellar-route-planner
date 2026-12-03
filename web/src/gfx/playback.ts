/**
 * Turns a recorded expansion trace into a pure function of time.  No search logic lives here:
 * the Python backend decided every expansion, this only replays it.
 *
 * Time `pos` is in expansion steps.  0..L = the search (one expansion per step), then the ship
 * flies the path at PATH_STEPS_PER_EDGE steps per edge.  All race panels share one `pos`.
 */
import type { AlgoResult } from '@/core/types';

export const PATH_STEPS_PER_EDGE = 5;
export const NOT_FOUND_HOLD = 6;
export const FLASH_STEPS = 3;

export interface CostLookup { edgeCost(a: number, b: number): number }

export class RunModel {
  readonly L: number;
  readonly H: number;
  readonly found: boolean;
  readonly total: number;
  /** step index at which a node was expanded, -1 if never */
  readonly expandStep: Int32Array;
  /** number of expansions done when a node first entered the frontier (start = 0) */
  readonly discoverStep: Int32Array;
  /** search-tree edges considered: parent -> child, with the step that generated them */
  readonly treeA: Int32Array;
  readonly treeB: Int32Array;
  readonly treeStep: Int32Array;
  readonly pathCum: Float64Array;

  constructor(readonly res: AlgoResult, n: number, start: number, costs: CostLookup) {
    const tr = res.trace;
    this.L = tr.length;
    this.found = res.found;
    this.H = res.found ? res.path.length - 1 : 0;
    this.expandStep = new Int32Array(n).fill(-1);
    this.discoverStep = new Int32Array(n).fill(0x3fffffff);
    this.discoverStep[start] = 0;
    let edges = 0;
    for (const e of tr) edges += e[3].length;
    this.treeA = new Int32Array(edges);
    this.treeB = new Int32Array(edges);
    this.treeStep = new Int32Array(edges);
    let k = 0;
    tr.forEach(([u, , , kids], i) => {
      this.expandStep[u] = i;
      for (const v of kids) {
        if (this.discoverStep[v] > i + 1) this.discoverStep[v] = i + 1;
        this.treeA[k] = u; this.treeB[k] = v; this.treeStep[k] = i; k++;
      }
    });
    this.pathCum = new Float64Array(res.path.length);
    for (let i = 1; i < res.path.length; i++) {
      this.pathCum[i] = this.pathCum[i - 1] + costs.edgeCost(res.path[i - 1], res.path[i]);
    }
    this.total = this.L + (res.found ? this.H * PATH_STEPS_PER_EDGE : NOT_FOUND_HOLD);
  }

  /** expansions completed at time pos */
  done(pos: number) { return Math.min(Math.floor(pos), this.L); }

  frontierSize(pos: number) {
    const t = this.done(pos);
    return t === 0 ? 1 : this.res.trace[t - 1][2];
  }

  /** edges travelled by the ship, 0..H (fractional) */
  ship(pos: number) {
    if (!this.found) return 0;
    return Math.max(0, Math.min(this.H, (pos - this.L) / PATH_STEPS_PER_EDGE));
  }

  searchDone(pos: number) { return pos >= this.L; }
  pathDone(pos: number) { return this.found && pos >= this.total; }

  /** arcade-score cost: cumulative cost along the path up to the ship's position */
  scoreCost(pos: number) {
    const e = this.ship(pos);
    const i = Math.min(Math.floor(e), this.H);
    if (i >= this.H) return this.pathCum[this.H];
    return this.pathCum[i] + (this.pathCum[i + 1] - this.pathCum[i]) * (e - i);
  }
}
