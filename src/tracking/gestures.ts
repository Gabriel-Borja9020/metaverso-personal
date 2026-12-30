import type { Calibration, Thresholds } from './calibration.ts';
import { Debounced, OneEuro } from './filters.ts';
import { DEFAULT_SETTINGS, type MotionSettings } from './settings.ts';
import { FINGERS, LM, type Gesture, type P3, type RawHand, type Side, type TrackFrame } from './types.ts';

export interface HandMetrics {
  /** Mean finger straightness (tip distance over bone length), 1 = fully extended. */
  extension: number;
  indexExtension: number;
  /** Thumb-index gap in palm lengths. */
  pinch: number;
  /** Bend of the index finger's middle joint in degrees, 0 = straight. */
  indexBend: number;
  /** How many of the four fingers are clearly curled or clearly straight, by joint angle. */
  curled: number;
  straight: number;
  /** Thumb tip's distance from the index knuckles in palm lengths; small when tucked in. */
  thumbOut: number;
}

export interface HandState {
  side: Side;
  present: boolean;
  gesture: Gesture;
  /** 0..1: detector score, reduced when the hand is partly outside the picture or too small. */
  confidence: number;
  /** Smoothed pinch point on screen, 0..1, mirrored so it moves with the user. */
  x: number;
  y: number;
  /** Smoothed, mirrored palm centre in the camera image. */
  palmX: number;
  palmY: number;
  /** Smoothed, mirrored wrist position. Unlike the palm it stays put when the wrist tilts. */
  wristX: number;
  /** Smoothed tilt of the hand in the picture, radians, positive = clockwise for the user. Continuous, never wraps. */
  tilt: number;
  /** Thumb stretched out and pointing at the floor. */
  thumbDown: boolean;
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
  /** 1 = forward, -1 = backward. Only meaningful while walking. */
  direction: 1 | -1;
  /** Sideways part of the walk from the right hand's horizontal position: -1 (left) .. 1 (right). Never turns the camera. */
  steer: number;
  /** Camera turn from the right wrist's tilt: -1 (left) .. 1 (right). Never changes the walking direction by itself. */
  look: number;
  /** Right wrist tilt in degrees relative to when walking began. */
  tilt: number;
  /** Progress of the walk activation delay, for feedback. */
  arming: number;
  /** Why movement last stopped; shown by the motion debugger. */
  stopped: string;
  left: HandState;
  right: HandState;
}

const RAD = 180 / Math.PI;
export const TUNING = {
  /** A hand must reach `enter` to appear and is dropped at once below `keep`. */
  confidence: { enter: 0.65, keep: 0.5 },
  /** Palm length, as a share of the image width, under which landmarks are too coarse. */
  minSize: 0.045,
  delay: { open: 90, fist: 120, pinch: 60, none: 80 } as Record<Gesture, number>,
  /** Finger joint bend in degrees that counts as curled or straight; the second value applies to the active pose. */
  curled: [58, 46], straight: [40, 50],
  /** A pinching index is bent; a flat hand with the thumb tucked in is not. */
  pinchBend: [28, 16],
  /** Closing faster than this (extension per second) is a fist on its way, not a pinch. */
  closing: 2.4,
  /** Both fists must be held this long before walking starts. */
  walkDelay: 260,
  steerDeadzone: 0.03,
  steerRange: 0.17,
  /** Tilt in degrees for a full-speed turn at sensitivity 1, and the most that is taken into account. */
  lookRange: 28, lookLimit: 50,
  /** Moving the forearm sideways tilts it a little, so steering widens the tilt dead zone by up to this many degrees. */
  lookSteerSlack: 6,
  /** Thumb direction (cosine to straight down) and distance needed to walk backwards; second value once active. */
  thumbDown: [0.72, 0.5], thumbOut: [0.52, 0.44], thumbDelay: 140,
  /** A palm that jumps this far (share of the image) between two frames is a tracking error. */
  jump: 0.24,
  /** No tracker result for this long counts as lost tracking. */
  staleMs: 300,
  releaseMs: 70,
  /** Part of the camera image that maps onto the full screen. */
  reach: { x0: 0.12, x1: 0.88, y0: 0.1, y1: 0.78 },
};

const dist = (a: P3, b: P3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Bend at joint b in degrees; 0 when a, b and c are in line. */
function bend(a: P3, b: P3, c: P3) {
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - b.x, vy = c.y - b.y, vz = c.z - b.z;
  return Math.acos(clamp((ux * vx + uy * vy + uz * vz) / (Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz) + 1e-9), -1, 1)) * RAD;
}

