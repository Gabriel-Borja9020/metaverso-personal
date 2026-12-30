import { Float32BufferAttribute, Vector3 } from 'three';
import type { Vec3 } from '../../shared/manifest.ts';
import type { MaterialName } from '../../shared/materials.ts';
import { raw, rgb, type Builder } from './builder.ts';
import { fbm, rng } from './noise.ts';

/** Accumulates loose triangles with tint and sway weight. */
export class Soup {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; col: number[] = []; w: number[] = []; idx: number[] = [];
  vert(p: Vector3, n: Vector3, u: number, v: number, c: Vec3, w: number) { this.pos.push(p.x, p.y, p.z); this.nrm.push(n.x, n.y, n.z); this.uv.push(u, v); this.col.push(...c); this.w.push(w); return this.pos.length / 3 - 1; }
  /** Quad card: base centre, half-width vector, length vector. */
  card(base: Vector3, half: Vector3, len: Vector3, n: Vector3, c: Vec3, w0: number, w1: number) {
    const v = new Vector3();
    const a = this.vert(v.copy(base).sub(half), n, 0, 0, c, w0), b = this.vert(v.copy(base).add(half), n, 1, 0, c, w0);
    const d = this.vert(v.copy(base).add(half).add(len), n, 1, 1, c, w1), e = this.vert(v.copy(base).sub(half).add(len), n, 0, 1, c, w1);
    this.idx.push(a, b, d, a, d, e);
  }
  flush(b: Builder, mat: MaterialName, p: Vec3 = [0, 0, 0]) {
    if (!this.idx.length) return;
    const g = raw(this.pos, this.nrm, this.uv, this.idx);
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3)); g.setAttribute('weight', new Float32BufferAttribute(this.w, 1));
    b.add(g, mat, { p, uv: 'keep' });
  }
}
const UP = new Vector3(0, 1, 0);
const scaleC = (c: Vec3, k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];

export function palm(b: Builder, p: Vec3, o: { h?: number; lean?: Vec3; seed?: number; nuts?: boolean; solid?: boolean } = {}) {
  const r = rng(o.seed ?? Math.round(p[0] * 31 + p[2] * 57 + 999)), h = o.h ?? 6 + r() * 3, lean = o.lean ?? [(r() - 0.5) * 2.6, 0, (r() - 0.5) * 2.6];
  const pts: Vec3[] = [], rad: number[] = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12, k = t * t; pts.push([p[0] + lean[0] * k, p[1] - 0.3 + (h + 0.3) * t, p[2] + lean[2] * k]); rad.push(0.21 - 0.09 * t + (i === 0 ? 0.09 : 0) + (i % 2) * 0.008); }
  b.tube(pts, rad, 'bark', { sides: 9, tint: [0.95, 0.88, 0.78] });
  if (o.solid !== false) b.solidCyl(0.24, 2.6, { p });
  const top = new Vector3(...pts[12]), s = new Soup(), n = 17;
  for (let f = 0; f < n; f++) {
    const a = f * 2.399 + r() * 0.3, up = 1.05 - (f / n) * 1.55, L = 2.7 + r() * 0.8;
    const dir = new Vector3(Math.cos(a), 0, Math.sin(a)), side = new Vector3(-dir.z, 0, dir.x);
    const c = scaleC(rgb(f > 14 ? 0x9b8a45 : r() > 0.5 ? 0x5d8a35 : 0x4b7a2e), 0.8 + r() * 0.5);
    const at = (t: number) => top.clone().addScaledVector(dir, L * (t - 0.18 * t * t)).addScaledVector(UP, L * (up * t * 0.75 - 0.95 * t * t));
    b.tube([0, 0.25, 0.5, 0.75, 1].map((t) => at(t).toArray() as Vec3), [0.035, 0.026, 0.018, 0.011, 0.004], 'satin', { sides: 4, tint: scaleC(c, 1.1) });
    for (let i = 2; i < 30; i++) {
      const t = i / 30, q = at(t), fw = at(Math.min(1, t + 0.05)).sub(q).normalize(), len = 0.78 * Math.sin(Math.PI * Math.pow(t, 0.62)) + 0.1;
      for (const sg of [-1, 1]) {
        const d = side.clone().multiplyScalar(sg * 0.85).addScaledVector(fw, 0.55).addScaledVector(UP, -0.28 - r() * 0.35).normalize();
        const nn = new Vector3().crossVectors(d, fw).multiplyScalar(-sg).normalize(); if (nn.y < 0) nn.negate(); nn.addScaledVector(UP, 0.5).normalize();
        const w = 0.25 + t * 0.6, A = s.vert(q, nn, 0, 0, c, w * 0.8), mid = q.clone().addScaledVector(d, len * 0.4);
        const B = s.vert(mid.clone().addScaledVector(fw, 0.032), nn, 0, 0, c, w), C = s.vert(mid.addScaledVector(fw, -0.032), nn, 0, 0, scaleC(c, 0.8), w);
        const D = s.vert(q.clone().addScaledVector(d, len).addScaledVector(UP, -len * 0.18), nn, 0, 0, scaleC(c, 1.2), w * 1.15);
        s.idx.push(A, C, B, B, C, D);
      }
    }
  }
  s.flush(b, 'leaf');
  if (o.nuts !== false) for (let i = 0; i < 5; i++) b.sphere(0.12, 'satin', { p: [top.x + Math.cos(i * 1.3) * 0.2, top.y - 0.38, top.z + Math.sin(i * 1.3) * 0.2], tint: 0x7d8a3a, sides: 8, squash: 1.2 });
}

