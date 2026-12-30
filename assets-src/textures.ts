/** Generates every tiling texture procedurally and encodes it as KTX2 (GPU-compressed). */
import { writeFileSync, mkdirSync } from 'node:fs';
import { encodeToKTX2 } from 'ktx2-encoder';
import { clamp, fbm, hash2, lerp, mod, rng, smooth, worley } from './lib/noise.ts';

type C3 = [number, number, number];
interface Texel { c: C3; h?: number; r?: number; a?: number }
type Shader = (u: number, v: number) => Texel;
interface TexDef { w?: number; h?: number; depth?: number; shade?: Shader; card?: () => Uint8Array }

const mix = (a: C3, b: C3, t: number): C3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mul = (a: C3, k: number): C3 => [a[0] * k, a[1] * k, a[2] * k];
const hex = (h: number): C3 => [(h >> 16) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

function boards(u: number, v: number, rows: number, cols: number, seed: number) {
  const row = Math.floor(v * rows), fv = v * rows - row;
  const off = hash2(row, 1, seed);
  const cu = mod(u + off, 1) * cols, col = Math.floor(cu), fu = cu - col;
  return { id: hash2(row, col, seed + 3), fu, fv, edge: Math.min(fv, 1 - fv) / rows, end: Math.min(fu, 1 - fu) / cols };
}
/** Long grain running along u. */
function grain(u: number, v: number, seed: number) {
  const warp = fbm(u * 3, v * 6, 3, 3, 6, seed) * 0.12;
  const rings = 0.5 + 0.5 * Math.sin((v + warp) * Math.PI * 2 * 14);
  return { rings, fine: fbm(u * 5, v * 110, 3, 5, 110, seed + 5) };
}

function cardCanvas(size: number, bg: C3) {
  const px = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) { px[i * 4] = bg[0] * 255; px[i * 4 + 1] = bg[1] * 255; px[i * 4 + 2] = bg[2] * 255; }
  /** Tapered blade from (x,y) at `ang`, coordinates in 0..1 with y up. */
  const leaf = (x: number, y: number, len: number, wid: number, ang: number, c: C3, blade = false, bend = 0) => {
    const ca = Math.cos(ang), sa = Math.sin(ang), r = len + wid;
    const x0 = Math.max(0, Math.floor((x - r) * size)), x1 = Math.min(size - 1, Math.ceil((x + r) * size));
    const y0 = Math.max(0, Math.floor((y - r) * size)), y1 = Math.min(size - 1, Math.ceil((y + r) * size));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const dx = (i + 0.5) / size - x, dy = (j + 0.5) / size - y;
      const t = (dx * ca + dy * sa) / len;
      if (t < 0 || t > 1) continue;
      const s = -dx * sa + dy * ca - bend * t * t;
      const w = wid * (blade ? 1 - t * t : Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.8));
      if (Math.abs(s) > w) continue;
      const k = ((size - 1 - j) * size + i) * 4;
      const shade = (blade ? 0.55 + 0.6 * t : 0.85 + 0.25 * (s / (w + 1e-6))) * (Math.abs(s) < wid * 0.08 ? 1.18 : 1);
      px[k] = clamp(c[0] * shade) * 255; px[k + 1] = clamp(c[1] * shade) * 255; px[k + 2] = clamp(c[2] * shade) * 255; px[k + 3] = 255;
    }
  };
  return { px, leaf };
}

const speckle = (u: number, v: number, n: number, seed: number) => hash2(Math.floor(u * n), Math.floor(v * n), seed);

