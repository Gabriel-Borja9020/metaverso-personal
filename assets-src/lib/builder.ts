import {
  BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Euler, IcosahedronGeometry, LatheGeometry, Matrix3, Matrix4, PlaneGeometry,
  Quaternion, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MATERIALS, type MaterialDef, type MaterialName } from '../../shared/materials.ts';
import type { ActDef, ColliderDef, EffectDef, LampDef, PortalDef, PropDef, SkyDef, SoundDef, Vec3, WaterDef, WorldId, WorldManifest } from '../../shared/manifest.ts';
import type { BakeLight } from './bake.ts';
import { fbm, rng } from './noise.ts';

export interface Part {
  mat: MaterialName; def: MaterialDef; mean: Vec3;
  pos: Float32Array; nrm: Float32Array; uv: Float32Array; tint: Float32Array; weight: Float32Array; idx: Uint32Array;
}
export interface Opt {
  /** Position: x/z centre, y is the underside of the shape. */
  p?: Vec3;
  /** Yaw, or Euler XYZ, applied about p. */
  r?: number | Vec3;
  tint?: Vec3 | number;
  /** Subdivision size in metres; finer means sharper baked light. */
  seg?: number;
  round?: number;
  solid?: boolean;
  /** Turn the texture 90 degrees. */
  turn?: boolean;
  uv?: 'box' | 'keep';
  uvScale?: number;
  /** Blend or sway weight. */
  w?: number | ((x: number, y: number, z: number) => number);
}
type Sink = { parts: Part[]; act?: string };

/** sRGB hex to linear tint. */
export function rgb(h: number | Vec3): Vec3 {
  if (typeof h !== 'number') return h;
  return [h >> 16, (h >> 8) & 255, h & 255].map((v) => Math.pow(v / 255, 2.2)) as Vec3;
}

export class Builder {
  statics: Sink = { parts: [] };
  models = new Map<string, Sink>();
  actSinks = new Map<string, Sink>();
  waterGeo = new Map<string, Part>();
  colliders: ColliderDef[] = [];
  props: PropDef[] = [];
  acts: ActDef[] = [];
  lamps: LampDef[] = [];
  effects: EffectDef[] = [];
  waters: WaterDef[] = [];
  sounds: SoundDef[] = [];
  portals: PortalDef[] = [];
  lights: BakeLight[] = [];
  ground = true;
  terrainDef?: WorldManifest['terrain'];
  heightAt: (x: number, z: number) => number = () => 0;
  private sink: Sink = this.statics;
  private m = new Matrix4();
  private modelInfo = new Map<string, Omit<PropDef, 'id' | 'p' | 'yaw' | 'model'>>();
  means: Record<string, Vec3>;
  private uvSeed = 1;

  constructor(means: Record<string, Vec3>) { this.means = means; }

  private local(o: { p?: Vec3; r?: number | Vec3 }) {
    const r = o.r ?? 0, e = typeof r === 'number' ? new Euler(0, r, 0) : new Euler(...r);
    return new Matrix4().compose(new Vector3(...(o.p ?? [0, 0, 0])), new Quaternion().setFromEuler(e), new Vector3(1, 1, 1));
  }
  /** Runs `fn` with everything placed relative to p / r. */
  at(p: Vec3, r: number | Vec3, fn: () => void) {
    const old = this.m; this.m = old.clone().multiply(this.local({ p, r })); fn(); this.m = old;
  }
  world(p: Vec3): Vec3 { return new Vector3(...p).applyMatrix4(this.m).toArray() as Vec3; }
  /** Drops p onto the terrain. */
  g(x: number, z: number, dy = 0): Vec3 { return [x, this.heightAt(x, z) + dy, z]; }

