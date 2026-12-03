/** Irregular asteroid outlines. Vertices are seeded from the node id, so a body always looks the same. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cache = new Map<number, Float32Array>();

/** Unit-radius polygon [x0,y0,x1,y1,...] with 7..10 vertices and jittered radius. */
export function asteroidShape(id: number): Float32Array {
  let s = cache.get(id);
  if (s) return s;
  const rnd = mulberry32(id * 2654435761 + 12345);
  const v = 7 + Math.floor(rnd() * 4);
  s = new Float32Array(v * 2);
  const phase = rnd() * Math.PI * 2;
  for (let i = 0; i < v; i++) {
    const a = phase + (i / v) * Math.PI * 2 + (rnd() - 0.5) * 0.35;
    const r = 0.68 + rnd() * 0.5;
    s[2 * i] = Math.cos(a) * r;
    s[2 * i + 1] = Math.sin(a) * r;
  }
  cache.set(id, s);
  return s;
}
