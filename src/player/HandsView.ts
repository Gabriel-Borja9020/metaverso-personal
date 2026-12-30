import { CapsuleGeometry, DirectionalLight, HemisphereLight, InstancedMesh, Matrix4, MeshStandardMaterial, type PerspectiveCamera, Quaternion, Scene, SphereGeometry, Vector3, type WebGLRenderer } from 'three';
import type { Controls, HandState } from '../tracking/gestures.ts';

const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17], [0, 9], [0, 13]];
const THICK = [1.25, 1.2, 1.05, 0.95, 0.85, 1.25, 1, 0.9, 0.78, 1.25, 1, 0.9, 0.78, 1.2, 0.95, 0.88, 0.75, 1.15, 0.85, 0.78, 0.68];

/** The player's own hands, drawn as soft gloves over the world in a separate cheap pass. */
export class HandsView {
  private scene = new Scene();
  private mat = new MeshStandardMaterial({ color: 0xe9eef0, roughness: 0.5, transparent: true, opacity: 0.9 });
  private joints = new InstancedMesh(new SphereGeometry(1, 12, 9), this.mat, 42);
  private bones = new InstancedMesh(new CapsuleGeometry(1, 1, 3, 10), this.mat, BONES.length * 2);
  private pts = Array.from({ length: 21 }, () => new Vector3());
  private smooth = { left: Array.from({ length: 21 }, () => new Vector3()), right: Array.from({ length: 21 }, () => new Vector3()) };
  private fresh = { left: true, right: true };
  private m = new Matrix4(); private q = new Quaternion(); private up = new Vector3(0, 1, 0); private s = new Vector3(); private d = new Vector3();
  private sun = new DirectionalLight(0xffffff, 2.2); private hemi = new HemisphereLight(0xdfeeff, 0x806a58, 1.6);
  constructor() { this.joints.frustumCulled = this.bones.frustumCulled = false; this.sun.position.set(0.4, 1, 0.6); this.scene.add(this.joints, this.bones, this.sun, this.hemi); }
  /** Match the mood of the current world. */
  tint(level: number) { this.sun.intensity = 2.2 * level; this.hemi.intensity = 1.6 * level; }

  update(c: Controls, cam: PerspectiveCamera, dt: number) {
    let j = 0, b = 0; const zero = this.m.clone().makeScale(0, 0, 0);
    for (const h of [c.left, c.right]) {
      if (!h.present) { this.fresh[h.side] = true; for (let i = 0; i < 21; i++) this.joints.setMatrixAt(j++, zero); for (let i = 0; i < BONES.length; i++) this.bones.setMatrixAt(b++, zero); continue; }
      this.place(h, cam, dt);
      const r = 0.0088;
      for (let i = 0; i < 21; i++) { this.s.setScalar(r * THICK[i] * 1.12); this.joints.setMatrixAt(j++, this.m.compose(this.pts[i], this.q.identity(), this.s)); }
      for (const [a, e] of BONES) {
        const A = this.pts[a], B = this.pts[e], len = this.d.subVectors(B, A).length(), t = r * Math.min(THICK[a], THICK[e]) * (a === 0 || (a >= 5 && e >= 5 && a % 4 === 1 && e % 4 === 1) ? 1.75 : 1.12);
        this.q.setFromUnitVectors(this.up, this.d.divideScalar(Math.max(1e-5, len))); this.s.set(t, len / 2, t);
        this.bones.setMatrixAt(b++, this.m.compose(A.clone().add(B).multiplyScalar(0.5), this.q, this.s));
      }
    }
    this.joints.instanceMatrix.needsUpdate = this.bones.instanceMatrix.needsUpdate = true;
  }
  /** Puts the hand so that its pinch point sits exactly on the aiming cursor. */
  private place(h: HandState, cam: PerspectiveCamera, dt: number) {
    const depth = 0.46, H = 2 * depth * Math.tan((cam.fov * Math.PI) / 360), W = H * cam.aspect, lm = h.landmarks, k = 0.105 / Math.max(0.04, h.size);
    const px = (lm[4].x + lm[8].x) / 2, py = (lm[4].y + lm[8].y) / 2, S = this.smooth[h.side], a = this.fresh[h.side] ? 1 : 1 - Math.exp(-dt * 28);
    this.fresh[h.side] = false;
    for (let i = 0; i < 21; i++) {
      const p = lm[i]; this.d.set((h.x - 0.5) * W + (p.x - px) * k, (0.5 - h.y) * H - (p.y - py) * 0.75 * k, -depth - p.z * k * 0.8);
      S[i].lerp(this.d, a); this.pts[i].copy(S[i]);
    }
  }
  render(r: WebGLRenderer, cam: PerspectiveCamera) {
    // Landmarks are already in view space, so draw with an untransformed camera.
    const p = cam.position.clone(), q = cam.quaternion.clone(); cam.position.set(0, 0, 0); cam.quaternion.identity(); cam.updateMatrixWorld();
    r.autoClear = false; r.clearDepth(); r.render(this.scene, cam); r.autoClear = true;
    cam.position.copy(p); cam.quaternion.copy(q); cam.updateMatrixWorld();
  }
}
