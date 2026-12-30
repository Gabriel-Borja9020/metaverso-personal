import type { Calibration } from './calibration.ts';
import { Debounced, OneEuro } from './filters.ts';
import { FINGERS, LM, type Gesture, type P3, type RawHand, type Side, type TrackFrame } from './types.ts';

export interface HandMetrics {
  /** Mean finger straightness, 1 = fully extended. */
  extension: number;
  indexExtension: number;
  /** Thumb-index gap in palm lengths. */
  pinch: number;
}

export interface HandState {
  side: Side;
  present: boolean;
  gesture: Gesture;
  /** Smoothed pinch point on screen, 0..1, mirrored so it moves with the user. */
  x: number;
  y: number;
  /** Smoothed, mirrored palm centre in the camera image. */
  palmX: number;
  palmY: number;
  /** Apparent palm size, grows as the hand nears the camera. */
  size: number;
  /** True from pinch until the thumb and index part; closing into a fist keeps the grip. */
  gripping: boolean;
  /** Counts pinches, so one that starts and ends between two rendered frames is not missed. */
  pinches: number;
  metrics: HandMetrics;
  landmarks: P3[];
}
export type Mode = 'lost' | 'idle' | 'interact' | 'walk';
export interface Controls {
  mode: Mode;
  walking: boolean;
  /** -1 (left) .. 1 (right) */
  steer: number;
  /** Progress of the walk activation delay, for feedback. */
  arming: number;
  left: HandState;
  right: HandState;
}

export const TUNING = {
  minScore: 0.6,
  delay: { open: 90, fist: 120, pinch: 60, none: 80 } as Record<Gesture, number>,
  /** Both fists must be held this long before walking starts. */
  walkDelay: 260,
  steerDeadzone: 0.025,
  steerRange: 0.17,
  /** No tracker result for this long counts as lost tracking. */
  staleMs: 300,
  releaseMs: 70,
  /** Part of the camera image that maps onto the full screen. */
  reach: { x0: 0.12, x1: 0.88, y0: 0.1, y1: 0.78 },
};

const dist = (a: P3, b: P3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function measure(w: P3[]): HandMetrics {
  const ext = FINGERS.map(([a, b, c, d]) => dist(w[a], w[d]) / (dist(w[a], w[b]) + dist(w[b], w[c]) + dist(w[c], w[d]) + 1e-6));
  const palm = dist(w[LM.wrist], w[LM.middleMcp]) + 1e-6;
  return { extension: (ext[0] + ext[1] + ext[2] + ext[3]) / 4, indexExtension: ext[0], pinch: dist(w[LM.thumbTip], w[LM.indexTip]) / palm };
}

/** Classifies one pose. `prev` widens the active pose's thresholds so it does not flicker at the edge. */
export function classify(m: HandMetrics, c: Calibration, prev: Gesture): Gesture {
  const fistAt = c.fist + (prev === 'fist' ? 0.05 : 0);
  // In a fist the index curls fully; in a pinch it only bends. That separates the two when fingertips touch.
  if (m.extension < fistAt && m.indexExtension < fistAt + 0.03) return 'fist';
  if (m.pinch < (prev === 'pinch' ? c.pinchOff : c.pinchOn)) return 'pinch';
  if (m.extension > c.open - (prev === 'open' ? 0.05 : 0)) return 'open';
  return 'none';
}

class HandTracker {
  readonly state: HandState;
  private g = new Debounced<Gesture>('none', TUNING.delay);
  private raw: Gesture = 'none';
  private f = { x: new OneEuro(1.1, 5), y: new OneEuro(1.1, 5), px: new OneEuro(1.4, 4), py: new OneEuro(1.4, 4), size: new OneEuro(0.8, 2) };
  private openSince = -1;

  constructor(side: Side) {
    this.state = { side, present: false, gesture: 'none', x: 0.5, y: 0.5, palmX: 0.5, palmY: 0.5, size: 0.2, gripping: false, pinches: 0, metrics: { extension: 0, indexExtension: 0, pinch: 1 }, landmarks: [] };
  }
  lose() {
    if (!this.state.present) return;
    this.state.present = false; this.state.gripping = false; this.state.gesture = this.raw = 'none';
    this.g.reset('none'); this.openSince = -1;
    for (const f of Object.values(this.f)) f.reset();
  }
  update(h: RawHand, c: Calibration, t: number) {
    const s = this.state, lm = h.landmarks.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z })), R = TUNING.reach;
    s.present = true; s.landmarks = lm;
    s.metrics = measure(h.world);
    this.raw = classify(s.metrics, c, this.raw);
    s.gesture = this.g.next(this.raw, t);
    const tx = (lm[LM.thumbTip].x + lm[LM.indexTip].x) / 2, ty = (lm[LM.thumbTip].y + lm[LM.indexTip].y) / 2;
    s.x = clamp((this.f.x.next(tx, t) - R.x0) / (R.x1 - R.x0), 0, 1);
    s.y = clamp((this.f.y.next(ty, t) - R.y0) / (R.y1 - R.y0), 0, 1);
    s.palmX = this.f.px.next((lm[0].x + lm[5].x + lm[17].x) / 3, t);
    s.palmY = this.f.py.next((lm[0].y + lm[5].y + lm[17].y) / 3, t);
    s.size = this.f.size.next(Math.hypot(lm[0].x - lm[9].x, (lm[0].y - lm[9].y) * 0.75), t);
    if (s.gesture === 'pinch' && !s.gripping) { s.gripping = true; s.pinches++; }
    const parted = this.raw !== 'fist' && this.raw !== 'pinch' && s.metrics.pinch > c.pinchOff;
    if (!parted) this.openSince = -1; else if (this.openSince < 0) this.openSince = t;
    if (s.gripping && this.openSince >= 0 && t - this.openSince >= TUNING.releaseMs) s.gripping = false;
  }
}

