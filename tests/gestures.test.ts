import { describe, expect, it } from 'vitest';
import { Calibrator, DEFAULT_CALIBRATION } from '../src/tracking/calibration.ts';
import { Debounced, OneEuro } from '../src/tracking/filters.ts';
import { readFileSync } from 'node:fs';
import { classify, GestureEngine, measure, trust, TUNING } from '../src/tracking/gestures.ts';
import { clampSetting } from '../src/tracking/settings.ts';
import type { RawHand, Side } from '../src/tracking/types.ts';
import { syntheticHand, type Pose } from '../src/tracking/synthetic.ts';

const DT = 33;
class Rig {
  e = new GestureEngine({ ...DEFAULT_CALIBRATION }); t = 1000;
  run(ms: number, l: Pose | null, r: Pose | null, rx: number | ((k: number) => number) = 0.7, noise = 0.002) {
    const end = this.t + ms, t0 = this.t;
    while (this.t < end) {
      this.t += DT; const x = typeof rx === 'number' ? rx : rx((this.t - t0) / ms);
      this.e.frame({ t: this.t, hands: [l && syntheticHand('left', l, 0.3, 0.5, 0.2, noise), r && syntheticHand('right', r, x, 0.5, 0.2, noise)].filter((h) => !!h) });
    }
    return this.e.controls;
  }
}

describe('walking', () => {
  it('starts only after both fists are held for the activation delay', () => {
    const r = new Rig();
    expect(r.run(150, 'fist', 'fist').walking).toBe(false);
    expect(r.run(400, 'fist', 'fist').walking).toBe(true);
  });
  it('keeps walking when results are steady but arrive late, and stops when they cease', () => {
    const r = new Rig(), late = 280; let now = 0;
    for (let i = 0; i < 12; i++) { r.t += 150; now = r.t + late; r.e.frame({ t: r.t, hands: [syntheticHand('left', 'fist', 0.3, 0.5), syntheticHand('right', 'fist', 0.7, 0.5)] }, now); r.e.tick(now + 140); }
    expect(r.e.controls.walking).toBe(true);
    r.e.tick(now + TUNING.staleMs + 1); expect(r.e.controls.walking).toBe(false); expect(r.e.controls.mode).toBe('lost');
  });
  it('ignores a single fist', () => { expect(new Rig().run(1000, 'fist', 'open').walking).toBe(false); });
  it('ignores a brief accidental clench', () => {
    const r = new Rig(); r.run(500, 'open', 'open'); r.run(130, 'fist', 'fist');
    expect(r.e.controls.walking).toBe(false); expect(r.run(500, 'open', 'open').walking).toBe(false);
  });
  it('steers with the right fist, relative to where walking began', () => {
    const r = new Rig(); r.run(600, 'fist', 'fist', 0.62);
    expect(Math.abs(r.e.controls.steer)).toBeLessThan(0.05);
    expect(r.run(500, 'fist', 'fist', 0.62 + TUNING.steerRange).steer).toBeGreaterThan(0.8);
    r.run(200, 'fist', 'fist', 0.62); // a hand travels, it does not teleport
    expect(r.run(700, 'fist', 'fist', 0.62 - TUNING.steerRange).steer).toBeLessThan(-0.8);
    expect(Math.abs(r.run(700, 'fist', 'fist', 0.62).steer)).toBeLessThan(0.1);
  });
  it('stops and enables interaction when both hands open', () => {
    const r = new Rig(); r.run(600, 'fist', 'fist');
    const c = r.run(200, 'open', 'open'); expect(c.walking).toBe(false); expect(c.mode).toBe('interact');
  });
});

describe('lost tracking', () => {
  it.each([['left', null, 'fist'], ['right', 'fist', null], ['both', null, null]] as const)('stops on the first frame without %s hand', (_n, l, rr) => {
    const r = new Rig(); expect(r.run(600, 'fist', 'fist').walking).toBe(true);
    expect(r.run(1, l, rr).walking).toBe(false);
  });
  it('stops when the tracker goes silent', () => {
    const r = new Rig(); r.run(600, 'fist', 'fist'); r.e.tick(r.t + TUNING.staleMs - 50); expect(r.e.controls.walking).toBe(true);
    r.e.tick(r.t + TUNING.staleMs + 1); expect(r.e.controls.walking).toBe(false); expect(r.e.controls.mode).toBe('lost');
  });
  it('rejects low-confidence hands', () => {
    const e = new GestureEngine({ ...DEFAULT_CALIBRATION });
    for (let t = 0; t < 1500; t += DT) e.frame({ t, hands: [{ ...syntheticHand('left', 'fist', 0.3, 0.5), score: 0.4 }, syntheticHand('right', 'fist', 0.7, 0.5)] });
    expect(e.controls.walking).toBe(false); expect(e.controls.left.present).toBe(false);
  });
});

