import { describe, expect, it } from 'vitest';
import { Calibrator, DEFAULT_CALIBRATION } from '../src/tracking/calibration.ts';
import { Debounced, OneEuro } from '../src/tracking/filters.ts';
import { GestureEngine, measure, TUNING } from '../src/tracking/gestures.ts';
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
