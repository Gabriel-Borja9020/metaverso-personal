import type { WorldSource } from '../lib/builder.ts';
import { bounds, floorWithHole, gateway, lounger, models, planter, ridge, table, TEAK, wall, WARM, windowFrame } from '../lib/kit.ts';
import { fbm, rng, smooth } from '../lib/noise.ts';
import { bamboo, bush, pine } from '../lib/plants.ts';

/** Room spans x -8..8, z -6..6; the long side towards -z is glass. */
const world: WorldSource = {
  id: 'spa',
  sky: { top: [0.05, 0.09, 0.24], horizon: [0.62, 0.36, 0.34], ground: [0.05, 0.06, 0.07], sunDir: [-0.4, 0.1, -0.9], sunColor: [1, 0.55, 0.35], sunIntensity: 0, clouds: 0.55, stars: 0.35, fog: 0.012, fogColor: [0.3, 0.22, 0.27] },
  exposure: 1.15, envIntensity: 1,
  spawn: { p: [0.6, 0, 4.4], yaw: 0.28 }, shadow: { center: [0, 0, 0], radius: 12 },
  probes: { min: [-7.4, 0.4, -5.6], max: [7.4, 2.9, 5.6], step: 1.5 },
  build(b) {
    models(b); b.ground = false; const H = 3.3, r = rng(4);
    const pool: [number, number, number, number] = [-7, -4.6, -0.6, 0.4];
    floorWithHole(b, -8, -6, 8, 6, pool, 'slate', { tint: 0xd9cfc4, seg: 0.35 });
    // pool basin with walk-in steps
    const pw = pool[2] - pool[0], pd = pool[3] - pool[1], cx = (pool[0] + pool[2]) / 2, cz = (pool[1] + pool[3]) / 2, D = 1.25;
    b.floor(pw, pd, 'mosaic', { p: [cx, -D, cz], seg: 0.35 }); b.solidBox([pw, 0.5, pd], { p: [cx, -D - 0.5, cz] });
    for (const [w, x, z, ry] of [[pw, cx, pool[1], 0], [pw, cx, pool[3], Math.PI], [pd, pool[0], cz, Math.PI / 2], [pd, pool[2], cz, -Math.PI / 2]] as const) b.quad(w, D, 'mosaic', { p: [x, -D, z], r: ry, seg: 0.35 });
    for (let i = 0; i < 4; i++) b.box([0.42, D - 0.27 * (i + 1) + 0.0, 1.8], 'mosaic', { p: [pool[2] - 0.21 - i * 0.42, -D, cz], seg: 0.4, solid: true });
    for (const [w, d, x, z] of [[pw + 0.5, 0.25, cx, pool[1] - 0.12], [pw + 0.5, 0.25, cx, pool[3] + 0.12], [0.25, pd, pool[0] - 0.12, cz], [0.25, pd, pool[2] + 0.12, cz]]) b.box([w, 0.035, d], 'marble', { p: [x, 0, z], tint: 0xefe5d8, seg: 0.4 });
    for (const x of [-6, -4.4, -2.8]) { b.sphere(0.07, 'glowcool', { p: [x, -0.75, pool[1] + 0.01], sides: 12 }); b.light([x, -0.6, pool[1] + 0.25], [0.35, 0.85, 1], 3.2, 0.1, 5); }
    b.water({ id: 'pool', y: -0.14, shallow: [0.12, 0.5, 0.56], deep: [0.04, 0.3, 0.38], waves: 0, ripple: 0.55, foam: 0 }, pw, pd, [cx, cz], (x) => (x > pool[2] - 1.7 ? 0.5 : 1.1), 0.4);
    // jacuzzi
    b.at([4.9, 0, -3.4], 0, () => {
      b.lathe([[1.25, 0], [1.62, 0], [1.62, 0.7], [1.56, 0.76], [1.3, 0.76], [1.24, 0.7], [1.2, 0.36], [0.9, 0.34], [0.86, 0.06], [0, 0.06]], 'mosaic', { sides: 56, uv: 'keep', tint: [1, 1, 1] });
      b.cyl(1.66, 1.66, 0.66, 'wood', { sides: 56, open: true, tint: TEAK, turn: true, seg: 0.3 }); b.torus(1.45, 0.17, 'marble', { p: [0, 0.74, 0], r: [Math.PI / 2, 0, 0], sides: 56, tint: 0xefe5d8 });
      for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283; b.solidBox([0.74, 0.8, 0.36], { p: [Math.sin(a) * 1.46, 0, Math.cos(a) * 1.46], r: a }); }
      b.solidCyl(1.3, 0.1); b.light([0, 0.5, 0], [0.4, 0.88, 1], 2.4, 0.2, 5);
      b.box([1.1, 0.24, 0.45], 'planks', { p: [0, 0, 1.92], solid: true, round: 0.02 }); b.box([1.1, 0.48, 0.35], 'planks', { p: [0, 0, 1.6], round: 0.02, solid: true });
      b.act('jets', 'Jets', [-1.5, 0.92, 0.55], { type: 'none' }, { on: false, links: ['jetwater'], sound: 'click', glow: true }, () => { b.cyl(0.07, 0.08, 0.035, 'metal', { sides: 24 }); b.cyl(0.045, 0.045, 0.045, 'glowcool', { sides: 20 }); });
      b.effect({ type: 'steam', id: 'tubsteam', p: [0, 0.65, 0], size: [2, 1.4, 2], count: 26, on: true }); b.sound('bubbles', 0.6, [0, 0.7, 0], 2.2, 'jetwater');
      b.prop('towel', [0.35, 0.92, 1.42], 0.3);
    });
    b.water({ id: 'tub', y: 0.62, shallow: [0.14, 0.52, 0.58], deep: [0.07, 0.38, 0.46], waves: 0, ripple: 0.5, foam: 0, jets: 'jetwater' }, 2.6, 2.6, [4.9, -3.4], () => 0.5, 0.2, (x, z) => Math.hypot(x - 4.9, z + 3.4) < 1.28);
    // shell: stone back wall, plaster sides, timber ceiling, glass front
    wall(b, 16, H, 0.3, 'stonewall', [0, 0, 6.15], 0, [], { seg: 0.35, tint: 0xf0e4d6 });
    wall(b, 12, H, 0.3, 'plaster', [-8.15, 0, 0], Math.PI / 2, [], { tint: 0xe9dccb, seg: 0.35 }); wall(b, 12, H, 0.3, 'plaster', [8.15, 0, 0], Math.PI / 2, [], { tint: 0xe9dccb, seg: 0.35 });
    b.box([16.6, 0.12, 12.6], 'planks', { p: [0, H, 0], seg: 0.4, tint: 0xe8c9a4 }); for (let x = -7.2; x < 8; x += 1.44) b.box([0.14, 0.2, 12.2], 'wood', { p: [x, H - 0.2, 0], tint: TEAK, turn: true, seg: 0.8 });
    for (let i = 0; i < 5; i++) windowFrame(b, 3.2, H - 0.05, [-6.4 + i * 3.2, 0, -6.05], 0, { bars: 0 });
    // light cove along the stone wall and pendants
    b.box([15.6, 0.05, 0.08], 'glow', { p: [0, H - 0.28, 5.86] }); for (let x = -7; x <= 7; x += 2) b.light([x, H - 0.35, 5.6], WARM, 4.4, 0.5, 9);
    [[-3.8, -2], [1.7, -1.4], [4.9, -3.4]].forEach(([x, z], i) => { b.cyl(0.005, 0.005, 0.9, 'darkmetal', { p: [x, H - 1, z], sides: 5 }); b.sphere(0.17, 'glowsoft', { p: [x, H - 1.3, z], sides: 24 }); b.light([x, H - 1.35, z], WARM, 7, 0.1, 9); void i; });
    // sauna in the corner
    b.at([5.9, 0, 3.85], 0, () => {
      const P = { seg: 0.3, tint: 0xffe3bd };
      b.box([4, 0.06, 4], 'planks', { p: [0.05, 0, 0.1], ...P, solid: true });
      wall(b, 4, 2.5, 0.1, 'planks', [0.05, 0.02, -1.85], 0, [[0.35, 0.02, 0.95, 2.12], [1.75, 0.7, 1.7, 1.25]], P); wall(b, 4, 2.5, 0.1, 'planks', [-1.9, 0.02, 0.1], Math.PI / 2, [], P);
      b.box([4, 2.5, 0.05], 'planks', { p: [0.05, 0.02, 2.06], ...P }); b.box([0.05, 2.5, 4], 'planks', { p: [2.05, 0.02, 0.1], ...P }); b.box([4.05, 0.1, 4.05], 'planks', { p: [0.05, 2.5, 0.1], ...P });
      windowFrame(b, 1.7, 1.25, [0.65, 0.72, -1.85], 0, { mat: 'wood', tint: TEAK, bars: 0 });
      b.act('saunadoor', 'Sauna door', [-1.57, 0.06, -1.85], { type: 'hinge', axis: [0, 1, 0], angle: 1.75 }, { sound: 'door' }, () => { b.quad(0.86, 2.02, 'glass', { p: [0.46, 0.03, 0] }); for (const x of [0.04, 0.89]) b.box([0.07, 2.08, 0.05], 'wood', { p: [x, 0, 0], tint: TEAK, turn: true }); for (const y of [0, 2.02]) b.box([0.86, 0.07, 0.05], 'wood', { p: [0.46, y, 0], tint: TEAK }); b.cyl(0.018, 0.018, 0.32, 'wood', { p: [0.82, 0.9, -0.06], tint: 0x4a3322, sides: 10 }); b.solidBox([0.9, 2.08, 0.06], { p: [0.46, 0, 0] }); });
      for (const [y, z, d] of [[0.42, 1, 0.6], [0.88, 1.65, 0.65]]) { for (let k = 0; k < 5; k++) b.box([3.7, 0.04, d / 5 - 0.012], 'wood', { p: [0.05, y, z - d / 2 + (d / 5) * (k + 0.5)], tint: 0xe6c08e, seg: 0.4 }); b.solidBox([3.7, y + 0.04, d], { p: [0.05, 0, z] }); for (const x of [-1.6, 0, 1.7]) b.box([0.07, y, d - 0.1], 'wood', { p: [x, 0, z], tint: 0xe6c08e }); }
      b.at([1.5, 0.06, -1.2], 0, () => { b.box([0.62, 0.55, 0.62], 'darkmetal', { round: 0.03, solid: true }); for (let i = 0; i < 22; i++) b.rock([(r() - 0.5) * 0.44, 0.58 + r() * 0.12, (r() - 0.5) * 0.44], [0.09, 0.075, 0.08], { seed: i, detail: 2, solid: false, tint: [0.62, 0.58, 0.56] }); b.box([0.4, 0.03, 0.01], 'glow', { p: [0, 0.2, -0.315] }); b.light([0, 0.9, 0], [1, 0.5, 0.25], 2.2, 0.2, 4); });
      b.act('ladle', 'Water for the stones', [0.55, 0.06, -1.2], { type: 'none' }, { links: ['steam'], sound: 'splash' }, () => { b.cyl(0.17, 0.14, 0.24, 'wood', { sides: 20, tint: TEAK, turn: true }); b.torus(0.162, 0.009, 'gold', { p: [0, 0.17, 0], r: [Math.PI / 2, 0, 0], sides: 24 }); b.cyl(0.012, 0.012, 0.5, 'wood', { p: [0.03, 0.1, 0], r: [0, 0, -0.42], sides: 8, tint: 0xe6c08e }); });
      b.effect({ type: 'steam', id: 'steam', p: [0.6, 0.5, 0], size: [3.2, 1.9, 3], count: 70, on: false }); b.sound('crackle', 0.35, [1.5, 0.5, -1.2], 1.4);
      b.box([3.4, 0.03, 0.03], 'glow', { p: [0.05, 0.84, 1.34] }); b.light([0.05, 2.1, 0.3], WARM, 4.2, 0.3, 5); b.light([0.05, 0.75, 1.1], WARM, 1.2, 0.4, 4); b.prop('towel', [-1.1, 0.93, 1.7]); b.prop('bucket', [0.05, 0.47, 1]);
    });
    lounger(b, [-5.6, 0, 2.5], Math.PI, 0xf0e8da); lounger(b, [-3.9, 0, 2.5], Math.PI, 0xf0e8da); table(b, [-4.75, 0, 2.7], 0, [0.46, 0.44, 0.46], { round: true, tint: TEAK }); b.prop('candle', [-4.75, 0.45, 2.7]); b.prop('mug', [-4.62, 0.45, 2.83]);
    b.at([-1, 0, 5.6], 0, () => { b.box([2.2, 0.06, 0.5], 'wood', { p: [0, 0.76, 0], tint: TEAK, round: 0.015 }); b.box([2.2, 0.06, 0.5], 'wood', { p: [0, 0.3, 0], tint: TEAK, round: 0.015 }); for (const x of [-1, 1]) b.box([0.07, 0.8, 0.46], 'wood', { p: [x, 0, 0], tint: TEAK }); b.solidBox([2.2, 0.82, 0.5]); for (const x of [-0.8, -0.42]) b.prop('towel', [x, 0.37, 0], 0); b.prop('towel', [-0.8, 0.47, 0]); b.prop('candle', [0.2, 0.83, 0.05]); b.prop('candle', [0.36, 0.83, -0.06]); b.prop('vase', [0.8, 0.83, 0]); b.prop('stone', [0.58, 0.83, 0.05]); b.light([0.3, 1.05, 0], WARM, 0.7, 0.1, 3); });
    for (const [x, z, s] of [[-7.4, 1.4, 3], [2, -5.3, 5], [7.3, -0.6, 7], [-7.4, 5.3, 9], [2.9, 5.3, 4]]) planter(b, [x, 0, z], { r: 0.27, h: 0.5, size: 1.15, seed: s, n: 20, tint: 0x6f6a63 });
    // garden beyond the glass
    b.floor(70, 40, 'moss', { p: [0, -0.12, -26.4], seg: 2 }); b.floor(70, 24, 'moss', { p: [0, -0.7, 18], seg: 6 });
    ridge(b, 'forest', 34, 110, (x, z, t) => -1 + smooth(0, 0.8, t) * (12 + fbm(x * 0.03 + 9, z * 0.03 + 9, 5) * 34), { w: () => 0.9, n: 120, rings: 14, tint: [0.7, 0.8, 0.75] });
    for (let i = 0; i < 34; i++) bamboo(b, [-9 + r() * 18, -0.1, -8.4 - r() * 5], 5 + r() * 2.5, i + 2); for (let i = 0; i < 12; i++) bush(b, [-8.5 + i * 1.55, -0.15, -7.2 - r() * 0.7], 0.55 + r() * 0.35, 0x6b8f42, { seed: i, leaf2: 0x41662f, n: 20 });
    for (let i = 0; i < 26; i++) { const x = -34 + r() * 68; pine(b, [x, -0.2, -19 - r() * 18], { cheap: true, solid: false, seed: i }); }
    for (const x of [-5, 0, 5]) { b.box([0.2, 0.55, 0.2], 'concrete', { p: [x, -0.12, -7.6] }); b.box([0.16, 0.14, 0.16], 'glow', { p: [x, 0.43, -7.6] }); b.light([x, 0.8, -7.9], WARM, 6, 0.2, 9); }
    bounds(b, -8, -6, 8, 6); gateway(b, 'hub', [2.45, 0, 5.6], Math.PI, { tint: 0xefe5d8, w: 1.4, h: 2.4 });
    b.sound('stream', 0.22, [-4, 0, -2], 3); b.sound('music', 0.34); b.sound('crickets', 0.12, [0, 1, -10], 6);
  },
};
export default world;
