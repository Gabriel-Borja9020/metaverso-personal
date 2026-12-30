import { CircleGeometry, CylinderGeometry, LatheGeometry, Vector2 } from 'three';
import type { WorldSource } from '../lib/builder.ts';
import { bounds, DARKWOOD, gateway, models, OAK, ridge, TEAK, wall, WARM } from '../lib/kit.ts';
import { fbm, rng, smooth } from '../lib/noise.ts';
import { bamboo, bush, grass, leafy, pine, tree } from '../lib/plants.ts';

/** Kidney-shaped pond around the origin; signed distance is negative inside. */
const pond = (x: number, z: number) => Math.min(Math.hypot((x + 2.6) * 0.92, (z + 1) * 1.12) - 4.1, Math.hypot((x - 3) * 1, (z + 2.4) * 1.1) - 3.4) + (fbm(x * 0.5 + 9, z * 0.5 + 9, 3) - 0.5) * 1.1;
const garden = (x: number, z: number) => Math.max(Math.abs(x + 9.2) - 3.4, Math.abs(z - 4.2) - 4.2);
const house = (x: number, z: number) => Math.max(Math.abs(x - 9.6) - 4, Math.abs(z - 3.6) - 3.6);
function height(x: number, z: number) {
  const d = pond(x, z), flat = Math.min(garden(x, z), house(x, z)), base = 0.35 + (fbm(x * 0.12 + 5, z * 0.12 + 5, 4) - 0.45) * 1.5 * smooth(0.4, 4, flat) * smooth(0.2, 3, d) + smooth(12, 24, Math.hypot(x, z)) * 2.2;
  return d < 1.1 ? base + (-0.95 - base) * smooth(0.85, -1.1, d) : base;
}
const world: WorldSource = {
  id: 'zen',
  sky: { top: [0.3, 0.5, 0.82], horizon: [1, 0.93, 0.84], ground: [0.3, 0.32, 0.24], sunDir: [0.55, 0.55, 0.32], sunColor: [1, 0.86, 0.68], sunIntensity: 3.9, clouds: 0.5, stars: 0, fog: 0.012, fogColor: [0.86, 0.88, 0.84] },
  exposure: 0.72, envIntensity: 1,
  spawn: { p: [0.4, 0, 8.6], yaw: 0.05 }, shadow: { center: [0, 0, 1], radius: 19 },
  probes: { min: [-14, 0.5, -10], max: [14, 3.7, 10], step: 2.4 },
  build(b) {
    models(b); const r = rng(6);
    const path = (x: number, z: number) => Math.min(Math.abs(x - 0.4 - Math.sin(z * 0.5) * 0.4) + (z < 3.6 ? 9 : 0), Math.abs(z - 5.4 - Math.sin(x * 0.4) * 0.5) + (Math.abs(x) > 6.2 ? 9 : 0));
    b.terrain('moss', height, { size: 80, n: 116, focus: 1.5, w: (x, z) => Math.max(smooth(1.25, 0.6, path(x, z)), smooth(0.5, 0.05, pond(x, z))), tint: (x, z) => { const k = pond(x, z) < 0.1 ? 0.6 : 1; return [k, k, k]; } });
    bounds(b, -14, -11, 14.4, 11);
    b.water({ id: 'pond', y: 0, shallow: [0.13, 0.2, 0.12], deep: [0.025, 0.07, 0.06], waves: 0, ripple: 0.42, foam: 0 }, 17, 12, [0, -1.4], (x, z) => -height(x, z), 0.35);
    b.effect({ type: 'fish', id: 'koi1', p: [-2.6, -0.14, -1], radius: 2.9, count: 11, on: true }); b.effect({ type: 'fish', id: 'koi2', p: [3.1, -0.14, -2.5], radius: 2.3, count: 8, on: true });
    for (let i = 0; i < 40; i++) { const a = (i / 40) * 6.283; for (let d = 2; d < 9; d += 0.12) { const x = Math.cos(a) * d - 0.2, z = Math.sin(a) * d - 1.5; if (pond(x, z) > 0.12) { if (r() > 0.18 && !(Math.abs(x - 0.5) < 1.2)) b.rock([x, height(x, z) + 0.02, z], [0.24 + r() * 0.34, 0.16 + r() * 0.26, 0.22 + r() * 0.3], { seed: i * 3, detail: 2, tint: [0.85, 0.87, 0.82], solid: r() > 0.5 }); break; } } }
    for (let i = 0; i < 26; i++) { const x = -5.4 + r() * 11, z = -4.5 + r() * 6; if (pond(x, z) < -0.7 && Math.abs(x - 0.5) > 1.5) b.cyl(0.17 + r() * 0.12, 0.17, 0.008, 'leaf', { p: [x, 0.008, z], sides: 16, tint: 0x5c8a3c, w: 0 }); }
    // arched bridge across the narrow middle
    b.at([0.5, 0.35, -1.7], 0, () => {
      const L = 8.4, rise = 0.85, n = 26, y = (t: number) => rise * Math.sin(Math.PI * t), red = 0xb5402c;
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, z = (t - 0.5) * L, a = Math.atan2(y(t + 0.01) - y(t - 0.01), 0.02 * L); b.box([1.7, 0.06, L / n + 0.004], 'wood', { p: [0, y(t) - 0.03, z], r: [-a, 0, 0], tint: 0xc77f55, turn: false, seg: 0.6 }); b.solidBox([1.7, 0.3, L / n + 0.03], { p: [0, y(t) - 0.27, z], r: [-a, 0, 0] }); }
      for (const s of [-1, 1]) { const line = (h: number, rad: number) => b.tube(Array.from({ length: 15 }, (_, i) => [s * 0.85, y(i / 14) + h, (i / 14 - 0.5) * L]), rad, 'satin', { sides: 8, tint: red }); line(0.86, 0.045); line(0.48, 0.028); line(-0.08, 0.07);
        for (let i = 0; i < 7; i++) { const t = i / 6, z = (t - 0.5) * L; b.box([0.09, 1, 0.09], 'satin', { p: [s * 0.85, y(t) - 0.05, z], tint: red }); if (i === 0 || i === 6) b.lathe([[0, 0.16], [0.035, 0.1], [0.065, 0.04], [0.05, 0]], 'gold', { p: [s * 0.85, y(t) + 0.95, z] }); } for (let i = 0; i < 12; i++) { const t = (i + 0.5) / 12; b.solidBox([0.1, 1.2, L / 12 + 0.02], { p: [s * 0.92, y(t) - 0.2, (t - 0.5) * L] }); } }
    });
    // raked gravel court
    b.at([-9.2, 0.36, 4.2], 0, () => {
      b.floor(6.8, 8.4, 'raked', { seg: 0.3, p: [0, 0.02, 0] }); for (const [w, d, x, z] of [[7.1, 0.16, 0, -4.25], [7.1, 0.16, 0, 4.25], [0.16, 8.4, -3.45, 0], [0.16, 8.4, 3.45, 0]]) b.box([w, 0.13, d], 'stonewall', { p: [x, 0, z], tint: 0xd8d2c8 });
      for (const [x, z, R] of [[-1.2, -1.6, 0.95], [1.4, 1.5, 0.7]]) for (let k = 1; k < 5; k++) b.torus(R + k * 0.15, 0.035, 'raked', { p: [x, 0.012, z], r: [Math.PI / 2, 0, 0], sides: 44 });
      b.rock([-1.2, 0.28, -1.6], [0.8, 0.9, 0.62], { seed: 3 }); b.rock([-0.4, 0.12, -1.2], [0.42, 0.36, 0.36], { seed: 8 }); b.rock([1.4, 0.2, 1.5], [0.62, 0.5, 0.52], { seed: 12 }); b.rock([1.9, 0.1, -2.9], [0.4, 0.34, 0.46], { seed: 17 });
      for (const [x, z] of [[2.3, 3], [2.55, 2.7], [2.1, 2.6]]) b.prop('stone', [x, 0.03, z], x * 9);
    });
    // stone lanterns
    ([[-4.6, 5.1, 1], [3.7, 5.5, 1], [5.2, -5.4, 0], [-1.7, -7, 0]] as number[][]).forEach(([x, z, on], i) => { const p = b.g(x, z, -0.04); b.solidCyl(0.3, 1.3, { p }); b.act('lantern' + i, 'Stone lantern', p, { type: 'none' }, { on: !!on, links: i < 2 ? ['lt' + i] : [], sound: 'click', glow: true }, () => { const q = { tint: 0xc9cabf, uv: 'box' as const }; b.cyl(0.26, 0.32, 0.16, 'concrete', { sides: 6, ...q }); b.cyl(0.11, 0.13, 0.62, 'concrete', { p: [0, 0.16, 0], sides: 12, ...q }); b.cyl(0.27, 0.17, 0.12, 'concrete', { p: [0, 0.78, 0], sides: 6, ...q }); b.box([0.2, 0.22, 0.2], 'glowsoft', { p: [0, 0.9, 0] }); for (const a of [0, 1, 2, 3]) b.box([0.05, 0.24, 0.05], 'concrete', { p: [a & 1 ? 0.12 : -0.12, 0.9, a & 2 ? 0.12 : -0.12], ...q }); b.cyl(0.07, 0.4, 0.2, 'concrete', { p: [0, 1.13, 0], sides: 6, ...q }); b.sphere(0.07, 'concrete', { p: [0, 1.32, 0], sides: 12, ...q }); }); if (i < 2) b.lamp('lt' + i, [p[0], p[1] + 1.15, p[2] + 0.35], WARM, 2.6, 5, !!on); });
    // tea house
    b.at([9.6, 0.35, 3.6], -Math.PI / 2, () => {
      const F = 0.42, h = 2.35; b.box([6.4, 0.1, 6.6], 'planks', { p: [0, F - 0.1, 0.5], seg: 0.4, tint: 0xd9b894, solid: true }); for (const x of [-3, 0, 3]) for (const z of [-2.6, 0.4, 3.6]) b.box([0.16, F, 0.16], 'wood', { p: [x, -0.08, z], tint: DARKWOOD }); b.rock([0, 0.02, 4.2], [0.75, 0.17, 0.42], { seed: 31, detail: 3, solid: false }); b.solidBox([1.4, 0.2, 0.7], { p: [0, 0, 4.15] });
      b.at([0, F, -0.6], 0, () => {
        for (let i = 0; i < 6; i++) { const x = -1.8 + (i % 3) * 1.8, z = -0.9 + Math.floor(i / 3) * 1.8; b.box([1.78, 0.045, 1.78], 'tatami', { p: [x, 0, z], tint: 0xf4f0d8, turn: i % 2 === 0, seg: 0.4 }); b.box([1.78, 0.047, 0.05], 'fabric', { p: [x, 0, z - 0.87], tint: 0x2e4034 }); } b.solidBox([5.4, 0.045, 3.6]);
        for (const x of [-2.75, -0.92, 0.92, 2.75]) for (const z of [-1.85, 1.85]) b.box([0.13, h, 0.13], 'wood', { p: [x, 0, z], tint: TEAK, turn: true, solid: true }); for (const z of [-1.85, 1.85]) b.box([5.7, 0.16, 0.15], 'wood', { p: [0, h - 0.05, z], tint: TEAK }); for (const x of [-2.75, 2.75]) b.box([0.15, 0.16, 3.8], 'wood', { p: [x, h - 0.05, 0], tint: TEAK, turn: true });
        wall(b, 5.4, h, 0.07, 'plaster', [0, 0, -1.87], 0, [], { tint: 0xe6d8bd, seg: 0.3 }); wall(b, 3.6, h, 0.07, 'plaster', [-2.77, 0, 0], Math.PI / 2, [[1.1, 0.7, 1.4, 1]], { tint: 0xe6d8bd, seg: 0.3 }); wall(b, 3.6, h, 0.07, 'plaster', [2.77, 0, 0], Math.PI / 2, [], { tint: 0xe6d8bd, seg: 0.3 });
        const shoji = () => { b.box([1.72, h - 0.12, 0.012], 'glowsoft', { p: [0, 0.03, 0], tint: 0xf6efdf }); for (let i = 0; i <= 4; i++) b.box([i % 4 ? 0.018 : 0.05, h - 0.08, 0.035], 'wood', { p: [-0.84 + i * 0.42, 0.01, 0], tint: DARKWOOD }); for (let i = 0; i <= 6; i++) b.box([1.72, i % 6 ? 0.018 : 0.06, 0.035], 'wood', { p: [0, 0.01 + i * ((h - 0.14) / 6), 0], tint: DARKWOOD }); b.solidBox([1.72, h - 0.08, 0.05]); };
        b.at([-1.84, 0, 1.85], 0, shoji); b.act('shoji', 'Paper door', [0, 0.045, 1.8], { type: 'slide', offset: [-1.7, 0, 0] }, { sound: 'door', on: true }, shoji); b.act('shoji2', 'Paper door', [1.84, 0.045, 1.85], { type: 'slide', offset: [-1.7, 0, 0.0] }, { sound: 'door' }, shoji);
        const roof = new CylinderGeometry(1.9, 5.2, 1.5, 4, 4, true).rotateY(Math.PI / 4).scale(1.02, 1, 0.8), P = roof.attributes.position; for (let i = 0; i < P.count; i++) { const k = (0.75 - P.getY(i)) / 1.5; P.setY(i, P.getY(i) - Math.sin(k * Math.PI) * 0.2 + Math.pow(Math.abs(P.getX(i) * P.getZ(i)) / 9, 2) * 0.05); } const g = roof.toNonIndexed(); g.computeVertexNormals(); b.add(g, 'shingle', { p: [0, h + 0.82, 0.1], uv: 'box', tint: 0x8d9094 }); const u = g.clone().scale(-0.99, 0.97, 0.99); b.add(u, 'planks', { p: [0, h + 0.76, 0.1], uv: 'box', tint: 0xb58d66 });
        b.box([2.9, 0.62, 0.32], 'shingle', { p: [0, h + 1.45, 0.1], tint: 0x8d9094 }); b.box([3.3, 0.14, 0.44], 'shingle', { p: [0, h + 2.02, 0.1], tint: 0x7a7d82 }); b.box([5.4, 0.05, 3.6], 'planks', { p: [0, h + 0.1, 0], tint: 0xd9b894 });
        b.box([1.15, 0.05, 0.75], 'wood', { p: [0, 0.32, -0.3], tint: DARKWOOD, round: 0.015 }); for (const x of [-0.48, 0.48]) for (const z of [-0.56, -0.04]) b.box([0.06, 0.32, 0.06], 'wood', { p: [x, 0.02, z], tint: DARKWOOD }); b.solidBox([1.15, 0.33, 0.75], { p: [0, 0.04, -0.3] }); b.prop('bowl', [-0.25, 0.38, -0.3]); b.prop('mug', [0.12, 0.38, -0.2]); b.prop('mug', [0.32, 0.38, -0.42]); b.prop('vase', [0.02, 0.38, -0.5]); b.prop('cushion', [-1, 0.05, -0.3]); b.prop('cushion', [1, 0.05, -0.3]); b.light([0, 1.8, 0], WARM, 3, 0.3, 6); b.sphere(0.2, 'glowsoft', { p: [0, 1.75, 0], sides: 20 }); b.cyl(0.004, 0.004, 0.3, 'darkmetal', { p: [0, 2.12, 0], sides: 4 });
      });
      b.act('chime', 'Wind chime', [2.5, F + 2.3, 3], { type: 'swing', axis: [1, 0, 0], angle: 0.25 }, { sound: 'chime' }, () => { b.cyl(0.003, 0.003, 0.2, 'darkmetal', { p: [0, -0.2, 0], sides: 4 }); b.cyl(0.1, 0.1, 0.02, 'wood', { p: [0, -0.22, 0], tint: OAK, sides: 20 }); for (let i = 0; i < 6; i++) b.cyl(0.011, 0.011, 0.26 + i * 0.03, 'metal', { p: [Math.cos(i * 1.047) * 0.075, -0.52 - i * 0.03, Math.sin(i * 1.047) * 0.075], sides: 8 }); });
    });
    // gong
    b.at(b.g(-4.1, 8.1), 0.5, () => { for (const s of [-1, 1]) { b.box([0.13, 2.1, 0.13], 'satin', { p: [s * 0.85, -0.1, 0], tint: 0xb5402c, solid: true }); b.box([0.2, 0.1, 0.7], 'wood', { p: [s * 0.85, 0, 0], tint: DARKWOOD }); } b.box([2.3, 0.14, 0.18], 'satin', { p: [0, 1.95, 0], tint: 0xb5402c, round: 0.03 }); b.act('gong', 'Gong', [0, 1.95, 0], { type: 'swing', axis: [1, 0, 0], angle: 0.16 }, { sound: 'gong' }, () => { b.add(new LatheGeometry([[0, 0.045], [0.12, 0.04], [0.14, 0.012], [0.5, 0], [0.56, -0.03], [0.55, -0.09]].map((q) => new Vector2(q[0], q[1])), 48).rotateX(Math.PI / 2), 'gold', { p: [0, -0.85, 0] }); b.add(new CircleGeometry(0.55, 48).rotateY(Math.PI), 'gold', { p: [0, -0.85, -0.02] }); for (const s of [-1, 1]) b.cyl(0.008, 0.008, 0.42, 'satin', { p: [s * 0.32, -0.42, 0], sides: 5, tint: DARKWOOD }); }); });
    // stepping stones along the path
    for (let i = 0; i < 9; i++) { const z = 8.4 - i * 0.62, x = 0.4 + Math.sin(z * 0.5) * 0.4 + (i % 2 ? 0.16 : -0.16); b.rock([x, height(x, z) - 0.03, z], [0.36, 0.09, 0.3], { seed: i + 90, detail: 3, solid: false, tint: [0.8, 0.8, 0.78] }); } for (const s of [-1, 1]) for (let i = 0; i < 8; i++) { const x = 0.4 + s * (1 + i * 0.68), z = 5.4 + Math.sin(x * 0.4) * 0.5 + (i % 2 ? 0.12 : -0.12); b.rock([x, height(x, z) - 0.03, z], [0.33, 0.09, 0.28], { seed: i + 120 + s, detail: 3, solid: false, tint: [0.8, 0.8, 0.78] }); }
    // planting
    const free = (x: number, z: number) => pond(x, z) > 0.5 && garden(x, z) > 0.5 && house(x, z) > 0.7 && path(x, z) > 0.9 && Math.abs(x - 0.5) + (z < 4 && z > -8 ? 0 : 9) > 1.6;
    for (const [x, z, l, l2, h] of [[-5.9, -4.6, 0xc8371f, 0xe8742a, 4.8], [6.9, -3.6, 0xd9502a, 0xf0a040, 4.2], [4.6, 7.9, 0xf2b5c1, 0xfbe1e2, 4.6], [-12.4, -2.6, 0xc22f22, 0xe05a2a, 5], [-1.9, -8.6, 0xf2b5c1, 0xfbe1e2, 5.2], [12.7, -4, 0xb02a20, 0xd9502a, 5]]) tree(b, b.g(x, z), { h, leaf: l, leaf2: l2, density: 3, spread: 1.25, card: h * 0.19 });
    for (const [x, z] of [[-13, 9.6], [9, -8.6], [-9.6, -9]]) pine(b, b.g(x, z), { h: 7 }); for (let i = 0; i < 70; i++) { const a = r() * 6.28, d = 17 + r() * 17, x = Math.cos(a) * d * 1.15, z = Math.sin(a) * d; if (i % 3) pine(b, b.g(x, z), { solid: false, cheap: true, seed: i }); else tree(b, b.g(x, z), { h: 5 + r() * 2, leaf: [0x7c9a45, 0xc8552a, 0xe0a83c][i % 9 / 3 | 0], seed: i, solid: false, density: 1, card: 1.7 }); }
    for (let i = 0; i < 48; i++) bamboo(b, b.g(-14 + r() * 7.5, -5.6 - r() * 5.6), 5.5 + r() * 3, i + 7); for (let i = 0; i < 34; i++) bamboo(b, b.g(11.6 + r() * 3.4, -1 - r() * 9), 5.5 + r() * 3, i + 97);
    for (let i = 0; i < 90; i++) { const x = -13.5 + r() * 27, z = -10.5 + r() * 21; if (!free(x, z)) continue; if (r() > 0.35) bush(b, b.g(x, z, -0.12), 0.4 + r() * 0.5, 0x5f8238, { seed: i, leaf2: r() > 0.8 ? 0xd06a8a : 0x426a2c, squash: 0.8 }); else leafy(b, b.g(x, z, -0.04), 0.55 + r() * 0.35, 16, 0x5a8f3c, i, 0.06); }
    grass(b, [-14, -11, 14, 11], 1500, { size: 0.28, tint: 0xd8e8b0, ok: free, clump: 0.5 }); grass(b, [-7, -7, 8, 4], 900, { size: 0.55, tint: 0xd8e8b0, clump: 0.5, seed: 8, ok: (x, z) => { const d = pond(x, z); return d > -0.1 && d < 0.55 && Math.abs(x - 0.5) > 1.5; } });
    ridge(b, 'forest', 38, 150, (x, z, t) => 2 + smooth(0, 0.9, t) * (14 + fbm(x * 0.02 + 5, z * 0.02 + 5, 5) * 60), { w: () => 1, n: 130, rings: 16, tint: [0.72, 0.82, 0.78] });
    gateway(b, 'hub', b.g(1.4, 10.3, -0.02), Math.PI, { mat: 'stonewall', tint: 0xd8d2c8 });
    b.effect({ type: 'petals', id: 'petals', p: [0, 0, 1], size: [22, 5, 18], count: 130, on: true }); b.sound('stream', 0.4, [-5.4, 0.2, -3.4], 3.5); b.sound('birds', 0.3, [-6, 5, -8], 12); b.sound('wind', 0.12); b.sound('music', 0.12);
    for (let i = 0; i < 6; i++) b.rock([-6 - (i % 2) * 0.5, 0.25 + i * 0.16, -3.2 - i * 0.12], [0.6 - i * 0.05, 0.3, 0.5], { seed: i + 70, detail: 3 });
  },
};
export default world;
