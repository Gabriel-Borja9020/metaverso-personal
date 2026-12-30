import type { SkyDef, Vec3 } from './manifest.ts';

/** Clear-sky gradient radiance. The runtime sky shader mirrors this exactly, so baked light matches what is seen. */
export function skyRadiance(s: SkyDef, x: number, y: number, z: number, out: Vec3): Vec3 {
  void x; void z;
  if (y >= 0) {
    const t = Math.pow(y, 0.45);
    for (let i = 0; i < 3; i++) out[i] = s.horizon[i] + (s.top[i] - s.horizon[i]) * t;
  } else {
    const u = Math.min(1, -y / 0.25), t = u * u * (3 - 2 * u);
    for (let i = 0; i < 3; i++) out[i] = s.horizon[i] + (s.ground[i] - s.horizon[i]) * t;
  }
  return out;
}
