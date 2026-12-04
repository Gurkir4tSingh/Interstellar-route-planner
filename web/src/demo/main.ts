import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@/styles/base.css';
import '@/styles/demo.css';

import presetsJson from '../../content/presets.json';
import { api } from '@/core/api';
import { cost as fmtCost, fixed, int } from '@/core/format';
import { resolveTokens, type TokenContext } from '@/core/tokens';
import type { Preset, RunResponse } from '@/core/types';
import { strokeTextSVG } from '@/type/hershey';
import { Controls } from './controls';
import { Stage } from './stage';
import { renderTable } from './table';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const SPEEDS = [1, 2, 5, 10, 20, 50, 100, 200];

async function main() {
  $('title').append(strokeTextSVG('ROUTE PLANNER DEMO', 28));

  const presets = presetsJson as unknown as Preset[];       // shape is checked by web/server/tests/test_api.py
  const [meta, summary, showcase] = await Promise.all([
    api.meta(),
    api.results<Record<string, unknown>[]>('summary.json').catch(() => []),
    api.results<Record<string, unknown>>('showcase.json').catch(() => ({})),
  ]);

  let lastRun: RunResponse | null = null;
  let preset: Preset | null = null;
  let serial = 0;                                 // drops responses that arrive after a newer request

  const stage = new Stage($('stage'), {
    onFrame: (pos, total, playing) => paintTransport(pos, total, playing),
    onPick: (node) => {
      if (!controls.pick(node)) { stage.setPair(controls.state.start, controls.state.goal); return; }
      stage.setPair(controls.state.start, controls.state.goal);
      void runSearch();
    },
  });

  const controls = new Controls($('controls'), meta, presets, {
    onUniverseChange: () => void loadUniverse(),
    onViewChange: () => { updatePanels(); },
    onRun: () => void runSearch(),
    onPreset: (p) => applyPreset(p),
  });

  const label = (id: string) => controls.label(id);
  const panelAlgos = () => {
    const ids = controls.state.mode === 'single' ? [controls.state.single] : controls.state.algorithms;
    return ids.map((id) => ({ id, label: label(id) }));
  };
  const updatePanels = () => {
    stage.setEffect(controls.state.effect);
    stage.setAlgorithms(panelAlgos());
    paintCaption();
  };

  // ---- universe + run -----------------------------------------------------------------------
  async function loadUniverse() {
    const my = ++serial;
    controls.showError(null);
    try {
      const U = await api.universe(controls.state.universe);
      if (my !== serial) return;
      lastRun = null;
      stage.setScene(U);
      stage.setAlgorithms(panelAlgos());
      stage.setPair(controls.state.pairMode === 'random' ? null : controls.state.start, controls.state.pairMode === 'random' ? null : controls.state.goal);
      renderTable($('table'), null, label);
      $('info').textContent = `${U.n} bodies, ${int(U.edge_count)} routes, ${U.blocked.length} obstacles. Press RUN SEARCH or pick a preset.`;
      paintCaption();
    } catch (e) {
      if (my === serial) controls.showError((e as Error).message);
    }
  }

  async function runSearch() {
    const my = ++serial;
    const st = controls.state;
    controls.showError(null);
    if (st.algorithms.length === 0) { controls.showError('Select at least one algorithm.'); return; }
    controls.setBusy(true);
    try {
      const U = await api.universe(st.universe);
      const manual = st.pairMode !== 'random';
      if (manual && (st.start === null || st.goal === null)) throw new Error('Choose both a start and a goal body.');
      const run = await api.run({
        universe: st.universe, start: manual ? st.start : null, goal: manual ? st.goal : null,
        distance: st.distance, algorithms: st.algorithms,
      });
      if (my !== serial) return;
      lastRun = run;
      controls.setState({ start: run.start, goal: run.goal });
      stage.setScene(U);
      stage.setAlgorithms(panelAlgos());
      stage.setRun(run, st.effect);
      renderTable($('table'), run, label);
      $('info').textContent =
        `${U.n} bodies, ${int(U.edge_count)} routes, ${U.blocked.length} obstacles, hazard ${String(st.universe.hazard).toUpperCase()}. ` +
        `Start ${run.start}, goal ${run.goal}, straight-line distance ${fixed(run.straight_dist, 1)}. ` +
        `UCS reference: ${run.reference.found ? fmtCost(run.reference.cost) : 'no route'}.`;
      paintCaption();
    } catch (e) {
      if (my === serial) controls.showError((e as Error).message);
    } finally {
      if (my === serial) controls.setBusy(false);
    }
  }

  function applyPreset(p: Preset) {
    preset = p;
    const known = new Set(meta.algorithms.map((a) => a.id));
    controls.setState({
      universe: p.universe,
      distance: p.distance ?? meta.default_distance,
      pairMode: p.start !== undefined && p.goal !== undefined ? 'index' : 'random',
      start: p.start ?? null, goal: p.goal ?? null,
      algorithms: p.algorithms.filter((a) => known.has(a)),
      mode: p.mode, effect: p.effects.includes('costRatioExplosion'),
    });
    controls.markPreset(p.id, presets);
    history.replaceState(null, '', `#preset=${p.id}`);
    void runSearch();
  }

  function paintCaption() {
    const ctx: TokenContext = { summary, showcase, live: lastRun };
    $('caption').textContent = preset && lastRun ? resolveTokens(preset.caption, ctx) : '';
  }

  // ---- transport ----------------------------------------------------------------------------
  const play = $<HTMLButtonElement>('play'), scrub = $<HTMLInputElement>('scrub');
  const speed = $<HTMLSelectElement>('speed'), rotate = $<HTMLButtonElement>('rotate');
  for (const s of SPEEDS) speed.append(new Option(`${s}/s`, String(s)));
  speed.value = String(stage.speed);
  speed.onchange = () => { stage.speed = Number(speed.value); };
  play.onclick = () => stage.toggle();
  $('stepfwd').onclick = () => stage.step(1);
  $('stepback').onclick = () => stage.step(-1);
  $('reset').onclick = () => stage.reset();
  scrub.oninput = () => { stage.pause(); stage.seek(Number(scrub.value)); };
  rotate.onclick = () => { stage.camera.autoRotate = !stage.camera.autoRotate; rotate.classList.toggle('on', stage.camera.autoRotate); };

  function paintTransport(pos: number, total: number, playing: boolean) {
    play.textContent = playing ? 'Pause' : pos >= total && total > 0 ? 'Replay' : 'Play';
    scrub.max = String(total || 1);
    if (document.activeElement !== scrub) scrub.value = String(pos);
    $('stepinfo').textContent = total ? `STEP ${Math.floor(pos)} / ${total}` : 'NO RUN';
  }

  window.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (t.matches('input[type="number"], select, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ') { e.preventDefault(); stage.toggle(); }
    else if (e.key === '.') stage.step(1);
    else if (e.key === ',') stage.step(-1);
    else if (e.key === 'r' || e.key === 'R') stage.reset();
    else if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('hide-controls');   // clean recording
    else if (/^[1-9]$/.test(e.key) && presets[Number(e.key) - 1]) applyPreset(presets[Number(e.key) - 1]);
  });

  // ---- start up -----------------------------------------------------------------------------
  const wanted = new URLSearchParams(location.hash.slice(1)).get('preset');
  const first = presets.find((p) => p.id === wanted);
  if (first) applyPreset(first);
  else { updatePanels(); await loadUniverse(); }
}

main().catch((e) => {
  document.body.append(Object.assign(document.createElement('pre'), {
    textContent: `Could not start: ${e.message}\nIs the API running? Use "npm run dev" in web/.`,
    style: 'padding:24px;position:absolute;inset:0;background:#000;color:#fff;font-size:20px',
  }));
});
