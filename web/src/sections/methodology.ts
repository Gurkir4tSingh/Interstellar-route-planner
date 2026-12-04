import { buildText } from './common';
import type { SectionModule } from './types';

/**
 * The experimental design as a table, generated from experiments.py through /api/experiments: a new
 * experiment or condition appears here when it is added there. Rows reveal one by one with scroll.
 */
export const methodology: SectionModule = (ctx) => {
  const text = buildText(ctx);
  text.showBeat(ctx.cfg.beats?.[0] ?? null);
  const { conditions, base } = ctx.data.experiments;

  const byExp = new Map<string, { conds: string[]; algos: string[] }>();
  for (const c of conditions) {
    const e = byExp.get(c.experiment) ?? { conds: [], algos: [] };
    e.conds.push(c.condition);
    for (const a of c.algos) if (!e.algos.includes(a)) e.algos.push(a);
    byExp.set(c.experiment, e);
  }

  const table = document.createElement('table');
  table.className = 'method';
  const head = table.createTHead().insertRow();
  for (const h of ['FACTOR VARIED', 'CONDITIONS', 'ALGORITHMS']) { const th = document.createElement('th'); th.textContent = h; head.append(th); }
  const body = table.createTBody();
  const rowEls: HTMLElement[] = [];
  for (const [exp, e] of byExp) {
    const tr = body.insertRow();
    tr.insertCell().textContent = exp.toUpperCase();
    tr.insertCell().textContent = e.conds.join('  ');
    tr.insertCell().textContent = e.algos.map((a) => ctx.data.label(a)).join('  ');
    rowEls.push(tr);
  }
  const baseLine = document.createElement('p');
  baseLine.className = 'base-line';
  baseLine.textContent = 'BASE CONDITION  ' + Object.entries(base).map(([k, v]) => `${k} = ${v}`).join('   ');
  ctx.visual.append(table, baseLine);

  const reveal = (p: number) => rowEls.forEach((r, i) => { r.style.opacity = p >= (i + 0.2) / (rowEls.length + 1) ? '1' : '0.12'; });
  reveal(ctx.reduced || ctx.narrow ? 1 : 0);
  return { marks: [0, 1], update(p) { reveal(p); } };
};
