import type { Meta, RunRequest, RunResponse, UniverseData, UniverseParams } from './types';

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (typeof body.detail === 'string') msg = body.detail;
      else if (Array.isArray(body.detail)) msg = body.detail.map((d: { loc: string[]; msg: string }) => `${d.loc.slice(1).join('.')}: ${d.msg}`).join('; ');
    } catch { /* keep status text */ }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

const post = (body: unknown): RequestInit => ({
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

const universeCache = new Map<string, Promise<UniverseData>>();

export const api = {
  meta: () => json<Meta>('/api/meta'),
  experiments: () => json<{ conditions: { experiment: string; condition: string; params: Record<string, unknown>; algos: string[] }[]; seeds: number; timing_repeats: number; base: Record<string, unknown>; fields: string[] }>('/api/experiments'),
  universe(p: UniverseParams): Promise<UniverseData> {
    const key = JSON.stringify(p);
    let hit = universeCache.get(key);
    if (!hit) {
      hit = json<UniverseData>('/api/universe', post(p));
      hit.catch(() => universeCache.delete(key));
      if (universeCache.size > 6) universeCache.delete(universeCache.keys().next().value as string);
      universeCache.set(key, hit);
    }
    return hit;
  },
  run: (req: RunRequest) => json<RunResponse>('/api/run', post({ trace: true, ...req })),
  results: <T = unknown>(name: string) => json<T>(`/api/results/${encodeURIComponent(name)}`),
  resultsList: () => json<{ name: string; kind: string; size: number; mtime: number }[]>('/api/results'),
};