describe('pinch', () => {
  it('grips on pinch and lets go when the fingers part', () => {
    const r = new Rig(); r.run(300, 'open', 'open'); expect(r.run(200, 'open', 'pinch').right.gripping).toBe(true);
    expect(r.run(250, 'open', 'open').right.gripping).toBe(false);
  });
  it('is not triggered by a fist', () => { const r = new Rig(); r.run(300, 'open', 'open'); expect(r.run(800, 'fist', 'fist').right.gripping).toBe(false); });
  it('keeps the grip when the pinch closes into a fist, so things can be carried', () => {
    const r = new Rig(); r.run(300, 'open', 'open'); r.run(200, 'open', 'pinch');
    const c = r.run(700, 'fist', 'fist'); expect(c.right.gripping).toBe(true); expect(c.walking).toBe(true);
  });
  it('drops on lost tracking', () => { const r = new Rig(); r.run(300, 'open', 'pinch'); expect(r.run(1, 'open', null).right.gripping).toBe(false); });
});

describe('hand identity', () => {
  it('separates two hands that share a wrong label', () => {
    const e = new GestureEngine({ ...DEFAULT_CALIBRATION });
    for (let t = 0; t < 300; t += DT) e.frame({ t, hands: [syntheticHand('right', 'open', 0.7, 0.5), { ...syntheticHand('left', 'open', 0.3, 0.5), side: 'right' }] });
    expect(e.controls.left.palmX).toBeLessThan(0.5); expect(e.controls.right.palmX).toBeGreaterThan(0.5);
  });
  it('survives a one-frame label swap', () => {
    const r = new Rig(); r.run(600, 'fist', 'fist'); const a = syntheticHand('left', 'fist', 0.3, 0.5), b = syntheticHand('right', 'fist', 0.7, 0.5);
    r.e.frame({ t: r.t + DT, hands: [{ ...a, side: 'right' }, { ...b, side: 'left' }] });
    expect(r.e.controls.right.palmX).toBeGreaterThan(0.6); expect(r.e.controls.walking).toBe(true);
  });
});

describe('smoothing and calibration', () => {
  it('reduces jitter on a still hand', () => {
    const f = new OneEuro(1.1, 5); let raw = 0, out = 0, seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.02;
    for (let i = 0; i < 200; i++) { const v = 0.5 + rnd(), o = f.next(v, i * DT); if (i > 20) { raw += (v - 0.5) ** 2; out += (o - 0.5) ** 2; } }
    expect(out).toBeLessThan(raw * 0.4);
  });
  it('debounces', () => { const d = new Debounced<'a' | 'b'>('a', { a: 0, b: 100 }); d.next('b', 0); expect(d.next('b', 50)).toBe('a'); expect(d.next('b', 100)).toBe('b'); });
  it('derives ordered thresholds that recognise the calibrated poses', () => {
    const c = new Calibrator(); let t = 0, out = null; const seq: Pose[] = ['open', 'fist', 'pinch'];
    for (let i = 0; i < 400 && !out; i++) { t += DT; const p = seq[c.index]; out = c.update([measure(syntheticHand('left', p, 0.3, 0.5, 0.2, 0.002).world), measure(syntheticHand('right', p, 0.7, 0.5, 0.2, 0.002).world)], t); }
    expect(out).not.toBeNull(); expect(out!.fist).toBeLessThan(out!.open); expect(out!.pinchOn).toBeLessThan(out!.pinchOff);
  });
  it('does not advance with one hand missing', () => { const c = new Calibrator(); for (let t = 0; t < 5000; t += DT) c.update([measure(syntheticHand('left', 'open', 0.3, 0.5).world)], t); expect(c.index).toBe(0); });
});

/** Landmarks MediaPipe really returned for its own test photos, some of them rotated or flipped before detection. */
type Tri = [number, number, number];
const real = JSON.parse(readFileSync(new URL('./fixtures/landmarks.json', import.meta.url), 'utf8')) as Record<string, { side: Side; score: number; landmarks: Tri[]; world: Tri[] }[]>;
const p3 = ([x, y, z]: Tri) => ({ x, y, z });
const photo = (name: string, side?: Side, screenX?: number, i = 0): RawHand => {
  const h = real[name][i], dx = screenX === undefined ? 0 : 1 - screenX - h.landmarks[0][0];
  return { side: side ?? h.side, score: h.score, landmarks: h.landmarks.map(([x, y, z]) => ({ x: x + dx, y, z })), world: h.world.map(p3) };
};
const fistsReal = (e: GestureEngine, from: number, ms: number, l: string, r: string) => { let t = from; for (; t < from + ms; t += DT) e.frame({ t, hands: [photo(l, 'left', 0.3), photo(r, 'right', 0.7)] }); return t; };