const TEX: Record<string, TexDef> = {
  sand: { depth: 5, shade: (u, v) => {
    const big = fbm(u * 4, v * 4, 4, 4), sp = speckle(u, v, 512, 1);
    const rip = 0.5 + 0.5 * Math.sin((v * 13 + fbm(u * 3, v * 3, 3, 3) * 2.4) * Math.PI * 2);
    return { c: mul(mix(hex(0xd3bb92), hex(0xe9d9b8), big), 0.9 + sp * 0.13), h: rip * 0.42 + big * 0.7 + sp * 0.12, r: 0.92 };
  } },
  grass: { depth: 7, shade: (u, v) => {
    const a = fbm(u * 60, v * 14, 3, 60, 14, 2), b = fbm(u * 14, v * 60, 3, 14, 60, 3), m = fbm(u * 5, v * 5, 4, 5);
    const h = Math.max(a, b);
    return { c: mul(mix(hex(0x33451f), hex(0x788b3f), h * 0.75 + m * 0.35), 0.62 + h * 0.6), h, r: 0.9 };
  } },
  dirt: { depth: 7, shade: (u, v) => {
    const m = fbm(u * 6, v * 6, 5, 6), w = worley(u * 18, v * 18, 18), lit = worley(u * 34, v * 22, 34, 22, 9);
    const leaf = smooth(0.34, 0.2, lit.d1) * (lit.id > 0.45 ? 1 : 0);
    const base = mix(hex(0x3a2b1d), hex(0x6c543a), m);
    return { c: mix(mul(base, 0.75 + w.d1 * 0.4), mix(hex(0x7a5428), hex(0x9a7a40), lit.id), leaf * 0.75), h: m * 0.8 + leaf * 0.35, r: 0.95 };
  } },
  moss: { depth: 6, shade: (u, v) => {
    const w = worley(u * 26, v * 26, 26), m = fbm(u * 5, v * 5, 5, 5), f = fbm(u * 64, v * 64, 2, 64);
    const h = (1 - w.d1) * 0.6 + f * 0.5;
    return { c: mul(mix(hex(0x3c5220), hex(0x829540), m * 0.8 + f * 0.25), 0.5 + h * 0.6), h, r: 0.95 };
  } },
  gravel: { depth: 10, shade: (u, v) => {
    const w = worley(u * 30, v * 30, 30, 30, 4), e = smooth(0.02, 0.3, w.d2 - w.d1);
    return { c: mul(mix(hex(0x8f8b84), hex(0xd6d1c7), w.id), 0.35 + 0.65 * e), h: e * (0.7 + w.id * 0.4), r: 0.85 };
  } },
  raked: { depth: 14, shade: (u, v) => {
    const groove = Math.pow(0.5 + 0.5 * Math.cos(v * Math.PI * 2 * 8), 0.8), w = worley(u * 80, v * 80, 80, 80, 2);
    return { c: mul(mix(hex(0xc6c1b5), hex(0xe8e4da), w.id), 0.72 + groove * 0.26), h: groove + (1 - w.d1) * 0.18, r: 0.92 };
  } },
  rock: { depth: 12, shade: (u, v) => {
    const a = fbm(u * 4, v * 4, 6, 4), rid = 1 - Math.abs(2 * fbm(u * 5, v * 5, 5, 5, 5, 8) - 1);
    const cr = smooth(0.0, 0.07, Math.abs(fbm(u * 3, v * 3, 5, 3, 3, 21) - 0.5));
    const h = a * 0.8 + rid * 0.5;
    return { c: mul(mix(hex(0x5e5a55), hex(0xa39b8f), a * 0.8 + rid * 0.3 - 0.1), 0.6 + 0.4 * cr), h: h * (0.75 + 0.25 * cr), r: 0.86 };
  } },
  snow: { depth: 3, shade: (u, v) => { const a = fbm(u * 6, v * 6, 5, 6); return { c: mul([0.93, 0.95, 1], 0.92 + a * 0.08), h: a, r: 0.7 }; } },
  planks: { depth: 7, shade: (u, v) => {
    const b = boards(u, v, 9, 1, 5), g = grain(u + b.id, v, 11), gap = smooth(0.0, 0.006, b.edge) * smooth(0, 0.003, b.end);
    const c = mix(hex(0x94704c), hex(0xcda878), g.rings * 0.3 + g.fine * 0.45 + b.id * 0.35);
    return { c: mul(c, 0.18 + 0.82 * gap), h: gap * 0.9 + g.fine * 0.14, r: 0.62 + g.fine * 0.2 };
  } },
  parquet: { depth: 3, shade: (u, v) => {
    const b = boards(u, v, 12, 2, 8), g = grain(u + b.id * 3, v, 31), gap = smooth(0, 0.0022, b.edge) * smooth(0, 0.0016, b.end);
    const c = mix(hex(0x9c7348), hex(0xcda678), g.rings * 0.2 + g.fine * 0.4 + b.id * 0.42);
    return { c: mul(c, 0.4 + 0.6 * gap), h: gap + g.fine * 0.05, r: 0.36 + g.fine * 0.18 };
  } },
  wood: { depth: 4, shade: (u, v) => {
    const g = grain(u, v, 41);
    return { c: mul(mix([0.6, 0.56, 0.52], [0.98, 0.95, 0.91], g.rings * 0.4 + g.fine * 0.6), 1), h: g.fine * 0.7 + g.rings * 0.2, r: 0.5 + g.fine * 0.2 };
  } },
  bark: { depth: 16, shade: (u, v) => {
    const w = worley(u * 11 + fbm(u * 4, v * 4, 3, 4) * 0.9, v * 4, 11, 4, 3), e = smooth(0.02, 0.4, w.d2 - w.d1), f = fbm(u * 26, v * 9, 4, 26, 9);
    return { c: mul(mix(hex(0x6b5846), hex(0xb09c84), f * 0.7 + w.id * 0.3), 0.55 + 0.45 * e), h: e * 0.8 + f * 0.4, r: 0.93 };
  } },
  thatch: { depth: 12, shade: (u, v) => {
    const s = fbm(u * 90, v * 7, 3, 90, 7, 3), row = mod(v * 4 + fbm(u * 20, v * 4, 2, 20, 4) * 0.25, 1);
    return { c: mul(mix(hex(0x7b6339), hex(0xcdb27a), s), 0.45 + 0.6 * row), h: s * 0.6 + row * 0.7, r: 0.96 };
  } },
  plaster: { depth: 3, shade: (u, v) => { const a = fbm(u * 7, v * 7, 6, 7); return { c: mul([0.95, 0.94, 0.92], 0.92 + a * 0.08), h: a, r: 0.88 }; } },
  concrete: { depth: 4, shade: (u, v) => {
    const a = fbm(u * 4, v * 4, 6, 4), pit = smooth(0.12, 0.05, worley(u * 24, v * 24, 24, 24, 6).d1);
    return { c: mul([0.72, 0.71, 0.69], 0.72 + a * 0.36 - pit * 0.2), h: a * 0.5 - pit * 0.6, r: 0.75 + a * 0.12 };
  } },
  mosaic: { depth: 5, shade: (u, v) => {
    const n = 16, i = Math.floor(u * n), j = Math.floor(v * n), fu = u * n - i, fv = v * n - j, id = hash2(i, j, 3);
    const e = smooth(0.03, 0.09, Math.min(fu, 1 - fu, fv, 1 - fv));
    return { c: mix([0.78, 0.8, 0.78], mix([0.2, 0.52, 0.56], [0.5, 0.78, 0.78], id), e), h: e + id * 0.06, r: lerp(0.85, 0.12, e) };
  } },
  slate: { depth: 5, shade: (u, v) => {
    const row = Math.floor(v * 4), fv = v * 4 - row, cu = mod(u + (row % 2) * 0.25, 1) * 2, col = Math.floor(cu), fu = cu - col, id = hash2(row, col, 4);
    const e = smooth(0.0, 0.004, Math.min(fv, 1 - fv) / 4) * smooth(0.0, 0.004, Math.min(fu, 1 - fu) / 2), a = fbm(u * 8 + id * 8, v * 8, 6, 8);
    return { c: mul(mix(hex(0x6a6a68), hex(0xa09d97), a * 0.75 + id * 0.25), 0.45 + 0.55 * e), h: e * 0.8 + a * 0.4, r: 0.52 + a * 0.2 };
  } },
  stonewall: { depth: 15, shade: (u, v) => {
    const w = worley(u * 6, v * 9, 6, 9, 12, 0.8), e = smooth(0.03, 0.2, w.d2 - w.d1), a = fbm(u * 12, v * 12, 5, 12);
    return { c: mul(mix(hex(0x6d665d), hex(0xb0a698), a * 0.6 + w.id * 0.4), 0.38 + 0.62 * e), h: e * 0.9 + a * 0.35, r: 0.88 };
  } },
  marble: { depth: 1, shade: (u, v) => {
    const n = fbm(u * 3, v * 3, 6, 3, 3, 2), v1 = Math.pow(1 - Math.abs(2 * fbm(u * 2 + n, v * 2 + n, 6, 2, 2, 5) - 1), 14);
    return { c: mix([0.93, 0.92, 0.9], [0.52, 0.51, 0.52], v1 * 0.75 + n * 0.12), h: 0.5, r: 0.14 + v1 * 0.1 };
  } },
  shingle: { depth: 12, shade: (u, v) => {
    const row = Math.floor(v * 8), fv = v * 8 - row, cu = mod(u + (row % 2) / 12, 1) * 6, col = Math.floor(cu), fu = cu - col, id = hash2(row, col, 9);
    const g = fbm(u * 60, v * 8, 3, 60, 8), e = smooth(0, 0.05, Math.min(fu, 1 - fu));
    return { c: mul(mix([0.46, 0.43, 0.41], [0.82, 0.78, 0.74], g * 0.6 + id * 0.4), (0.4 + 0.6 * smooth(1, 0.8, fv)) * (0.5 + 0.5 * e)), h: (1 - fv) * 0.9 * e + g * 0.15, r: 0.84 };
  } },
  hull: { depth: 6, shade: (u, v) => {
    const gx = u * 3, gy = v * 3, i = Math.floor(gx), j = Math.floor(gy), id = hash2(i, j, 3);
    let fu = gx - i, fv = gy - j;
    if (id > 0.5) { fu = mod(fu * 2, 1); } else if (id > 0.25) { fv = mod(fv * 2, 1); }
    const e = smooth(0.01, 0.035, Math.min(fu, 1 - fu, fv, 1 - fv)), a = fbm(u * 10, v * 10, 5, 10), t = hash2(i + 9, j, 8);
    const riv = smooth(0.03, 0.02, Math.hypot(Math.min(fu, 1 - fu) - 0.09, Math.min(fv, 1 - fv) - 0.09));
    return { c: mul([0.74, 0.77, 0.82], (0.7 + t * 0.22 + a * 0.12) * (0.3 + 0.7 * e)), h: e + riv * 0.4, r: 0.34 + a * 0.2 + (1 - e) * 0.3 };
  } },
  fabric: { depth: 8, shade: (u, v) => {
    const n = 48, a = Math.sin(u * Math.PI * 2 * n), b = Math.sin(v * Math.PI * 2 * n), over = mod(Math.floor(u * n * 2) + Math.floor(v * n * 2), 2);
    const h = over ? Math.abs(a) : Math.abs(b), f = fbm(u * 10, v * 10, 4, 10);
    return { c: mul([0.9, 0.89, 0.87], 0.68 + h * 0.24 + f * 0.12), h: h * 0.7 + f * 0.3, r: 0.95 };
  } },
  rug: { depth: 12, shade: (u, v) => { const w = worley(u * 36, v * 36, 36, 36, 5), f = fbm(u * 8, v * 8, 4, 8); return { c: mul([0.92, 0.9, 0.86], 0.55 + (1 - w.d1) * 0.4 + f * 0.1), h: 1 - w.d1, r: 1 }; } },
  tatami: { depth: 7, shade: (u, v) => {
    const s = Math.abs(Math.sin(v * Math.PI * 60)), w = Math.abs(Math.sin(u * Math.PI * 24)), f = fbm(u * 30, v * 60, 3, 30, 60);
    return { c: mul(mix(hex(0xa89c62), hex(0xd3c890), f), 0.68 + s * 0.3), h: s * 0.7 + w * 0.2, r: 0.8 };
  } },
  skyline: { w: 1024, h: 256, shade: (u, v) => {
    const y = 1 - v;
    for (const [n, base, amp, tone] of [[34, 0.3, 0.6, 0], [22, 0.12, 0.5, 1]].reverse() as number[][]) {
      const i = Math.floor(u * n), id = hash2(i, tone, 5), f = u * n - i, top = base + amp * id * id;
      if (y < top && f > 0.05 && f < 0.95) {
        const wx = Math.floor(f * 9), wy = Math.floor(y * 72), lit = hash2(wx + i * 31, wy, 7 + tone);
        const win = mod(f * 9, 1) > 0.25 && mod(y * 72, 1) > 0.35;
        const wall = mix(tone ? [0.36, 0.34, 0.36] : [0.66, 0.6, 0.58], [0.76, 0.66, 0.58], (1 - y) * 0.3 + id * 0.2);
        return { c: win ? (lit > 0.84 ? [1, 0.82, 0.5] : mul(wall, 0.72 + lit * 0.2)) : wall, a: 1 };
      }
    }
    return { c: [0.7, 0.64, 0.6], a: 0 };
  } },
  gas: { w: 1024, h: 512, shade: (u, v) => {
    const warp = fbm(u * 8, v * 16, 5, 8, 0) * 0.07, b = fbm(0.5, (v + warp) * 13, 4, 0, 0, 3), s = fbm(u * 12, (v + warp) * 60, 3, 12, 0, 4);
    const spot = smooth(0.06, 0.03, Math.hypot((u - 0.62) * 1.4, (v - 0.62) * 1.9));
    return { c: mix(mix(mix(hex(0x9c5f3c), hex(0xf0d9b0), smooth(0.25, 0.75, b)), hex(0xc58b5c), s * 0.5), hex(0xb5452c), spot * 0.8) };
  } },
  terra: { w: 1024, h: 512, shade: (u, v) => {
    const h = fbm(u * 5, v * 5, 7, 5, 0, 77), cl = smooth(0.52, 0.72, fbm(u * 8, v * 10, 6, 8, 0, 5)), lat = Math.abs(v - 0.5) * 2;
    let c: C3 = h > 0.52 ? mix(hex(0x4d6b34), hex(0xa58f5f), smooth(0.52, 0.66, h)) : mix(hex(0x0b2c55), hex(0x1f6a8c), smooth(0.36, 0.52, h));
    c = mix(c, [0.93, 0.96, 1], smooth(0.8, 0.88, lat + h * 0.12));
    return { c: mix(c, [1, 1, 1], cl * 0.85) };
  } },
  mars: { w: 512, h: 256, shade: (u, v) => { const h = fbm(u * 6, v * 6, 7, 6, 0, 9), w = worley(u * 16, v * 8, 16, 8, 2); return { c: mul(mix(hex(0x7a3a22), hex(0xd08a58), h), 0.75 + 0.25 * smooth(0.1, 0.3, w.d1)) }; } },
  ice: { w: 512, h: 256, shade: (u, v) => { const c = Math.pow(1 - Math.abs(2 * fbm(u * 6, v * 6, 6, 6, 0, 4) - 1), 8); return { c: mix([0.72, 0.87, 0.95], [0.3, 0.48, 0.66], c) }; } },
  ring: { w: 512, h: 16, shade: (u) => { const d = fbm(u * 40, 0.5, 4, 0, 0, 3); return { c: mix([0.55, 0.46, 0.36], [0.95, 0.87, 0.72], d), a: smooth(0, 0.05, u) * smooth(1, 0.94, u) * (Math.abs(u - 0.66) < 0.025 ? 0.05 : 0.35 + d * 0.65) }; } },
  tvart: { w: 512, h: 256, shade: (u, v) => {
    const y = 1 - v, s = Math.hypot((u - 0.68) * 2, y - 0.55);
    let c = mix([0.95, 0.5, 0.3], [0.16, 0.14, 0.36], smooth(0.3, 1, y));
    if (s < 0.13) c = [1, 0.88, 0.6];
    for (let k = 0; k < 4; k++) if (y < 0.5 - k * 0.1 + (fbm(u * (4 + k * 2), k, 5, 0, 0, k) - 0.5) * 0.35) c = mix([0.5, 0.26, 0.36], [0.05, 0.06, 0.13], (k + 1) / 4);
    return { c };
  } },
  grasscard: { card: () => {
    const { px, leaf } = cardCanvas(512, [0.3, 0.38, 0.16]), r = rng(4);
    for (let i = 0; i < 90; i++) { const x = 0.12 + r() * 0.76; leaf(x, 0, 0.45 + r() * 0.5, 0.007 + r() * 0.008, Math.PI / 2 - (x - 0.5) * 0.7 + (r() - 0.5) * 0.45, mix([0.3, 0.42, 0.13], [0.62, 0.68, 0.3], r()), true, (r() - 0.5) * 0.25); }
    return px;
  } },
  leafcard: { card: () => {
    // Neutral light leaves so vertex tint decides the species (maple, cherry, shrub).
    const { px, leaf } = cardCanvas(512, [0.7, 0.7, 0.7]), r = rng(9);
    for (let i = 0; i < 240; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 0.4, k = 0.55 + r() * 0.42; leaf(0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d, 0.075 + r() * 0.04, 0.02 + r() * 0.01, a + (r() - 0.5) * 2, [k, k, k * 0.96]); }
    return px;
  } },
  needlecard: { card: () => {
    const { px, leaf } = cardCanvas(512, [0.19, 0.27, 0.15]), r = rng(12);
    const twig = (x: number, y: number, len: number, ang: number, d: number) => {
      leaf(x, y, len, 0.006, ang, [0.3, 0.22, 0.15], true);
      for (let i = 0; i < len * 230; i++) { const t = i / (len * 230), nx = x + Math.cos(ang) * len * t, ny = y + Math.sin(ang) * len * t; for (const s of [-1, 1]) leaf(nx, ny, (0.055 - 0.03 * t) * (0.8 + r() * 0.4), 0.0035, ang + s * (0.95 - t * 0.3 + r() * 0.2), mix([0.13, 0.22, 0.12], [0.33, 0.43, 0.24], r() * 0.7 + t * 0.3), true); }
      if (d > 0) for (let i = 1; i < 9; i++) { const t = i / 9.5; for (const s of [-1, 1]) twig(x + Math.cos(ang) * len * t, y + Math.sin(ang) * len * t, len * 0.48 * (1.05 - t), ang + s * 0.85, d - 1); }
    };
    twig(0.5, 0.01, 0.95, Math.PI / 2, 1);
    return px;
  } },
};

