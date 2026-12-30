import RAPIER from '@dimforge/rapier3d-compat';
import type { Object3D } from 'three';
import type { ColliderDef, PropDef, WorldManifest } from '../../shared/manifest.ts';

export { RAPIER };
let ready: Promise<void> | null = null;
export const initPhysics = () => (ready ??= RAPIER.init());

const STEP = 1 / 60;
/** Collision groups: (membership << 16) | mask */
export const GROUP = { world: 0x0001_ffff, player: 0x0002_0001, prop: 0x0004_ffff, held: 0x0008_0005 };

/** Thin wrapper around one Rapier world with a fixed time step. */
export class Physics {
  readonly world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  private acc = 0;
  constructor() { this.world.timestep = STEP; }

  addStatics(m: WorldManifest) {
    if (m.terrain) {
      const { n, size, heights } = m.terrain;
      this.world.createCollider(RAPIER.ColliderDesc.heightfield(n, n, new Float32Array(heights), { x: size, y: 1, z: size }).setFriction(0.9).setCollisionGroups(GROUP.world));
    } else if (m.ground) this.world.createCollider(RAPIER.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0).setCollisionGroups(GROUP.world));
    for (const c of m.colliders) if (!c.act) this.world.createCollider(this.desc(c).setTranslation(...c.p).setRotation({ x: c.q[0], y: c.q[1], z: c.q[2], w: c.q[3] }).setCollisionGroups(GROUP.world));
  }
  desc(c: Pick<ColliderDef, 'shape' | 'size'>) {
    const [a, b, d] = c.size;
    return c.shape === 'box' ? RAPIER.ColliderDesc.cuboid(a, b, d) : c.shape === 'cylinder' ? RAPIER.ColliderDesc.cylinder(b, a) : RAPIER.ColliderDesc.ball(a);
  }
  addProp(d: PropDef) {
    const h = d.yaw / 2, body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(d.p[0], d.p[1] + 0.005, d.p[2]).setRotation({ x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) })
      .setGravityScale(d.gravity).setLinearDamping(d.gravity ? 0.12 : 0.9).setAngularDamping(d.shape === 'sphere' ? 2.6 : 0.5).setCcdEnabled(true).setCanSleep(true));
    const v = d.shape === 'box' ? d.size[0] * d.size[1] * d.size[2] * 8 : d.shape === 'cylinder' ? Math.PI * d.size[0] ** 2 * d.size[1] * 2 : (4 / 3) * Math.PI * d.size[0] ** 3;
    const col = this.world.createCollider(this.desc(d).setTranslation(...d.offset).setDensity(d.mass / v).setFriction(0.8).setRestitution(d.model === 'ball' ? 0.72 : 0.12).setCollisionGroups(GROUP.prop), body);
    return { body, col };
  }

  /** Runs `step` as many times as fixed time steps fit into dt; `step` must advance the world. */
  advance(dt: number, step: (dt: number) => void) {
    this.acc = Math.min(this.acc + dt, STEP * 4);
    while (this.acc >= STEP) { step(STEP); this.acc -= STEP; }
  }
  static sync(o: Object3D, b: RAPIER.RigidBody) { const p = b.translation(), q = b.rotation(); o.position.set(p.x, p.y, p.z); o.quaternion.set(q.x, q.y, q.z, q.w); }
  dispose() { this.world.free(); }
}