describe('recognition on real photos', () => {
  const pose = (n: string, i = 0) => classify(measure(photo(n, undefined, undefined, i).world), DEFAULT_CALIBRATION, 'none');
  it.each(['fist', 'fist_10', 'fist_20', 'fist_30', 'fist_-20', 'thumb_up', 'thumb_up_flipped'])('%s is a fist', (n) => expect(pose(n)).toBe('fist'));
  it.each([['right_hands', 0], ['right_hands', 1], ['left_hands', 0], ['left_hands', 1]] as const)('%s %i is open', (n, i) => expect(pose(n, i)).toBe('open'));
  it.each(['pointing_up', 'victory'])('%s is none of the poses', (n) => expect(pose(n)).toBe('none'));
  it('does not take a flat hand with the thumb tucked in for a pinch', () => {
    for (const i of [0, 1]) expect(classify(measure(photo('woman_hands', undefined, undefined, i).world), { ...DEFAULT_CALIBRATION, pinchOn: 0.42 }, 'open')).not.toBe('pinch');
  });
  it('walks forward on two fists and backward with a real thumb-down', () => {
    const e = new GestureEngine({ ...DEFAULT_CALIBRATION }); let t = fistsReal(e, 0, 700, 'fist', 'fist');
    expect(e.controls.walking).toBe(true); expect(e.controls.direction).toBe(1);
    t = fistsReal(e, t, 400, 'thumb_up_flipped', 'fist'); // the jump between photos may restart the walk
    fistsReal(e, t, 500, 'thumb_up_flipped', 'fist'); expect(e.controls.walking).toBe(true); expect(e.controls.direction).toBe(-1);
  });
  it('does not walk backward with the thumb up', () => { const e = new GestureEngine({ ...DEFAULT_CALIBRATION }); fistsReal(e, 0, 1000, 'thumb_up', 'fist'); expect(e.controls.walking).toBe(true); expect(e.controls.direction).toBe(1); });
  it.each([['fist_10', 10], ['fist_20', 20], ['fist_30', 30], ['fist_-20', -20]] as const)('measures the tilt of %s', (n, deg) => {
    const e = new GestureEngine({ ...DEFAULT_CALIBRATION }), t = fistsReal(e, 0, 700, 'fist', 'fist'); fistsReal(e, t, 900, 'fist', n);
    // Photo rotated clockwise in the camera image = counter-clockwise for the mirrored user.
    expect(e.controls.walking).toBe(true); expect(Math.abs(-e.controls.tilt - deg)).toBeLessThan(3); expect(Math.sign(e.controls.look)).toBe(-Math.sign(deg));
  });
});

describe('camera turn and steering', () => {
  const go = (e: GestureEngine, from: number, ms: number, x: number, tilt: number, noise = 0.001) => { let t = from; for (; t < from + ms; t += DT) e.frame({ t, hands: [syntheticHand('left', 'fist', 0.3, 0.5, 0.2, noise), syntheticHand('right', 'fist', x, 0.5, 0.2, noise, tilt)] }); return t; };
  const walkThen = (x: number, tilt: number, s = {}, noise = 0.001) => { const e = new GestureEngine({ ...DEFAULT_CALIBRATION }, { sensitivity: 1, deadzone: 4, ...s }), t = go(e, 0, 700, 0.62, 0); go(e, t, 800, x, tilt, noise); return e.controls; };
  it('a small deliberate tilt turns noticeably, in the direction of the tilt', () => {
    // look 0.25 is 0.6 rad/s, about 34 degrees per second.
    expect(walkThen(0.62, 10).look).toBeGreaterThan(0.25); expect(walkThen(0.62, -10).look).toBeLessThan(-0.25);
  });
  it('ignores tremor inside the dead zone', () => { expect(walkThen(0.62, 2.5).look).toBe(0); expect(walkThen(0.62, 0, {}, 0.004).look).toBe(0); });
  it('is limited, however far the wrist turns', () => { expect(walkThen(0.62, 85, { sensitivity: 3 }).look).toBe(1); expect(walkThen(0.62, 85).tilt).toBeLessThanOrEqual(TUNING.lookLimit); });
  it('follows the sensitivity setting', () => { const lo = walkThen(0.62, 12, { sensitivity: 0.5 }).look, hi = walkThen(0.62, 12, { sensitivity: 2 }).look; expect(hi / lo).toBeGreaterThan(3); });
  it('tilting does not steer', () => { const c = walkThen(0.62, 25); expect(c.look).toBeGreaterThan(0.6); expect(Math.abs(c.steer)).toBeLessThan(0.05); });
  it('steering does not turn the camera, even with a little forearm tilt', () => { const c = walkThen(0.62 + TUNING.steerRange, 8); expect(c.steer).toBeGreaterThan(0.8); expect(c.look).toBe(0); });
  it('uses the angle at the start of the walk as neutral', () => { const e = new GestureEngine({ ...DEFAULT_CALIBRATION }); go(e, 0, 1200, 0.62, 22); expect(e.controls.walking).toBe(true); expect(e.controls.look).toBe(0); });
  it('stops turning the moment walking stops', () => { const r = new Rig(); r.run(600, 'fist', 'fist'); const c = r.run(200, 'open', 'open'); expect(c.look).toBe(0); expect(c.steer).toBe(0); expect(c.direction).toBe(1); });
  it('keeps settings within limits', () => { expect(clampSetting('sensitivity', 99)).toBe(3); expect(clampSetting('deadzone', NaN)).toBe(4); });
});

