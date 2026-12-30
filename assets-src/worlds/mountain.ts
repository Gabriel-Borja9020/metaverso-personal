import { ExtrudeGeometry, Shape, SphereGeometry } from 'three';
import type { WorldSource } from '../lib/builder.ts';
import { bed, bounds, DARKWOOD, gateway, models, ridge, shelf, table, TEAK, wall, WARM, windowFrame } from '../lib/kit.ts';
import { fbm, rng, smooth } from '../lib/noise.ts';
import { bush, grass, pine } from '../lib/plants.ts';

/** Lake to the north (-z); cabin on a level clearing to the east. */
const lake = (x: number, z: number) => Math.hypot((x + 3) * 0.62, z + 25) - 18 + (fbm(x * 0.12 + 3, z * 0.12 + 3, 3) - 0.5) * 5;
function height(x: number, z: number) {
  const d = lake(x, z), n = (fbm(x * 0.08 + 7, z * 0.08 + 7, 5) - 0.42) * 3.4, flat = Math.max(smooth(8.6, 5.4, Math.hypot(x - 8.4, (z - 3.4) * 1.05)), smooth(5.4, 3.4, Math.hypot(x + 4, z - 4)));
  const land = 0.35 + smooth(0, 9, d) * 0.75, y = land + n * smooth(1, 9, d) * (1 - flat) + smooth(20, 46, Math.hypot(x, z)) * smooth(2, 14, d) * 7;
  const base = flat ? y + (1.1 - y) * flat : y; return d < 1.5 ? base + (-3 - base) * smooth(1.5, -9, d) : base;
}
const world: WorldSource = {
  id: 'mountain',
  sky: { top: [0.16, 0.24, 0.5], horizon: [1.15, 0.6, 0.36], ground: [0.12, 0.11, 0.12], sunDir: [-0.66, 0.24, -0.62], sunColor: [1, 0.58, 0.3], sunIntensity: 4.2, clouds: 0.6, stars: 0.25, fog: 0.0042, fogColor: [0.62, 0.42, 0.38] },
  exposure: 1.12, envIntensity: 1,
  spawn: { p: [0.6, 0, 9], yaw: 0.12 }, shadow: { center: [2, 1, 1], radius: 21 },
  probes: { min: [-14, 0.5, -9], max: [15, 3.7, 12], step: 2 },
  build(b) {
    models(b); const r = rng(11);
    const path = (x: number, z: number) => Math.min(Math.abs(x - Math.sin(z * 0.3) * 1.2) + (z < -8 ? 9 : 0), Math.abs(z - 4 - Math.sin(x * 0.5) * 0.4) + (x < -4 || x > 5 ? 9 : 0));
    b.terrain('forest', height, { size: 130, n: 124, focus: 1.6, w: (x, z) => smooth(0.4, 1.7, path(x, z)) * smooth(0.6, 2.6, lake(x, z)) * (0.35 + 0.65 * smooth(0.35, 0.6, fbm(x * 0.2 + 4, z * 0.2 + 4, 4))), tint: (x, z) => { const k = 1 - smooth(1.2, 0.2, lake(x, z)) * 0.4; return [k, k, k]; } });
    bounds(b, -15, -11, 15, 13);
    b.water({ id: 'lake', y: 0, shallow: [0.12, 0.18, 0.17], deep: [0.014, 0.045, 0.075], waves: 0.02, ripple: 0.5, foam: 0.35 }, 90, 60, [-3, -32], (x, z) => -height(x, z), 1.1);
    ridge(b, 'snowrock', 52, 260, (x, z, t) => { const n = 1 - Math.abs(2 * fbm(x * 0.011 + 20, z * 0.011 + 20, 6) - 1), k = smooth(0.02, 0.6, t); return 5 + k * (n * n * 105 + 8) * (0.75 + 0.35 * fbm(x * 0.05 + 2, z * 0.05 + 2, 4)); }, { n: 210, rings: 38, w: (y, s) => smooth(30, 52, y) * smooth(0.62, 0.3, s) + smooth(60, 80, y) * 0.5, tint: [0.82, 0.78, 0.78] });

    // log cabin
    b.at([8.4, 1.08, 3.4], -Math.PI / 2, () => {
      const W = 6.4, D = 5, H = 2.5, F = 0.36, L = 0.24;
      b.box([W + 0.3, 0.12, D + 2.4], 'planks', { p: [0, F - 0.12, 1], seg: 0.35, tint: 0xe9c9a2, solid: true }); b.box([W + 0.2, F - 0.1, D + 2.3], 'stonewall', { p: [0, -0.1, 1], seg: 0.6 }); b.box([1.8, 0.18, 0.4], 'planks', { p: [0, 0, D / 2 + 2.38], solid: true });
      b.at([0, F, 0], 0, () => {
        const log = (x: number, y: number, z: number, len: number, along: boolean) => b.cyl(L / 2 + 0.01, L / 2 + 0.01, len, 'wood', { turn: true, p: along ? [x + len / 2, y, z] : [x, y, z - len / 2], r: along ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0], sides: 9, tint: 0xa87850, seg: 0.7 });
        const n = Math.round(H / 0.225);
        for (let i = 0; i < n; i++) { const y = 0.12 + i * 0.225, win = y > 0.85 && y < 2, door = y < 2.15; log(-W / 2 - 0.2, y, -D / 2, W + 0.4, true);
          if (door) { log(-W / 2 - 0.2, y, D / 2, win ? 0.75 : 2.7, true); if (win) log(-W / 2 + 1.95, y, D / 2, 0.75, true); log(0.5, y, D / 2, win ? 0.7 : W / 2 - 0.3, true); if (win) log(2.5, y, D / 2, 0.9, true); } else log(-W / 2 - 0.2, y, D / 2, W + 0.4, true);
          for (const s of [-1, 1]) if (win) { log(s * W / 2, y, -D / 2 - 0.2, 1.7, false); log(s * W / 2, y, 1, D / 2 - 1 + 0.2, false); } else log(s * W / 2, y, -D / 2 - 0.2, D + 0.4, false); }
        // smooth inner lining carries the interior light
        wall(b, W - 0.2, H + 0.02, 0.04, 'planks', [0, 0, -D / 2 + 0.13], 0, [], { seg: 0.28, tint: 0xf4d2a6 }); wall(b, W - 0.2, H + 0.02, 0.04, 'planks', [0, 0, D / 2 - 0.13], 0, [[0.45, 0.85, 1.2, 1.2], [2.5, 0, 1.1, 2.2], [4.25, 0.85, 1.35, 1.2]], { seg: 0.28, tint: 0xf4d2a6 }); for (const s of [-1, 1]) wall(b, D - 0.2, H + 0.02, 0.04, 'planks', [s * (W / 2 - 0.13), 0, 0], Math.PI / 2, [[1.45, 0.85, 2.45, 1.2]], { seg: 0.28, tint: 0xf4d2a6 });
        windowFrame(b, 1.2, 1.2, [-W / 2 + 1.15, 0.85, D / 2], 0, { mat: 'wood', tint: TEAK, bars: 1 }); windowFrame(b, 1.3, 1.2, [1.85, 0.85, D / 2], 0, { mat: 'wood', tint: TEAK, bars: 1 }); for (const s of [-1, 1]) windowFrame(b, 2.45, 1.2, [s * W / 2, 0.85, -0.2], Math.PI / 2, { mat: 'wood', tint: TEAK, bars: 2 });
        b.act('cabindoor', 'Cabin door', [-0.62, 0, D / 2], { type: 'hinge', axis: [0, 1, 0], angle: 1.7 }, { sound: 'door', on: true }, () => { b.box([1.06, 2.14, 0.06], 'planks', { p: [0.54, 0.01, 0], tint: 0xc78f5c, turn: true }); for (const y of [0.4, 1.7]) b.box([0.95, 0.09, 0.075], 'wood', { p: [0.54, y, 0], tint: DARKWOOD }); b.sphere(0.035, 'gold', { p: [0.97, 1, 0.06], sides: 14 }); b.sphere(0.035, 'gold', { p: [0.97, 1, -0.06], sides: 14 }); b.solidBox([1.06, 2.14, 0.07], { p: [0.54, 0, 0] }); });
        for (const s of [-1, 1]) { b.box([W / 2 + 1.35, 0.1, D + 3], 'shingle', { p: [s * (W / 4 + 0.32), H + 0.62, 0.55], r: [0, 0, -s * 0.52], tint: 0x9a8a7c, seg: 0.7 }); b.box([W / 2 + 1.25, 0.03, D + 2.9], 'planks', { p: [s * (W / 4 + 0.32), H + 0.57, 0.55], r: [0, 0, -s * 0.52], tint: 0xe9c9a2, seg: 0.5 }); }
        for (const z of [-D / 2, D / 2]) { const g = new Shape(); g.moveTo(-W / 2, 0); g.lineTo(W / 2, 0); g.lineTo(0, W * 0.285); b.add(new ExtrudeGeometry(g, { depth: 0.12, bevelEnabled: false }), 'planks', { p: [0, H - 0.02, z - 0.06], uv: 'box', tint: 0xd8a877 }); }
        for (const x of [-W / 2, -1.2, 1.2, W / 2]) b.cyl(0.08, 0.09, H + 0.2 + (Math.abs(x) < 2 ? 1 : 0), 'wood', { p: [x, 0, D / 2 + 1.75], sides: 9, solid: true, turn: true, tint: 0xa87850 }); for (const s of [-1, 1]) { b.cyl(0.045, 0.045, 2, 'bark', { p: [s * 1.2 + (s > 0 ? 2 : 0), 0.85, D / 2 + 1.75], r: [0, 0, Math.PI / 2], sides: 7, tint: [1, 0.9, 0.8] }); b.solidBox([2, 0.9, 0.1], { p: [s * 2.2, 0, D / 2 + 1.75] }); }
        // porch lamp
        b.box([0.1, 0.05, 0.12], 'darkmetal', { p: [-1.3, 2.1, D / 2 + 0.18] }); b.cyl(0.055, 0.055, 0.17, 'glowsoft', { p: [-1.3, 1.92, D / 2 + 0.2], sides: 16 }); b.light([-1.2, 2, D / 2 + 0.6], WARM, 4.5, 0.15, 7);
        // hearth
        b.at([1.9, 0, -D / 2 + 0.5], 0, () => { for (const s of [-1, 1]) b.box([0.42, 1.15, 0.7], 'stonewall', { p: [s * 0.62, 0, 0], seg: 0.25, solid: true }); b.box([1.66, 0.4, 0.7], 'stonewall', { p: [0, 1.15, 0], seg: 0.25, solid: true }); b.box([1.9, 0.1, 0.84], 'wood', { p: [0, 1.5, 0.03], tint: DARKWOOD, round: 0.02 }); b.box([1.1, 2.9, 0.6], 'stonewall', { p: [0, 1.6, -0.02], seg: 0.4 }); b.box([0.84, 1.15, 0.06], 'stonewall', { p: [0, 0, -0.32], tint: [0.25, 0.22, 0.2] }); b.box([1.8, 0.08, 0.5], 'slate', { p: [0, 0, 0.6] });
          b.act('hearth', 'Fireplace', [0, 0.05, 0], { type: 'none' }, { on: true, links: ['hearthfire', 'hearthlight'], sound: 'click' }, () => { for (let i = 0; i < 4; i++) b.cyl(0.05, 0.055, 0.6, 'bark', { p: [0.3 - (i % 2) * 0.03, 0.06 + (i > 1 ? 0.1 : 0), -0.1 + (i % 2) * 0.16], r: [0, i > 1 ? 0.3 : 0, Math.PI / 2], sides: 9 }); }); b.effect({ type: 'fire', id: 'hearthfire', p: [0, 0.2, 0], size: 0.6, on: true }); b.lamp('hearthlight', [0, 0.65, 0.75], [1, 0.5, 0.2], 8, 8, true, true); b.sound('crackle', 0.6, [0, 0.4, 0], 2, 'hearthfire'); b.prop('candle', [-0.6, 1.61, 0.1]); b.prop('vase', [0.6, 1.61, 0.1]); });
        for (const [x, z] of [[0.55, -1.7], [0.7, -1.6], [0.6, -1.85]]) b.prop('log', [x, 0.02, z], x * 4);
        bed(b, [-2.2, 0, -1.2], 0, 1.4, { frame: DARKWOOD, sheet: 0x9c3f30, throw: 0xd9cbb2, head: false }); b.box([2.3, 0.02, 1.7], 'rug', { p: [1.4, 0, -0.5], tint: 0x9c4a38, round: 0.009 }); shelf(b, [-0.7, 0, -D / 2 + 0.33], 0, 1, 1.9, 4, { tint: TEAK, seed: 15 });
        table(b, [1.9, 0, 1.45], 0, [1.3, 0.74, 0.8], { tint: TEAK }); b.prop('chair', [1.55, 0.02, 0.7], 0); b.prop('mug', [1.6, 0.76, 1.5]); b.prop('bowl', [2, 0.76, 1.4]); b.prop('apple', [2, 0.82, 1.4]); b.prop('book', [2.3, 0.76, 1.55], 0.5);
        b.act('ceilinglamp', 'Lantern', [0, 2.55, 0.3], { type: 'swing', axis: [0, 0, 1], angle: 0.15 }, { on: true, links: ['cabinlight'], sound: 'click', glow: true }, () => { b.cyl(0.006, 0.006, 0.5, 'darkmetal', { p: [0, -0.5, 0], sides: 5 }); b.cyl(0.02, 0.12, 0.08, 'darkmetal', { p: [0, -0.57, 0], sides: 14 }); b.cyl(0.07, 0.07, 0.16, 'glowsoft', { p: [0, -0.73, 0], sides: 18 }); b.cyl(0.1, 0.1, 0.02, 'darkmetal', { p: [0, -0.75, 0], sides: 14 }); }); b.lamp('cabinlight', [0, 1.7, 0.3], WARM, 4.5, 7); b.light([0, 2, 0], WARM, 3.4, 0.4, 7); b.light([1.9, 0.6, -1.2], [1, 0.5, 0.22], 3.6, 0.3, 6);
      });
      b.prop('chair', [-2.1, F + 0.01, 3.4], 0.3); b.prop('chair', [2.2, F + 0.01, 3.4], -0.2);
    });
    // campfire
    b.at(b.g(-4, 4), 0, () => {
      for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283; b.rock([Math.cos(a) * 0.62, 0.05, Math.sin(a) * 0.62], [0.19, 0.15, 0.17], { seed: i, detail: 2, solid: false, tint: [0.7, 0.68, 0.66] }); } b.solidCyl(0.75, 0.22);
      b.act('campfire', 'Campfire', [0, 0, 0], { type: 'none' }, { on: true, links: ['fire', 'firelight'], sound: 'click' }, () => { for (let i = 0; i < 6; i++) { const a = i * 1.047; b.cyl(0.035, 0.05, 0.62, 'bark', { p: [Math.cos(a) * 0.32, 0, Math.sin(a) * 0.32], r: [Math.sin(a) * -0.75, 0, Math.cos(a) * 0.75], sides: 7, tint: [0.6, 0.55, 0.5] }); } });
      b.effect({ type: 'fire', id: 'fire', p: [0, 0.12, 0], size: 0.85, on: true }); b.effect({ type: 'motes', id: 'embers', p: [0, 0.6, 0], size: [1.2, 2.2, 1.2], count: 22, on: true, color: [1, 0.45, 0.12] }); b.lamp('firelight', [0, 0.95, 0], [1, 0.5, 0.2], 11, 11, true, true); b.sound('crackle', 0.7, [0, 0.4, 0], 2.6, 'fire');
      for (const a of [0.3, 2.3, 4.2]) b.at([Math.cos(a) * 1.9, 0, Math.sin(a) * 1.9], -a + Math.PI / 2, () => { b.cyl(0.21, 0.22, 1.7, 'bark', { p: [0.85, 0.19, 0], r: [0, 0, Math.PI / 2], sides: 12 }); b.solidBox([1.7, 0.4, 0.4]); });
      for (const [x, z] of [[2.6, 0.9], [2.75, 0.6], [2.5, 1.2]]) b.prop('log', [x, 0.03, z], z * 5); b.prop('mug', [Math.cos(0.3) * 1.9, 0.42, Math.sin(0.3) * 1.9]);
    });
    // jetty and canoe
    b.at([-1.2, 0.32, -9.6], 0, () => { b.box([1.7, 0.08, 9.4], 'planks', { p: [0, 0, 0.2], turn: true, seg: 0.5, tint: 0xd5bfa4, solid: true }); for (let z = -4.2; z < 4; z += 2) for (const s of [-1, 1]) b.cyl(0.075, 0.085, 2.4, 'bark', { p: [s * 0.86, -1.9, z], sides: 9, solid: true }); });
    const hull = new SphereGeometry(1, 36, 18, 0, 6.283, Math.PI / 2, Math.PI / 2).scale(0.42, 0.42, 2.3); { const P = hull.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) + Math.pow(Math.abs(P.getZ(i)) / 2.3, 3) * 0.3); hull.computeVertexNormals(); const inn = hull.clone().scale(-0.93, 0.92, 0.98); b.at([1, 0.28, -9.4], 0.12, () => { b.add(hull, 'wood', { uv: 'box', tint: 0xb5402c }); b.add(inn, 'wood', { uv: 'box', tint: 0xd8a877 }); for (const z of [-1, 0.9]) b.box([0.72, 0.03, 0.2], 'wood', { p: [0, -0.07, z], tint: TEAK }); }); }
    // forest and undergrowth
    const free = (x: number, z: number) => lake(x, z) > 1.6 && Math.hypot(x - 8.4, z - 3.4) > 6.6 && Math.hypot(x + 4, z - 4) > 3.8 && path(x, z) > 1.7;
    let k = 0; for (let i = 0; i < 400 && k < 44; i++) { const x = -19 + r() * 38, z = -11 + r() * 30; if (!free(x, z) || Math.hypot(x - 0.6, z - 9) < 3) continue; pine(b, b.g(x, z), { h: 7 + r() * 7, seed: i, cheap: Math.hypot(x, z) > 14 }); k++; }
    k = 0; for (let i = 0; i < 1200 && k < 330; i++) { const a = r() * 6.283, d = 22 + r() * 40, x = Math.cos(a) * d, z = Math.sin(a) * d; if (lake(x, z) < 2) continue; pine(b, b.g(x, z), { h: 8 + r() * 8, seed: i, cheap: true, solid: false }); k++; }
    for (let i = 0; i < 44; i++) { const x = -15 + r() * 30, z = -7 + r() * 20; if (!free(x, z)) continue; if (r() > 0.45) bush(b, b.g(x, z, -0.1), 0.4 + r() * 0.5, 0x6d7f3a, { leaf2: 0x9a5a2c, seed: i }); else b.rock(b.g(x, z, 0.05), [0.4 + r() * 0.8, 0.3 + r() * 0.6, 0.4 + r() * 0.7], { seed: i, detail: 3, tint: [0.85, 0.83, 0.82] }); }
    for (let i = 0; i < 22; i++) { const x = -19 + i * 1.8; for (let z = 2; z > -16; z -= 0.2) if (lake(x, z) < 0.4) { if (Math.abs(x + 1.2) > 1.6 && r() > 0.25) b.rock([x, 0.02, z], [0.35 + r() * 0.7, 0.25 + r() * 0.4, 0.35 + r() * 0.6], { seed: i + 50, detail: 3, tint: [0.75, 0.74, 0.74] }); break; } }
    grass(b, [-16, -9, 16, 14], 2100, { size: 0.42, tint: 0xf0e2ac, clump: 0.47, ok: (x, z) => free(x, z) || (path(x, z) > 1.1 && lake(x, z) > 0.8 && Math.hypot(x - 8.4, z - 3.4) > 6 && Math.hypot(x + 4, z - 4) > 3) });
    gateway(b, 'hub', b.g(2.2, 11.6, -0.06), Math.PI, { mat: 'stonewall', tint: 0xd8cfc4 });
    b.sound('wind', 0.3); b.sound('ocean', 0.14, [-2, 0, -12], 7); b.sound('birds', 0.14, [-8, 5, 10], 12); b.sound('crickets', 0.07);
  },
};
export default world;