  add(geo: BufferGeometry, mat: MaterialName, o: Opt = {}) {
    const def: MaterialDef = MATERIALS[mat];
    const uvMode = o.uv ?? (def.card || !def.tex ? 'keep' : 'box');
    if (!geo.index) geo = mergeVertices(geo);
    const M = this.m.clone().multiply(this.local(o)), NM = new Matrix3().getNormalMatrix(M);
    const P = geo.attributes.position, Nn = geo.attributes.normal, U = geo.attributes.uv, n = P.count;
    const part: Part = {
      mat, def, mean: def.tex && !def.color ? (this.means[def.tex] ?? [0.5, 0.5, 0.5]) : (def.color ?? [0.5, 0.5, 0.5]),
      pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), uv: new Float32Array(n * 2), tint: new Float32Array(n * 3), weight: new Float32Array(n),
      idx: new Uint32Array(geo.index!.array),
    };
    const tint = rgb(o.tint ?? [1, 1, 1]), T = geo.attributes.color, W = geo.attributes.weight;
    const v = new Vector3(), q = new Vector3(), k = (o.uvScale ?? 1) / def.scale;
    const ou = ((this.uvSeed * 0.618) % 1) * 1, ov = ((this.uvSeed++ * 0.755) % 1) * 1;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(P, i); q.fromBufferAttribute(Nn, i);
      if (uvMode === 'box') {
        const ax = Math.abs(q.x), ay = Math.abs(q.y), az = Math.abs(q.z);
        let a: number, b: number;
        if (ay >= ax && ay >= az) { a = v.x; b = v.z; } else if (ax > az) { a = v.z; b = -v.y; } else { a = v.x; b = -v.y; }
        if (o.turn) [a, b] = [b, a];
        part.uv[i * 2] = a * k + ou; part.uv[i * 2 + 1] = b * k + ov;
      } else if (U) { part.uv[i * 2] = U.getX(i) * (def.card || !def.tex ? 1 : k * def.scale); part.uv[i * 2 + 1] = 1 - U.getY(i); }
      v.applyMatrix4(M).toArray(part.pos, i * 3);
      q.applyMatrix3(NM).normalize().toArray(part.nrm, i * 3);
      for (let c = 0; c < 3; c++) part.tint[i * 3 + c] = Math.min(1, tint[c] * (T ? T.getComponent(i, c) : 1));
      part.weight[i] = W ? W.getX(i) : typeof o.w === 'function' ? o.w(v.x, v.y, v.z) : (o.w ?? 0);
    }
    this.sink.parts.push(part);
    return part;
  }

  /** Collider for a box whose underside is centred on p. */
  solidBox(size: Vec3, o: { p?: Vec3; r?: number | Vec3 } = {}) {
    const M = this.m.clone().multiply(this.local(o)).multiply(new Matrix4().makeTranslation(0, size[1] / 2, 0));
    const p = new Vector3(), q = new Quaternion(); M.decompose(p, q, new Vector3());
    this.colliders.push({ shape: 'box', size: [size[0] / 2, size[1] / 2, size[2] / 2], p: p.toArray() as Vec3, q: q.toArray() as ColliderDef['q'], act: this.sink.act });
  }
  solidCyl(r: number, h: number, o: { p?: Vec3; r?: number | Vec3 } = {}) {
    this.solidBox([1, h, 1], o);
    const c = this.colliders.at(-1)!; c.shape = 'cylinder'; c.size = [r, h / 2, 0];
  }

  box(size: Vec3, mat: MaterialName, o: Opt = {}) {
    const [w, h, d] = size, s = o.seg ?? 1.2, n = (x: number) => Math.max(1, Math.round(x / s));
    const geo = o.round
      ? new RoundedBoxGeometry(w, h, d, o.round > 0.04 ? 3 : 1, Math.min(o.round, w / 2.01, h / 2.01, d / 2.01))
      : new BoxGeometry(w, h, d, n(w), n(h), n(d));
    this.add(geo.translate(0, h / 2, 0), mat, o);
    if (o.solid) this.solidBox(size, o);
  }
  cyl(rTop: number, rBot: number, h: number, mat: MaterialName, o: Opt & { sides?: number; open?: boolean } = {}) {
    const sides = o.sides ?? 20, seg = Math.max(1, Math.round(h / (o.seg ?? 1.2))), R = Math.max(rTop, rBot);
    const geo = new CylinderGeometry(rTop, rBot, h, sides, seg, o.open ?? false).translate(0, h / 2, 0);
    if (o.uv !== 'keep' && MATERIALS[mat] && 'tex' in MATERIALS[mat]) {
      // Wrap a whole number of repeats around the side; caps are projected.
      const def: MaterialDef = MATERIALS[mat], N = geo.attributes.normal, U = geo.attributes.uv, P = geo.attributes.position;
      const around = Math.max(1, Math.round((Math.PI * 2 * R) / def.scale));
      for (let i = 0; i < P.count; i++) {
        if (Math.abs(N.getY(i)) > 0.95) U.setXY(i, P.getX(i) / def.scale, 1 - P.getZ(i) / def.scale);
        else { const u = U.getX(i) * around, v = P.getY(i) / def.scale; if (o.turn) U.setXY(i, v, 1 - u); else U.setXY(i, u, v); }
      }
      this.add(geo, mat, { ...o, uv: 'keep' });
    } else this.add(geo, mat, o);
    if (o.solid) this.solidCyl(R, h, o);
  }
  sphere(r: number, mat: MaterialName, o: Opt & { sides?: number; squash?: number } = {}) {
    const s = o.sides ?? 20;
    this.add(new SphereGeometry(r, s, Math.round(s * 0.7)).scale(1, o.squash ?? 1, 1).translate(0, r * (o.squash ?? 1), 0), mat, o);
  }
  torus(R: number, r: number, mat: MaterialName, o: Opt & { arc?: number; sides?: number } = {}) {
    this.add(new TorusGeometry(R, r, 10, o.sides ?? 40, o.arc ?? Math.PI * 2), mat, o);
  }
  /** Surface of revolution from [radius, height] pairs. */
  lathe(pts: [number, number][], mat: MaterialName, o: Opt & { sides?: number } = {}) {
    this.add(new LatheGeometry(pts.map((p) => new Vector2(...p)), o.sides ?? 24), mat, o);
  }
  /** Upright quad, bottom centred on p. */
  quad(w: number, h: number, mat: MaterialName, o: Opt = {}) {
    const s = o.seg ?? 9; this.add(new PlaneGeometry(w, h, Math.max(1, Math.round(w / s)), Math.max(1, Math.round(h / s))).translate(0, h / 2, 0), mat, o);
  }
  floor(w: number, d: number, mat: MaterialName, o: Opt = {}) {
    const s = o.seg ?? 0.5; this.add(new PlaneGeometry(w, d, Math.max(1, Math.round(w / s)), Math.max(1, Math.round(d / s))).rotateX(-Math.PI / 2), mat, o);
  }
  /** Tube through points with per-point radius; good for trunks, ropes and pipes. */
  tube(pts: Vec3[], radii: number | number[], mat: MaterialName, o: Opt & { sides?: number } = {}) {
    const sides = o.sides ?? 8, n = pts.length, pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
    const P = pts.map((p) => new Vector3(...p)), ref = new Vector3(0.31, 0.2, 0.93), t = new Vector3(), a = new Vector3(), b = new Vector3();
    const def: MaterialDef = MATERIALS[mat]; let len = 0;
    const r0 = typeof radii === 'number' ? radii : radii[0], around = Math.max(1, Math.round((6.28 * r0) / def.scale));
    for (let i = 0; i < n; i++) {
      t.subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
      a.crossVectors(ref, t).normalize(); b.crossVectors(t, a);
      const r = typeof radii === 'number' ? radii : radii[i];
      if (i) len += P[i].distanceTo(P[i - 1]);
      for (let j = 0; j <= sides; j++) {
        const f = (j / sides) * Math.PI * 2, c = Math.cos(f), s = Math.sin(f);
        const nx = a.x * c + b.x * s, ny = a.y * c + b.y * s, nz = a.z * c + b.z * s;
        pos.push(P[i].x + nx * r, P[i].y + ny * r, P[i].z + nz * r); nrm.push(nx, ny, nz);
        const u = (j / sides) * around, v = len / def.scale;
        if (o.turn) uv.push(v, 1 - u); else uv.push(u, 1 - v);
        if (i && j) { const k = i * (sides + 1) + j; idx.push(k - sides - 2, k - sides - 1, k - 1, k - 1, k - sides - 1, k); }
      }
    }
    this.add(raw(pos, nrm, uv, idx), mat, { ...o, uv: 'keep' });
  }
  /** Weathered boulder; collider approximated by an upright cylinder when solid. */
  rock(p: Vec3, size: Vec3, o: Opt & { seed?: number; detail?: number; mat?: MaterialName } = {}) {
    const seed = o.seed ?? Math.round((p[0] * 7.3 + p[2] * 13.7) * 10), v = new Vector3();
    let g: BufferGeometry = new IcosahedronGeometry(1, o.detail ?? 4); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-4);
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      const n = fbm(v.x * 1.2 + 9 + seed, v.y * 1.2 + v.z * 0.9 + 9, 5, 0, 0, seed & 1023), r = 0.62 + n * 0.75;
      const flat = v.y < -0.25 ? 0.6 : 1; P.setXYZ(i, v.x * r * size[0], v.y * r * size[1] * flat, v.z * r * size[2]);
    }
    g.computeVertexNormals();
    this.add(g, o.mat ?? 'rock', { ...o, p, uv: 'box' });
    if (o.solid !== false) this.solidCyl(Math.min(size[0], size[2]) * 0.85, size[1] * 1.7, { p: [p[0], p[1] - size[1] * 0.85, p[2]] });
  }

  /** Terrain mesh, denser near the centre, plus a matching physics height field. */
  terrain(mat: MaterialName, h: (x: number, z: number) => number, o: { size: number; n?: number; focus?: number; phys?: number; w?: (x: number, z: number, slope: number) => number; tint?: (x: number, z: number) => Vec3; center?: [number, number] }) {
    this.heightAt = h;
    const n = o.n ?? 130, half = o.size / 2, f = o.focus ?? 1.6, [cx, cz] = o.center ?? [0, 0];
    const at = (i: number) => { const t = (i / n) * 2 - 1; return Math.sign(t) * Math.pow(Math.abs(t), f) * half; };
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], w: number[] = [], col: number[] = [], idx: number[] = [], N = new Vector3(), S = MATERIALS[mat].scale;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const x = at(i) + cx, z = at(j) + cz, e = 0.25; pos.push(x, h(x, z), z);
      N.set(h(x - e, z) - h(x + e, z), 2 * e, h(x, z - e) - h(x, z + e)).normalize(); nrm.push(N.x, N.y, N.z);
      uv.push(x / S, 1 - z / S); w.push(o.w ? o.w(x, z, 1 - N.y) : 0); col.push(...(o.tint ? o.tint(x, z) : [1, 1, 1]));
      if (i && j) { const k = j * (n + 1) + i, a = k - n - 2, b = k - n - 1, c = k - 1; idx.push(a, c, b, b, c, k); }
    }
    const g = raw(pos, nrm, uv, idx); g.setAttribute('weight', attr(w, 1)); g.setAttribute('color', attr(col, 3));
    this.add(g, mat, { uv: 'keep' });
    const ps = o.phys ?? 80, pn = 80, heights: number[] = [];
    for (let i = 0; i <= pn; i++) for (let j = 0; j <= pn; j++) heights.push(+h((i / pn - 0.5) * ps, (j / pn - 0.5) * ps).toFixed(3));
    this.terrainDef = { size: ps, n: pn, heights };
  }

  /** Water sheet whose vertices know how deep the ground is beneath them. */
  water(def: Omit<WaterDef, 'rect'>, w: number, d: number, p: [number, number], depth: (x: number, z: number) => number, seg = 1, inside?: (x: number, z: number) => boolean) {
    const nx = Math.round(w / seg), nz = Math.round(d / seg), g = new PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2).translate(p[0], def.y, p[1]);
    const P = g.attributes.position, c: number[] = [];
    for (let i = 0; i < P.count; i++) c.push(Math.min(1, Math.max(0, depth(P.getX(i), P.getZ(i)) / 4)), 0, 0);
    if (inside) {
      const ix = g.index!.array, keep: number[] = [];
      for (let i = 0; i < ix.length; i += 3) if ([0, 1, 2].some((k) => inside(P.getX(ix[i + k]), P.getZ(ix[i + k])))) keep.push(ix[i], ix[i + 1], ix[i + 2]);
      g.setIndex(keep);
    }
    g.setAttribute('color', attr(c, 3));
    const s: Sink = { parts: [] }, old = this.sink; this.sink = s; this.add(g, 'water'); this.sink = old;
    this.waterGeo.set(def.id, s.parts[0]);
    this.waters.push({ ...def, rect: [p[0] - w / 2, p[1] - d / 2, p[0] + w / 2, p[1] + d / 2] });
  }

  /** Declares a movable object; geometry is built around the origin. */
  model(name: string, info: { label: string; shape: PropDef['shape']; size: Vec3; offset?: Vec3; mass: number; gravity?: number }, fn: () => void) {
    if (this.models.has(name)) return;
    const old = this.sink, m = this.m, s: Sink = { parts: [] };
    this.sink = s; this.m = new Matrix4(); const nc = this.colliders.length; fn(); this.colliders.length = nc; this.sink = old; this.m = m;
    this.models.set(name, s);
    this.modelInfo.set(name, { label: info.label, shape: info.shape, size: info.size, offset: info.offset ?? [0, info.shape === 'sphere' ? info.size[0] : info.size[1], 0], mass: info.mass, gravity: info.gravity ?? 1 });
  }
  prop(model: string, p: Vec3, yaw = 0) {
    const i = this.modelInfo.get(model); if (!i) throw new Error('unknown model ' + model);
    const e = new Euler().setFromRotationMatrix(this.m, 'YXZ');
    this.props.push({ id: model + this.props.length, model, p: this.world(p), yaw: yaw + e.y, ...i });
  }
  /** Interactive part pivoting about p; geometry inside fn is relative to p. */
  act(id: string, label: string, p: Vec3, motion: ActDef['motion'], o: { on?: boolean; links?: string[]; sound?: ActDef['sound']; glow?: boolean; r?: number }, fn: () => void) {
    const old = this.sink, s: Sink = { parts: [], act: id };
    this.sink = s; this.at(p, o.r ?? 0, fn); this.sink = old;
    this.actSinks.set(id, s);
    // Motion axes are authored locally; rotate them into world space.
    const M = this.m.clone().multiply(this.local({ p, r: o.r })), rot = (a: Vec3) => new Vector3(...a).transformDirection(M).toArray() as Vec3;
    const mo = { ...motion };
    if ('axis' in mo) mo.axis = rot(mo.axis);
    if (mo.type === 'slide') { const l = Math.hypot(...mo.offset); mo.offset = rot(mo.offset).map((x) => x * l) as Vec3; }
    this.acts.push({ id, label, p: this.world(p), motion: mo, on: o.on ?? false, links: o.links ?? [], sound: o.sound, glow: o.glow ?? false });
  }

  light(p: Vec3, color: Vec3, intensity: number, r = 0.12, range = 14) { this.lights.push({ p: this.world(p), color, intensity, r, range }); }
  lamp(id: string, p: Vec3, color: Vec3, intensity: number, distance: number, on = true, flicker = false) { this.lamps.push({ id, p: this.world(p), color, intensity, distance, on, flicker }); }
  effect(e: EffectDef) { this.effects.push({ ...e, p: this.world(e.p) }); }
  sound(kind: SoundDef['kind'], gain: number, p?: Vec3, radius?: number, link?: string) { this.sounds.push({ kind, gain, p: p && this.world(p), radius, link }); }
  portal(to: WorldId, p: Vec3, yaw: number, w = 1.7, h = 2.7) {
    const e = new Euler().setFromRotationMatrix(this.m, 'YXZ'); this.portals.push({ to, p: this.world(p), yaw: yaw + e.y, w, h });
  }
}

const attr = (a: number[], n: number) => { const g = new BufferGeometry(); g.setAttribute('a', new Float32BufferAttribute(a, n)); return g.attributes.a; };
export function raw(pos: number[], nrm: number[], uv: number[], idx: number[]) {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx); return g;
}

export interface WorldSource {
  id: WorldId; sky: SkyDef; exposure: number; envIntensity: number;
  spawn: { p: Vec3; yaw: number }; shadow: { center: Vec3; radius: number };
  probes: { min: Vec3; max: Vec3; step: number };
  build(b: Builder): void;
}
export { rng };
