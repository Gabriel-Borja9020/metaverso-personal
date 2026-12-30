import type { P3, RawHand, Side } from './types.ts';

export type Pose = 'open' | 'fist' | 'pinch' | 'thumbdown';
/**
 * Builds anatomically plausible landmarks for a pose. Used by unit tests and the development
 * simulator so that both run through the real recogniser.
 * @param x,y palm position on the mirrored screen, 0..1
 * @param tilt degrees around the wrist, clockwise as the user sees it
 */
export function syntheticHand(side: Side, pose: Pose, x: number, y: number, size = 0.2, noise = 0, tilt = 0): RawHand {
  const fist = pose === 'fist' || pose === 'thumbdown';
  const s = side === 'right' ? 1 : -1, w: P3[] = [{ x: 0, y: 0, z: 0 }];
  const j = () => (noise ? (Math.random() - 0.5) * noise : 0), P = 0.09;
  const thumb: [number, number, number][] = pose === 'open' ? [[-0.03, -0.02, 0], [-0.052, -0.045, 0], [-0.07, -0.068, 0], [-0.085, -0.088, 0]]
    : pose === 'thumbdown' ? [[-0.035, -0.03, 0], [-0.06, -0.045, -0.005], [-0.09, -0.05, -0.005], [-0.118, -0.052, -0.005]] : pose === 'fist' ? [[-0.028, -0.025, -0.01], [-0.036, -0.055, -0.025], [-0.018, -0.07, -0.04], [0.002, -0.072, -0.045]] : [[-0.03, -0.025, -0.01], [-0.045, -0.055, -0.03], [-0.045, -0.085, -0.045], [-0.04, -0.108, -0.052]];
  for (const t of thumb) w.push({ x: t[0] * s, y: t[1], z: t[2] });
  for (let f = 0; f < 4; f++) {
    const mx = (-0.026 + f * 0.018) * s, my = -P + Math.abs(f - 1) * 0.004, L = [0.04, 0.026, 0.022].map((l) => l * [0.95, 1.05, 1, 0.8][f]);
    const bend = fist ? [1.45, 1.75, 1.1] : pose === 'pinch' && f === 0 ? [0.75, 0.65, 0.35] : pose === 'pinch' ? [0.3, 0.25, 0.15] : [0.05, 0.05, 0.05];
    let a = 0, py = my, pz = 0; w.push({ x: mx, y: my, z: 0 });
    for (let k = 0; k < 3; k++) { a += bend[k]; py -= Math.cos(a) * L[k]; pz -= Math.sin(a) * L[k]; w.push({ x: mx, y: py, z: pz }); }
  }
  if (pose === 'pinch') { const i = w[8]; w[4] = { x: i.x - 0.006 * s, y: i.y + 0.006, z: i.z }; }
  // `w` is laid out as the user sees it; a thumb-down fist lies on its side.
  const a = ((tilt - (pose === 'thumbdown' ? 90 * s : 0)) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  if (a) for (const p of w) { const { x: u, y: v } = p; p.x = u * ca - v * sa; p.y = u * sa + v * ca; }
  for (const p of w) { p.x += j(); p.y += j(); p.z += j(); }
  const k = size / P;
  // Mirrored screen -> raw camera image.
  const landmarks = w.map((p) => ({ x: 1 - (x + p.x * k), y: y + (p.y + P / 2) * k * 1.33, z: p.z * k }));
  return { landmarks, world: w, score: 0.95, side };
}