const OUT = new URL('../public/textures/', import.meta.url).pathname;

async function encode(name: string, px: Uint8Array, w: number, h: number, opt: { normal?: boolean; srgb?: boolean; uastc?: boolean }) {
  const out = await encodeToKTX2(px, {
    imageDecoder: async (b: Uint8Array) => ({ width: w, height: h, data: b }),
    isUASTC: !!opt.uastc, needSupercompression: !!opt.uastc, generateMipmap: true, isNormalMap: !!opt.normal,
    isPerceptual: !!opt.srgb, isSetKTX2SRGBTransferFunc: !!opt.srgb, qualityLevel: 200, compressionLevel: 1, uastcLDRQualityLevel: 1,
  } as Parameters<typeof encodeToKTX2>[1]);
  writeFileSync(OUT + name + '.ktx2', out);
}

/** Builds the named sets and returns their mean linear colour for light baking. */
export async function buildTextures(names: string[]) {
  mkdirSync(OUT, { recursive: true });
  const means: Record<string, C3> = {};
  for (const name of names) {
    const def = TEX[name], w = def.w ?? 512, h = def.h ?? 512, n = w * h;
    let col: Uint8Array;
    if (def.card) col = def.card();
    else {
      col = new Uint8Array(n * 4);
      const height = new Float32Array(n), orm = new Uint8Array(n * 4), nrm = new Uint8Array(n * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const t = def.shade!((x + 0.5) / w, (y + 0.5) / h), i = y * w + x;
        for (let k = 0; k < 3; k++) col[i * 4 + k] = clamp(t.c[k]) * 255;
        col[i * 4 + 3] = clamp(t.a ?? 1) * 255;
        height[i] = t.h ?? 0.5;
        orm[i * 4 + 1] = clamp(t.r ?? 0.8) * 255; orm[i * 4 + 3] = 255;
      }
      if (def.depth) {
        const H = (x: number, y: number) => height[mod(y, h) * w + mod(x, w)];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = y * w + x, dx = (H(x - 1, y) - H(x + 1, y)) * def.depth, dy = (H(x, y - 1) - H(x, y + 1)) * def.depth;
          const l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
          nrm[i * 4] = (dx * l * 0.5 + 0.5) * 255; nrm[i * 4 + 1] = (dy * l * 0.5 + 0.5) * 255; nrm[i * 4 + 2] = (l * 0.5 + 0.5) * 255; nrm[i * 4 + 3] = 255;
          const ring = (H(x + 5, y) + H(x - 5, y) + H(x, y + 5) + H(x, y - 5)) / 4;
          orm[i * 4] = clamp(1 - Math.max(0, ring - height[i]) * 1.6) * 255;
        }
        await encode(name + '_n', nrm, w, h, { normal: true, uastc: true });
        await encode(name + '_orm', orm, w, h, {});
      }
    }
    const s = [0, 0, 0]; let c = 0;
    for (let i = 0; i < n; i += 7) if (col[i * 4 + 3] > 100) { for (let k = 0; k < 3; k++) s[k] += Math.pow(col[i * 4 + k] / 255, 2.2); c++; }
    means[name] = s.map((v) => +(v / c).toFixed(4)) as C3;
    await encode(name + '_c', col, w, h, { srgb: true });
  }
  return means;
}
export const TEXTURE_NAMES = Object.keys(TEX);
