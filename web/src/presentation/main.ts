import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@/styles/base.css';
import '@/styles/presentation.css';

import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import md from '../../content/presentation.md?raw';
import presetsJson from '../../content/presets.json';
import { api } from '@/core/api';
import { parseContent, resolveCopy, type SectionCopy } from '@/core/content';
import type { TokenContext } from '@/core/tokens';
import type { Preset, RunResponse } from '@/core/types';
import { fitAllZooms } from '@/gfx/zoom';
import { uiScale } from '@/gfx/theme';
import { strokeTextSVG } from '@/type/hershey';
import { beatAt } from '@/sections/common';
import { expandAuto, KINDS, SECTIONS } from '@/sections/registry';
import type { PresentationData, SectionConfig, SectionInstance } from '@/sections/types';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

interface Mounted { cfg: SectionConfig; el: HTMLElement; inst: SectionInstance; trigger: ScrollTrigger | null; marks: number[] }

function stubCopy(cfg: SectionConfig): SectionCopy {
  const exp = cfg.experiment ? cfg.experiment.toUpperCase() : cfg.id.toUpperCase();
  return {
    id: cfg.id, title: cfg.kind === 'experiment' ? `RESULTS: ${exp}` : exp, kicker: cfg.kind === 'experiment' ? '4 / RESULTS' : '',
    blocks: [{ kind: 'p', lines: [`TODO: add copy for this section: a block "<!-- section: ${cfg.id} -->" in content/presentation.md.`] }],
    stats: [], beats: {},
  };
}