/** Scale- and rotation-free measurements from the 21 metric landmarks. `prev` gives the active pose some slack. */
export function measure(w: P3[], prev: Gesture = 'none'): HandMetrics {
  const ext = FINGERS.map(([a, b, c, d]) => dist(w[a], w[d]) / (dist(w[a], w[b]) + dist(w[b], w[c]) + dist(w[c], w[d]) + 1e-6));
  const pip = FINGERS.map(([a, b, c]) => bend(w[a], w[b], w[c])), palm = dist(w[LM.wrist], w[LM.middleMcp]) + 1e-6;
  const curl = TUNING.curled[prev === 'fist' ? 1 : 0], flat = TUNING.straight[prev === 'open' ? 1 : 0];
  return {
    extension: (ext[0] + ext[1] + ext[2] + ext[3]) / 4, indexExtension: ext[0], pinch: dist(w[LM.thumbTip], w[LM.indexTip]) / palm,
    indexBend: pip[0], curled: pip.filter((a) => a > curl).length, straight: pip.filter((a) => a < flat).length,
    thumbOut: Math.min(dist(w[LM.thumbTip], w[LM.indexMcp]), dist(w[LM.thumbTip], w[LM.indexPip])) / palm,
  };
}

/** Classifies one pose from distances and joint angles together. `prev` widens the active pose's thresholds so it does not flicker at the edge. */
export function classify(m: HandMetrics, c: Thresholds, prev: Gesture): Gesture {
  const fistAt = c.fist + (prev === 'fist' ? 0.05 : 0);
  // In a fist the index curls fully; in a pinch it only bends. That separates the two when fingertips touch.
  if (m.extension < fistAt && m.indexExtension < fistAt + 0.03 && m.curled >= 3) return 'fist';
  if (m.pinch < (prev === 'pinch' ? c.pinchOff : c.pinchOn) && m.indexBend > TUNING.pinchBend[prev === 'pinch' ? 1 : 0]) return 'pinch';
  if (m.extension > c.open - (prev === 'open' ? 0.05 : 0) && m.straight >= 3) return 'open';
  return 'none';
}

/** How far the landmarks can be trusted, 0..1. MediaPipe's own score says nothing about hands cut off by the image edge. */
export function trust(h: RawHand) {
  if (h.landmarks.length !== 21 || h.world.length !== 21) return 0;
  let outside = 0; for (const p of h.landmarks) { if (!Number.isFinite(p.x + p.y + p.z)) return 0; if (p.x < -0.01 || p.x > 1.01 || p.y < -0.01 || p.y > 1.01) outside++; }
  const a = h.landmarks[LM.wrist], b = h.landmarks[LM.middleMcp], k = h.landmarks[LM.indexMcp], l = h.landmarks[LM.pinkyMcp];
  // Either the palm's length or its width must be visible; a fist pointing at the camera hides the first.
  const size = Math.max(Math.hypot(a.x - b.x, (a.y - b.y) * 0.75), Math.hypot(k.x - l.x, (k.y - l.y) * 0.75) * 1.3);
  return h.score * clamp(1 - Math.max(0, outside - 2) * 0.12, 0, 1) * clamp(size / TUNING.minSize, 0, 1);
}

class HandTracker {
  readonly state: HandState;
  /** True for the one frame in which the hand moved impossibly far. */
  jumped = false;
  private g = new Debounced<Gesture>('none', TUNING.delay);
  private thumb = new Debounced<'up' | 'down'>('up', { up: 100, down: TUNING.thumbDelay });
  private raw: Gesture = 'none';
  private f = { x: new OneEuro(1.1, 5), y: new OneEuro(1.1, 5), px: new OneEuro(1.4, 4), py: new OneEuro(1.4, 4), wx: new OneEuro(1.4, 4), size: new OneEuro(0.8, 2), tilt: new OneEuro(2.2, 1.6), ext: new OneEuro(4, 2) };
  private openSince = -1;
  /** Last raw angles of the palm's long and cross axes, and the unwrapped sum of their changes. */
  private axis: [number, number] | null = null;
  private turned = 0;
  private last = { t: 0, x: 0, y: 0, ext: 0 };

