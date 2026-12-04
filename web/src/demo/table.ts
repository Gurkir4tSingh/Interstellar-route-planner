import { cost, fixed, int } from '@/core/format';
import type { AlgoResult, RunResponse } from '@/core/types';

/** One row of the results table, with the comparisons against the UCS reference precomputed. */
export interface Row {
  id: string; label: string; r: AlgoResult;
  ratio: number | null;          // cost / UCS cost
  pctUcs: number | null;         // expanded / UCS expanded, percent
}

interface Column {
  head: string;
  get: (x: Row) => string;
  /** if set, the lowest value among rows (null = ignore the row) is underlined as "best" */
  best?: (x: Row) => number | null;
}

/** Column registry: one entry per column. To add a column to the table, add an object here. */
export const COLUMNS: Column[] = [
  { head: 'ALGORITHM', get: (x) => x.label },
  { head: 'FOUND', get: (x) => (x.r.found ? 'yes' : 'NO') },
  { head: 'COST', get: (x) => cost(x.r.cost), best: (x) => (x.r.found ? x.r.cost : null) },
  { head: 'VS UCS', get: (x) => (x.ratio === null ? '-' : `${fixed(x.ratio, 2)}x`) },
  { head: 'EXPANDED', get: (x) => int(x.r.expanded), best: (x) => x.r.expanded },
  { head: '% OF UCS', get: (x) => (x.pctUcs === null ? '-' : `${fixed(x.pctUcs, 0)}%`) },
  { head: 'GENERATED', get: (x) => int(x.r.generated) },
  { head: 'MAX FRONTIER', get: (x) => int(x.r.max_frontier) },
  { head: 'TIME MS', get: (x) => fixed(x.r.time_ms, 2) },
];

export function rows(run: RunResponse, label: (id: string) => string): Row[] {
  const ref = run.reference;
  return Object.entries(run.results).map(([id, r]) => ({
    id, label: label(id), r,
    ratio: r.found && ref.found && ref.cost ? (r.cost as number) / ref.cost : null,
    pctUcs: ref.expanded ? (100 * r.expanded) / ref.expanded : null,
  }));
}

export function renderTable(host: HTMLElement, run: RunResponse | null, label: (id: string) => string) {
  host.replaceChildren();
  if (!run) return;
  const data = rows(run, label);
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const c of COLUMNS) { const th = document.createElement('th'); th.textContent = c.head; head.append(th); }
  const lowest = COLUMNS.map((c) => {
    const vals = c.best ? data.map(c.best).filter((v): v is number => v !== null) : [];
    return vals.length ? Math.min(...vals) : null;
  });
  const body = table.createTBody();
  for (const x of data) {
    const tr = body.insertRow();
    if (!x.r.found) tr.classList.add('fail');
    COLUMNS.forEach((c, i) => {
      const td = tr.insertCell();
      td.textContent = c.get(x);
      if (i > 0) td.classList.add('n');
      if (c.best && lowest[i] !== null && c.best(x) === lowest[i]) td.classList.add('best');
    });
  }
  host.append(table);
}