export function pine(b: Builder, p: Vec3, o: { h?: number; seed?: number; solid?: boolean; cheap?: boolean; snow?: number } = {}) {
  const r = rng(o.seed ?? Math.round(p[0] * 31 + p[2] * 57 + 999)), h = o.h ?? 7 + r() * 5, s = new Soup(), tiers = o.cheap ? 7 : 12;
  b.cyl(0.03, h * 0.024 + 0.04, h, 'bark', { p: [p[0], p[1] - 0.2, p[2]], sides: o.cheap ? 5 : 8, seg: 3 });
  if (o.solid !== false) b.solidCyl(0.25, 3, { p });
  const base = rgb(0xffffff);
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1), y = h * (0.16 + 0.8 * f), R = h * 0.24 * Math.pow(1 - f, 0.8) + 0.25, k = Math.max(4, Math.round((o.cheap ? 5 : 8) - f * 3));
    for (let i = 0; i < k; i++) {
      const a = (i / k) * 6.283 + t * 1.1 + r() * 0.5, d = new Vector3(Math.cos(a), 0, Math.sin(a)), L = R * (0.85 + r() * 0.35);
      const len = d.clone().multiplyScalar(L).addScaledVector(UP, -L * (0.42 - f * 0.55)), sd = new Vector3(-d.z, 0.1 * (r() - 0.5), d.x).multiplyScalar(L * 0.42);
      const n = d.clone().multiplyScalar(0.55).addScaledVector(UP, 0.85).normalize(), c = scaleC(base, 0.6 + r() * 0.4);
      const c2: Vec3 = o.snow && r() < o.snow ? [1, 1, 1] : c;
      s.card(new Vector3(p[0], p[1] + y, p[2]), sd, len, n, c2, 0.05, 0.8);
      if (!o.cheap) s.card(new Vector3(p[0], p[1] + y, p[2]), new Vector3(0, L * 0.26, 0).addScaledVector(sd, 0.2), len, n, scaleC(c, 0.8), 0.05, 0.8);
    }
  }
  s.flush(b, 'needlecard');
}

