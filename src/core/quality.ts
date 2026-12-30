import type { WebGLRenderer } from 'three';

const STEPS = [0.55, 0.65, 0.75, 0.85, 1, 1.15, 1.3, 1.5];
const SLOW = 21, FAST = 17.6;
/** Hand tracking shares the GPU; this many ms of it weigh as much as 1 ms of frame time. */
const TRACKING = 5.5;

/** Keeps the frame rate up by adjusting render resolution, the cheapest lever on integrated GPUs. */
export class Quality {
  fps = 60;
  private i: number;
  private readonly max: number;
  private ceiling: number;
  private sum = 0; private n = 0; private good = 0;
  /** Frame time before the last drop, to verify that the drop helped. */
  private before = 0;
  private hold = 0;
  private r: WebGLRenderer;
  constructor(r: WebGLRenderer) {
    this.r = r; this.max = this.ceiling = STEPS.findLastIndex((s) => s <= Math.max(1, devicePixelRatio)); this.i = Math.min(4, this.max); this.apply();
  }
  get scale() { return STEPS[this.i]; }
  private apply() { this.r.setPixelRatio(STEPS[this.i]); }
  /** Ignore measurements around loading hitches. */
  settle() { this.sum = this.n = this.good = 0; this.before = 0; this.hold = 1; }

  frame(dt: number, tracking = 0) {
    if (dt > 0.25 || document.hidden) return;
    this.sum += dt; if (++this.n < 45) return;
    const frame = (this.sum / this.n) * 1000, ms = Math.max(frame, tracking / TRACKING); this.fps = 1000 / frame; this.sum = this.n = 0;
    if (this.hold > 0) { this.hold--; return; }
    if (this.before) {
      // No gain from fewer pixels means the browser or CPU is the limit, so restore the sharper image for a while.
      const helped = ms < this.before * 0.9; this.before = 0;
      if (!helped) { this.i = Math.min(this.max, this.i + 1); this.ceiling = Math.max(this.ceiling, this.i); this.hold = 20; this.apply(); return; }
    }
    if (ms > SLOW && this.i > 0) { this.before = ms; this.i--; this.ceiling = this.i; this.good = 0; this.apply(); }
    else if (ms < FAST) {
      this.good++;
      if (this.good > 6 && this.i < this.ceiling) { this.i++; this.good = 0; this.apply(); }
      // Conditions change (another view, another world), so occasionally probe one step higher.
      else if (this.good > 40 && this.ceiling < this.max) { this.ceiling++; this.good = 0; }
    } else this.good = 0;
  }
}