/** Turns tracker frames into game controls. Pure logic: no DOM, camera or renderer. */
export class GestureEngine {
  calibration: Calibration;
  private hands = { left: new HandTracker('left'), right: new HandTracker('right') };
  private lastFrame = -Infinity;
  private fistsSince = -1;
  private anchorX = 0.5;
  private steer = new OneEuro(2, 3);
  private interactive = false;
  readonly controls: Controls;

  constructor(c: Calibration) {
    this.calibration = c;
    this.controls = { mode: 'lost', walking: false, steer: 0, arming: 0, left: this.hands.left.state, right: this.hands.right.state };
  }

  /** `arrived` is when the result came in; slow but steady tracking must not look like lost tracking. */
  frame(f: TrackFrame, arrived = f.t) {
    this.lastFrame = arrived;
    const seen = this.assign(f.hands.filter((h) => h.score >= TUNING.minScore && h.landmarks.length === 21));
    for (const side of ['left', 'right'] as const) {
      const h = seen[side];
      if (h) this.hands[side].update(h, this.calibration, f.t); else this.hands[side].lose();
    }
    this.evaluate(f.t);
  }

  /** Call every rendered frame; stops everything if the tracker has gone quiet. */
  tick(now: number) {
    if (now - this.lastFrame > TUNING.staleMs && this.controls.mode !== 'lost') this.lose();
  }
  lose() { this.hands.left.lose(); this.hands.right.lose(); this.evaluate(this.lastFrame); }

  private stop() { const c = this.controls; c.walking = false; c.steer = 0; c.arming = 0; this.fistsSince = -1; this.steer.reset(); }

  private evaluate(t: number) {
    const c = this.controls, { left, right } = c;
    if (!left.present || !right.present) {
      // Losing either hand stops movement on this very frame.
      this.stop();
      c.mode = !left.present && !right.present ? 'lost' : this.interactive ? 'interact' : 'idle';
      return;
    }
    if (left.gesture === 'fist' && right.gesture === 'fist') {
      if (this.fistsSince < 0) this.fistsSince = t;
      c.arming = clamp((t - this.fistsSince) / TUNING.walkDelay, 0, 1);
      if (!c.walking && c.arming >= 1) { c.walking = true; this.anchorX = right.palmX; this.interactive = false; }
      if (c.walking) {
        const d = right.palmX - this.anchorX, m = Math.max(0, Math.abs(d) - TUNING.steerDeadzone) / (TUNING.steerRange - TUNING.steerDeadzone);
        c.steer = this.steer.next(Math.sign(d) * Math.min(1, m), t);
        c.mode = 'walk';
      } else c.mode = this.interactive ? 'interact' : 'idle';
      return;
    }
    this.stop();
    if (left.gesture === 'open' && right.gesture === 'open') this.interactive = true;
    c.mode = this.interactive ? 'interact' : 'idle';
  }

  /** Matches detections to hands by continuity first, then by the detector's label. */
  private assign(hands: RawHand[]): Partial<Record<Side, RawHand>> {
    const out: Partial<Record<Side, RawHand>> = {};
    const px = (h: RawHand) => 1 - (h.landmarks[0].x + h.landmarks[5].x + h.landmarks[17].x) / 3, py = (h: RawHand) => (h.landmarks[0].y + h.landmarks[5].y + h.landmarks[17].y) / 3;
    const cost = (h: RawHand, side: Side) => {
      const s = this.hands[side].state, label = h.side === side ? 0 : 0.18 * h.score;
      return s.present ? Math.hypot(px(h) - s.palmX, py(h) - s.palmY) + label * 0.5 : label + 0.12;
    };
    if (hands.length === 1) {
      const h = hands[0]; out[cost(h, 'left') < cost(h, 'right') ? 'left' : 'right'] = h;
    } else if (hands.length >= 2) {
      const [a, b] = [...hands].sort((x, y) => y.score - x.score);
      const known = this.controls.left.present || this.controls.right.present, disagree = a.side !== b.side;
      const ab = cost(a, 'left') + cost(b, 'right'), ba = cost(b, 'left') + cost(a, 'right');
      // Two hands with the same label and no history: the one further right on screen is the right hand.
      const aLeft = !known && !disagree ? px(a) < px(b) : ab <= ba;
      out.left = aLeft ? a : b; out.right = aLeft ? b : a;
    }
    return out;
  }
}