  constructor(side: Side) {
    this.state = {
      side, present: false, gesture: 'none', confidence: 0, x: 0.5, y: 0.5, palmX: 0.5, palmY: 0.5, wristX: 0.5, tilt: 0, thumbDown: false, size: 0.2, gripping: false, pinches: 0, landmarks: [],
      metrics: { extension: 0, indexExtension: 0, pinch: 1, indexBend: 0, curled: 0, straight: 0, thumbOut: 0 },
    };
  }
  lose(confidence = 0) {
    this.state.confidence = confidence; this.jumped = false;
    if (!this.state.present) return;
    this.state.present = false; this.state.gripping = false; this.state.thumbDown = false; this.state.gesture = this.raw = 'none';
    this.g.reset('none'); this.thumb.reset('up'); this.openSince = -1; this.axis = null; this.turned = 0;
    for (const f of Object.values(this.f)) f.reset();
  }
  update(h: RawHand, confidence: number, c: Calibration, t: number, aspect: number) {
    const s = this.state, lm = h.landmarks.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z })), R = TUNING.reach, own = c.hands?.[s.side] ?? c;
    const px = (lm[0].x + lm[5].x + lm[17].x) / 3, py = (lm[0].y + lm[5].y + lm[17].y) / 3, dt = Math.max(0.01, (t - this.last.t) / 1000);
    // Slow computers see bigger steps between frames, so the allowance grows with the time that passed.
    this.jumped = s.present && Math.hypot(px - this.last.x, py - this.last.y) > TUNING.jump * Math.max(1, dt / 0.06);
    s.confidence = confidence; s.landmarks = lm;
    s.metrics = measure(h.world, this.raw);
    const ext = this.f.ext.next(s.metrics.extension, t), closing = s.present && (ext - this.last.ext) / dt < -TUNING.closing;
    this.last = { t, x: px, y: py, ext }; s.present = true;
    let raw = classify(s.metrics, own, this.raw);
    if (raw === 'pinch' && this.raw !== 'pinch' && closing) raw = 'none';
    this.raw = raw; s.gesture = this.g.next(raw, t);
    const tx = (lm[LM.thumbTip].x + lm[LM.indexTip].x) / 2, ty = (lm[LM.thumbTip].y + lm[LM.indexTip].y) / 2;
    s.x = clamp((this.f.x.next(tx, t) - R.x0) / (R.x1 - R.x0), 0, 1);
    s.y = clamp((this.f.y.next(ty, t) - R.y0) / (R.y1 - R.y0), 0, 1);
    s.palmX = this.f.px.next(px, t); s.palmY = this.f.py.next(py, t); s.wristX = this.f.wx.next(lm[0].x, t);
    s.size = this.f.size.next(Math.hypot(lm[0].x - lm[9].x, (lm[0].y - lm[9].y) * 0.75), t);
    s.tilt = this.f.tilt.next(this.roll(lm, aspect), t);
    s.thumbDown = this.thumb.next(this.pointsDown(lm, aspect) ? 'down' : 'up', t) === 'down';
    if (s.gesture === 'pinch' && !s.gripping) { s.gripping = true; s.pinches++; }
    const parted = this.raw !== 'fist' && this.raw !== 'pinch' && s.metrics.pinch > own.pinchOff;
    if (!parted) this.openSince = -1; else if (this.openSince < 0) this.openSince = t;
    if (s.gripping && this.openSince >= 0 && t - this.openSince >= TUNING.releaseMs) s.gripping = false;
  }

  /**
   * Accumulated in-plane rotation. Both palm axes are followed, each weighted by how much of it the camera
   * sees, so the reading survives a fist that points at the camera and hides the long axis.
   */
  private roll(lm: P3[], aspect: number) {
    const line = (a: number, b: number): [number, number] => { const dx = (lm[b].x - lm[a].x) * aspect, dy = lm[b].y - lm[a].y; return [Math.atan2(dy, dx), Math.hypot(dx, dy)]; };
    const [a, la] = line(LM.wrist, LM.middleMcp), [b, lb] = line(LM.indexMcp, LM.pinkyMcp);
    if (this.axis) this.turned += (wrap(a - this.axis[0]) * la + wrap(b - this.axis[1]) * lb) / (la + lb + 1e-6);
    this.axis = [a, b]; return this.turned;
  }
  private pointsDown(lm: P3[], aspect: number) {
    const on = this.state.thumbDown ? 1 : 0, dx = (lm[LM.thumbTip].x - lm[LM.thumbMcp].x) * aspect, dy = lm[LM.thumbTip].y - lm[LM.thumbMcp].y;
    return this.raw === 'fist' && this.state.metrics.thumbOut > TUNING.thumbOut[on] && dy / (Math.hypot(dx, dy) + 1e-6) > TUNING.thumbDown[on];
  }
}

