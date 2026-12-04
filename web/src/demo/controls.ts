/**
 * Demo controls, generated ONLY from /api/meta: parameters (int/float/choice), distance bands and the
 * algorithm list. A parameter or algorithm added in Python appears here with no edits to this file.
 */
import type { Meta, ParamSpec, Preset, UniverseParams } from '@/core/types';

export type PairMode = 'random' | 'index' | 'click';
export type ViewMode = 'race' | 'single';

export interface DemoState {
  universe: UniverseParams;
  distance: string;
  pairMode: PairMode;
  start: number | null;
  goal: number | null;
  algorithms: string[];
  mode: ViewMode;
  single: string;
  effect: boolean;
}

export interface Handlers {
  onUniverseChange(): void;      // any universe parameter changed (debounced preview)
  onViewChange(): void;          // mode / single algorithm / effect toggles
  onRun(): void;
  onPreset(p: Preset): void;
}

type Attrs = Record<string, string | number | boolean | ((e: Event) => void)>;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') e.addEventListener(k.replace(/^on/, ''), v);
    else if (k in e && k !== 'list') (e as unknown as Record<string, unknown>)[k] = v;
    else e.setAttribute(k, String(v));
  }
  e.append(...kids);
  return e;
}

function group(title: string, ...kids: Node[]) {
  return el('section', { className: 'group' }, el('h2', {}, title), ...kids);
}

function segmented<T extends string>(opts: [T, string][], get: () => T, set: (v: T) => void) {
  const wrap = el('div', { className: 'seg', role: 'group' });
  const btns = opts.map(([v, label]) => {
    const b = el('button', { type: 'button', textContent: label, onclick: () => { set(v); paint(); } });
    wrap.append(b);
    return [v, b] as const;
  });
  const paint = () => btns.forEach(([v, b]) => b.classList.toggle('on', v === get()));
  paint();
  return { node: wrap, paint };
}

export class Controls {
  state: DemoState;
  private inputs = new Map<string, { num: HTMLInputElement; range?: HTMLInputElement; sel?: HTMLSelectElement }>();
  private repaint: (() => void)[] = [];
  private presetBtns: HTMLButtonElement[] = [];
  private err = el('div', { className: 'error', hidden: true });
  private hint = el('p', { className: 'hint' });
  private pairBox = el('div', { className: 'pair' });
  private algoBox = el('div', { className: 'algos' });
  private singleSel = el('select', { onchange: () => { this.state.single = this.singleSel.value; this.h.onViewChange(); } });
  private runBtn = el('button', { type: 'button', className: 'run', textContent: 'RUN SEARCH', onclick: () => this.h.onRun() });
  private timer = 0;

  constructor(host: HTMLElement, private meta: Meta, presets: Preset[], private h: Handlers) {
    const universe: UniverseParams = {};
    for (const [k, s] of Object.entries(meta.params)) universe[k] = s.default ?? (s.type === 'choice' ? s.options![0] : s.min!);
    const core = meta.default_algorithms.filter((a) => meta.algorithms.some((m) => m.id === a));
    this.state = {
      universe, distance: meta.default_distance, pairMode: 'random', start: null, goal: null,
      algorithms: core, mode: 'race', single: core[0] ?? meta.algorithms[0].id, effect: false,
    };

    host.append(
      group('PRESETS', this.presetGroup(presets)),
      group('UNIVERSE', ...Object.entries(meta.params).map(([k, s]) => this.paramRow(k, s))),
      group('START / GOAL', this.pairGroup()),
      group('ALGORITHMS', this.algoBox),
      group('VIEW', this.viewGroup()),
      this.runBtn, this.err,
      group('KEY', el('ul', { className: 'keylist' },
        ...['TRIANGLE  start', 'RING  goal', 'X, DASHED  obstacle', 'BRIGHT OUTLINE  frontier',
          'DIM + DOT  expanded', 'FAINT / DASHED LINE  high hazard', 'GREEN LINE  found route',
          'DASHED HULL  region searched, no route', '', 'CLICK PANEL  expand / back (ESC)',
          'ALT+1..6  expand panel', 'WHEEL / PINCH  zoom, F  fit', 'DRAG  orbit, SPACE  play / pause',
          ', .  step, R  reset', 'H  hide controls, T  hide table']
          .map((t) => (t ? el('li', {}, t) : el('li', { className: 'gap' }, ' '))))),
    );
    this.paintAlgos();
    this.paintParams();
  }