/** Branching tree with leaf cards: maple, cherry, or generic broadleaf by tint. */
export function tree(b: Builder, p: Vec3, o: { h?: number; seed?: number; leaf: number; leaf2?: number; spread?: number; density?: number; solid?: boolean; card?: number }) {
  const r = rng(o.seed ?? Math.round(p[0] * 31 + p[2] * 57 + 999)), h = o.h ?? 4.5, s = new Soup(), sp = o.spread ?? 1, tips: Vector3[] = [];
  const grow = (from: Vector3, dir: Vector3, len: number, rad: number, depth: number) => {
    const pts: Vec3[] = [from.toArray() as Vec3], rs = [rad], q = from.clone(), d = dir.clone();
    for (let i = 1; i <= 4; i++) { d.x += (r() - 0.5) * 0.5; d.z += (r() - 0.5) * 0.5; d.y += (r() - 0.4) * 0.25; d.normalize(); q.addScaledVector(d, len / 4); pts.push(q.toArray() as Vec3); rs.push(rad * (1 - i * 0.12)); if (depth <= 1) tips.push(q.clone()); }
    b.tube(pts, rs, 'bark', { sides: depth > 2 ? 8 : depth > 1 ? 4 : 3, tint: [0.75, 0.7, 0.66] });
    if (depth <= 0) return;
    const k = depth > 2 ? 4 : 3;
    for (let i = 0; i < k; i++) { const a = (i / k) * 6.283 + r() * 1.2; grow(q, new Vector3(Math.cos(a) * sp, 0.5 + r() * 0.35, Math.sin(a) * sp).normalize(), len * (0.62 + r() * 0.15), rs[4] * 0.68, depth - 1); }
  };
  grow(new Vector3(p[0], p[1] - 0.2, p[2]), new Vector3((r() - 0.5) * 0.3, 1, (r() - 0.5) * 0.3), h * 0.42, h * 0.032, 3);
  if (o.solid !== false) b.solidCyl(h * 0.05, 2.5, { p });
  const c = new Vector3(); for (const t of tips) c.add(t); c.divideScalar(tips.length); c.y -= h * 0.15;
  const c1 = rgb(o.leaf), c2 = rgb(o.leaf2 ?? o.leaf), size = o.card ?? h * 0.2;
  for (const t of tips) for (let i = 0; i < (o.density ?? 2); i++) {
    const q = t.clone().add(new Vector3(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5).multiplyScalar(size)), n = q.clone().sub(c).normalize().addScaledVector(UP, 0.35).normalize();
    const u = new Vector3(r() - 0.5, r() * 0.7 - 0.35, r() - 0.5).normalize(), w = new Vector3().crossVectors(u, new Vector3(r() - 0.5, r() * 0.4 + 0.4, r() - 0.5)).normalize(), k = r(), g = 0.75 + r() * 0.5;
    const col: Vec3 = [Math.min(1, (c1[0] + (c2[0] - c1[0]) * k) * g), Math.min(1, (c1[1] + (c2[1] - c1[1]) * k) * g), Math.min(1, (c1[2] + (c2[2] - c1[2]) * k) * g)];
    s.card(q.clone().addScaledVector(w, -size * 0.5), u.multiplyScalar(size * 0.5), w.multiplyScalar(size), n, col, 0.4, 0.8);
  }
  s.flush(b, 'leafcard');
}

export function bush(b: Builder, p: Vec3, R: number, leaf: number, o: { seed?: number; leaf2?: number; n?: number; squash?: number } = {}) {
  const r = rng(o.seed ?? Math.round(p[0] * 31 + p[2] * 57 + 999)), s = new Soup(), n = o.n ?? 26, c1 = rgb(leaf), c2 = rgb(o.leaf2 ?? leaf), sq = o.squash ?? 0.75;
  for (let i = 0; i < n; i++) {
    const y = r(), a = r() * 6.283, rr = Math.sqrt(1 - y * y), d = new Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr), q = new Vector3(p[0] + d.x * R * 0.72, p[1] + d.y * R * sq * 0.8, p[2] + d.z * R * 0.72);
    const u = new Vector3(-d.z, (r() - 0.5) * 0.6, d.x).normalize(), w = new Vector3().crossVectors(d, u).normalize().addScaledVector(d, 0.4 * (r() - 0.3)), z = R * 0.95, k = r(), g = 0.7 + r() * 0.5;
    s.card(q.addScaledVector(w, -z / 2), u.multiplyScalar(z / 2), w.multiplyScalar(z), d.clone().addScaledVector(UP, 0.3).normalize(), [0, 1, 2].map((j) => Math.min(1, (c1[j] + (c2[j] - c1[j]) * k) * g)) as Vec3, 0.15, 0.35);
  }
  s.flush(b, 'leafcard');
}