/** Turns tracker frames into game controls. Pure logic: no DOM, camera or renderer. */
export class GestureEngine {
  calibration: Calibration;
  settings: MotionSettings;
  private hands = { left: new HandTracker('left'), right: new HandTracker('right') };
  private lastFrame = -Infinity;
  private fistsSince = -1;
  private anchor = { x: 0.5, tilt: 0 };
  private steer = new OneEuro(2, 3);
  private interactive = false;
  readonly controls: Controls;

  constructor(c: Calibration, settings: MotionSettings = { ...DEFAULT_SETTINGS }) {
    this.calibration = c; this.settings = settings;
    this.controls = { mode: 'lost', walking: false, direction: 1, steer: 0, look: 0, tilt: 0, arming: 0, stopped: '', left: this.hands.left.state, right: this.hands.right.state };
  }

  /** `arrived` is when the result came in; slow but steady tracking must not look like lost tracking. */
  frame(f: TrackFrame, arrived = f.t) {
    this.lastFrame = arrived;
    const sure = new Map(f.hands.map((h) => [h, trust(h)]));
    const seen = this.assign(f.hands.filter((h) => sure.get(h)! >= TUNING.confidence.keep));
    for (const side of ['left', 'right'] as const) {
      const h = seen[side], hand = this.hands[side], conf = h ? sure.get(h)! : 0;
      if (h && (hand.state.present || conf >= TUNING.confidence.enter)) hand.update(h, conf, this.calibration, f.t, f.aspect ?? 4 / 3); else hand.lose(conf);
    }
    this.evaluate(f.t);
  }

  /** Call every rendered frame; stops everything if the tracker has gone quiet. */
  tick(now: number) {
    if (now - this.lastFrame > TUNING.staleMs && this.controls.mode !== 'lost') this.lose();
  }
  lose() { this.hands.left.lose(); this.hands.right.lose(); this.evaluate(this.lastFrame); }

  private stop(why: string) {
    const c = this.controls; if (c.walking) c.stopped = why;
    c.walking = false; c.direction = 1; c.steer = c.look = c.tilt = c.arming = 0; this.fistsSince = -1; this.steer.reset();
  }

  private evaluate(t: number) {
    const c = this.controls, { left, right } = c;
    if (!left.present || !right.present) {
      // Losing either hand stops movement on this very frame.
      this.stop(!left.present && !right.present ? 'tracking lost' : `${left.present ? 'right' : 'left'} hand lost`);
      c.mode = !left.present && !right.present ? 'lost' : this.interactive ? 'interact' : 'idle';
      return;
    }
    if (this.hands.left.jumped || this.hands.right.jumped) { this.stop('unreliable tracking'); c.mode = this.interactive ? 'interact' : 'idle'; return; }
    if (left.gesture === 'fist' && right.gesture === 'fist') {
      if (this.fistsSince < 0) this.fistsSince = t;
      c.arming = clamp((t - this.fistsSince) / TUNING.walkDelay, 0, 1);
      if (!c.walking && c.arming >= 1) { c.walking = true; this.anchor = { x: right.wristX, tilt: right.tilt }; this.interactive = false; }
      if (c.walking) { this.move(t); c.mode = 'walk'; } else c.mode = this.interactive ? 'interact' : 'idle';
      return;
    }
    const open = left.gesture === 'open' && right.gesture === 'open';
    this.stop(open ? 'open hands' : 'fist opened');
    if (open) this.interactive = true;
    c.mode = this.interactive ? 'interact' : 'idle';
  }

  /** Two independent axes: the wrist's position steers the walk, its tilt turns the camera. */
  private move(t: number) {
    const c = this.controls, { right, left } = c, T = TUNING;
    c.direction = left.thumbDown ? -1 : 1;
    const d = right.wristX - this.anchor.x, m = Math.max(0, Math.abs(d) - T.steerDeadzone) / (T.steerRange - T.steerDeadzone);
    c.steer = this.steer.next(m ? Math.sign(d) * Math.min(1, m) : 0, t);
    c.tilt = clamp((right.tilt - this.anchor.tilt) * RAD, -T.lookLimit, T.lookLimit);
    const dead = this.settings.deadzone + T.lookSteerSlack * Math.abs(c.steer), k = Math.max(0, Math.abs(c.tilt) - dead) / (T.lookRange - this.settings.deadzone);
    // Slightly steeper at the start, so a small deliberate tilt already turns noticeably.
    c.look = k ? Math.sign(c.tilt) * Math.min(1, Math.pow(k, 0.85) * this.settings.sensitivity) : 0;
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