  // ---- universe parameters (generic) --------------------------------------------------------
  private paramRow(key: string, s: ParamSpec) {
    const row = el('div', { className: 'row' });
    const label = el('label', { textContent: s.label });
    const set = (v: number | string) => { this.state.universe[key] = v; this.schedule(); };
    if (s.type === 'choice') {
      const sel = el('select', { onchange: () => set(sel.value) });
      for (const o of s.options ?? []) sel.append(el('option', { value: o, textContent: o.toUpperCase() }));
      this.inputs.set(key, { num: sel as unknown as HTMLInputElement, sel });
      row.append(label, sel);
      return row;
    }
    const parse = (t: string) => (s.type === 'int' ? Math.round(Number(t)) : Number(t));
    const num = el('input', { type: 'number', min: s.min!, max: s.max!, step: s.step!, className: 'num' });
    const range = s.max! - s.min! <= 1e5 ? el('input', { type: 'range', min: s.min!, max: s.max!, step: s.step!, className: 'range' }) : undefined;
    const commit = (t: string) => {
      let v = parse(t);
      if (Number.isNaN(v)) return;
      v = Math.max(s.min!, Math.min(s.max!, v));
      set(v);
      if (key === 'k_min' && v > (this.state.universe.k_max as number)) { this.state.universe.k_max = v; }
      if (key === 'k_max' && v < (this.state.universe.k_min as number)) { this.state.universe.k_min = v; }
      this.paintParams();
    };
    num.addEventListener('change', () => commit(num.value));
    range?.addEventListener('input', () => commit(range.value));
    this.inputs.set(key, { num, range });
    row.append(label, num);
    if (s.randomize) {
      row.append(el('button', { type: 'button', className: 'small', textContent: 'RANDOMIZE', onclick: () => commit(String(Math.floor(Math.random() * 1_000_000))) }));
    }
    if (range) row.append(range);
    return row;
  }

  private paintParams() {
    for (const [k, i] of this.inputs) {
      const v = this.state.universe[k];
      if (i.sel) i.sel.value = String(v);
      else { i.num.value = String(v); if (i.range) i.range.value = String(v); }
    }
  }

