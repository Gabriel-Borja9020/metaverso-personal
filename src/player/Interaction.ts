import { type PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { GROUP, RAPIER } from '../physics/Physics.ts';
import type { Controls, HandState } from '../tracking/gestures.ts';
import type { Side } from '../tracking/types.ts';
import type { Portal } from '../world/portal.ts';
import type { Prop, Target, World } from '../world/World.ts';

const REACH = 5.5, PORTAL_REACH = 30, STICKY_MS = 160, DWELL_MS = 140, CLOSING_MS = 320;
export interface HandCursor { visible: boolean; x: number; y: number; label: string; hot: boolean; gripping: boolean; ui: HTMLElement | null }
interface Slot { pinches: number; target: Target | Portal | null; seen: number; held: Prop | null; dist: number; size0: number; yaw0: number; q0: Quaternion; stuck: number; ui: HTMLElement | null; since: number; settled: Aim | null }
/** What a hand pointed at steadily, and until when a closing pinch may still mean it. */
interface Aim { target: Target | Portal | null; ui: HTMLElement | null; until: number }
const isPortal = (t: unknown): t is Portal => !!t && 'touches' in (t as object);

/** Aims a ray from the eye through each hand, and turns pinches into grabbing, switching and travelling. */
export class Interaction {
  readonly cursors: Record<Side, HandCursor> = { left: { visible: false, x: 0, y: 0, label: '', hot: false, gripping: false, ui: null }, right: { visible: false, x: 0, y: 0, label: '', hot: false, gripping: false, ui: null } };
  onTravel: (p: Portal) => void = () => {};
  onGrab: (p: Prop) => void = () => {};
  onRelease: (p: Prop) => void = () => {};
  private slots: Record<Side, Slot> = { left: this.blank(), right: this.blank() };
  private dir = new Vector3(); private o = new Vector3(); private v = new Vector3(); private q = new Quaternion();
  private camera: PerspectiveCamera;
  constructor(camera: PerspectiveCamera) { this.camera = camera; }
  private blank(): Slot { return { pinches: -1, target: null, seen: 0, held: null, dist: 1, size0: 0.2, yaw0: 0, q0: new Quaternion(), stuck: 0, ui: null, since: 0, settled: null }; }
  get holding() { return !!this.slots.left.held || !!this.slots.right.held; }

  /** Forget everything, e.g. before the world changes. */
  reset(w: World | null) { for (const s of ['left', 'right'] as const) { if (w) this.release(this.slots[s], w); this.slots[s] = this.blank(); this.cursors[s].visible = false; } }

  private aim(s: Slot, target: Target | Portal | null, ui: HTMLElement | null, now: number) {
    if (target === s.target && ui === s.ui) return;
    if ((s.target || s.ui) && now - s.since >= DWELL_MS) s.settled = { target: s.target, ui: s.ui, until: now + CLOSING_MS };
    s.target = target; s.ui = ui; s.since = now;
  }

  private ray(h: HandState) { this.dir.set(h.x * 2 - 1, 1 - h.y * 2, 0.5).unproject(this.camera).sub(this.camera.position).normalize(); this.o.copy(this.camera.position); }

  private pick(w: World): Target | Portal | null {
    const { o, dir } = this;
    const hit = w.physics.world.castRay(new RAPIER.Ray(o, dir), REACH, true, undefined, undefined, undefined, undefined, (c) => !c.parent()?.isKinematic() || w.targets.has(c.handle));
    const wall = hit ? hit.timeOfImpact : Infinity, direct = hit ? w.targets.get(hit.collider.handle) ?? null : null;
    // Hand aim is imprecise: small objects near the ray count too, if nothing blocks them.
    let best: Target | Portal | null = direct, score = direct ? (direct.kind === 'prop' ? 0 : 0.045) : 0.06;
    for (const p of w.props) {
      if (p.held) continue;
      const t = p.body.worldCom(); this.v.set(t.x, t.y, t.z).sub(o); const along = this.v.dot(dir);
      if (along < 0.3 || along > REACH || along > wall + p.radius + 0.25) continue;
      const off = Math.max(0, Math.sqrt(Math.max(0, this.v.lengthSq() - along * along)) - p.radius) / along;
      if (off < score) { score = off; best = p; }
    }
    if (best) return best;
    let d = Math.min(PORTAL_REACH, wall); for (const p of w.portals) { const t = p.raycast(o, dir); if (t < d + 0.1) { d = t; best = p; } }
    return best;
  }

  private grab(s: Slot, p: Prop, h: HandState) {
    const other = this.slots[h.side === 'left' ? 'right' : 'left']; if (other.held === p) other.held = null;
    s.held = p; p.held = true; s.size0 = h.size; s.stuck = 0;
    const c = p.body.worldCom(); s.dist = Math.min(2.4, Math.max(0.75, this.v.set(c.x, c.y, c.z).distanceTo(this.camera.position)));
    s.yaw0 = this.camera.rotation.y; const r = p.body.rotation(); s.q0.set(r.x, r.y, r.z, r.w);
    p.body.setGravityScale(0, true); p.collider.setCollisionGroups(GROUP.held); this.onGrab(p);
  }
  private release(s: Slot, w: World) {
    const p = s.held; if (!p) return; s.held = null; p.held = false;
    p.body.setGravityScale(p.def.gravity, true); p.collider.setCollisionGroups(GROUP.prop);
    const v = p.body.linvel(), l = Math.hypot(v.x, v.y, v.z), k = l > 7 ? 7 / l : 1; p.body.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true);
    w.setHover(p, 0); this.onRelease(p);
  }

  /** Per-frame: aim, hover, and react to pinch start and end. */
  update(w: World, c: Controls, now: number) {
    const hot = new Set<Target | Portal>();
    for (const side of ['left', 'right'] as const) {
      const h = c[side], s = this.slots[side], cur = this.cursors[side], active = h.present && (c.mode === 'interact' || !!s.held);
      cur.visible = active && !c.walking; cur.x = h.x; cur.y = h.y; cur.gripping = h.gripping; cur.hot = false; cur.label = ''; cur.ui = null;
      if (s.pinches < 0) s.pinches = h.pinches;
      if (s.held && !h.gripping) this.release(s, w);
      if (!active) { s.target = null; s.pinches = h.pinches; s.ui = null; s.settled = null; continue; }
      if (!s.held) {
        // Interface buttons sit in front of the world.
        const el = (document.elementFromPoint(h.x * (innerWidth - 1), h.y * (innerHeight - 1)) as HTMLElement | null)?.closest<HTMLElement>('[data-pinch]') ?? null;
        this.ray(h);
        const t = el ? null : this.pick(w);
        if (t || el) { this.aim(s, t, el, now); s.seen = now; } else if (now - s.seen > STICKY_MS) this.aim(s, null, null, now);
        if (h.pinches !== s.pinches) {
          // Closing the fingers drags the aim along, so a pinch means what was pointed at just before.
          if (s.settled && now < s.settled.until && now - s.since < DWELL_MS + 60) { s.target = s.settled.target; s.ui = s.settled.ui; }
          s.settled = null;
          if (s.ui) s.ui.click();
          else if (isPortal(s.target)) { this.onTravel(s.target); return; }
          else if (s.target?.kind === 'prop' && h.gripping) this.grab(s, s.target, h);
          else if (s.target?.kind === 'act') w.toggle(s.target);
        }
      }
      s.pinches = h.pinches;
      const t = s.held ?? s.target; cur.ui = s.ui;
      if (t) { hot.add(t); cur.hot = true; cur.label = isPortal(t) ? `Enter ${t.label}` : t.def.label; }
    }
    for (const t of [...w.props, ...w.acts]) w.setHover(t, hot.has(t) ? (t.kind === 'prop' && t.held ? 0.35 : 1) : 0);
    for (const p of w.portals) p.hover = hot.has(p) ? 1 : 0;
  }

  /** Physics step: pull held objects towards the hand with velocities, so they still collide. */
  step(w: World, c: Controls, dt: number) {
    for (const side of ['left', 'right'] as const) {
      const s = this.slots[side], p = s.held, h = c[side]; if (!p) continue;
      this.ray(h);
      // Moving the hand towards the camera pushes the object away, pulling back brings it closer.
      const d = Math.min(3.6, Math.max(0.6, s.dist * Math.pow(h.size / s.size0, 1.4)));
      const t = p.body.worldCom(); this.v.copy(this.o).addScaledVector(this.dir, d).sub(t as Vector3);
      const far = this.v.length(); s.stuck = far > 1.6 ? s.stuck + dt : 0; if (s.stuck > 0.9) { this.release(s, w); continue; }
      this.v.multiplyScalar(14); if (this.v.length() > 11) this.v.setLength(11); p.body.setLinvel(this.v, true);
      // Settle upright, turning with the player.
      this.q.setFromAxisAngle(new Vector3(0, 1, 0), this.camera.rotation.y - s.yaw0).multiply(s.q0);
      const r = p.body.rotation(), e = this.q.multiply(new Quaternion(-r.x, -r.y, -r.z, r.w)); if (e.w < 0) e.set(-e.x, -e.y, -e.z, -e.w);
      p.body.setAngvel({ x: e.x * 16, y: e.y * 16, z: e.z * 16 }, true);
    }
  }
}
