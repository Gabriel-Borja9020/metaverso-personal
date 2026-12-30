import { RingGeometry } from 'three';
import type { WorldSource } from '../lib/builder.ts';
import { bounds, gateway, models, planter } from '../lib/kit.ts';
import { rng } from '../lib/noise.ts';
import { bush, tree } from '../lib/plants.ts';
import type { WorldId } from '../../shared/manifest.ts';

/** A round stone terrace on a still sea at sunrise, with six gates in a half circle. */
const world: WorldSource = {
  id: 'hub',
  sky: { top: [0.13, 0.25, 0.52], horizon: [0.98, 0.62, 0.48], ground: [0.3, 0.3, 0.36], sunDir: [0.62, 0.36, 0.5], sunColor: [1, 0.72, 0.48], sunIntensity: 3.6, clouds: 0.62, stars: 0, fog: 0.006, fogColor: [0.86, 0.6, 0.52] },
  exposure: 0.78, envIntensity: 1,
  spawn: { p: [0, 0, 5.4], yaw: 0 }, shadow: { center: [0, 0, 0], radius: 17 },
  probes: { min: [-11, 0.5, -11], max: [11, 3.7, 10], step: 2.6 },
  build(b) {
    models(b);
    const R = 11.4;
    b.cyl(R, R - 0.2, 0.5, 'slate', { p: [0, -0.5, 0], sides: 72 });
    // Finer floor rings so that baked shade has somewhere to live.
    for (let i = 0; i < 14; i++) b.add(new RingGeometry(1.9 + i * 0.68, 1.9 + (i + 1) * 0.68, 72, 1).rotateX(-Math.PI / 2), i % 5 === 4 ? 'marble' : 'slate', { p: [0, 0.004, 0], uv: 'box', tint: i % 5 === 4 ? 0xf3e8dc : 0xf6eee6 });
    b.cyl(R + 0.9, R + 0.7, 0.28, 'stonewall', { p: [0, -0.86, 0], sides: 72 });
    for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; b.solidBox([1.9, 2.4, 0.3], { p: [Math.sin(a) * R, 0, Math.cos(a) * R], r: a }); }
    bounds(b, -13, -13, 13, 13);
    const ids: WorldId[] = ['beach', 'spa', 'apartment', 'zen', 'observatory', 'mountain'];
    ids.forEach((id, i) => {
      const a = (-78 + i * 31.2) * (Math.PI / 180), x = Math.sin(a) * 8.6, z = -Math.cos(a) * 8.6 + 0.8;
      gateway(b, id, [x, 0.03, z], -a, { tint: 0xf4ebe0, w: 1.9, h: 2.95 });
      if (i < 5) { const c = a + 15.6 * (Math.PI / 180); planter(b, [Math.sin(c) * 9.3, 0, -Math.cos(c) * 9.3 + 0.8], { r: 0.34, h: 0.62, size: 0.95, seed: i + 2, plant: [0x5d8a42, 0x47733a, 0x6b9450][i % 3], n: 22 }); }
    });
    // still pool with a single tree-like flame at its heart
    b.lathe([[1.62, 0], [1.9, 0], [1.9, 0.34], [1.84, 0.4], [1.62, 0.4], [1.58, 0.36], [1.58, 0.06], [0, 0.06]], 'marble', { p: [0, 0.01, -0.6], sides: 60, uv: 'keep', tint: 0xf4ebe0 });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; b.solidBox([1.04, 0.42, 0.3], { p: [Math.sin(a) * 1.76, 0, Math.cos(a) * 1.76 - 0.6], r: a }); }
    b.water({ id: 'bowl', y: 0.32, shallow: [0.2, 0.42, 0.44], deep: [0.05, 0.18, 0.24], waves: 0, ripple: 0.45, foam: 0 }, 3.3, 3.3, [0, -0.6], () => 0.35, 0.3, (x, z) => Math.hypot(x, z + 0.6) < 1.6);
    b.solidCyl(1.6, 0.08, { p: [0, 0, -0.6] });
    b.act('flame', 'Flame', [0, 0.05, -0.6], { type: 'none' }, { on: true, links: ['fire', 'firelight'], sound: 'chime' }, () => { b.cyl(0.32, 0.4, 0.42, 'marble', { sides: 32, tint: 0xf4ebe0 }); b.lathe([[0.1, 0], [0.32, 0.05], [0.46, 0.2], [0.42, 0.2], [0.28, 0.09], [0, 0.07]], 'gold', { p: [0, 0.42, 0] }); });
    b.effect({ type: 'fire', id: 'fire', p: [0, 0.56, -0.6], size: 0.62, on: true }); b.lamp('firelight', [0, 1.15, -0.6], [1, 0.55, 0.25], 6, 9, true, true); b.sound('crackle', 0.25, [0, 0.8, -0.6], 2.5, 'fire');
    // seats, trees and things to practise grabbing with
    for (const s of [-1, 1]) { b.at([s * 4.6, 0, 6.2], s * -0.75, () => { b.box([2.1, 0.12, 0.6], 'marble', { p: [0, 0.38, 0], round: 0.03, tint: 0xf4ebe0 }); for (const k of [-0.75, 0.75]) b.box([0.22, 0.38, 0.5], 'stonewall', { p: [k, 0, 0] }); b.solidBox([2.1, 0.5, 0.6]); });
      b.lathe([[0, 0], [0.75, 0], [0.95, 0.5], [0.95, 0.56], [0.84, 0.56], [0.8, 0.48], [0, 0.48]], 'concrete', { p: [s * 7.4, 0, 5.4], sides: 40, uv: 'keep', tint: 0xe4dacd }); b.solidCyl(0.95, 0.56, { p: [s * 7.4, 0, 5.4] }); tree(b, [s * 7.4, 0.46, 5.4], { h: 3.6, leaf: 0xf0a9b4, leaf2: 0xf9dcdc, seed: 5 + s, density: 3, card: 0.8, solid: false }); }
    b.at([2.35, 0, 3.1], 0.2, () => { b.cyl(0.36, 0.3, 0.86, 'marble', { sides: 40, tint: 0xf4ebe0, solid: true }); b.prop('stone', [-0.16, 0.87, 0.08]); b.prop('orange', [0.12, 0.87, 0.12]); b.prop('vase', [0.05, 0.87, -0.14]); });
    b.at([-2.35, 0, 3.1], -0.2, () => { b.cyl(0.36, 0.3, 0.86, 'marble', { sides: 40, tint: 0xf4ebe0, solid: true }); b.prop('ball', [0, 0.87, 0]); });
    // the sea and far islands
    b.water({ id: 'sea', y: -0.55, shallow: [0.2, 0.26, 0.34], deep: [0.06, 0.12, 0.21], waves: 0.03, ripple: 0.5, foam: 0 }, 420, 420, [0, 0], () => 3, 14);
    const r = rng(3); for (let i = 0; i < 15; i++) { const a = r() * 6.28, d = 60 + r() * 100, h = 5 + r() * 18; b.rock([Math.cos(a) * d, -2, Math.sin(a) * d], [h * (0.6 + r() * 0.7), h, h * (0.6 + r() * 0.7)], { seed: i + 40, detail: 4, uvScale: 0.14, solid: false, tint: [0.78, 0.72, 0.74] }); }
    for (let i = 0; i < 16; i++) { const a = 0.75 + (i / 15) * 1.65 + Math.PI * 0; bush(b, [Math.sin(a - Math.PI / 2) * 10.7, -0.02, Math.cos(a - Math.PI / 2) * 10.7], 0.42, 0x6b9450, { leaf2: 0xd8a0a8, seed: i, n: 12 }); }
    b.effect({ type: 'petals', id: 'petals', p: [0, 0, 1], size: [18, 5, 15], count: 90, on: true, color: [1, 0.76, 0.78] });
    b.sound('ocean', 0.25); b.sound('wind', 0.12); b.sound('music', 0.3);
  },
};
export default world;