describe('walking backward', () => {
  it('needs both fists and the left thumb down, and returns to forward', () => {
    const r = new Rig(); expect(r.run(700, 'fist', 'fist').direction).toBe(1);
    const e = new Rig(); let c = e.run(900, 'thumbdown', 'fist'); expect(c.walking).toBe(true); expect(c.direction).toBe(-1);
    c = e.run(1500, 'fist', 'fist'); expect(c.walking).toBe(true); expect(c.direction).toBe(1);
  });
  it('ignores the right thumb', () => { const c = new Rig().run(900, 'fist', 'thumbdown'); expect(c.direction).toBe(1); });
  it('does nothing with an open right hand', () => { expect(new Rig().run(900, 'thumbdown', 'open').walking).toBe(false); });
});

describe('unreliable tracking', () => {
  it('distrusts hands that are cut off or tiny', () => {
    expect(trust(syntheticHand('left', 'open', 0.5, 0.5))).toBeGreaterThan(0.9);
    expect(trust(syntheticHand('left', 'open', -0.02, 0.5))).toBeLessThan(TUNING.confidence.keep);
    expect(trust(syntheticHand('left', 'open', 0.5, 0.5, 0.02))).toBeLessThan(TUNING.confidence.keep);
    expect(trust({ ...syntheticHand('left', 'open', 0.5, 0.5), landmarks: [] })).toBe(0);
  });
  it('stops on an impossible jump and needs a new activation', () => {
    const r = new Rig(); r.run(600, 'fist', 'fist', 0.6); expect(r.run(1, 'fist', 'fist', 0.95).walking).toBe(false); expect(r.e.controls.stopped).toBe('unreliable tracking');
    expect(r.run(100, 'fist', 'fist', 0.95).walking).toBe(false); expect(r.run(500, 'fist', 'fist', 0.95).walking).toBe(true);
  });
  it('has hysteresis on confidence', () => {
    const e = new GestureEngine({ ...DEFAULT_CALIBRATION }), f = (t: number, score: number) => e.frame({ t, hands: [{ ...syntheticHand('left', 'open', 0.3, 0.5), score }] });
    f(0, 0.58); expect(e.controls.left.present).toBe(false); f(33, 0.8); expect(e.controls.left.present).toBe(true); f(66, 0.58); expect(e.controls.left.present).toBe(true); f(99, 0.45); expect(e.controls.left.present).toBe(false);
  });
  it('closing the hand quickly does not pinch on the way', () => {
    const r = new Rig(); r.run(300, 'open', 'open'); const n = r.e.controls.right.pinches; r.run(33, 'open', 'pinch'); r.run(600, 'fist', 'fist'); expect(r.e.controls.right.pinches).toBe(n);
  });
  it('calibrates each hand on its own', () => {
    const c = new Calibrator(); let t = 0, out = null; const seq: Pose[] = ['open', 'fist', 'pinch'];
    for (let i = 0; i < 400 && !out; i++) { t += DT; const p = seq[c.index]; out = c.update((['left', 'right'] as const).map((side) => ({ ...measure(syntheticHand(side, p, 0.5, 0.5, 0.2, 0.002).world), side })), t); }
    expect(out!.hands!.left!.fist).toBeLessThan(out!.hands!.left!.open); expect(out!.hands!.right!.pinchOn).toBeLessThan(out!.hands!.right!.pinchOff);
  });
});
