import { RingGeometry, SphereGeometry, TorusGeometry } from 'three';
import type { WorldSource } from '../lib/builder.ts';
import { bounds, COOL, gateway, models } from '../lib/kit.ts';
import { rng } from '../lib/noise.ts';
import { leafy } from '../lib/plants.ts';
import type { MaterialName } from '../../shared/materials.ts';
import type { Vec3 } from '../../shared/manifest.ts';

const R = 9.2;
/** Circular deck under a glass dome, close to a ringed gas giant. */
const world: WorldSource = {
  id: 'observatory',
  sky: { top: [0.012, 0.016, 0.034], horizon: [0.02, 0.022, 0.04], ground: [0.01, 0.012, 0.026], sunDir: [0.75, 0.42, 0.28], sunColor: [1, 0.93, 0.82], sunIntensity: 3.4, clouds: 0, stars: 2.4, fog: 0 },
  exposure: 1.1, envIntensity: 1.6,
  spawn: { p: [0, 0, 6.6], yaw: 0 }, shadow: { center: [0, 1, 0], radius: 12 },
  probes: { min: [-8.6, 0.5, -8.6], max: [8.6, 3.7, 8.6], step: 2 },
  build(b) {
    models(b); b.ground = false;
    b.solidCyl(R + 1, 0.5, { p: [0, -0.5, 0] });
    for (let i = 0; i < 15; i++) b.add(new RingGeometry(i * 0.62, (i + 1) * 0.62, 64, 1).rotateX(-Math.PI / 2), i % 5 === 3 ? 'darkmetal' : 'hull', { uv: 'box', tint: i % 5 === 3 ? 0xffffff : 0x9aa4b4 });
    for (const [r, m] of [[2.55, 'glowcool'], [7.95, 'glowcool']] as [number, MaterialName][]) b.add(new RingGeometry(r, r + 0.035, 96, 1).rotateX(-Math.PI / 2), m, { p: [0, 0.004, 0] });
    b.cyl(R + 0.35, R + 0.5, 0.9, 'hull', { p: [0, -0.85, 0], sides: 64, tint: 0x9aa4b4 });
    // parapet and dome ribs
    b.lathe([[R - 0.55, 0], [R - 0.5, 0.62], [R - 0.38, 0.72], [R + 0.2, 0.72], [R + 0.3, 0.6], [R + 0.35, 0]], 'hull', { sides: 72, uv: 'box', tint: 0xb8c0cc }); b.add(new TorusGeometry(R - 0.45, 0.018, 8, 96), 'glowcool', { p: [0, 0.66, 0], r: [Math.PI / 2, 0, 0] });
    for (let i = 0; i < 48; i++) { const a = (i / 48) * 6.283; b.solidBox([1.22, 3, 0.5], { p: [Math.sin(a) * (R - 0.2), 0, Math.cos(a) * (R - 0.2)], r: a }); }
    const arc = (a: number): Vec3[] => Array.from({ length: 17 }, (_, i) => { const t = (i / 16) * Math.PI * 0.47, r = R * Math.cos(t); return [Math.sin(a) * r, 0.7 + Math.sin(t) * 6.4, Math.cos(a) * r]; });
    for (let i = 0; i < 12; i++) b.tube(arc((i / 12) * 6.283), 0.085, 'hull', { sides: 8, tint: 0xc3cad4 });
    for (const t of [0.42, 0.95, Math.PI * 0.47]) b.add(new TorusGeometry(R * Math.cos(t), 0.07, 8, 72), 'hull', { p: [0, 0.7 + Math.sin(t) * 6.4, 0], r: [Math.PI / 2, 0, 0], uv: 'box', tint: 0xc3cad4 });
    b.add(new SphereGeometry(R, 48, 16, 0, 6.283, 0, 1.55).scale(-1, 0.7, 1), 'glass', { p: [0, 0.7, 0] });
    for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * 6.283; b.light([Math.sin(a) * 8.1, 0.85, Math.cos(a) * 8.1], COOL, 2.4, 0.3, 7); } b.light([0, 6, 0], [0.8, 0.88, 1], 16, 0.5, 14);
    bounds(b, -9, -9, 9, 9);

    // orrery: rotating core with grabbable planets floating around it
    b.lathe([[1.15, 0], [1.2, 0.16], [0.95, 0.24], [0.8, 0.62], [0.95, 0.8], [0.98, 0.86], [0.86, 0.86], [0.8, 0.8], [0, 0.78]], 'hull', { sides: 48, uv: 'box', tint: 0xb8c0cc }); b.solidCyl(1.05, 0.86); b.add(new TorusGeometry(0.93, 0.016, 8, 64), 'glowcool', { p: [0, 0.87, 0], r: [Math.PI / 2, 0, 0] });
    b.act('orrery', 'Orrery', [0, 1.75, 0], { type: 'spin', axis: [0, 1, 0], speed: 0.45 }, { on: true, links: ['coreglow'], sound: 'tech', glow: true }, () => { b.sphere(0.24, 'glow', { p: [0, -0.24, 0], sides: 28 }); [[0.5, 0.2, 0.1], [0.78, -0.3, 0.25], [1.1, 0.12, -0.2]].forEach(([r, x, z], i) => { b.torus(r, 0.006, 'gold', { r: [Math.PI / 2 + x, z, 0], sides: 72 }); const a = i * 2.2, c = Math.cos(a) * r, s = Math.sin(a) * r; b.sphere([0.045, 0.07, 0.06][i], (['ice', 'terra', 'mars'] as MaterialName[])[i], { p: [c, -s * Math.sin(x) - 0.05, s], sides: 18, uv: 'keep' }); }); });
    b.lamp('coreglow', [0, 1.75, 0], [1, 0.72, 0.42], 5, 8);
    const planet = (id: string, label: string, r: number, mat: MaterialName, ring = false) => b.model(id, { label, shape: 'sphere', size: [r, 0, 0], offset: [0, 0, 0], mass: 0.8, gravity: 0 }, () => { b.sphere(r, mat, { p: [0, -r, 0], sides: 32, uv: 'keep' }); if (ring) b.add(ringGeo(r * 1.35, r * 2.2), 'ring', { r: [Math.PI / 2 - 0.35, 0, 0], uv: 'keep' }); });
    planet('p_gas', 'Gas giant', 0.24, 'gas', true); planet('p_terra', 'Ocean world', 0.17, 'terra'); planet('p_mars', 'Desert world', 0.13, 'mars'); planet('p_ice', 'Ice moon', 0.1, 'ice');
    b.prop('p_gas', [-2.1, 1.7, 1.2]); b.prop('p_terra', [1.9, 1.45, 1.6]); b.prop('p_mars', [2.4, 1.9, -0.6]); b.prop('p_ice', [-1.6, 1.35, -1.9]); b.prop('p_ice', [0.6, 2, 2.4]);

    // consoles facing the giant
    for (const a of [-0.62, 0, 0.62]) b.at([Math.sin(a) * 6.6, 0, -Math.cos(a) * 6.6], -a, () => {
      const id = 'console' + Math.round(a * 10 + 10); b.box([1.9, 0.72, 0.5], 'hull', { p: [0, 0, 0], round: 0.05, tint: 0x8f99a8, solid: true }); b.box([1.96, 0.06, 0.72], 'darkmetal', { p: [0, 0.76, 0.06], r: [0.3, 0, 0], round: 0.015 });
      b.act(id, 'Console', [0, 0.83, 0.07], { type: 'none' }, { on: a !== 0, sound: 'tech', glow: true }, () => { for (let i = 0; i < 3; i++) { b.at([-0.6 + i * 0.6, 0, 0], [0.3, 0, 0], () => { b.box([0.5, 0.006, 0.34], 'screen', {}); for (let k = 0; k < 7; k++) b.box([0.03, 0.005, 0.04 + ((k * 7 + i * 5) % 9) * 0.022], 'glowcool', { p: [-0.18 + k * 0.06, 0.004, 0.02] }); }); } }); 
      b.at([0, 0, 1.15], Math.PI, () => { b.cyl(0.26, 0.3, 0.05, 'darkmetal', { sides: 28 }); b.cyl(0.05, 0.05, 0.4, 'metal', { sides: 14 }); b.box([0.54, 0.11, 0.52], 'fabric', { p: [0, 0.4, 0], round: 0.05, tint: 0x2c3646 }); b.box([0.52, 0.72, 0.1], 'fabric', { p: [0, 0.5, -0.25], r: [-0.14, 0, 0], round: 0.05, tint: 0x2c3646 }); b.solidBox([0.55, 0.5, 0.55]); }); });
    // telescope
    b.at([-6, 0, 1.6], 0.9, () => { b.cyl(0.55, 0.7, 0.3, 'hull', { sides: 36, tint: 0xb8c0cc }); b.cyl(0.16, 0.22, 1, 'hull', { p: [0, 0.3, 0], sides: 24, tint: 0xb8c0cc }); b.solidCyl(0.6, 1.4); b.act('telescope', 'Telescope', [0, 1.45, 0], { type: 'spin', axis: [0, 1, 0], speed: 0.35 }, { sound: 'tech' }, () => b.at([0, 0, 0], [0.62, 0, 0], () => { b.cyl(0.24, 0.24, 1.9, 'ceramic', { p: [0, 0, -0.9], r: [Math.PI / 2, 0, 0], sides: 32 }); b.cyl(0.27, 0.27, 0.16, 'darkmetal', { p: [0, 0, -1.02], r: [Math.PI / 2, 0, 0], sides: 32 }); b.cyl(0.21, 0.21, 0.01, 'screen', { p: [0, 0, -1.03], r: [Math.PI / 2, 0, 0], sides: 32 }); b.cyl(0.1, 0.1, 0.32, 'gold', { p: [0, 0, 0.98], r: [Math.PI / 2, 0, 0], sides: 24 }); b.cyl(0.05, 0.05, 1.1, 'metal', { p: [0, 0.3, -0.55], r: [Math.PI / 2, 0, 0], sides: 14 }); b.box([0.62, 0.16, 0.2], 'darkmetal', { p: [0, -0.08, 0], round: 0.03 }); })); });
    // lounge and plants under lamps
    b.at([5.9, 0, 2.6], -1.1, () => { b.box([2.4, 0.22, 0.85], 'fabric', { p: [0, 0.2, 0], round: 0.07, tint: 0xd8d2c8 }); b.box([2.4, 0.5, 0.2], 'fabric', { p: [0, 0.32, -0.36], round: 0.07, tint: 0xd8d2c8 }); b.box([2.2, 0.2, 0.7], 'darkmetal', { p: [0, 0, 0] }); b.solidBox([2.4, 0.42, 0.85]); b.prop('cushion', [-0.8, 0.43, 0]); b.at([0, 0, 1.05], 0, () => { b.cyl(0.42, 0.42, 0.03, 'glass', { p: [0, 0.42, 0], sides: 40 }); b.cyl(0.4, 0.4, 0.01, 'metal', { p: [0, 0.41, 0], sides: 40 }); b.cyl(0.04, 0.2, 0.41, 'metal', { sides: 24 }); b.solidCyl(0.42, 0.45); b.prop('mug', [0.1, 0.46, 0]); b.prop('book', [-0.15, 0.46, 0.05], 0.5); }); });
    for (let i = 0; i < 4; i++) { const a = [2.1, 2.55, 3.75, 4.2][i], x = Math.sin(a) * 7.6, z = Math.cos(a) * -7.6 * -1; b.cyl(0.34, 0.3, 0.55, 'hull', { p: [x, 0, z], sides: 28, tint: 0xb8c0cc }); leafy(b, [x, 0.5, z], 0.95, 20, [0x4f8a4a, 0x5b9a6a][i % 2], i + 3, 0.12); b.solidCyl(0.34, 0.9, { p: [x, 0, z] }); }

    // the view: ringed giant, moons and asteroids
    b.sphere(46, 'gas', { p: [-28, -28, -150], sides: 72, uv: 'keep', r: [0.25, 0.4, 0.2] }); b.add(ringGeo(60, 104, 160), 'ring', { p: [-28, 18, -150], r: [Math.PI / 2 - 0.3, 0.22, 0], uv: 'keep' });
    b.sphere(9, 'terra', { p: [62, 26, -98], sides: 48, uv: 'keep', r: [0, 1, 0.3] }); b.sphere(3.2, 'ice', { p: [24, 32, -72], sides: 32, uv: 'keep' }); b.sphere(6, 'mars', { p: [-95, 42, -40], sides: 40, uv: 'keep' }); b.sphere(12, 'mars', { p: [70, 8, 110], sides: 40, uv: 'keep', r: 2 });
    const r = rng(8); for (let i = 0; i < 46; i++) { const t = r(), a = -1.1 + t * 2.4, d = 38 + r() * 26, s = 0.35 + r() * r() * 2.6; b.rock([Math.sin(a) * d, -9 + t * 13 + r() * 6, -Math.cos(a) * d], [s, s * 0.8, s * 1.1], { seed: i, detail: 2, solid: false, tint: [0.78, 0.72, 0.68] }); }
    // satellite dish arm outside
    b.at([0, -1.2, 0], 0, () => { b.cyl(3.4, 1.2, 3, 'hull', { p: [0, -3, 0], sides: 48, tint: 0x9aa4b4 }); b.cyl(0.8, 0.8, 16, 'hull', { p: [0, -19, 0], sides: 24, tint: 0x9aa4b4, seg: 3 }); for (const s of [-1, 1]) { b.box([22, 0.4, 0.4], 'hull', { p: [s * 13, -12, 0], tint: 0xb8c0cc, seg: 3 }); b.box([12, 0.08, 5], 'screen', { p: [s * 19, -11.7, 0], r: [0.4, 0, 0] }); } });
    gateway(b, 'hub', [0, 0, 7.95], Math.PI, { mat: 'hull', tint: 0xd5dbe4 });
    b.effect({ type: 'motes', id: 'motes', p: [0, 0.3, 0], size: [10, 3.5, 10], count: 60, on: true, color: [0.5, 0.85, 1] }); b.sound('drone', 0.55); b.sound('hum', 0.12, [0, 0.8, 0], 2);
  },
};
function ringGeo(a: number, c: number, seg = 72) { const g = new RingGeometry(a, c, seg, 3), P = g.attributes.position, U = g.attributes.uv; for (let i = 0; i < P.count; i++) U.setXY(i, (Math.hypot(P.getX(i), P.getY(i)) - a) / (c - a), 0.5); return g; }
export default world;
