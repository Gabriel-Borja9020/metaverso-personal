/** Furniture, household props and architectural helpers shared by all worlds. */
import { Float32BufferAttribute, SphereGeometry, TorusGeometry } from 'three';
import type { Vec3, WorldId } from '../../shared/manifest.ts';
import { MATERIALS, type MaterialName } from '../../shared/materials.ts';
import { raw, type Builder } from './builder.ts';
import { leafy } from './plants.ts';
import { rng } from './noise.ts';

export const OAK = 0xc99a63, WALNUT = 0x7a5033, TEAK = 0xa9713f, DARKWOOD = 0x4a3322, WHITE = 0xf2efe9, LINEN = 0xe6dccb;
export const WARM: Vec3 = [1, 0.72, 0.42], DAYLIGHT: Vec3 = [1, 0.93, 0.84], COOL: Vec3 = [0.45, 0.75, 1];

/** Invisible walls around the playable area. */
export function bounds(b: Builder, x0: number, z0: number, x1: number, z1: number) {
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  b.solidBox([w, 30, 1], { p: [cx, -8, z0 - 0.5] }); b.solidBox([w, 30, 1], { p: [cx, -8, z1 + 0.5] });
  b.solidBox([1, 30, d], { p: [x0 - 0.5, -8, cz] }); b.solidBox([1, 30, d], { p: [x1 + 0.5, -8, cz] });
}

/** Rounded stone or metal arch holding a portal. */
export function gateway(b: Builder, to: WorldId, p: Vec3, yaw: number, o: { mat?: MaterialName; tint?: number | Vec3; w?: number; h?: number } = {}) {
  const w = o.w ?? 1.7, h = o.h ?? 2.7, m = o.mat ?? 'marble', q = { tint: o.tint }, R = w / 2 + 0.1;
  b.at(p, yaw, () => {
    b.box([w + 1, 0.12, 0.9], m, { p: [0, -0.06, 0], round: 0.02, ...q });
    for (const s of [-1, 1]) { b.box([0.26, h - w / 2, 0.34], m, { p: [s * (R + 0.02), 0.05, 0], round: 0.03, seg: 0.4, solid: true, ...q }); b.box([0.36, 0.2, 0.44], m, { p: [s * (R + 0.02), 0.05, 0], round: 0.03, ...q }); }
    b.add(new TorusGeometry(R + 0.02, 0.15, 10, 28, Math.PI).scale(1, 1, 1.1), m, { p: [0, h - w / 2 + 0.02, 0], uv: 'box', ...q });
    b.portal(to, [0, 0.07, 0], 0, w, h - 0.03);
    b.light([0, 1.5, 0.5], [0.5, 0.85, 1], 1.2, 0.3, 5);
  });
}

/** Floor slab with a rectangular opening, solid on top. */
export function floorWithHole(b: Builder, x0: number, z0: number, x1: number, z1: number, hole: [number, number, number, number], mat: MaterialName, o: { tint?: number | Vec3; seg?: number } = {}) {
  const [a, c, d, e] = hole;
  for (const [l, t, r, u] of [[x0, z0, x1, c], [x0, e, x1, z1], [x0, c, a, e], [d, c, x1, e]]) {
    if (r - l < 0.01 || u - t < 0.01) continue; const p: Vec3 = [(l + r) / 2, 0, (t + u) / 2];
    b.floor(r - l, u - t, mat, { p, seg: o.seg ?? 0.4, tint: o.tint }); b.solidBox([r - l, 0.6, u - t], { p: [p[0], -0.6, p[2]] });
  }
}

/** Polar landscape ring for distant hills and mountains. */
export function ridge(b: Builder, mat: MaterialName, r0: number, r1: number, h: (x: number, z: number, t: number) => number, o: { n?: number; rings?: number; w?: (y: number, slope: number, x: number, z: number) => number; tint?: Vec3; uv?: number } = {}) {
  const n = o.n ?? 180, m = o.rings ?? 26, pos: number[] = [], nrm: number[] = [], uv: number[] = [], w: number[] = [], idx: number[] = [], S = MATERIALS[mat].scale / (o.uv ?? 1);
  const H = (x: number, z: number) => h(x, z, (Math.hypot(x, z) - r0) / (r1 - r0));
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const r = r0 + (r1 - r0) * (j / m), a = (i / n) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r, y = H(x, z), e = 1.5;
    const nx = H(x - e, z) - H(x + e, z), nz = H(x, z - e) - H(x, z + e), l = Math.hypot(nx, 2 * e, nz); pos.push(x, y, z); nrm.push(nx / l, (2 * e) / l, nz / l); uv.push(x / S, 1 - z / S); w.push(o.w ? o.w(y, 1 - (2 * e) / l, x, z) : 0);
    if (i && j) { const k = j * (n + 1) + i, p = k - n - 2; idx.push(p, p + 1, k - 1, k - 1, p + 1, k); }
  }
  const g = raw(pos, nrm, uv, idx); g.setAttribute('weight', new Float32BufferAttribute(w, 1)); b.add(g, mat, { uv: 'keep', tint: o.tint });
}

