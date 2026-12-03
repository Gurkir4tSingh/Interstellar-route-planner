/**
 * Data tokens for editable copy: {{path:format}}.  Every number on screen comes from real data.
 *
 *   {{summary.<experiment>.<condition>.<algo>.<field>:fmt}}   a row of results/summary.json
 *   {{showcase.a.b.c:fmt}}                                    nested path in results/showcase.json
 *   {{live.<algo>.<field>:fmt}}                               the current/last run (demo or preset)
 *        fields: cost expanded generated hops max_frontier time_ms  cost_ratio  expanded_pct
 *
 * Formats: xN (N decimals + "x"), dN (N decimals), ,N (thousands separators, N decimals),
 *          pN (N decimals + "%"), none (as is).  An unresolvable token renders as TODO(token).
 */
import type { AlgoResult, RunResponse } from './types';

export interface TokenContext {
  summary?: Record<string, unknown>[];
  showcase?: Record<string, unknown>;
  live?: RunResponse | null;
}

function format(v: number, fmt: string | undefined): string {
  if (!fmt) return String(v);
  const n = Number(fmt.slice(1)) || 0;
  switch (fmt[0]) {
    case 'x': return `${v.toFixed(n)}x`;
    case 'd': return v.toFixed(n);
    case 'p': return `${v.toFixed(n)}%`;
    case ',': return v.toLocaleString('en-US', { minimumFractionDigits: Number(fmt.slice(1)) || 0, maximumFractionDigits: Number(fmt.slice(1)) || 0 });
    default: return String(v);
  }
}

function liveValue(live: RunResponse, algo: string, field: string): number | undefined {
  const r: AlgoResult | undefined = live.results[algo];
  if (!r) return undefined;
  const ref = live.reference;
  switch (field) {
    case 'cost_ratio': return r.found && ref.found && ref.cost ? (r.cost as number) / ref.cost : undefined;
    case 'expanded_pct': return ref.expanded ? (100 * r.expanded) / ref.expanded : undefined;
    case 'cost': return r.cost ?? undefined;
    default: { const v = (r as unknown as Record<string, unknown>)[field]; return typeof v === 'number' ? v : undefined; }
  }
}

export function resolveToken(expr: string, ctx: TokenContext): string | undefined {
  const [path, fmt] = expr.split(':');
  const parts = path.trim().split('.');
  let v: unknown;
  if (parts[0] === 'summary' && parts.length === 5) {
    const [, exp, cond, algo, field] = parts;
    const row = ctx.summary?.find((r) => r.experiment === exp && r.condition === cond && r.algo === algo);
    v = row?.[field];
  } else if (parts[0] === 'showcase') {
    v = parts.slice(1).reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], ctx.showcase);
  } else if (parts[0] === 'live' && parts.length === 3 && ctx.live) {
    v = liveValue(ctx.live, parts[1], parts[2]);
  }
  return typeof v === 'number' ? format(v, fmt) : undefined;
}

export function resolveTokens(text: string, ctx: TokenContext): string {
  return text.replace(/\{\{([^}]+)\}\}/g, (_m, expr: string) => resolveToken(expr, ctx) ?? `TODO(${expr.trim()})`);
}
