export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mod = (a: number, n: number) => ((a % n) + n) % n;

export function hash2(x: number, y: number, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Value noise; repeats every (px, py) cells when given. */
export function vnoise(x: number, y: number, px = 0, py = px, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const w = (i: number, p: number) => (p ? mod(i, p) : i);
  const a = hash2(w(xi, px), w(yi, py), seed), b = hash2(w(xi + 1, px), w(yi, py), seed);
  const c = hash2(w(xi, px), w(yi + 1, py), seed), d = hash2(w(xi + 1, px), w(yi + 1, py), seed);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
export function fbm(x: number, y: number, oct = 5, px = 0, py = px, seed = 0) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x, y, px, py, seed + i * 17);
    n += a; a *= 0.5; x *= 2; y *= 2; px *= 2; py *= 2;
  }
  return s / n;
}
/** Periodic cellular noise: distance to nearest and second nearest point, plus cell id. */
export function worley(x: number, y: number, px: number, py = px, seed = 0, jitter = 1) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = mod(xi + i, px), cy = mod(yi + j, py);
    const dx = xi + i + 0.5 + (hash2(cx, cy, seed) - 0.5) * jitter - x;
    const dy = yi + j + 0.5 + (hash2(cx, cy, seed + 7) - 0.5) * jitter - y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < d1) { d2 = d1; d1 = d; id = hash2(cx, cy, seed + 13); } else if (d < d2) d2 = d;
  }
  return { d1, d2, id };
}
