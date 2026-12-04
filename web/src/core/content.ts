/**
 * Presentation copy lives in ONE editable file: web/content/presentation.md.
 *
 *   <!-- section: problem -->          starts a section (the id matches a section in sections/registry.ts)
 *   # TITLE                            the heading, drawn in the stroke font
 *   kicker: 1 / PROBLEM                small label above the heading
 *   Plain paragraphs (blank line between)   body copy; "- item" lines make a list
 *   stat: LABEL | {{token:fmt}}        a big number that decodes into place (token = real data)
 *   <!-- beat: name -->                caption shown while that beat of the section is on screen
 *
 * Numbers go in as {{tokens}} (see core/tokens.ts) so they always come from real results.
 * Anything not backed by our data is written as "TODO: ..." and is shown highlighted.
 */
import { resolveTokens, type TokenContext } from './tokens';

export interface Stat { label: string; raw: string }
export interface Block { kind: 'p' | 'ul'; lines: string[] }
export interface SectionCopy {
  id: string;
  title: string;
  kicker: string;
  blocks: Block[];
  stats: Stat[];
  beats: Record<string, string>;
}

export function parseContent(md: string): Record<string, SectionCopy> {
  const out: Record<string, SectionCopy> = {};
  let cur: SectionCopy | null = null;
  let beat: string | null = null;
  let para: string[] = [];
  let list: string[] = [];

  const flush = () => {
    if (!cur) return;
    if (para.length) {
      const text = para.join(' ');
      if (beat) cur.beats[beat] = ((cur.beats[beat] ?? '') + ' ' + text).trim();
      else cur.blocks.push({ kind: 'p', lines: [text] });
    }
    if (list.length && !beat) cur.blocks.push({ kind: 'ul', lines: list });
    para = []; list = [];
  };

  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim();
    const sec = /^<!--\s*section:\s*([\w-]+)\s*-->$/.exec(line);
    const bt = /^<!--\s*beat:\s*([\w-]+)\s*-->$/.exec(line);
    if (sec) { flush(); cur = { id: sec[1], title: '', kicker: '', blocks: [], stats: [], beats: {} }; out[cur.id] = cur; beat = null; continue; }
    if (!cur) continue;
    if (bt) { flush(); beat = bt[1]; continue; }
    if (line.startsWith('<!--')) continue;                        // other comments
    if (line === '') { flush(); continue; }
    if (line.startsWith('# ')) { cur.title = line.slice(2).trim(); continue; }
    if (line.startsWith('kicker:')) { cur.kicker = line.slice(7).trim(); continue; }
    if (line.startsWith('stat:')) {
      const [label, ...rest] = line.slice(5).split('|');
      cur.stats.push({ label: label.trim(), raw: rest.join('|').trim() });
      continue;
    }
    if (line.startsWith('- ')) { if (para.length) flush(); list.push(line.slice(2)); continue; }
    if (list.length) flush();
    para.push(line);
  }
  flush();
  return out;
}

/**
 * every {{token}} in a section's text, resolved (or visible TODO(...)). {{scene.*}} tokens are left
 * alone: the animated scene fills them in from its live geometry.
 */
export function resolveCopy(c: SectionCopy, ctx: TokenContext): SectionCopy {
  const r = (s: string) =>
    resolveTokens(s.replace(/\{\{(\s*scene\.)/g, '{\u0001{$1'), ctx).replace(/\{\u0001\{/g, '{{');
  return {
    ...c,
    title: r(c.title), kicker: r(c.kicker),
    blocks: c.blocks.map((b) => ({ ...b, lines: b.lines.map(r) })),
    stats: c.stats.map((s) => ({ label: r(s.label), raw: s.raw })),            // raw is resolved by the stat widget
    beats: Object.fromEntries(Object.entries(c.beats).map(([k, v]) => [k, r(v)])),
  };
}
