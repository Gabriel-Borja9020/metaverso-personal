import { PlaneGeometry } from 'three';
import type { Builder, WorldSource } from '../lib/builder.ts';
import { bed, bounds, DARKWOOD, gateway, LINEN, models, OAK, planter, shelf, sofa, table, WALNUT, wall, WARM, WHITE, windowFrame } from '../lib/kit.ts';
import type { Vec3 } from '../../shared/manifest.ts';

const H = 2.8;
/** Handle-less cabinet front that slides or swings. */
function front(b: Builder, w: number, h: number, tint: number, handle = true) { b.box([w - 0.012, h - 0.012, 0.022], 'satin', { p: [0, 0.006, 0], tint, round: 0.004 }); if (handle) b.box([w * 0.4, 0.014, 0.03], 'gold', { p: [0, h - 0.06, 0.02], round: 0.005 }); }

/** Living room and kitchen (x -6..2) with a bedroom (x 2..7); the city lies beyond the glass at -z. */
const world: WorldSource = {
  id: 'apartment',
  sky: { top: [0.17, 0.36, 0.74], horizon: [1, 0.82, 0.66], ground: [0.38, 0.35, 0.34], sunDir: [-0.52, 0.42, -0.78], sunColor: [1, 0.8, 0.56], sunIntensity: 5.2, clouds: 0.45, stars: 0, fog: 0 },
  exposure: 1.15, envIntensity: 1,
  spawn: { p: [-1.6, 0, 3], yaw: 0.3 }, shadow: { center: [0.5, 0, 0], radius: 9 },
  probes: { min: [-5.7, 0.35, -3.6], max: [6.7, 2.5, 3.6], step: 1.1 },
  build(b) {
    models(b);
    const wt = 0xf1ece3;
    b.floor(13, 8, 'parquet', { p: [0.5, 0, 0], seg: 0.22 }); b.box([13.4, 0.15, 8.4], 'plaster', { p: [0.5, H, 0], tint: WHITE, seg: 0.4 });
    // window wall: living room, then bedroom
    wall(b, 13, H, 0.2, 'plaster', [0.5, 0, -4.1], 0, [[0.5, 0.12, 6.8, 2.46], [8.7, 0.5, 3.6, 2.05]], { tint: wt, seg: 0.3 });
    windowFrame(b, 6.8, 2.46, [-2.1, 0.12, -4.1], 0, { bars: 3 }); windowFrame(b, 3.6, 2.05, [4.5, 0.5, -4.1], 0, { bars: 1 });
    wall(b, 13, H, 0.2, 'plaster', [0.5, 0, 4.1], 0, [], { tint: wt, seg: 0.3 }); wall(b, 8, H, 0.2, 'plaster', [-6.1, 0, 0], Math.PI / 2, [], { tint: wt, seg: 0.3 }); wall(b, 8, H, 0.2, 'plaster', [7.1, 0, 0], Math.PI / 2, [], { tint: 0xc9cfc4, seg: 0.3 });
    wall(b, 8, H, 0.14, 'plaster', [2.3, 0, 0], Math.PI / 2, [[1.5, 0, 1, 2.12]], { tint: wt, seg: 0.25 });
    for (const [w, p, r] of [[13, [0.5, 0, 3.985], 0], [8, [-5.985, 0, 0], Math.PI / 2], [8, [6.985, 0, 0], Math.PI / 2]] as [number, Vec3, number][]) b.box([w, 0.09, 0.025], 'satin', { p, r, tint: WHITE });
    bounds(b, -6, -4, 7, 4);
    // bedroom door
    b.act('door', 'Bedroom door', [2.3, 0, 2.48], { type: 'hinge', axis: [0, 1, 0], angle: 1.5 }, { sound: 'door', r: Math.PI / 2 }, () => { b.box([0.96, 2.08, 0.045], 'wood', { p: [0.49, 0.01, 0], tint: OAK, turn: true, seg: 0.5 }); for (const s of [-1, 1]) { b.cyl(0.011, 0.011, 0.12, 'gold', { p: [0.82, 1.02, s * 0.055], r: [0, 0, 1.57], sides: 10 }); b.cyl(0.022, 0.022, 0.05, 'gold', { p: [0.88, 1.02, s * 0.025], r: [1.57, 0, 0], sides: 14 }); } b.solidBox([0.96, 2.08, 0.05], { p: [0.49, 0, 0] }); });
    for (const [x, y, w, h] of [[-0.53, 0, 0.07, 2.16], [0.53, 0, 0.07, 2.16], [0, 2.12, 1.13, 0.07]]) b.box([w, h, 0.2], 'satin', { p: [2.3, y, 2 + x], r: Math.PI / 2, tint: WHITE });

    // living room
    b.box([3.7, 0.018, 2.7], 'rug', { p: [-3.6, 0, -1.2], tint: 0xe5dcca, round: 0.008 });
    sofa(b, [-3.6, 0, 0.35], Math.PI, 2.6, 0x7f8f86); b.prop('cushion', [-4.5, 0.52, 0.3], 0.2); b.prop('cushion', [-2.75, 0.52, 0.3], -0.3);
    b.at([-1.35, 0, -1.6], -1.9, () => { b.box([0.8, 0.16, 0.78], 'fabric', { p: [0, 0.28, 0.02], round: 0.06, tint: 0xc27b52 }); b.box([0.78, 0.62, 0.15], 'fabric', { p: [0, 0.36, -0.33], r: [-0.18, 0, 0], round: 0.07, tint: 0xc27b52 }); for (const s of [-1, 1]) { b.box([0.05, 0.05, 0.75], 'wood', { p: [s * 0.42, 0.56, 0], tint: WALNUT, round: 0.02, turn: true }); for (const z of [-0.3, 0.3]) b.cyl(0.02, 0.015, 0.58, 'wood', { p: [s * 0.42, 0, z], tint: WALNUT, sides: 8 }); } b.solidBox([0.9, 0.46, 0.8]); });
    table(b, [-3.6, 0.018, -1.25], 0, [1.25, 0.38, 0.62], { tint: WALNUT }); b.prop('book', [-3.9, 0.4, -1.2], 0.3); b.prop('mug', [-3.3, 0.4, -1.1], 1); b.prop('candle', [-3.62, 0.4, -1.38]); b.prop('bowl', [-3.25, 0.4, -1.4]);
    // media wall on the left
    b.at([-5.72, 0, -1.2], Math.PI / 2, () => {
      b.box([2.5, 0.4, 0.44], 'wood', { p: [0, 0.14, 0], tint: WALNUT, solid: true, round: 0.01 }); for (const x of [-1.1, 1.1]) b.box([0.05, 0.14, 0.36], 'darkmetal', { p: [x, 0, 0] });
      b.act('drawer', 'Drawer', [-0.62, 0.17, 0.225], { type: 'slide', offset: [0, 0, 0.3] }, { sound: 'door' }, () => { front(b, 1.2, 0.34, 0xa88c6c); b.box([1.12, 0.02, 0.36], 'wood', { p: [0, 0.02, -0.19], tint: OAK }); for (const x of [-0.55, 0.55]) b.box([0.018, 0.2, 0.36], 'wood', { p: [x, 0.02, -0.19], tint: OAK }); });
      b.at([0.62, 0.17, 0.225], 0, () => front(b, 1.2, 0.34, 0xa88c6c));
      b.act('tv', 'Television', [0, 0.78, -0.12], { type: 'none' }, { on: true, links: ['tvlight'], sound: 'click', glow: true }, () => { b.box([1.72, 0.99, 0.035], 'screen', { round: 0.008 }); b.add(new PlaneGeometry(1.68, 0.945).translate(0, 0.495, 0.0185), 'tv', { uv: 'keep' }); }); b.lamp('tvlight', [0, 1.25, 0.6], [0.95, 0.6, 0.6], 1.6, 4);
      b.prop('vase', [1.05, 0.55, 0]);
    });
    shelf(b, [-5.8, 0, 1.9], Math.PI / 2, 1.5, 2.1, 5, { tint: WALNUT, seed: 8 });
    b.act('floorlamp', 'Floor lamp', [-5.35, 0, 0.72], { type: 'none' }, { on: true, links: ['lamp1'], sound: 'click', glow: true }, () => { b.cyl(0.15, 0.16, 0.025, 'darkmetal', { sides: 28 }); b.cyl(0.011, 0.011, 1.45, 'darkmetal', { sides: 8 }); b.cyl(0.17, 0.22, 0.28, 'glowsoft', { p: [0, 1.4, 0], sides: 32, open: true }); }); b.lamp('lamp1', [-5.2, 1.52, 0.72], WARM, 5, 6); b.solidCyl(0.14, 1.5, { p: [-5.35, 0, 0.72] });
    planter(b, [-5.45, 0, -3.45], { r: 0.22, h: 0.42, size: 1.25, n: 20, seed: 4, width: 0.17 }); planter(b, [1.8, 0, -3.5], { r: 0.18, h: 0.34, size: 0.85, seed: 12, tint: 0xb9785a });
    // art
    b.at([-4.75, 1.25, 3.97], Math.PI, () => { for (const [x, w, h, c, d] of [[-0.6, 0.8, 1.05, 0xd9b48c, 0x8a4a35], [0.5, 0.8, 1.05, 0x9fb3ad, 0x2f4858]]) { b.box([w, h, 0.03], 'wood', { p: [x, 0, 0], tint: OAK }); b.box([w - 0.05, h - 0.05, 0.004], 'satin', { p: [x, 0.025, 0.016], tint: WHITE }); b.cyl(0.2, 0.2, 0.004, 'satin', { p: [x + 0.06, 0.62, 0.02], r: [1.57, 0, 0], tint: c, sides: 36 }); b.box([w * 0.55, 0.3, 0.003], 'satin', { p: [x - 0.04, 0.17, 0.02], tint: d }); } });
    // curtains
    for (const [x, id, s] of [[-5.2, 'curtainL', 1], [1, 'curtainR', -1]] as [number, string, number][]) b.act(id, 'Curtain', [x, 0.03, -3.86], { type: 'slide', offset: [s * 1.6, 0, 0] }, { sound: 'fabric' }, () => { const g = new PlaneGeometry(0.75, 2.6, 60, 1), P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setZ(i, Math.sin(P.getX(i) * 58) * 0.045); g.computeVertexNormals(); g.translate(0, 1.3, 0); b.add(g, 'fabric', { uv: 'box', tint: LINEN }); const k = g.clone(); k.index!.array.reverse(); k.computeVertexNormals(); b.add(k, 'fabric', { uv: 'box', tint: LINEN }); });
    b.cyl(0.013, 0.013, 7, 'darkmetal', { p: [1.4, 2.66, -3.86], r: [0, 0, Math.PI / 2], sides: 10 });

    // kitchen along the back wall
    b.at([-1.9, 0, 3.7], Math.PI, () => {
      const c = 0x5d6b62; b.box([3.3, 0.86, 0.56], 'satin', { p: [0, 0, 0], tint: 0x4f5b54, solid: true }); b.box([3.36, 0.04, 0.64], 'marble', { p: [0, 0.86, 0.02], round: 0.008, seg: 0.3 }); b.box([3.36, 0.55, 0.02], 'marble', { p: [0, 0.9, -0.28], seg: 0.3 });
      for (let i = 0; i < 5; i++) { const x = -1.35 + i * 0.66, id = 'cab' + i; if (i % 2) b.act(id, 'Drawer', [x, 0.1, 0.29], { type: 'slide', offset: [0, 0, 0.36] }, { sound: 'door' }, () => { front(b, 0.65, 0.74, c); b.box([0.58, 0.02, 0.4], 'wood', { p: [0, 0.3, -0.21], tint: OAK }); }); else b.act(id, 'Cupboard', [x - 0.325, 0.1, 0.29], { type: 'hinge', axis: [0, 1, 0], angle: -1.7 }, { sound: 'door' }, () => b.at([0.325, 0, 0], 0, () => front(b, 0.65, 0.74, c))); }
      b.box([1.95, 0.04, 0.28], 'wood', { p: [0.2, 1.52, -0.14], tint: OAK, round: 0.008 }); b.box([1.95, 0.012, 0.03], 'glow', { p: [0.2, 1.505, -0.05] }); for (const x of [-0.5, 0.2, 0.9]) b.light([x, 1.45, 0], WARM, 1.5, 0.2, 5);
      for (let i = 0; i < 5; i++) b.lathe([[0, 0], [0.04, 0], [0.048, 0.02], [0.05, 0.12], [0.044, 0.12], [0.042, 0.02], [0, 0.016]], 'ceramic', { p: [-0.5 + i * 0.16, 1.56, -0.12], tint: [0xe8dccb, 0x9fb7b2, 0xc98f6b][i % 3] });
      b.box([0.6, 0.012, 0.46], 'screen', { p: [0.72, 0.9, 0.02] }); b.box([0.52, 0.02, 0.38], 'metal', { p: [-0.62, 0.895, 0.02] }); b.tube([[-0.62, 0.9, -0.2], [-0.62, 1.2, -0.2], [-0.62, 1.29, -0.12], [-0.62, 1.26, -0.02]], 0.013, 'gold', { sides: 10 });
      b.prop('bottle', [1.35, 0.91, -0.05]); b.prop('mug', [-1.25, 0.91, 0.05]); b.prop('mug', [-1.42, 0.91, -0.08]);
      b.at([-2, 0, 0], 0, () => { b.box([0.66, 1.96, 0.6], 'metal', { p: [0, 0, -0.02], tint: 0xd5d5d5, round: 0.015, solid: true }); b.box([0.6, 1.2, 0.01], 'glowsoft', { p: [0, 0.68, 0.285], tint: WHITE }); b.act('fridge', 'Fridge', [-0.33, 0.62, 0.31], { type: 'hinge', axis: [0, 1, 0], angle: -1.8 }, { links: ['fridgelight'], sound: 'door' }, () => { b.box([0.65, 1.32, 0.05], 'metal', { p: [0.33, 0, 0], tint: 0xd5d5d5, round: 0.012 }); b.box([0.025, 0.7, 0.03], 'darkmetal', { p: [0.6, 0.3, 0.04] }); }); b.lamp('fridgelight', [0, 1.3, 0.55], [0.95, 0.97, 1], 1.4, 3, false); });
    });
    // island with stools
    b.at([-0.7, 0, 1.55], 0, () => { b.box([1.9, 0.87, 0.7], 'wood', { tint: OAK, seg: 0.3, solid: true, turn: true }); b.box([2.05, 0.045, 0.85], 'marble', { p: [0, 0.87, 0], round: 0.008, seg: 0.3 }); b.prop('bowl', [0.3, 0.92, 0]); b.prop('apple', [0.28, 0.98, 0.03]); b.prop('apple', [0.34, 0.98, -0.02]); b.prop('orange', [0.27, 0.985, -0.05]); b.prop('book', [-0.5, 0.92, 0.1], 0.4);
      for (const x of [-0.5, 0.5]) { b.cyl(0.004, 0.004, 0.85, 'darkmetal', { p: [x, H - 0.85, 0], sides: 5 }); b.lathe([[0.02, 0.2], [0.05, 0.19], [0.14, 0.02], [0.15, 0]], 'gold', { p: [x, 1.76, 0] }); b.sphere(0.045, 'glow', { p: [x, 1.76, 0], sides: 14 }); b.light([x, 1.72, 0], WARM, 2.6, 0.08, 6); } });
    b.prop('stool', [-1.2, 0, 0.9]); b.prop('stool', [-0.2, 0, 0.9]);
    table(b, [0.95, 0, -1.9], 0, [1.05, 0.74, 1.05], { round: true, tint: OAK }); b.prop('chair', [0.95, 0, -0.98], Math.PI); b.prop('chair', [0.05, 0, -2.1], Math.PI / 2); b.prop('vase', [0.95, 0.75, -1.9]);

    // bedroom
    bed(b, [5.75, 0, -0.6], -Math.PI / 2, 1.6, { frame: WALNUT, throw: 0xb5694a }); b.box([2.6, 0.016, 3], 'rug', { p: [4.7, 0, -0.6], tint: 0xd8d2c4, round: 0.007 });
    for (const [z, id] of [[-1.85, 'bedlampL'], [0.65, 'bedlampR']] as [number, string][]) b.at([6.68, 0, z], -Math.PI / 2, () => { b.box([0.5, 0.42, 0.38], 'wood', { p: [0, 0.08, 0], tint: WALNUT, solid: true, round: 0.01 }); b.box([0.42, 0.012, 0.02], 'gold', { p: [0, 0.34, 0.2] }); b.act(id, 'Bedside lamp', [0, 0.5, 0], { type: 'none' }, { on: z < 0, links: z < 0 ? ['lamp2'] : [], sound: 'click', glow: true }, () => { b.lathe([[0, 0], [0.06, 0], [0.07, 0.05], [0.03, 0.14], [0.012, 0.18], [0, 0.18]], 'ceramic', { tint: 0xb9785a }); b.cyl(0.09, 0.13, 0.17, 'glowsoft', { p: [0, 0.19, 0], sides: 28, open: true }); }); });
    b.lamp('lamp2', [6.4, 0.95, -1.8], WARM, 3, 5); b.prop('book', [6.62, 0.51, 0.5], 0.2); b.prop('cushion', [5, 0.62, -0.6], 0.4);
    b.at([4.7, 0, 3.68], Math.PI, () => { b.box([3, 2.4, 0.04], 'wood', { p: [0, 0, -0.28], tint: OAK, turn: true }); for (const x of [-1.5, 0, 1.5]) b.box([0.03, 2.4, 0.6], 'wood', { p: [x, 0, 0], tint: OAK, turn: true }); for (const y of [0, 1.95, 2.38]) b.box([3, 0.03, 0.6], 'wood', { p: [0, y, 0], tint: OAK }); b.solidBox([3, 2.4, 0.5], { p: [0, 0, -0.06] });
      b.cyl(0.012, 0.012, 2.9, 'metal', { p: [1.45, 1.8, 0], r: [0, 0, Math.PI / 2], sides: 8 }); for (let i = 0; i < 16; i++) b.box([0.035, 0.8 + (i % 3) * 0.12, 0.4], 'fabric', { p: [-1.3 + i * 0.165, 0.95 - (i % 3) * 0.12, 0], round: 0.015, tint: [0x2f4858, 0xe6dccb, 0x8c3b2e, 0x6f7f78, 0x23262d][i % 5] });
      b.act('wardrobe', 'Wardrobe', [-0.75, 0.02, 0.32], { type: 'slide', offset: [1.46, 0, 0] }, { sound: 'door' }, () => { b.box([1.5, 2.36, 0.025], 'wood', { tint: 0xe2c49a, turn: true }); b.box([0.02, 0.5, 0.02], 'gold', { p: [-0.65, 0.9, 0.02] }); b.solidBox([1.5, 2.36, 0.04]); }); });
    planter(b, [2.8, 0, -3.5], { r: 0.2, h: 0.38, size: 1, seed: 21, n: 18 }); b.light([4.6, 2.4, 1.2], WARM, 3, 0.4, 7); b.cyl(0.24, 0.24, 0.06, 'glowsoft', { p: [4.6, H - 0.07, 1.2], sides: 32 });
    // city outside: layered skyline cards
    for (const [d, h, y, w] of [[150, 80, -48, 420], [85, 52, -44, 260]]) for (const k of [-1, 0, 1]) b.quad(w, h, 'skyline', { p: [k * w * 0.94, y, -d + Math.abs(k) * 20], r: -k * 0.5, seg: 999, uv: 'keep', tint: d > 100 ? [1, 0.92, 0.86] : [0.86, 0.8, 0.78] });
    gateway(b, 'hub', [1.45, 0, 3.72], Math.PI, { mat: 'wood', tint: DARKWOOD, w: 1.1, h: 2.2 });
    b.effect({ type: 'motes', id: 'motes', p: [-2.2, 0.2, -2.2], size: [6, 2.2, 3], count: 40, on: true }); b.sound('city', 0.5, [0, 1, -5], 5); b.sound('music', 0.16, [-5.6, 1, -1.2], 2.5, 'tvlight'); b.sound('hum', 0.05, [0.1, 1, 3.6], 1);
  },
};
export default world;