/** Wall along local x with rectangular openings [x, y, w, h] measured from the wall's left end. */
export function wall(b: Builder, len: number, h: number, t: number, mat: MaterialName, p: Vec3, r: number, holes: [number, number, number, number][] = [], o: { tint?: number | Vec3; seg?: number } = {}) {
  b.at(p, r, () => {
    const s = { seg: o.seg ?? 0.4, tint: o.tint, solid: true }, put = (x: number, y: number, w: number, hh: number) => { if (w > 0.01 && hh > 0.01) b.box([w, hh, t], mat, { p: [x + w / 2 - len / 2, y, 0], ...s }); };
    let x = 0;
    for (const [hx, hy, hw, hh] of [...holes].sort((a, c) => a[0] - c[0])) { put(x, 0, hx - x, h); put(hx, 0, hw, hy); put(hx, hy + hh, hw, h - hy - hh); x = hx + hw; }
    put(x, 0, len - x, h);
  });
}

export function windowFrame(b: Builder, w: number, h: number, p: Vec3, r: number, o: { mat?: MaterialName; tint?: number; bars?: number; glass?: boolean } = {}) {
  const m = o.mat ?? 'darkmetal', f = 0.05, q = { tint: o.tint };
  b.at(p, r, () => {
    b.box([w, f, 0.08], m, { p: [0, 0, 0], ...q }); b.box([w, f, 0.08], m, { p: [0, h - f, 0], ...q });
    const n = o.bars ?? 1; for (let i = 0; i <= n + 1; i++) b.box([f, h - 0.02, 0.07], m, { p: [-w / 2 + f / 2 + ((w - f) * i) / (n + 1), 0.01, 0], ...q });
    if (o.glass !== false) b.quad(w - f, h - f, 'glass', { p: [0, f / 2, 0] });
    b.solidBox([w, h, 0.1]);
  });
}

export function table(b: Builder, p: Vec3, r: number, size: Vec3, o: { mat?: MaterialName; tint?: number; leg?: MaterialName; round?: boolean } = {}) {
  const [w, h, d] = size, m = o.mat ?? 'wood', q = { tint: o.tint ?? OAK };
  b.at(p, r, () => {
    if (o.round) { b.cyl(w / 2, w / 2 - 0.02, 0.045, m, { p: [0, h - 0.045, 0], sides: 40, ...q }); b.cyl(0.05, 0.05, h - 0.05, o.leg ?? m, { ...q }); b.cyl(0.08, w * 0.28, 0.04, o.leg ?? m, { sides: 28, ...q }); b.solidCyl(w / 2, h); return; }
    b.box([w, 0.045, d], m, { p: [0, h - 0.045, 0], round: 0.012, ...q });
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.cyl(0.028, 0.018, h - 0.04, o.leg ?? m, { p: [x * (w / 2 - 0.08), 0, z * (d / 2 - 0.08)], sides: 10, ...q });
    b.solidBox([w, h, d]);
  });
}

export function sofa(b: Builder, p: Vec3, r: number, w: number, tint: number, o: { seats?: number } = {}) {
  const n = o.seats ?? 3, d = 0.95, q = { tint }, iw = w - 0.4;
  b.at(p, r, () => {
    b.box([w - 0.05, 0.2, d - 0.05], 'fabric', { p: [0, 0.12, 0], round: 0.05, ...q });
    for (const s of [-1, 1]) b.box([0.2, 0.48, d], 'fabric', { p: [s * (w / 2 - 0.1), 0.13, 0], round: 0.07, ...q });
    b.box([w - 0.1, 0.62, 0.22], 'fabric', { p: [0, 0.14, -d / 2 + 0.12], round: 0.08, ...q });
    for (let i = 0; i < n; i++) { const x = -iw / 2 + (iw / n) * (i + 0.5); b.box([iw / n - 0.012, 0.17, 0.7], 'fabric', { p: [x, 0.3, 0.1], round: 0.06, ...q }); b.box([iw / n - 0.02, 0.42, 0.17], 'fabric', { p: [x, 0.44, -0.17], r: [-0.17, 0, 0], round: 0.075, ...q }); }
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.cyl(0.022, 0.016, 0.13, 'wood', { p: [x * (w / 2 - 0.14), 0, z * 0.36], tint: DARKWOOD, sides: 8 });
    b.solidBox([w, 0.46, d]); b.solidBox([w, 0.76, 0.25], { p: [0, 0, -d / 2 + 0.12] });
  });
}

