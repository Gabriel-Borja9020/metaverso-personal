import type { Quality } from '../core/quality.ts';
import type { HandCamera } from '../tracking/HandCamera.ts';
import type { GestureEngine, HandState } from '../tracking/gestures.ts';
import { clampSetting, type MotionSettings, saveSettings } from '../tracking/settings.ts';
import { drawHands } from './skeleton.ts';

const DRAW_MS = 66, TEXT_MS = 150;
const GESTURES = { open: 'Open palm', fist: 'Fist', pinch: 'Pinch', none: 'Unclear' };
const MODES = { lost: 'Lost', idle: 'Waiting', interact: 'Interacting', walk: 'Walking' };

/** Live view of what the camera sees, what was recognised and what the controller does with it. Costs nothing while closed. */
export class MotionDebugger {
  private root: HTMLElement;
  private out = new Map<string, HTMLElement>();
  private drawn = 0; private written = 0;
  private engine: GestureEngine; private cam: HandCamera; private quality: Quality;

  constructor(parent: HTMLElement, engine: GestureEngine, cam: HandCamera, quality: Quality) {
    this.engine = engine; this.cam = cam; this.quality = quality;
    const row = (k: string, label: string) => `<dt>${label}</dt><dd data-k="${k}"></dd>`;
    const hand = (s: string, label: string) => `<section class="${s}"><h3>${label}</h3><b data-k="${s}-gesture"></b><meter min="0" max="1" low="0.5" high="0.65" optimum="1" data-k="${s}-meter"></meter><dl>${row(`${s}-conf`, 'Confidence')}${row(`${s}-ext`, 'Straightness')}${row(`${s}-pinch`, 'Pinch gap')}${row(`${s}-extra`, s === 'left' ? 'Thumb down' : 'Tilt')}</dl></section>`;
    const set = (k: keyof MotionSettings, label: string) => `<div class="set"><span>${label}</span><button data-pinch data-set="${k}" data-by="-1" aria-label="Lower ${label.toLowerCase()}">−</button><output data-k="${k}"></output><button data-pinch data-set="${k}" data-by="1" aria-label="Raise ${label.toLowerCase()}">+</button></div>`;
    this.root = document.createElement('aside'); this.root.className = 'debug'; this.root.hidden = true; this.root.setAttribute('aria-label', 'Motion diagnostics');
    this.root.innerHTML = `<canvas width="480" height="360" aria-hidden="true"></canvas>
      <div class="hands">${hand('left', 'Left hand')}${hand('right', 'Right hand')}</div>
      <dl class="wide">${row('mode', 'Controller')}${row('axes', 'Steer / turn')}${row('stopped', 'Last stop')}${row('perf', 'Rendering')}${row('track', 'Tracking')}</dl>
      ${set('sensitivity', 'Camera sensitivity')}${set('deadzone', 'Tilt dead zone')}`;
    parent.append(this.root);
    for (const e of this.root.querySelectorAll<HTMLElement>('[data-k]')) this.out.set(e.dataset.k!, e);
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('[data-set]')) b.onclick = () => this.change(b.dataset.set as keyof MotionSettings, Number(b.dataset.by));
  }
  get open() { return !this.root.hidden; }
  toggle(on = !this.open) { this.root.hidden = !on; this.written = 0; return on; }

  private change(k: keyof MotionSettings, by: number) {
    const s = this.engine.settings, step = k === 'sensitivity' ? 0.25 : 1;
    s[k] = clampSetting(k, s[k] + by * step); saveSettings(s); this.written = 0;
  }
  private put(k: string, v: string) { const e = this.out.get(k)!; if (e.textContent !== v) e.textContent = v; }
  private hand(h: HandState) {
    const s = h.side, m = h.metrics, on = h.present;
    this.put(`${s}-gesture`, on ? GESTURES[h.gesture] + (h.gripping ? ', holding' : '') : 'Not tracked');
    (this.out.get(`${s}-meter`) as HTMLMeterElement).value = h.confidence;
    this.put(`${s}-conf`, `${Math.round(h.confidence * 100)}%`);
    this.put(`${s}-ext`, on ? m.extension.toFixed(2) : '–'); this.put(`${s}-pinch`, on ? m.pinch.toFixed(2) : '–');
  }

  update(now: number) {
    if (!this.open) return;
    const c = this.engine.controls, { cam, quality } = this;
    if (now - this.drawn >= DRAW_MS) { this.drawn = now; drawHands(this.root.querySelector('canvas')!, cam.video, [c.left, c.right], 0.75); }
    if (now - this.written < TEXT_MS) return; this.written = now;
    this.hand(c.left); this.hand(c.right);
    this.put('left-extra', c.left.present ? (c.left.thumbDown ? 'Yes' : 'No') : '–');
    this.put('right-extra', c.walking ? `${c.tilt.toFixed(0)}°` : '–');
    this.put('mode', c.walking ? (c.direction > 0 ? 'Walking forward' : 'Walking backward') : c.arming > 0 ? `Starting ${Math.round(c.arming * 100)}%` : MODES[c.mode]);
    this.put('axes', `${c.steer.toFixed(2)} / ${c.look.toFixed(2)}`); this.put('stopped', c.stopped || '–');
    this.put('perf', `${quality.fps.toFixed(0)} fps at ${quality.scale}x`);
    this.put('track', cam.rate ? `${cam.rate.toFixed(0)}/s, ${cam.latency.toFixed(0)} ms, ${cam.delay.toFixed(0)} ms total` : 'No camera');
    this.put('sensitivity', `${this.engine.settings.sensitivity.toFixed(2)}x`); this.put('deadzone', `${this.engine.settings.deadzone}°`);
  }
}
