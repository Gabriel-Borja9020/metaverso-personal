/** Ray-traces direct lamp light and several bounces of indirect light for a slice of vertices. */
import { parentPort, workerData } from 'node:worker_threads';
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { skyRadiance } from '../../shared/sky.ts';
import type { SkyDef, Vec3 } from '../../shared/manifest.ts';
import type { BakeShared } from './bake.ts';

const d = workerData as BakeShared & { sky: SkyDef };
const geo = new BufferGeometry();
geo.setAttribute('position', new BufferAttribute(new Float32Array(d.occPos), 3));
geo.setIndex(new BufferAttribute(new Uint32Array(d.occIdx), 1));
const bvh = new MeshBVH(geo);
const idx = geo.index!.array;

const ray = new Ray(), O = new Vector3(), D = new Vector3();
const sky: Vec3 = [0, 0, 0];
const sun = new Vector3(...d.sky.sunDir).normalize();

/** Fraction of light getting through between a point and a direction. */
function visible(o: Vector3, dir: Vector3, far: number) {
  let tr = 1, left = far;
  ray.origin.copy(o); ray.direction.copy(dir);
  for (let i = 0; i < 4; i++) {
    const h = bvh.raycastFirst(ray, DoubleSide, 0, left);
    if (!h) return tr;
    if (!d.porous[idx[h.faceIndex! * 3]]) return 0;
    tr *= 0.62; left -= h.distance + 0.02;
    ray.origin.copy(h.point).addScaledVector(dir, 0.02);
  }
  return tr;
}

/** Whether the last gathered ray started inside or right up against something. */
let near = false;
/** Radiance arriving along the current ray, added to `out` with weight w. */
function gather(o: Vector3, dir: Vector3, w: number, out: Float32Array, k: number) {
  ray.origin.copy(o); ray.direction.copy(dir);
  let tr = w;
  for (let i = 0; i < 4; i++) {
    const h = bvh.raycastFirst(ray, DoubleSide);
    if (i === 0) near = !!h && !d.porous[idx[h.faceIndex! * 3]] && (h.distance < 0.05 || h.face!.normal.dot(dir) > 0);
    if (!h) { skyRadiance(d.sky, dir.x, dir.y, dir.z, sky); for (let c = 0; c < 3; c++) out[k + c] += tr * sky[c]; return; }
    const f = h.faceIndex! * 3, a = idx[f], b = idx[f + 1], e = idx[f + 2], por = d.porous[a];
    const back = !por && h.face!.normal.dot(dir) > 0;
    const part = por ? tr * 0.38 : tr;
    if (!back) for (let c = 0; c < 3; c++) {
      const E = (d.light[a * 3 + c] + d.light[b * 3 + c] + d.light[e * 3 + c]) / 3;
      out[k + c] += part * (d.occEmis[a * 3 + c] + (d.occAlb[a * 3 + c] * E) / Math.PI);
    }
    if (!por) return;
    tr *= 0.62;
    ray.origin.copy(h.point).addScaledVector(dir, 0.02);
  }
}

const hemisphere = (n: number) => Array.from({ length: n }, (_, i) => { const u = (i + 0.5) / n, phi = i * 2.399963, r = Math.sqrt(u); return [r * Math.cos(phi), Math.sqrt(1 - u), r * Math.sin(phi)] as const; });
// Leaves are small and busy, so they need far fewer rays than walls.
const full = hemisphere(d.rays), few = hemisphere(Math.max(10, Math.round(d.rays / 3)));
const N = new Vector3(), T = new Vector3(), B = new Vector3(), L = new Vector3();

function direct(from: number, to: number) {
  for (let v = from; v < to; v++) {
    N.fromArray(d.nrm, v * 3); O.fromArray(d.at, v * 3).addScaledVector(N, 0.02);
    const nd = N.dot(sun);
    d.direct.fill(0, v * 3, v * 3 + 3); d.sunHit.fill(0, v * 3, v * 3 + 3);
    if (d.sky.sunIntensity > 0 && nd > 0) {
      const s = visible(O, sun, Infinity) * nd * d.sky.sunIntensity;
      for (let c = 0; c < 3; c++) d.sunHit[v * 3 + c] = s * d.sky.sunColor[c];
    }
    for (const l of d.lights) {
      let e = 0;
      for (let j = 0; j < 4; j++) {
        L.set(l.p[0] + (j & 1 ? l.r : -l.r), l.p[1], l.p[2] + (j & 2 ? l.r : -l.r)).sub(O);
        const dist = L.length(); L.divideScalar(dist);
        const n = N.dot(L);
        if (n <= 0 || dist > l.range) continue;
        const fall = 1 - Math.pow(dist / l.range, 4);
        e += (visible(O, L, dist - 0.06) * n * fall * l.intensity) / (dist * dist + 0.09) / 4;
      }
      for (let c = 0; c < 3; c++) d.direct[v * 3 + c] += e * l.color[c];
    }
  }
}

function indirect(from: number, to: number) {
  for (let v = from; v < to; v++) {
    N.fromArray(d.nrm, v * 3); O.fromArray(d.at, v * 3).addScaledVector(N, 0.015);
    T.set(Math.abs(N.y) > 0.9 ? 1 : 0, Math.abs(N.y) > 0.9 ? 0 : 1, 0).cross(N).normalize(); B.crossVectors(N, T);
    d.next.fill(0, v * 3, v * 3 + 3);
    const samples = d.porous[v] ? few : full; let hidden = 0;
    for (const s of samples) {
      D.set(0, 0, 0).addScaledVector(T, s[0]).addScaledVector(N, s[1]).addScaledVector(B, s[2]);
      gather(O, D, Math.PI / samples.length, d.next, v * 3); if (near) hidden++;
    }
    d.buried[v] = hidden > samples.length * 0.5 ? 1 : 0;
  }
}

function probes(from: number, to: number) {
  const n = 96;
  for (let v = from; v < to; v++) {
    d.probe.fill(0, v * 3, v * 3 + 3); O.fromArray(d.probePos, v * 3);
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - y * y), p = i * 2.399963;
      D.set(r * Math.cos(p), y, r * Math.sin(p));
      gather(O, D, Math.PI / n, d.probe, v * 3);
    }
    for (const l of d.lights) {
      L.set(...l.p).sub(O); const dist = L.length(); L.divideScalar(dist);
      if (dist > l.range) continue;
      const e = (visible(O, L, dist - 0.06) * l.intensity * 0.45) / (dist * dist + 0.09);
      for (let c = 0; c < 3; c++) d.probe[v * 3 + c] += e * l.color[c];
    }
  }
}

parentPort!.on('message', (m: { job: 'direct' | 'indirect' | 'probes'; from: number; to: number }) => {
  ({ direct, indirect, probes })[m.job](m.from, m.to);
  parentPort!.postMessage(0);
});
