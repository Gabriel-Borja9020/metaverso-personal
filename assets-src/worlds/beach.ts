import { ConeGeometry, CylinderGeometry, PlaneGeometry, SphereGeometry } from 'three';
import type { WorldSource } from '../lib/builder.ts';
import { bed, bounds, gateway, LINEN, lounger, models, planter, table, TEAK, WARM } from '../lib/kit.ts';
import { fbm, rng, smooth } from '../lib/noise.ts';
import { bush, grass, leafy, palm } from '../lib/plants.ts';

/** Shore runs along x; the sea is towards -z. */
const shore = (x: number) => -9 + Math.sin(x * 0.09) * 1.6 + Math.max(0, Math.abs(x) - 26) * 0.22;
function height(x: number, z: number) {
  const d = z - shore(x), beach = d < 0 ? d * 0.12 : 2.1 * (1 - Math.exp(-d * 0.075));
  const dune = smooth(8, 22, d) * (fbm(x * 0.09 + 9, z * 0.09 + 9, 4) - 0.35) * 2.6, hill = smooth(26, 62, d) * (8 + fbm(x * 0.05 + 30, z * 0.05 + 3, 4) * 16);
  const flat = smooth(9, 5.5, Math.hypot(x - 11, z - 7));
  const base = Math.max(-5, beach) + (dune + hill) * (1 - flat);
  return base * (1 - flat) + 1.45 * flat + (fbm(x * 0.8 + 40, z * 0.8 + 40, 3) - 0.5) * 0.12 * (1 - flat);
}