export function bed(b: Builder, p: Vec3, r: number, w: number, o: { frame?: number; sheet?: number; throw?: number; head?: boolean } = {}) {
  const L = 2.05;
  b.at(p, r, () => {
    b.box([w + 0.12, 0.16, L + 0.1], 'wood', { p: [0, 0.14, 0], round: 0.02, tint: o.frame ?? OAK, turn: true });
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.box([0.07, 0.15, 0.07], 'wood', { p: [x * (w / 2 - 0.05), 0, z * (L / 2 - 0.08)], tint: DARKWOOD });
    if (o.head !== false) b.box([w + 0.16, 0.95, 0.09], 'fabric', { p: [0, 0.16, -L / 2 - 0.05], round: 0.035, tint: 0x8d8478 });
    b.box([w, 0.24, L], 'fabric', { p: [0, 0.29, 0], round: 0.07, tint: WHITE });
    b.box([w + 0.06, 0.15, L * 0.68], 'fabric', { p: [0, 0.42, L * 0.15], round: 0.07, tint: o.sheet ?? LINEN });
    b.box([w + 0.09, 0.06, 0.6], 'rug', { p: [0, 0.54, L * 0.3], round: 0.028, tint: o.throw ?? 0x6f7f78 });
    for (const x of [-1, 1]) b.box([w / 2 - 0.12, 0.17, 0.42], 'fabric', { p: [(x * w) / 4, 0.51, -L / 2 + 0.3], r: [-0.28, 0, 0], round: 0.08, tint: WHITE });
    b.solidBox([w + 0.1, 0.56, L + 0.1]);
  });
}

export function shelf(b: Builder, p: Vec3, r: number, w: number, h: number, rows: number, o: { tint?: number; seed?: number; books?: boolean; d?: number } = {}) {
  const d = o.d ?? 0.3, q = { tint: o.tint ?? WALNUT }, R = rng(o.seed ?? 3), cols = [0x8c3b2e, 0x2f4858, 0xd8c9a8, 0x5b6b52, 0x23262d, 0xb98b4a, 0xe9e4da, 0x6a4c5e];
  b.at(p, r, () => {
    for (const s of [-1, 1]) b.box([0.03, h, d], 'wood', { p: [s * (w / 2 - 0.015), 0, 0], turn: true, ...q });
    b.box([w, h, 0.015], 'wood', { p: [0, 0, -d / 2 + 0.008], ...q });
    for (let i = 0; i <= rows; i++) {
      const y = ((h - 0.03) * i) / rows; b.box([w - 0.04, 0.03, d], 'wood', { p: [0, y, 0], ...q });
      if (i === rows || o.books === false) continue;
      let x = -w / 2 + 0.05; const end = R() > 0.5 ? w / 2 - 0.06 : R() * w * 0.5;
      while (x < end) { const t = 0.018 + R() * 0.03, bh = Math.min((h / rows) - 0.08, 0.17 + R() * 0.12); b.box([t, bh, 0.16 + R() * 0.05], 'satin', { p: [x + t / 2, y + 0.03, -0.02], tint: cols[Math.floor(R() * cols.length)] }); x += t + 0.002; }
    }
    b.solidBox([w, h, d]);
  });
}

export function planter(b: Builder, p: Vec3, o: { r?: number; h?: number; tint?: number; plant?: number; size?: number; n?: number; seed?: number; width?: number } = {}) {
  const r = o.r ?? 0.2, h = o.h ?? 0.38;
  b.lathe([[0, 0], [r * 0.72, 0], [r, h * 0.94], [r, h], [r * 0.9, h], [r * 0.88, h * 0.88], [0, h * 0.88]], 'concrete', { p, tint: o.tint ?? 0xd9d4ca, uv: 'keep' });
  leafy(b, [p[0], p[1] + h * 0.86, p[2]], o.size ?? 0.7, o.n ?? 16, o.plant ?? 0x4f7d3a, o.seed ?? 3, o.width ?? 0.13);
  b.solidCyl(r, h + 0.3, { p });
}