async function main() {
  gsap.registerPlugin(ScrollTrigger);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrowMq = window.matchMedia('(max-width: 899px)');
  narrowMq.addEventListener('change', () => location.reload());                  // layout mode changes: rebuild
  const narrow = narrowMq.matches;

  $('brand').append(strokeTextSVG('ROUTE PLANNER', Math.max(18, 24 * uiScale())));

  // ---- data ------------------------------------------------------------------------------------------
  const presets = presetsJson as unknown as Preset[];
  const [meta, summary, showcase, experiments] = await Promise.all([
    api.meta(),
    api.results<Record<string, unknown>[]>('summary.json'),
    api.results<Record<string, unknown>>('showcase.json').catch(() => ({})),
    api.experiments(),
  ]);
  const runs: Record<string, RunResponse> = {};
  await Promise.all(presets.map(async (p) => {
    runs[p.id] = await api.run({ universe: p.universe, start: p.start ?? null, goal: p.goal ?? null, distance: p.distance, algorithms: p.algorithms, trace: true });
  }));
  const tokens: TokenContext = { summary, showcase, experiments: experiments as unknown as Record<string, unknown>, runs };
  const data: PresentationData = {
    meta, summary, showcase, experiments, presets, runs, tokens,
    universe: (id) => api.universe(presets.find((p) => p.id === id)!.universe),
    label: (id) => meta.algorithms.find((a) => a.id === id)?.label ?? id,
  };

  // ---- sections --------------------------------------------------------------------------------------
  const copies = parseContent(md);
  const cfgs = expandAuto(SECTIONS, summary);
  const deck = $('deck');
  const mounted: Mounted[] = [];
  for (const cfg of cfgs) {
    const module = KINDS[cfg.kind];
    if (!module) throw new Error(`section "${cfg.id}": unknown kind "${cfg.kind}" (register it in sections/registry.ts)`);
    const el = document.createElement('section');
    el.className = 'sec'; el.id = cfg.id; el.dataset.kind = cfg.kind;
    const inner = document.createElement('div'); inner.className = 'sec-inner';
    const text = document.createElement('div'); text.className = 'sec-text';
    const visual = document.createElement('div'); visual.className = 'sec-visual';
    inner.append(text, visual); el.append(inner); deck.append(el);
    const pinned = !reduced && !narrow && !!cfg.pin;
    el.classList.toggle('pinned', pinned);
    const copy = resolveCopy(copies[cfg.id] ?? stubCopy(cfg), tokens);
    const inst = await module({ cfg, copy, data, el, text, visual, reduced, narrow });
    // beat stops: the section's start, then where each beat completes
    const marks = [...new Set([0, ...(inst.marks ?? [1])])].sort((a, b) => a - b);
    let trigger: ScrollTrigger | null = null;
    if (pinned) {
      trigger = ScrollTrigger.create({
        trigger: el, start: 'top top', end: `+=${(cfg.pin as number) * 100}%`, pin: true, anticipatePin: 1,
        onUpdate: (self) => inst.update(self.progress),
      });
    }
    inst.update(pinned ? 0 : 1);
    mounted.push({ cfg, el, inst, trigger, marks });
  }
  const total = mounted.length;

  // ---- smooth scroll ---------------------------------------------------------------------------------
  let lenis: Lenis | null = null;
  if (!reduced && !narrow) {
    lenis = new Lenis({ lerp: 0.11 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis!.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }
  const scrollTo = (y: number) => {
    if (lenis) lenis.scrollTo(y, { duration: 1.25, easing: (t) => 1 - Math.pow(1 - t, 3) });
    else window.scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' });
  };
  const scrollY = () => (lenis ? lenis.scroll : window.scrollY);

  // ---- keyboard / beats ------------------------------------------------------------------------------
  /** absolute scroll positions of every beat, per section */
  const positions = (): { s: number; y: number }[] =>
    mounted.flatMap((m, s) => {
      if (m.trigger) return m.marks.map((k) => ({ s, y: m.trigger!.start + k * (m.trigger!.end - m.trigger!.start) }));
      return [{ s, y: m.el.getBoundingClientRect().top + window.scrollY }];
    });
  const go = (dir: 1 | -1, bySection: boolean) => {
    const cur = scrollY();
    let list = positions();
    if (bySection) { const seen = new Set<number>(); list = list.filter((p) => (seen.has(p.s) ? false : (seen.add(p.s), true))); }
    const next = dir > 0 ? list.find((p) => p.y > cur + 6) : [...list].reverse().find((p) => p.y < cur - 6);
    if (next) scrollTo(next.y);
    else if (dir > 0) scrollTo(document.documentElement.scrollHeight);
  };
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).matches('input, select, textarea')) return;
    const k = e.key;
    if (k === 'ArrowRight' || k === 'PageDown') { e.preventDefault(); go(1, e.shiftKey); }
    else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); go(-1, e.shiftKey); }
    else if (k === 'Home') scrollTo(0);
    else if (k === 'd' || k === 'D') location.href = '/demo/';
    else if (k === 'h' || k === 'H') document.body.classList.toggle('hide-chrome');
    else if (k === 'g' || k === 'G') document.body.classList.toggle('glow');
    else if (k === 's' || k === 'S') document.body.classList.toggle('scan');
    else if (k === 'k' || k === 'K') toggleTimer(e.shiftKey);
    else if (k === 'f' || k === 'F') fitAllZooms();            // zoom is separate from beat progress: only the view resets
  });

  // ---- progress readout ------------------------------------------------------------------------------
  const hud = $('hud'), bar = $('bar');
  let currentSection = 0;
  const paint = () => {
    const y = scrollY() + 2;
    let s = 0;
    mounted.forEach((m, i) => { const top = m.trigger ? m.trigger.start : m.el.getBoundingClientRect().top + window.scrollY; if (top <= y + 4) s = i; });
    currentSection = s;
    const m = mounted[s];
    let beat = '';
    if (m.trigger && m.marks.length > 1) {
      beat = `   BEAT ${beatAt(m.marks, m.trigger.progress) + 1}/${m.marks.length}`;
    }
    hud.textContent = `${String(s + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}   ${m.cfg.id.toUpperCase()}${beat}`;
    bar.style.width = `${(100 * window.scrollY) / Math.max(1, document.documentElement.scrollHeight - innerHeight)}%`;
  };
  window.addEventListener('scroll', paint, { passive: true });
  paint();

  // ---- zoom hint: the plain wheel scrolls the presentation; zoom needs Ctrl ---------------------------
  // First plain wheel over a visual shows "CTRL + SCROLL TO ZOOM" for 1.5 s, once per session.
  const hint = $('zoomhint');
  let hinted = false;
  try { hinted = sessionStorage.getItem('zoomHintShown') === '1'; } catch { /* storage blocked: in-memory flag only */ }
  window.addEventListener('plainwheel', (e) => {
    if (hinted) return;
    hinted = true;
    try { sessionStorage.setItem('zoomHintShown', '1'); } catch { /* ignore */ }
    const { x, y } = (e as CustomEvent<{ x: number; y: number }>).detail;
    hint.style.left = `${Math.max(8, Math.min(innerWidth - hint.offsetWidth - 8, x - 90))}px`;
    hint.style.top = `${Math.max(8, Math.min(innerHeight - 60, y - 50))}px`;
    hint.classList.add('show');
    window.setTimeout(() => hint.classList.remove('show'), 1500);
  });

  // ---- rehearsal timer (K) ---------------------------------------------------------------------------
  // Hidden by default. Starts counting at the first move off the title; Shift+K resets it.
  const TARGET = 7 * 60, LIMIT = 10 * 60;                       // the talk is 7-10 minutes
  const timer = $('timer');
  let t0: number | null = null;
  const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const tick = () => {
    if (timer.hidden) return;
    const el = t0 === null ? 0 : (performance.now() - t0) / 1000;
    const state = el > LIMIT ? `OVER ${mmss(el - LIMIT)}` : el >= TARGET ? `LEFT ${mmss(LIMIT - el)}  (7:00 PASSED)` : `LEFT ${mmss(LIMIT - el)}`;
    timer.textContent = `ELAPSED ${mmss(el)} / ${mmss(LIMIT)}   ${state}\nSECTION ${currentSection + 1} / ${total}   ${mounted[currentSection].cfg.id.toUpperCase()}${t0 === null ? '\nSTARTS WHEN YOU LEAVE THE TITLE' : ''}`;
    timer.classList.toggle('over', el > LIMIT);
  };
  const startTimer = () => { if (t0 === null) t0 = performance.now(); };
  window.addEventListener('scroll', () => { if (window.scrollY > 4) startTimer(); }, { passive: true });
  setInterval(tick, 250);
  const toggleTimer = (reset: boolean) => { if (reset) { t0 = window.scrollY > 4 ? performance.now() : null; } else timer.hidden = !timer.hidden; tick(); };
  ScrollTrigger.refresh();
  document.fonts?.ready.then(() => ScrollTrigger.refresh());

  // layout report for tests (web/scripts/visual_check.py)
  (window as unknown as { __pres: unknown }).__pres = {
    sections: () => mounted.map((m) => m.cfg.id),
    beats: () => positions(),
    go: (dir: 1 | -1, bySection = false) => go(dir, bySection),
    scrollTo: (y: number) => scrollTo(y),
    zooms: () => (window as unknown as { __zoom: () => number[] }).__zoom(),
    progress: (id: string) => mounted.find((m) => m.cfg.id === id)?.trigger?.progress ?? null,
  };
}

main().catch((e) => {
  document.body.append(Object.assign(document.createElement('pre'), {
    textContent: `Could not start: ${e.message}\nIs the API running? Use "npm run dev" in web/.`,
    style: 'padding:24px;position:fixed;inset:0;background:#000;color:#fff;font-size:20px;z-index:99',
  }));
});
