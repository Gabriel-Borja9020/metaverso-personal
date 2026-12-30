import { type PerspectiveCamera, Vector3 } from 'three';
import type { Controls } from '../tracking/gestures.ts';
import { GROUP, RAPIER } from '../physics/Physics.ts';
import type { World } from '../world/World.ts';

const RADIUS = 0.28, HALF = 0.55, EYE = 1.62, SPEED = 2.3, BACK = 1.4;
/** Fastest camera turn in rad/s and how quickly it may build up in rad/s². */
const TURN = 2.4, TURN_ACCEL = 14;
/** Full steering walks this far off the viewing direction. */
const STEER = 1.05;

/** First-person body: a capsule moved by Rapier's character controller. */
export class Player {
  yaw = 0;
  /** Current ground speed in m/s. */
  speed = 0;
  /** Smoothed ground velocity: along the view and to the right. */
  private ahead = 0;
  private aside = 0;
  /** Distance walked, used for footsteps and head motion. */
  travelled = 0;
  readonly position = new Vector3();
  private vy = 0;
  private yawVel = 0;
  private eye = 0;
  private home = { x: 0, y: 0, z: 0 };
  private body!: RAPIER.RigidBody;
  private collider!: RAPIER.Collider;
  private ctl!: RAPIER.KinematicCharacterController;
  readonly camera: PerspectiveCamera;
  constructor(camera: PerspectiveCamera) { this.camera = camera; camera.rotation.order = 'YXZ'; }

  enter(w: World) {
    const { p, yaw } = w.manifest.spawn, phys = w.physics.world, y0 = p[1] + 4;
    // Slightly off-centre: rays along a height field's exact grid lines can slip between its triangles.
    const hit = phys.castRay(new RAPIER.Ray({ x: p[0] + 0.0137, y: y0, z: p[2] + 0.0171 }, { x: 0, y: -1, z: 0 }), 30, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS | RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC);
    const y = hit ? y0 - hit.timeOfImpact : p[1];
    this.body = phys.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p[0], y + HALF + RADIUS + 0.03, p[2]));
    this.collider = phys.createCollider(RAPIER.ColliderDesc.capsule(HALF, RADIUS).setCollisionGroups(GROUP.player), this.body);
    this.ctl = phys.createCharacterController(0.02);
    this.ctl.enableAutostep(0.36, 0.12, false); this.ctl.enableSnapToGround(0.4); this.ctl.setMaxSlopeClimbAngle(0.95); this.ctl.setMinSlopeSlideAngle(1.1); this.ctl.setApplyImpulsesToDynamicBodies(true); this.ctl.setCharacterMass(60);
    this.yaw = yaw; this.ahead = this.aside = this.speed = this.vy = this.yawVel = 0; this.position.set(p[0], y, p[2]); this.home = this.body.translation(); this.eye = y + EYE; this.apply(0);
  }

  /** One physics step. */
  step(dt: number, c: Controls) {
    if (c.walking) {
      const v = c.direction > 0 ? SPEED : BACK, a = c.steer * STEER, k = Math.min(1, dt * 5);
      this.ahead += (v * Math.cos(a) * c.direction - this.ahead) * k; this.aside += (v * Math.sin(a) - this.aside) * k;
      const to = (-c.look * TURN - this.yawVel) * Math.min(1, dt * 14), most = TURN_ACCEL * dt;
      this.yawVel += Math.min(most, Math.max(-most, to));
    } else this.ahead = this.aside = this.yawVel = 0; // stopping is always immediate
    this.speed = Math.hypot(this.ahead, this.aside);
    this.yaw += this.yawVel * dt;
    this.vy = Math.max(-20, this.vy - 9.81 * dt);
    const s = Math.sin(this.yaw), k = Math.cos(this.yaw), d = { x: (-s * this.ahead + k * this.aside) * dt, y: this.vy * dt, z: (-k * this.ahead - s * this.aside) * dt };
    this.ctl.computeColliderMovement(this.collider, d, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, GROUP.player);
    const m = this.ctl.computedMovement(), t = this.body.translation();
    if (this.ctl.computedGrounded()) this.vy = -0.5;
    if (t.y < this.home.y - 12) { this.body.setTranslation(this.home, true); this.vy = 0; return; }
    this.body.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
    this.travelled += Math.hypot(m.x, m.z);
    this.position.set(t.x + m.x, t.y + m.y - HALF - RADIUS - 0.02, t.z + m.z);
  }
  /** Places the camera; vertical motion is eased so steps and terrain feel smooth. */
  apply(dt: number) {
    const target = this.position.y + EYE; this.eye = dt ? this.eye + (target - this.eye) * Math.min(1, dt * 12) : target;
    this.camera.position.set(this.position.x, this.eye + Math.sin(this.travelled * 4.4) * 0.011 * Math.min(1, this.speed), this.position.z);
    this.camera.rotation.set(-0.06, this.yaw, 0);
  }
}