export function lounger(b: Builder, p: Vec3, r: number, tint = LINEN, frame = TEAK) {
  b.at(p, r, () => {
    b.box([0.68, 0.06, 1.95], 'wood', { p: [0, 0.26, 0], tint: frame, round: 0.015, turn: true });
    for (const x of [-1, 1]) for (const z of [-0.8, 0.75]) b.box([0.05, 0.27, 0.06], 'wood', { p: [x * 0.29, 0, z], tint: frame });
    b.box([0.64, 0.1, 1.28], 'fabric', { p: [0, 0.32, 0.32], round: 0.04, tint });
    b.box([0.64, 0.1, 0.78], 'fabric', { p: [0, 0.34, -0.66], r: [0.62, 0, 0], round: 0.04, tint });
    b.box([0.42, 0.09, 0.2], 'fabric', { p: [0, 0.64, -0.86], r: [0.62, 0, 0], round: 0.04, tint: 0x9db3ad });
    b.solidBox([0.68, 0.42, 1.95]);
  });
}

/** Registers the small movable objects a world may use. */
export function models(b: Builder) {
  b.model('mug', { label: 'Mug', shape: 'cylinder', size: [0.045, 0.05, 0], mass: 0.4 }, () => { b.lathe([[0, 0], [0.036, 0], [0.042, 0.01], [0.043, 0.1], [0.039, 0.1], [0.037, 0.014], [0, 0.012]], 'ceramic', { tint: 0xffffff }); b.torus(0.026, 0.006, 'ceramic', { p: [0.047, 0.052, 0], arc: Math.PI, r: [0, 0, -1.57], sides: 16 }); });
  b.model('bowl', { label: 'Bowl', shape: 'cylinder', size: [0.13, 0.045, 0], mass: 0.7 }, () => b.lathe([[0, 0], [0.05, 0], [0.1, 0.035], [0.135, 0.09], [0.128, 0.09], [0.094, 0.044], [0, 0.014]], 'ceramic', { tint: 0x9fb7b2 }));
  b.model('vase', { label: 'Vase', shape: 'cylinder', size: [0.075, 0.13, 0], mass: 0.8 }, () => b.lathe([[0, 0], [0.05, 0], [0.078, 0.07], [0.07, 0.15], [0.03, 0.21], [0.034, 0.26], [0.028, 0.26], [0.024, 0.21], [0, 0.2]], 'ceramic', { tint: 0xc98f6b }));
  b.model('bottle', { label: 'Bottle', shape: 'cylinder', size: [0.038, 0.14, 0], mass: 0.6 }, () => { b.lathe([[0, 0], [0.036, 0], [0.038, 0.01], [0.038, 0.16], [0.014, 0.21], [0.014, 0.27], [0, 0.27]], 'satin', { tint: 0x2c5a3c }); b.cyl(0.016, 0.016, 0.02, 'gold', { p: [0, 0.262, 0], sides: 12 }); });
  b.model('book', { label: 'Book', shape: 'box', size: [0.075, 0.016, 0.105], mass: 0.4 }, () => { b.box([0.15, 0.004, 0.21], 'satin', { tint: 0x2f4858 }); b.box([0.144, 0.024, 0.202], 'satin', { p: [0.002, 0.004, 0], tint: 0xefe6d2 }); b.box([0.15, 0.004, 0.21], 'satin', { p: [0, 0.028, 0], tint: 0x2f4858 }); b.box([0.004, 0.032, 0.21], 'satin', { p: [-0.075, 0, 0], tint: 0x243946 }); });
  b.model('cushion', { label: 'Cushion', shape: 'box', size: [0.21, 0.07, 0.21], mass: 0.4 }, () => b.box([0.43, 0.15, 0.43], 'fabric', { round: 0.072, tint: 0xc27b52 }));
  b.model('towel', { label: 'Towel', shape: 'box', size: [0.17, 0.045, 0.12], mass: 0.4 }, () => { for (let i = 0; i < 3; i++) b.box([0.34 - i * 0.006, 0.032, 0.24], 'rug', { p: [0, i * 0.029, 0], round: 0.014, tint: WHITE }); });
  b.model('candle', { label: 'Candle', shape: 'cylinder', size: [0.035, 0.05, 0], mass: 0.3 }, () => { b.cyl(0.034, 0.035, 0.09, 'ceramic', { tint: 0xf3e6cf, sides: 18 }); b.sphere(0.008, 'glow', { p: [0, 0.092, 0], squash: 1.9, sides: 8 }); });
  b.model('apple', { label: 'Apple', shape: 'sphere', size: [0.04, 0, 0], mass: 0.2 }, () => { b.sphere(0.04, 'satin', { tint: 0xa8281f, squash: 0.92, sides: 16 }); b.cyl(0.003, 0.003, 0.025, 'satin', { p: [0, 0.07, 0], tint: 0x4a3322, sides: 5 }); });
  b.model('orange', { label: 'Orange', shape: 'sphere', size: [0.042, 0, 0], mass: 0.2 }, () => b.sphere(0.042, 'satin', { tint: 0xe0821e, sides: 16 }));
  b.model('stone', { label: 'Stone', shape: 'sphere', size: [0.085, 0, 0], mass: 1.5 }, () => b.rock([0, 0.075, 0], [0.12, 0.08, 0.11], { detail: 2, seed: 4, solid: false, tint: [0.9, 0.9, 0.92] }));
  b.model('log', { label: 'Log', shape: 'cylinder', size: [0.075, 0.21, 0], mass: 1.8 }, () => { b.cyl(0.075, 0.078, 0.42, 'bark', { sides: 12 }); b.cyl(0.066, 0.066, 0.424, 'wood', { p: [0, -0.002, 0], sides: 12, tint: 0xd9b27c }); });
  b.model('chair', { label: 'Chair', shape: 'box', size: [0.21, 0.225, 0.21], mass: 3.5 }, () => {
    b.box([0.44, 0.035, 0.43], 'wood', { p: [0, 0.435, 0], round: 0.014, tint: OAK });
    for (const x of [-1, 1]) { b.cyl(0.016, 0.012, 0.44, 'wood', { p: [x * 0.18, 0, 0.17], tint: OAK, sides: 8 }); b.cyl(0.013, 0.013, 0.86, 'wood', { p: [x * 0.18, 0, -0.18], r: [-0.05, 0, 0], tint: OAK, sides: 8 }); }
    b.box([0.42, 0.17, 0.022], 'wood', { p: [0, 0.67, -0.215], r: [-0.08, 0, 0], round: 0.01, tint: OAK });
  });
  b.model('stool', { label: 'Stool', shape: 'cylinder', size: [0.17, 0.225, 0], mass: 2.5 }, () => { b.cyl(0.17, 0.16, 0.04, 'wood', { p: [0, 0.41, 0], tint: TEAK, sides: 26 }); for (let i = 0; i < 3; i++) b.cyl(0.016, 0.014, 0.42, 'wood', { p: [Math.cos(i * 2.094) * 0.13, 0, Math.sin(i * 2.094) * 0.13], tint: TEAK, sides: 8 }); });
  b.model('ball', { label: 'Beach ball', shape: 'sphere', size: [0.2, 0, 0], mass: 0.25 }, () => { for (let i = 0; i < 6; i++) b.add(new SphereGeometry(0.2, 5, 18, (i * Math.PI) / 3, Math.PI / 3).translate(0, 0.2, 0), 'satin', { tint: [0xe5483a, 0xf6f3ea, 0x2c7fb8, 0xf6f3ea, 0xf2b632, 0xf6f3ea][i] }); });
  b.model('coconut', { label: 'Coconut', shape: 'sphere', size: [0.095, 0, 0], mass: 0.9 }, () => b.sphere(0.095, 'bark', { squash: 1.08, tint: [0.62, 0.45, 0.32], sides: 16 }));
  b.model('shell', { label: 'Seashell', shape: 'box', size: [0.055, 0.025, 0.05], mass: 0.15 }, () => { const s = new SphereGeometry(0.06, 26, 8, 0, 6.283, 0, 1.45), P = s.attributes.position; for (let i = 0; i < P.count; i++) { const a = Math.atan2(P.getZ(i), P.getX(i)), k = 1 + 0.07 * Math.cos(a * 13); P.setXYZ(i, P.getX(i) * k, P.getY(i) * 0.7, P.getZ(i) * k * 0.85); } s.computeVertexNormals(); b.add(s, 'ceramic', { tint: 0xf3c9ae }); });
  b.model('bucket', { label: 'Bucket', shape: 'cylinder', size: [0.115, 0.1, 0], mass: 0.4 }, () => { b.lathe([[0, 0], [0.085, 0], [0.115, 0.2], [0.122, 0.2], [0.122, 0.21], [0.108, 0.21], [0.079, 0.012], [0, 0.012]], 'satin', { tint: 0x2c8fb0 }); b.torus(0.115, 0.004, 'metal', { p: [0, 0.2, 0], arc: Math.PI, sides: 20 }); });
}
