import {
  Box3, type BufferGeometry, type Camera, DirectionalLight, FogExp2, Group, type Material, Mesh, type Object3D, PointLight, Quaternion, Scene, Vector3, type WebGLRenderer, Color,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { ActDef, LampDef, PropDef, WorldId, WorldManifest } from '../../shared/manifest.ts';
import type { MaterialName } from '../../shared/materials.ts';
import { GROUP, Physics, RAPIER } from '../physics/Physics.ts';
import { createEffect, type Effect } from './effects.ts';
import { type DynamicMaterial, type MaterialLibrary, shared } from './materials.ts';
import { Portal } from './portal.ts';
import { Sky } from './sky.ts';
import { Water } from './water.ts';

export interface Prop { kind: 'prop'; def: PropDef; object: Group; body: RAPIER.RigidBody; collider: RAPIER.Collider; materials: DynamicMaterial[]; held: boolean; wet: boolean; still: number; radius: number }
export interface Act { kind: 'act'; def: ActDef; object: Group; body: RAPIER.RigidBody; materials: DynamicMaterial[]; on: boolean; k: number; vel: number; phase: number; base: { p: Vector3; q: Quaternion }; radius: number; center: Vector3 }
export type Target = Prop | Act;
export type WorldEvent = { type: 'impact'; p: Vector3; strength: number } | { type: 'splash'; p: Vector3; strength: number } | { type: 'toggle'; act: Act };

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/** One loaded environment: visuals, physics and interactive state. */
export class World {
  readonly scene = new Scene();
  readonly physics = new Physics();
  readonly props: Prop[] = [];
  readonly acts: Act[] = [];
  readonly portals: Portal[] = [];
  readonly effects = new Map<string, Effect>();
  readonly waters: Water[] = [];
  /** collider handle -> interactive thing */
  readonly targets = new Map<number, Target>();
  onEvent: (e: WorldEvent) => void = () => {};
  readonly manifest: WorldManifest;
  readonly sky: Sky;
  readonly sun: DirectionalLight | null = null;
  private lamps = new Map<string, { light: PointLight; def: LampDef; k: number; on: boolean }>();
  private geometries = new Set<BufferGeometry>();
  private events = new RAPIER.EventQueue(true);
  private shadowDirty = 2;
  private shadowSkip = 0;
  private tmp = { v: new Vector3(), q: new Quaternion(), c: new Vector3() };

  static async load(id: WorldId, renderer: WebGLRenderer, lib: MaterialLibrary, onProgress: (f: number) => void) {
    const base = import.meta.env.BASE_URL + 'worlds/' + id;
    const [man, gltf] = await Promise.all([
      fetch(base + '.json').then((r) => { if (!r.ok) throw new Error(`World "${id}" is missing (${r.status}). Run "npm run assets".`); return r.json() as Promise<WorldManifest>; }),
      loader.loadAsync(base + '.glb', (e) => e.total && onProgress((e.loaded / e.total) * 0.7)),
    ]);
    const w = new World(man, renderer);
    await w.build(gltf, lib);
    onProgress(1);
    return w;
  }

  private constructor(m: WorldManifest, renderer: WebGLRenderer) {
    this.manifest = m;
    this.sky = new Sky(renderer, m.sky);
    this.scene.background = this.sky.background.texture;
    this.scene.environment = this.sky.environment.texture;
    this.scene.environmentIntensity = m.envIntensity;
    if (m.sky.fog > 0) this.scene.fog = new FogExp2(Sky.fog(m.sky), m.sky.fog);
    shared.uSkyE.value = m.skyE;
    if (m.sky.sunIntensity > 0) {
      const s = new DirectionalLight(new Color(...m.sky.sunColor), m.sky.sunIntensity), { center, radius } = m.shadow, d = new Vector3(...m.sky.sunDir).normalize();
      s.position.set(...center).addScaledVector(d, 70); s.target.position.set(...center);
      s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.autoUpdate = false; s.shadow.needsUpdate = true; s.shadow.bias = -0.0006; s.shadow.normalBias = 0.035; s.shadow.radius = 1.6;
      Object.assign(s.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 1, far: 150 });
      this.scene.add(s, s.target); this.sun = s;
    }
    this.physics.addStatics(m);
  }

  private async build(gltf: GLTF, lib: MaterialLibrary) {
    const m = this.manifest, models = new Map<string, Mesh[]>(), actMeshes = new Map<string, Mesh[]>(), jobs: Promise<void>[] = [];
    const meshes: Mesh[] = []; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse((o) => { if ((o as Mesh).isMesh) meshes.push(o as Mesh); });
    const push = (map: Map<string, Mesh[]>, k: string, v: Mesh) => { const a = map.get(k); if (a) a.push(v); else map.set(k, [v]); };
    for (const mesh of meshes) {
      const { k, id, m: mat } = mesh.userData as { k: string; id: string; m: MaterialName };
      this.geometries.add(mesh.geometry); mesh.removeFromParent();
      (mesh.material as Material).dispose();
      if (k === 'static') {
        jobs.push(lib.static(mat).then((x) => { mesh.material = x; const soft = mat.startsWith('glow') || mat === 'glass' || mat === 'skyline'; mesh.castShadow = !soft; mesh.receiveShadow = true; if (mat === 'skyline') mesh.renderOrder = -1; if (mat === 'glass') mesh.renderOrder = 2; }));
        this.scene.add(mesh); mesh.updateMatrixWorld(true); mesh.matrixAutoUpdate = false;
      } else if (k === 'model') push(models, id, mesh); else if (k === 'act') push(actMeshes, id, mesh);
      else if (k === 'water') { const w = new Water(mesh, m.waters.find((x) => x.id === id)!, m.sky, this.sky.background.texture, Sky.fog(m.sky), m.waters.find((x) => x.id === id)!.foam ? 1 : Math.min(1, m.envIntensity)); this.waters.push(w); this.scene.add(mesh); }
    }
    const instance = async (src: Mesh[]) => {
      const g = new Group(), materials: DynamicMaterial[] = [];
      for (const s of src) { const mt = await lib.dynamic(s.userData.m as MaterialName); const c = new Mesh(s.geometry, mt); c.position.copy(s.position); c.quaternion.copy(s.quaternion); c.scale.copy(s.scale); c.castShadow = !(s.userData.m as string).startsWith('glow') && !mt.transparent; c.receiveShadow = true; g.add(c); materials.push(mt); }
      return { g, materials };
    };
    for (const d of m.props) jobs.push((async () => {
      const { g, materials } = await instance(models.get(d.model)!), { body, col } = this.physics.addProp(d);
      col.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS); col.setContactForceEventThreshold(d.mass * 45);
      const p: Prop = { kind: 'prop', def: d, object: g, body, collider: col, materials, held: false, wet: false, still: 0, radius: d.shape === 'box' ? Math.hypot(...d.size) : Math.max(d.size[0], d.size[1]) };
      Physics.sync(g, body); this.scene.add(g); this.props.push(p); this.targets.set(col.handle, p); this.probe(p, p.object.position);
    })());
    for (const d of m.acts) jobs.push((async () => {
      const { g, materials } = await instance(actMeshes.get(d.id) ?? []);
      g.position.set(...d.p); this.scene.add(g); g.updateMatrixWorld(true);
      const box = new Box3().setFromObject(g), c = box.getCenter(new Vector3()), s = box.getSize(new Vector3()).multiplyScalar(0.5).addScalar(0.03);
      const body = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(...d.p));
      const a: Act = { kind: 'act', def: d, object: g, body, materials, on: d.on, k: d.on ? 1 : 0, vel: 0, phase: 0, base: { p: g.position.clone(), q: g.quaternion.clone() }, radius: s.length(), center: c };
      const pick = this.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(s.x, s.y, s.z).setTranslation(c.x - d.p[0], c.y - d.p[1], c.z - d.p[2]).setSensor(true), body);
      this.targets.set(pick.handle, a);
      for (const cd of m.colliders) if (cd.act === d.id) { const col = this.physics.world.createCollider(this.physics.desc(cd).setTranslation(cd.p[0] - d.p[0], cd.p[1] - d.p[1], cd.p[2] - d.p[2]).setRotation({ x: cd.q[0], y: cd.q[1], z: cd.q[2], w: cd.q[3] }).setCollisionGroups(GROUP.world), body); this.targets.set(col.handle, a); }
      this.acts.push(a); this.probe(a, c); this.pose(a);
      if (d.glow) for (const mt of materials) mt.userData.glow.value = d.on ? 1 : 0.02;
    })());
    for (const e of m.effects) { const fx = createEffect(e); this.effects.set(e.id, fx); this.scene.add(fx.object); }
    for (const l of m.lamps) { const light = new PointLight(new Color(...l.color), l.on ? l.intensity : 0, l.distance, 1.8); light.position.set(...l.p); this.scene.add(light); this.lamps.set(l.id, { light, def: l, k: l.on ? 1 : 0, on: l.on }); }
    for (const p of m.portals) { const portal = new Portal(p); this.portals.push(portal); this.scene.add(portal.mesh); }
    await Promise.all(jobs);
    for (const a of this.acts) if (a.def.links.length) this.link(a);
    this.physics.world.step();
  }

  /** Lights a movable object from the baked probe grid. */
  private probe(t: Target, at: Vector3) {
    const { min, step, n, data } = this.manifest.probes, f = [at.x, at.y, at.z].map((v, i) => Math.min(n[i] - 1.001, Math.max(0, (v - min[i]) / step[i])));
    const i = f.map(Math.floor), r = f.map((v, k) => v - i[k]), out = this.tmp.c.set(0, 0, 0); let sum = 0;
    for (let c = 0; c < 8; c++) {
      const x = c & 1, y = (c >> 1) & 1, z = c >> 2, k = (((i[1] + y) * n[2] + i[2] + z) * n[0] + i[0] + x) * 3;
      const e = data[k] + data[k + 1] + data[k + 2];
      // Probes buried in walls or ground are black; leave them out.
      const w = (x ? r[0] : 1 - r[0]) * (y ? r[1] : 1 - r[1]) * (z ? r[2] : 1 - r[2]) * (e < 0.02 ? 0.02 : 1);
      out.x += data[k] * w; out.y += data[k + 1] * w; out.z += data[k + 2] * w; sum += w;
    }
    out.divideScalar(Math.max(1e-4, sum));
    for (const m of t.materials) m.userData.probe.value.copy(out);
  }

  setHover(t: Target | null, v: number) { if (t) for (const m of t.materials) m.userData.hover.value = v; }

  toggle(a: Act) {
    const mo = a.def.motion;
    if (mo.type === 'swing') a.vel += a.vel >= 0 ? 2.4 : -2.4;
    if (mo.type !== 'swing' || a.def.links.length) a.on = !a.on;
    if (a.def.glow) for (const m of a.materials) m.userData.glow.value = a.on ? 1 : 0.02;
    this.link(a); this.onEvent({ type: 'toggle', act: a });
  }
  private link(a: Act) {
    for (const id of a.def.links) {
      this.effects.get(id)?.set(a.on);
      const l = this.lamps.get(id); if (l) l.on = a.on;
      for (const w of this.waters) if (w.def.jets === id) w.setJets(a.on);
    }
  }
  /** Is a switchable lamp, effect or part currently on? */
  isOn(id: string) { const a = this.acts.find((x) => x.def.links.includes(id) || x.def.id === id); return a ? a.on : true; }

  private pose(a: Act) {
    const mo = a.def.motion, o = a.object, q = this.tmp.q;
    if (mo.type === 'slide') o.position.copy(a.base.p).addScaledVector(this.tmp.v.set(...mo.offset), a.k * a.k * (3 - 2 * a.k));
    else if (mo.type === 'hinge') o.quaternion.copy(q.setFromAxisAngle(this.tmp.v.set(...mo.axis), mo.angle * a.k * a.k * (3 - 2 * a.k))).multiply(a.base.q);
    else if (mo.type === 'swing' || mo.type === 'spin') o.quaternion.copy(q.setFromAxisAngle(this.tmp.v.set(...mo.axis), a.phase)).multiply(a.base.q);
    else return;
    a.body.setNextKinematicTranslation(o.position); a.body.setNextKinematicRotation(o.quaternion);
  }

  private step(dt: number) {
    for (const a of this.acts) {
      const mo = a.def.motion;
      if (mo.type === 'hinge' || mo.type === 'slide') { const to = a.on ? 1 : 0; if (a.k !== to) { a.k = to > a.k ? Math.min(1, a.k + dt * 1.5) : Math.max(0, a.k - dt * 1.5); this.pose(a); this.shadowDirty = 2; } }
      else if (mo.type === 'swing') { if (Math.abs(a.vel) + Math.abs(a.phase) > 0.001) { a.vel += (-a.phase * 7 - a.vel * 0.35) * dt; a.phase = Math.max(-mo.angle * 1.6, Math.min(mo.angle * 1.6, a.phase + a.vel * mo.angle * dt * 2.2)); this.pose(a); this.shadowDirty = Math.max(this.shadowDirty, 1); } }
      else if (mo.type === 'spin') { a.vel += ((a.on ? mo.speed : 0) - a.vel) * dt; if (Math.abs(a.vel) > 1e-3) { a.phase += a.vel * dt; this.pose(a); } }
    }
    for (const p of this.props) {
      if (p.body.isSleeping()) continue;
      const t = p.body.translation(); let wet = false;
      for (const w of this.waters) if (w.contains(t.x, t.y, t.z)) {
        wet = true; const v = p.body.linvel(), m = p.body.mass(), deep = Math.min(1, (w.def.y - t.y) / Math.max(0.05, p.radius)), float = p.def.model === 'stone' ? 0.45 : 1.7;
        p.body.applyImpulse({ x: -v.x * m * 1.6 * dt, y: (9.81 * float * deep - v.y * 3.2) * m * dt, z: -v.z * m * 1.6 * dt }, true);
        if (!p.wet && Math.abs(v.y) > 0.6) this.onEvent({ type: 'splash', p: new Vector3(t.x, t.y, t.z), strength: Math.min(1, Math.abs(v.y) / 5) });
      }
      p.wet = wet;
      if (t.y < -12) { p.body.setTranslation({ x: p.def.p[0], y: p.def.p[1] + 0.3, z: p.def.p[2] }, true); p.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
    }
  }

  update(dt: number, each: (step: number) => void) {
    shared.uTime.value += dt;
    const w = this.physics.world;
    this.physics.advance(dt, (s) => { each(s); this.step(s); w.step(this.events); });
    this.events.drainContactForceEvents((e) => {
      const t = this.targets.get(e.collider1()) ?? this.targets.get(e.collider2()); if (t?.kind !== 'prop' || t.still < 0.12) return;
      const p = t.body.translation(); t.still = 0; this.onEvent({ type: 'impact', p: new Vector3(p.x, p.y, p.z), strength: Math.min(1, e.maxForceMagnitude() / (t.def.mass * 700)) });
    });
    for (const p of this.props) {
      p.still += dt;
      if (p.body.isSleeping()) continue;
      const old = this.tmp.v.copy(p.object.position); Physics.sync(p.object, p.body);
      if (old.distanceToSquared(p.object.position) > 1e-7) { this.probe(p, p.object.position); this.shadowDirty = Math.max(this.shadowDirty, 1); }
    }
    for (const l of this.lamps.values()) { l.k += ((l.on ? 1 : 0) - l.k) * Math.min(1, dt * 6); const t = shared.uTime.value; l.light.intensity = l.def.intensity * l.k * (l.def.flicker ? 0.86 + 0.1 * Math.sin(t * 11) + 0.08 * Math.sin(t * 23.7 + 1) : 1); }
    for (const e of this.effects.values()) e.update(dt);
    for (const x of this.waters) x.update(dt);
    for (const p of this.portals) p.update(dt);
    // The sun's shadow map is cached and redrawn only while something moves, at half rate.
    if (this.sun && this.shadowDirty && ++this.shadowSkip % 2 === 0) { this.sun.shadow.needsUpdate = true; this.shadowDirty--; }
  }
  async compile(r: WebGLRenderer, c: Camera) { await r.compileAsync(this.scene, c); }

  dispose() {
    for (const g of this.geometries) g.dispose();
    for (const t of [...this.props, ...this.acts]) for (const m of t.materials) m.dispose();
    for (const e of this.effects.values()) { const o = e.object as Mesh; o.geometry.dispose(); (o.material as Material).dispose(); (o as unknown as { dispose?: () => void }).dispose?.(); }
    for (const w of this.waters) w.mesh.material.dispose();
    for (const p of this.portals) p.dispose();
    this.sun?.dispose(); this.sky.dispose(); this.events.free(); this.physics.dispose();
    this.scene.traverse((o: Object3D) => { if ((o as PointLight).isPointLight) (o as PointLight).dispose(); });
    this.scene.clear();
  }
}