export function bamboo(b: Builder, p: Vec3, h: number, seed: number) {
  const r = rng(seed), lx = (r() - 0.5) * 1.2, lz = (r() - 0.5) * 1.2, pts: Vec3[] = [], rad: number[] = [], n = 9, s = new Soup();
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([p[0] + lx * t * t, p[1] - 0.2 + h * t, p[2] + lz * t * t]); rad.push(0.045 * (1 - t * 0.6) + (i % 2) * 0.003); }
  b.tube(pts, rad, 'satin', { sides: 6, tint: [0.3 + r() * 0.16, 0.42 + r() * 0.1, 0.14] });
  const leaf = rgb(0x93b04e);
  for (let i = 4; i <= n; i++) for (let j = 0; j < 3; j++) {
    const a = r() * 6.283, d = new Vector3(Math.cos(a), -0.15, Math.sin(a)), q = new Vector3(...pts[i]), z = 0.8 + r() * 0.4;
    s.card(q, new Vector3(-d.z, 0.4, d.x).multiplyScalar(z * 0.4), d.clone().multiplyScalar(z), d.clone().addScaledVector(UP, 1).normalize(), scaleC(leaf, 0.7 + r() * 0.6), 0.5, 1);
  }
  s.flush(b, 'leafcard');
}

/** Scatters crossed grass cards where `ok` allows; returns the count. */
export function grass(b: Builder, area: [number, number, number, number], n: number, o: { size?: number; tint?: number; seed?: number; ok?: (x: number, z: number) => boolean; clump?: number } = {}) {
  const r = rng(o.seed ?? 5), s = new Soup(), size = o.size ?? 0.5, t = rgb(o.tint ?? 0xffffff);
  for (let i = 0; i < n; i++) {
    const x = area[0] + r() * (area[2] - area[0]), z = area[1] + r() * (area[3] - area[1]);
    if (o.ok && !o.ok(x, z)) continue;
    if (fbm(x * 0.35 + 50, z * 0.35 + 50, 3) < (o.clump ?? 0.45)) continue;
    const y = b.heightAt(x, z) - 0.03, k = size * (0.6 + r() * 0.8), a = r() * 3.14, c = scaleC(t, 0.7 + r() * 0.3), nn = new Vector3((r() - 0.5) * 0.4, 1, (r() - 0.5) * 0.4).normalize();
    for (let j = 0; j < 2; j++) { const q = a + j * 1.57; s.card(new Vector3(x, y, z), new Vector3(Math.cos(q), 0, Math.sin(q)).multiplyScalar(k * 0.6), new Vector3((r() - 0.5) * 0.15, k, (r() - 0.5) * 0.15), nn, c, 0, 0.7); }
  }
  s.flush(b, 'grasscard');
}

/** Broad arching leaves in a pot or in the ground. */
export function leafy(b: Builder, p: Vec3, R: number, n: number, tint: number, seed = 3, width = 0.13) {
  const r = rng(seed), s = new Soup(), c0 = rgb(tint);
  for (let i = 0; i < n; i++) {
    const a = i * 2.399 + r() * 0.4, up = 0.9 + r() * 1.1, L = R * (0.75 + r() * 0.4), d = new Vector3(Math.cos(a), 0, Math.sin(a)), sd = new Vector3(-d.z, 0, d.x), c = scaleC(c0, 0.7 + r() * 0.7); let prev = [-1, -1, -1];
    for (let k = 0; k <= 7; k++) {
      const t = k / 7, q = new Vector3(...p).addScaledVector(d, L * t).addScaledVector(UP, L * (up * t * 1.3 - 1.35 * t * t)), w = L * width * Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.92)), nn = UP.clone().addScaledVector(d, t * 0.9 - 0.4).normalize();
      const A = s.vert(q.clone().addScaledVector(sd, -w).addScaledVector(UP, w * 0.35), nn, 0, 0, c, t * 0.4), M = s.vert(q, nn, 0, 0, scaleC(c, 0.75), t * 0.4), B = s.vert(q.clone().addScaledVector(sd, w).addScaledVector(UP, w * 0.35), nn, 0, 0, c, t * 0.4);
      if (k) s.idx.push(prev[0], prev[1], A, A, prev[1], M, prev[1], prev[2], M, M, prev[2], B);
      prev = [A, M, B];
    }
  }
  s.flush(b, 'leaf');
}