const world: WorldSource = {
  id: 'beach',
  sky: { top: [0.12, 0.33, 0.85], horizon: [0.72, 0.9, 1.08], ground: [0.45, 0.42, 0.34], sunDir: [-0.45, 0.72, -0.35], sunColor: [1, 0.92, 0.78], sunIntensity: 4.6, clouds: 0.5, stars: 0, fog: 0.004, fogColor: [0.62, 0.82, 1] },
  exposure: 0.62, envIntensity: 1,
  spawn: { p: [-1, 0, 7.5], yaw: 0.12 }, shadow: { center: [2, 1, 3], radius: 26 },
  probes: { min: [-22, 0.6, -14], max: [24, 3.6, 18], step: 3 },
  build(b) {
    models(b);
    b.terrain('sand', height, { size: 190, n: 130, focus: 1.7, w: (x, z) => smooth(15, 27, z - shore(x) + fbm(x * 0.3 + 5, z * 0.3 + 5, 3) * 12), tint: (x, z) => { const wet = smooth(1.6, 0.1, z - shore(x)); return [1 - wet * 0.42, 1 - wet * 0.42, 1 - wet * 0.38]; } });
    bounds(b, -24, -13, 25, 22);
    b.water({ id: 'sea', y: 0, shallow: [0.1, 0.52, 0.5], deep: [0.006, 0.1, 0.2], waves: 0.16, ripple: 1, foam: 1 }, 220, 130, [0, -62], (x, z) => -height(x, z), 1.7);
    b.sound('ocean', 0.9, [0, 0, -12], 26); b.sound('wind', 0.16); b.sound('birds', 0.22, [6, 6, 26], 30);

    // cabin on a raised deck
    b.at([11, 1.45, 7], -0.35, () => {
      const T = TEAK, top = 0.42;
      b.box([7.4, 0.1, 6.4], 'planks', { p: [0, top - 0.1, -0.6], seg: 0.45, solid: true, tint: 0xffffff });
      for (const x of [-3.4, 0, 3.4]) for (const z of [-3.5, -0.6, 2.3]) b.cyl(0.09, 0.1, 1, 'bark', { p: [x, -0.65, z], sides: 9 });
      b.box([2.2, 0.21, 0.4], 'planks', { p: [0, 0, -3.98], solid: true }); b.box([7.4, 0.36, 0.05], 'planks', { p: [0, -0.02, -3.78], solid: true });
      b.at([0, top, 0.6], 0, () => {
        const H = 2.45;
        for (const x of [-2.7, 2.7]) for (const z of [-2, 1.9]) b.cyl(0.085, 0.095, H + 0.1, 'wood', { p: [x, 0, z], tint: T, sides: 10, turn: true, solid: true });
        b.box([5.4, H, 0.09], 'planks', { p: [0, 0, 1.9], seg: 0.35, solid: true, tint: 0xfff4e4 });
        for (const x of [-2.7, 2.7]) { b.box([0.09, H, 1.7], 'planks', { p: [x, 0, 1.05], seg: 0.35, solid: true, tint: 0xfff4e4 }); b.box([0.09, 0.9, 2.2], 'planks', { p: [x, 0, -0.9], seg: 0.35, solid: true, tint: 0xfff4e4 }); b.box([0.14, 0.05, 2.25], 'wood', { p: [x, 0.9, -0.9], tint: T, turn: true }); }
        for (const z of [-2, 1.9]) b.cyl(0.08, 0.08, 6.2, 'wood', { p: [3.1, H, z], r: [0, 0, Math.PI / 2], tint: T, sides: 8, turn: true });
        // thatched hip roof
        const roof = new CylinderGeometry(0.5, 4.6, 2, 4, 5).rotateY(Math.PI / 4).scale(1.05, 1, 0.86).toNonIndexed(); roof.computeVertexNormals();
        b.add(roof, 'thatch', { p: [0, H + 1.05, 0], uv: 'box' });
        const under = roof.clone(); under.scale(-0.97, 0.94, 0.97); b.add(under, 'thatch', { p: [0, H + 1, 0], uv: 'box', tint: [0.8, 0.75, 0.68] });
        bed(b, [-1.45, 0, 0.72], Math.PI, 1.5, { frame: T, throw: 0x3f8f95, head: false });
        table(b, [1.75, 0, 1.35], 0, [1.2, 0.74, 0.55], { tint: T });
        b.prop('bowl', [1.6, 0.75, 1.35]); b.prop('orange', [1.58, 0.8, 1.33]); b.prop('orange', [1.66, 0.8, 1.38]); b.prop('bottle', [2.12, 0.75, 1.4]); b.prop('mug', [1.95, 0.75, 1.2], 2);
        b.box([1.7, 0.016, 1.1], 'rug', { p: [1, 0, -0.55], tint: 0xb8784f });
        b.prop('stool', [1.3, 0.02, 0.35]); b.prop('book', [-0.4, 0.6, 0.9], 0.4);
        // hanging lantern
        b.act('cabinlamp', 'Lantern', [0, 2.3, 0], { type: 'swing', axis: [0, 0, 1], angle: 0.14 }, { on: true, links: ['cabinlight'], sound: 'click', glow: true }, () => { b.cyl(0.006, 0.006, 0.45, 'darkmetal', { p: [0, -0.45, 0], sides: 5 }); b.lathe([[0.02, 0.24], [0.13, 0.18], [0.15, 0.08], [0.1, 0]], 'glowsoft', { p: [0, -0.68, 0] }); b.torus(0.105, 0.012, 'wood', { p: [0, -0.68, 0], r: [1.57, 0, 0], tint: T }); });
        b.lamp('cabinlight', [0, 1.75, 0], WARM, 5, 7);
      });
    });

    // hammocks slung between palms
    const hammock = (id: string, x: number, z: number, yaw: number, tint: number) => {
      const y = height(x, z), L = 1.95;
      b.at([x, y, z], yaw, () => {
        for (const s of [-1, 1]) palm(b, [s * L, 0, 0], { h: 6.4 + s * 0.6, lean: [s * 1.5, 0, 0.5], seed: Math.abs(Math.round(x * 9 + s * 3)) });
        b.act(id, 'Hammock', [0, 1.7, 0], { type: 'swing', axis: [1, 0, 0], angle: 0.3 }, { sound: 'fabric' }, () => {
          const g = new PlaneGeometry(1, 1, 28, 12), P = g.attributes.position, sag = (t: number) => -1.02 + 0.95 * Math.pow(Math.abs(t * 2), 2.1) * 0.85;
          for (let i = 0; i < P.count; i++) { const t = P.getX(i), s = P.getY(i), w = 1.25 * Math.pow(Math.cos(t * Math.PI * 0.94), 0.5) + 0.05; P.setXYZ(i, t * 3, sag(t) + Math.pow(Math.abs(s) * 2, 2) * 0.24 * w, s * w * 0.8); }
          g.computeVertexNormals();
          const back = g.clone(); back.index!.array.reverse(); back.computeVertexNormals();
          b.add(g, 'fabric', { uv: 'box', tint }); b.add(back, 'fabric', { uv: 'box', tint });
          for (const s of [-1, 1]) for (let k = -2; k <= 2; k++) b.tube([[s * 1.5, -0.2, k * 0.012], [s * 1.8, 0, 0]], 0.007, 'satin', { sides: 4, tint: LINEN });
        });
        b.solidBox([2.4, 0.5, 0.5], { p: [0, 0.5, 0] });
      });
    };
    hammock('hammock1', -5.4, 2.8, 0.35, 0xd9684a); hammock('hammock2', -10.5, 6.2, -0.5, 0x3f9aa3);

    // seaside set: loungers under a parasol
    const px = 3.2, pz = 0.2, py = height(px, pz);
    b.at([px, py, pz], 0.08, () => {
      lounger(b, [-0.85, -0.02, 0], Math.PI, 0xf4ead6); lounger(b, [0.85, -0.02, 0], Math.PI, 0xf4ead6);
      b.cyl(0.025, 0.03, 2.5, 'wood', { p: [0, -0.2, 0.3], tint: T0, sides: 10, solid: true, turn: true });
      const g = new ConeGeometry(1.7, 0.55, 8, 2, true); g.computeVertexNormals(); b.add(g, 'fabric', { p: [0, 2.2, 0.3], uv: 'box', tint: 0xfaf3e4 }); const u = g.clone().scale(-0.99, 0.98, 0.99); b.add(u, 'fabric', { p: [0, 2.19, 0.3], uv: 'box', tint: 0xe8dcc4 });
      table(b, [0, -0.03, -0.25], 0, [0.5, 0.42, 0.5], { round: true, tint: T0 }); b.prop('bottle', [0.08, 0.41, -0.2]); b.prop('mug', [-0.1, 0.41, -0.3]);
    });
    b.prop('ball', b.g(-0.6, 3.2, 0.05)); b.prop('ball', b.g(-2.4, 1.2, 0.05));
    b.prop('bucket', b.g(1, 2.6, 0.02)); for (const [x, z] of [[0.6, 2.2], [-3, 4.1], [2.1, 4.6], [-1.6, -4], [4.9, -3.2]]) b.prop('shell', b.g(x, z, 0.03), x * 3);
    for (const [x, z] of [[-3.6, 4.8], [-4, 5.2], [6.2, 2.4]]) b.prop('coconut', b.g(x, z, 0.03), z);

    // torches
    [[-3.9, 7.4], [5.4, 4.6], [0.6, -2.6]].forEach(([x, z], i) => {
      const p = b.g(x, z);
      b.solidCyl(0.09, 1.8, { p });
      b.act('torch' + i, 'Torch', p, { type: 'none' }, { on: i < 2, links: ['fire' + i, 'crackle' + i], sound: 'click' }, () => { b.cyl(0.028, 0.022, 1.6, 'bark', { p: [0, -0.15, 0], sides: 8 }); b.lathe([[0.02, 0], [0.075, 0.06], [0.085, 0.2], [0.05, 0.2]], 'thatch', { p: [0, 1.42, 0], uv: 'keep' }); });
      b.effect({ type: 'fire', id: 'fire' + i, p: [p[0], p[1] + 1.6, p[2]], size: 0.3, on: i < 2 }); b.sound('crackle', 0.35, [p[0], p[1] + 1.6, p[2]], 3, 'fire' + i);
    });

    // surfboards against a rack, rocks and headland
    const sy = height(7.2, 1.2);
    b.box([2, 0.09, 0.09], 'wood', { p: [7.6, sy + 1.1, 1.6], tint: T0 }); for (const s of [-0.9, 0.9]) b.cyl(0.05, 0.05, 1.4, 'bark', { p: [7.6 + s, sy - 0.2, 1.6], sides: 8, solid: true });
    [0xe9d6a8, 0x5fb0b7, 0xe0764f].forEach((t, i) => { const g = new SphereGeometry(1, 24, 16).scale(0.26, 1.08, 0.035).translate(0, 1.05, 0); b.add(g, 'ceramic', { p: [7.05 + i * 0.58, sy - 0.05, 1.25], r: [0.2, 0, 0], tint: t }); });
    const r = rng(8);
    for (let i = 0; i < 9; i++) { const a = r(); b.rock([-20 + a * 5, height(-20 + a * 5, -6 - i * 1.6) + 0.1, -4 - i * 1.7], [0.9 + r() * 1.5, 0.7 + r() * 1.1, 0.9 + r() * 1.4], { seed: i + 20, tint: [0.9, 0.84, 0.76] }); }
    for (let i = 0; i < 5; i++) b.rock([21 + r() * 5, 0.1, -9 - i * 3], [1.3 + r() * 1.4, 1 + r(), 1.3 + r()], { seed: i + 60, tint: [0.9, 0.84, 0.76] });
    b.rock([-62, -1, -88], [22, 13, 15], { seed: 5, detail: 5, uvScale: 0.12, solid: false, tint: [0.42, 0.52, 0.3] }); b.rock([44, -2, -112], [16, 21, 13], { seed: 9, detail: 5, uvScale: 0.12, solid: false, tint: [0.45, 0.54, 0.34] }); b.rock([66, -2, -98], [12, 9, 9], { seed: 14, detail: 4, uvScale: 0.12, solid: false, tint: [0.45, 0.54, 0.34] });

    // palms and undergrowth
    for (const [x, z] of [[16.5, 1.5], [18.5, 9], [5.6, 11.5], [-15, 1], [-17.5, 9], [1.5, 15.5], [-7, 14], [16, 15], [-13, 17], [9, 18.5], [-2, 21], [21.5, 5]]) palm(b, b.g(x, z));
    for (let i = 0; i < 26; i++) { const x = -52 + r() * 104, z = 24 + r() * 26; palm(b, b.g(x, z), { solid: false, nuts: false, seed: i }); }
    for (let i = 0; i < 40; i++) { const x = -28 + r() * 56, z = 12 + r() * 16; if (Math.hypot(x - 11, z - 7) < 6.5) continue; if (r() > 0.45) bush(b, b.g(x, z, -0.1), 0.7 + r() * 0.9, 0x6f9a3c, { leaf2: 0x3f6d2c, seed: i }); else leafy(b, b.g(x, z, -0.05), 0.9 + r() * 0.6, 13, 0x4f8a35, i, 0.12); }
    grass(b, [-30, 9, 30, 30], 2600, { size: 0.6, tint: 0xe8f0c8, ok: (x, z) => Math.hypot(x - 11, z - 7) > 5.5 });
    grass(b, [-24, 5, 24, 12], 260, { size: 0.5, tint: 0xf4eec0, clump: 0.55, seed: 9, ok: (x, z) => Math.hypot(x - 11, z - 7) > 5.5 });
    planter(b, [8.1, 1.87, 3.4], { size: 0.8, seed: 5 });
    gateway(b, 'hub', [-5.5, height(-5.5, 10.5) - 0.12, 10.5], 2.7, { mat: 'stonewall' });
  },
};
const T0 = TEAK;
export default world;