  private schedule() {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.h.onUniverseChange(), 300);
  }

  // ---- start / goal ------------------------------------------------------------------------
  private pairGroup() {
    const seg = segmented<PairMode>(
      [['random', 'RANDOM'], ['index', 'INDEX'], ['click', 'CLICK']],
      () => this.state.pairMode,
      (v) => { this.state.pairMode = v; if (v === 'click') { this.state.start = null; this.state.goal = null; } this.paintPair(); });
    this.repaint.push(seg.paint);
    const dist = el('select', { onchange: () => { this.state.distance = (dist as HTMLSelectElement).value; } });
    for (const b of this.meta.distance_bands) dist.append(el('option', { value: b, textContent: b.toUpperCase() }));
    dist.value = this.state.distance;
    const mk = (which: 'start' | 'goal') => el('input', {
      type: 'number', min: 0, step: 1, className: 'num', placeholder: which.toUpperCase(),
      onchange: (e: Event) => { const t = (e.target as HTMLInputElement).value; this.state[which] = t === '' ? null : Math.round(Number(t)); },
    });
    const s = mk('start'), g = mk('goal');
    this.pairBox.append(
      el('div', { className: 'row' }, el('label', { textContent: 'Distance' }), dist),
      el('div', { className: 'row' }, el('label', { textContent: 'Start' }), s, el('label', { textContent: 'Goal' }), g),
    );
    this.pairInputs = { dist: dist as HTMLSelectElement, s, g };
    this.paintPair();
    return el('div', {}, seg.node, this.pairBox, this.hint);
  }
  private pairInputs!: { dist: HTMLSelectElement; s: HTMLInputElement; g: HTMLInputElement };

  private paintPair() {
    const m = this.state.pairMode;
    const [rowDist, rowIdx] = Array.from(this.pairBox.children) as HTMLElement[];
    rowDist.hidden = m !== 'random';
    rowIdx.hidden = m !== 'index';
    this.pairInputs.dist.value = this.state.distance;
    this.pairInputs.s.value = this.state.start === null ? '' : String(this.state.start);
    this.pairInputs.g.value = this.state.goal === null ? '' : String(this.state.goal);
    this.hint.hidden = m === 'index';
    this.hint.textContent = m === 'random'
      ? 'The pair main.py would pick for this seed and distance.'
      : this.state.start === null ? 'Click a body for the START.'
        : this.state.goal === null ? `Start ${this.state.start}. Click a body for the GOAL.`
          : `Start ${this.state.start}, goal ${this.state.goal}.`;
  }

  /** a node was clicked on a panel; returns true when both ends are chosen */
  pick(node: number): boolean {
    if (this.state.pairMode !== 'click') return false;
    if (this.state.start === null || this.state.goal !== null) { this.state.start = node; this.state.goal = null; }
    else if (node === this.state.start) return false;          // goal must differ from start
    else this.state.goal = node;
    this.paintPair();
    return this.state.goal !== null;
  }

  // ---- algorithms --------------------------------------------------------------------------
  private paintAlgos() {
    this.algoBox.replaceChildren(...this.meta.algorithms.map((a) => {
      const cb = el('input', { type: 'checkbox', 'data-algo': a.id, checked: this.state.algorithms.includes(a.id), onchange: () => {
        // keep the current order (a preset's order is deliberate); newly ticked algorithms go at the end
        const on = new Set(this.state.algorithms);
        cb.checked ? on.add(a.id) : on.delete(a.id);
        const kept = this.state.algorithms.filter((id) => on.has(id));
        this.state.algorithms = [...kept, ...this.meta.algorithms.map((m) => m.id).filter((id) => on.has(id) && !kept.includes(id))];
        this.paintSingle(); this.h.onViewChange();
      } });
      return el('label', { className: 'check' }, cb, a.label);
    }));
    this.paintSingle();
  }

  private paintSingle() {
    const ids = this.state.algorithms;
    if (!ids.includes(this.state.single)) this.state.single = ids[0] ?? this.state.single;
    this.singleSel.replaceChildren(...ids.map((id) => el('option', { value: id, textContent: this.label(id) })));
    this.singleSel.value = this.state.single;
  }

  label(id: string) { return this.meta.algorithms.find((a) => a.id === id)?.label ?? id; }

  // ---- view --------------------------------------------------------------------------------
  private viewGroup() {
    const seg = segmented<ViewMode>([['race', 'RACE'], ['single', 'SINGLE']], () => this.state.mode,
      (v) => { this.state.mode = v; this.h.onViewChange(); });
    this.repaint.push(seg.paint);
    const fx = el('input', { type: 'checkbox', onchange: () => { this.state.effect = fx.checked; this.h.onViewChange(); } });
    this.fxBox = fx;
    return el('div', {}, seg.node,
      el('div', { className: 'row' }, el('label', { textContent: 'Single' }), this.singleSel),
      el('label', { className: 'check' }, fx, 'COST-RATIO EFFECT'));
  }
  private fxBox!: HTMLInputElement;

  // ---- presets -----------------------------------------------------------------------------
  private presetGroup(presets: Preset[]) {
    const box = el('div', { className: 'presets' });
    presets.forEach((p, i) => {
      const b = el('button', { type: 'button', className: 'preset', onclick: () => this.h.onPreset(p) },
        el('span', { className: 'key', textContent: String(i + 1) }), p.title);
      this.presetBtns.push(b);
      box.append(b);
    });
    return box;
  }

  markPreset(id: string | null, presets: Preset[]) {
    this.presetBtns.forEach((b, i) => b.classList.toggle('on', presets[i].id === id));
  }

  // ---- external state -----------------------------------------------------------------------
  setState(s: Partial<DemoState>) {
    const { universe, ...rest } = s;
    Object.assign(this.state, rest);
    if (universe) this.state.universe = { ...this.state.universe, ...universe };
    this.paintParams(); this.paintPair(); this.paintAlgos();
    this.repaint.forEach((f) => f());
    this.fxBox.checked = this.state.effect;
  }

  setBusy(b: boolean) { this.runBtn.disabled = b; this.runBtn.textContent = b ? 'RUNNING...' : 'RUN SEARCH'; }
  showError(msg: string | null) { this.err.hidden = !msg; this.err.textContent = msg ?? ''; }
}
