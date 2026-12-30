import type { HandMetrics } from './gestures.ts';

import type { Side } from './types.ts';

export interface Thresholds {
  /** Finger extension (0..1) below which a hand is a fist, and above which it is open. */
  fist: number;
  open: number;
  /** Thumb-index gap relative to palm length: pinch engages below `on`, releases above `off`. */
  pinchOn: number;
  pinchOff: number;
}
/** Shared thresholds, plus each hand's own where they were measured. */
export interface Calibration extends Thresholds { hands?: Partial<Record<Side, Thresholds>> }
/** One hand's metrics during calibration. */
export type Sample = HandMetrics & { side?: Side };
export const DEFAULT_CALIBRATION: Calibration = { fist: 0.66, open: 0.84, pinchOn: 0.3, pinchOff: 0.5 };
const KEY = 'nexus.calibration.v1';

export function loadCalibration(): Calibration | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Calibration | null;
    const ok = (x?: Thresholds) => !!x && [x.fist, x.open, x.pinchOn, x.pinchOff].every(Number.isFinite);
    if (!c || !ok(c)) return null;
    for (const s of ['left', 'right'] as const) if (c.hands?.[s] && !ok(c.hands[s])) delete c.hands[s];
    return c;
  } catch { return null; }
}
export const saveCalibration = (c: Calibration) => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* private mode: keep for this visit only */ } };

export type CalStep = 'open' | 'fist' | 'pinch';
export const CAL_STEPS: CalStep[] = ['open', 'fist', 'pinch'];
const HOLD_MS = 1100;

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Guides the user through three poses and derives personal thresholds from what was measured. */
export class Calibrator {
  index = 0;
  progress = 0;
  hint = '';
  private samples: Record<CalStep, Sample[]> = { open: [], fist: [], pinch: [] };
  private last = 0;

  get step(): CalStep | null { return CAL_STEPS[this.index] ?? null; }

  /** Feed the metrics of all visible hands. Returns the result once every pose is captured. */
  update(hands: Sample[], t: number): Calibration | null {
    const step = this.step;
    if (!step) return null;
    const dt = this.last ? Math.min(100, t - this.last) : 0;
    this.last = t;
    const need = 2;
    const ok = hands.length >= need && hands.every((h) => this.plausible(step, h));
    this.hint = hands.length < need ? (hands.length ? 'Show both hands' : 'Raise your hands into view') : ok ? 'Hold still' : '';
    if (!ok) { this.progress = Math.max(0, this.progress - dt / HOLD_MS); if (this.progress === 0) this.samples[step] = []; return null; }
    this.samples[step].push(...hands);
    this.progress += dt / HOLD_MS;
    if (this.progress < 1) return null;
    this.progress = 0;
    this.index++;
    return this.step ? null : this.result();
  }

  /** Deliberately loose: it only has to tell the three poses apart before we know the user's hands. */
  private plausible(step: CalStep, h: HandMetrics) {
    if (step === 'open') return h.extension > 0.78 && h.pinch > 0.42 && h.straight >= 3;
    if (step === 'fist') return h.extension < 0.74 && h.indexExtension < 0.8 && h.curled >= 3;
    return h.pinch < 0.42 && h.indexExtension > 0.5;
  }

  private result(): Calibration {
    const hands: Calibration['hands'] = {};
    for (const s of ['left', 'right'] as const) if (CAL_STEPS.every((k) => this.samples[k].filter((x) => x.side === s).length >= 5)) hands[s] = this.derive((x) => x.side === s);
    return { ...this.derive(() => true), hands };
  }
  private derive(of: (x: Sample) => boolean): Thresholds {
    const m = (s: CalStep, k: 'extension' | 'pinch') => median(this.samples[s].filter(of).map((x) => x[k]));
    const open = m('open', 'extension'), fist = m('fist', 'extension'), gap = Math.max(0.12, open - fist);
    const wide = m('open', 'pinch'), closed = m('pinch', 'pinch'), span = Math.max(0.2, wide - closed);
    const on = clamp(closed + span * 0.24, 0.16, 0.42);
    return {
      fist: clamp(fist + gap * 0.42, 0.45, 0.8), open: clamp(fist + gap * 0.68, 0.6, 0.93),
      pinchOn: on, pinchOff: clamp(closed + span * 0.45, on + 0.1, 0.7),
    };
  }
}
