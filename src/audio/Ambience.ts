import type { Camera, Vector3 } from 'three';
import type { ActDef, SoundDef, SoundKind, WorldManifest } from '../../shared/manifest.ts';

type Voice = { out: GainNode; stop: () => void };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** All sound is synthesised, so there is nothing to download and every world loops seamlessly. */
export class Ambience {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private bus: GainNode | null = null;
  private white!: AudioBuffer;
  private brown!: AudioBuffer;
  private live: { def: SoundDef; gate: GainNode; stop: () => void }[] = [];
  private pending: WorldManifest | null = null;
  muted = false;

  /** Must be called from a user gesture. */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext());
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = c.createDynamicsCompressor(); this.master.connect(comp).connect(c.destination);
    const n = c.sampleRate * 4; this.white = c.createBuffer(1, n, c.sampleRate); this.brown = c.createBuffer(1, n, c.sampleRate);
    const w = this.white.getChannelData(0), b = this.brown.getChannelData(0); let l = 0;
    for (let i = 0; i < n; i++) { w[i] = Math.random() * 2 - 1; l = (l + 0.02 * w[i]) / 1.02; b[i] = l * 3.5; }
    for (let i = 0; i < 4000; i++) { const k = i / 4000; b[i] = b[i] * k + b[n - 4000 + i] * (1 - k); } // hide the loop seam
    if (this.pending) this.enter(this.pending);
  }
  toggleMute() { this.muted = !this.muted; if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.1); return this.muted; }

  enter(m: WorldManifest) {
    this.pending = m; const c = this.ctx; if (!c) return;
    this.leave(); this.pending = m;
    this.bus = c.createGain(); this.bus.gain.value = 0; this.bus.gain.linearRampToValueAtTime(1, c.currentTime + 2.5); this.bus.connect(this.master);
    for (const def of m.sounds) {
      const v = this.voice(def.kind), gate = c.createGain(); gate.gain.value = def.link ? 0 : def.gain; v.out.connect(gate);
      if (def.p) gate.connect(this.panner(def.p, def.radius ?? 6)).connect(this.bus); else gate.connect(this.bus);
      this.live.push({ def, gate, stop: v.stop });
    }
  }
  leave() {
    const c = this.ctx, old = this.live, bus = this.bus; this.live = []; this.bus = null; this.pending = null; if (!c || !bus) return;
    bus.gain.cancelScheduledValues(c.currentTime); bus.gain.setTargetAtTime(0, c.currentTime, 0.25); setTimeout(() => { old.forEach((v) => v.stop()); bus.disconnect(); }, 1200);
  }
  private panner(p: readonly number[], ref: number) { return new PannerNode(this.ctx!, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: ref, rolloffFactor: 1.4, positionX: p[0], positionY: p[1], positionZ: p[2] }); }

  update(cam: Camera, isOn: (id: string) => boolean) {
    const c = this.ctx; if (!c) return; const l = c.listener, p = cam.position, e = cam.matrixWorld.elements;
    if (l.positionX) { l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z; l.forwardX.value = -e[8]; l.forwardY.value = -e[9]; l.forwardZ.value = -e[10]; l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0; }
    for (const s of this.live) if (s.def.link) s.gate.gain.setTargetAtTime(isOn(s.def.link) ? s.def.gain : 0, c.currentTime, 0.3);
  }

  // ---- building blocks -------------------------------------------------
  private noise(buf: AudioBuffer, type: BiquadFilterType, f: number, q = 0.7, gain = 1, rate = 1) {
    const c = this.ctx!, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
    s.buffer = buf; s.loop = true; s.playbackRate.value = rate; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = gain; s.connect(b).connect(g); s.start(0, Math.random() * 3);
    return { s, b, g };
  }
  private lfo(target: AudioParam, f: number, depth: number) { const o = this.ctx!.createOscillator(), g = this.ctx!.createGain(); o.frequency.value = f; g.gain.value = depth; o.connect(g).connect(target); o.start(); return o; }
  private tone(to: AudioNode, f: number, t: number, dur: number, gain: number, o: { type?: OscillatorType; to?: number; attack?: number } = {}) {
    const c = this.ctx!, s = c.createOscillator(), g = c.createGain(); s.type = o.type ?? 'sine'; s.frequency.setValueAtTime(f, t); if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + (o.attack ?? 0.006)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(g).connect(to); s.start(t); s.stop(t + dur + 0.05);
  }
  private burst(to: AudioNode, t: number, dur: number, f: number, gain: number, type: BiquadFilterType = 'bandpass', q = 1) {
    const n = this.noise(this.white, type, f, q, 0); n.g.gain.setValueAtTime(gain, t); n.g.gain.exponentialRampToValueAtTime(0.0001, t + dur); n.g.connect(to); n.s.stop(t + dur + 0.05);
  }

  private voice(kind: SoundKind): Voice {
    const c = this.ctx!, out = c.createGain(), src: AudioScheduledSourceNode[] = []; let alive = true;
    const add = (n: { s: AudioBufferSourceNode; b: BiquadFilterNode; g: GainNode }) => { src.push(n.s); n.g.connect(out); return n; };
    /** Repeats fn at random intervals until the world is left. */
    const every = (a: number, b: number, fn: (t: number) => void) => { const go = () => { if (!alive) return; if (c.state === 'running' && !document.hidden) fn(c.currentTime + 0.03); setTimeout(go, rnd(a, b) * 1000); }; setTimeout(go, rnd(0, b) * 1000); };
    switch (kind) {
      case 'ocean': { const a = add(this.noise(this.brown, 'lowpass', 520, 0.5, 0.5)); src.push(this.lfo(a.g.gain, 0.088, 0.28), this.lfo(a.b.frequency, 0.088, 260)); const h = add(this.noise(this.white, 'bandpass', 2100, 0.5, 0.032)); src.push(this.lfo(h.g.gain, 0.088, 0.03), this.lfo(h.g.gain, 0.137, 0.012)); break; }
      case 'wind': { const a = add(this.noise(this.brown, 'bandpass', 380, 0.8, 0.9)); src.push(this.lfo(a.b.frequency, 0.07, 170), this.lfo(a.g.gain, 0.11, 0.4), this.lfo(a.g.gain, 0.043, 0.25)); break; }
      case 'city': { const a = add(this.noise(this.brown, 'lowpass', 190, 0.6, 0.7)); src.push(this.lfo(a.g.gain, 0.05, 0.2)); every(14, 40, (t) => this.tone(out, rnd(330, 420), t, 0.5, 0.012, { attack: 0.05 })); break; }
      case 'stream': { for (const [f, g] of [[600, 0.12], [1500, 0.09], [3400, 0.035]]) { const n = add(this.noise(this.white, 'bandpass', f, 1.1, g)); src.push(this.lfo(n.b.frequency, rnd(0.2, 0.6), f * 0.22)); } every(0.05, 0.25, (t) => { const f = rnd(500, 1500); this.tone(out, f, t, 0.07, 0.03, { to: f * 1.6 }); }); break; }
      case 'bubbles': { const n = add(this.noise(this.brown, 'lowpass', 420, 0.6, 0.9)); src.push(this.lfo(n.g.gain, 3.3, 0.18)); add(this.noise(this.white, 'bandpass', 1900, 0.7, 0.05)); every(0.03, 0.11, (t) => { const f = rnd(180, 700); this.tone(out, f, t, 0.08, 0.07, { to: f * 1.8 }); }); break; }
      case 'crackle': { add(this.noise(this.brown, 'lowpass', 260, 0.6, 0.35)); every(0.02, 0.28, (t) => this.burst(out, t, rnd(0.008, 0.04), rnd(1200, 5200), rnd(0.1, 0.6), 'bandpass', 2)); break; }
      case 'birds': every(0.9, 4.5, (t) => { const pan = c.createStereoPanner(); pan.pan.value = rnd(-0.9, 0.9); pan.connect(out); const f = rnd(2300, 4600), n = Math.floor(rnd(1, 6)), up = Math.random() > 0.5, d = rnd(0.05, 0.13); for (let i = 0; i < n; i++) this.tone(pan, f * rnd(0.94, 1.06), t + i * (d + 0.05), d, 0.06, { to: f * (up ? 1.3 : 0.76), attack: 0.02 }); setTimeout(() => pan.disconnect(), 2500); }); break;
      case 'crickets': for (const [f, p] of [[4300, 17], [4650, 21]]) { const o = c.createOscillator(), g = c.createGain(), s = c.createGain(); o.frequency.value = f; g.gain.value = 0.02; s.gain.value = 0.5; o.connect(g).connect(s).connect(out); o.start(); src.push(o, this.lfo(g.gain, p, 0.02), this.lfo(s.gain, rnd(0.25, 0.5), 0.5)); } break;
      case 'hum': for (const f of [50, 100.4, 151]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.value = 5 / f; o.connect(g).connect(out); o.start(); src.push(o); } break;
      case 'drone': { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.connect(out); src.push(this.lfo(lp.frequency, 0.04, 220)); for (const f of [55, 82.5, 110.3, 164.6, 220.7]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.value = 0.09; o.connect(g).connect(lp); o.start(); src.push(o, this.lfo(g.gain, rnd(0.03, 0.09), 0.06)); } every(5, 13, (t) => this.tone(out, [440, 554.4, 659.3, 880][Math.floor(rnd(0, 4))], t, 5, 0.014, { attack: 1.4 })); break; }
      case 'music': { const s = [196, 220, 261.6, 293.7, 329.6, 392, 440]; every(1.8, 4.2, (t) => { const f = s[Math.floor(rnd(0, s.length))]; this.tone(out, f, t, 4.5, 0.06, { attack: 0.04 }); this.tone(out, f * 2, t + 0.01, 2.6, 0.016, { attack: 0.02 }); if (Math.random() > 0.55) this.tone(out, f * 1.5, t + 0.45, 4, 0.035, { attack: 0.05 }); }); every(9, 14, (t) => { for (const f of [98, 146.8]) this.tone(out, f, t, 11, 0.05, { attack: 3.5 }); }); break; }
    }
    return { out, stop: () => { alive = false; for (const s of src) try { s.stop(); } catch { /* already stopped */ } out.disconnect(); } };
  }

  // ---- one-shots -------------------------------------------------------
  private at(p?: Vector3) { const n = this.panner(p ? [p.x, p.y, p.z] : [0, 0, 0], 2.5); n.connect(this.master); setTimeout(() => n.disconnect(), 6000); return p ? n : this.master; }
  impact(p: Vector3, k: number) { if (!this.ctx) return; const o = this.at(p), t = this.ctx.currentTime; this.tone(o, rnd(130, 190), t, 0.11, 0.1 + k * 0.35, { to: 60 }); this.burst(o, t, 0.05, 900, 0.05 + k * 0.25); }
  splash(p: Vector3, k: number) { if (!this.ctx) return; const o = this.at(p), t = this.ctx.currentTime; this.burst(o, t, 0.45, 1300, 0.2 + k * 0.4, 'bandpass', 0.6); for (let i = 0; i < 5; i++) { const f = rnd(400, 900); this.tone(o, f, t + 0.08 + i * rnd(0.03, 0.07), 0.09, 0.07, { to: f * 1.7 }); } }
  grab() { if (this.ctx) this.tone(this.master, 520, this.ctx.currentTime, 0.07, 0.05, { to: 740 }); }
  release() { if (this.ctx) this.tone(this.master, 560, this.ctx.currentTime, 0.07, 0.035, { to: 390 }); }
  step(soft: boolean) { if (!this.ctx) return; const t = this.ctx.currentTime; this.burst(this.master, t, soft ? 0.13 : 0.06, soft ? rnd(1300, 2000) : rnd(500, 800), soft ? 0.035 : 0.06, 'bandpass', 0.7); if (!soft) this.tone(this.master, 95, t, 0.06, 0.05); }
  travel() { if (!this.ctx) return; const t = this.ctx.currentTime, n = this.noise(this.white, 'bandpass', 300, 1.4, 0); n.b.frequency.exponentialRampToValueAtTime(3200, t + 0.9); n.g.gain.linearRampToValueAtTime(0.2, t + 0.5); n.g.gain.linearRampToValueAtTime(0, t + 1.3); n.g.connect(this.master); n.s.stop(t + 1.4); [261.6, 392, 523.3, 784].forEach((f, i) => this.tone(this.master, f, t + i * 0.09, 1.8, 0.05, { attack: 0.05 })); }
  act(kind: ActDef['sound'], p: Vector3, on: boolean) {
    if (!this.ctx) return; const o = this.at(p), t = this.ctx.currentTime;
    switch (kind) {
      case 'door': this.burst(o, t, 0.5, 320, 0.22, 'lowpass'); this.tone(o, 150, t + (on ? 0 : 0.55), 0.09, 0.3, { to: 70 }); break;
      case 'gong': for (const [m, g, d] of [[1, 0.4, 6], [1.51, 0.2, 5], [2.09, 0.18, 4], [2.83, 0.12, 3], [4.1, 0.06, 2]]) this.tone(o, 98 * m, t, d, g, { attack: 0.02 }); break;
      case 'chime': [523, 659, 784, 1046, 880].forEach((f, i) => this.tone(o, f * 2, t + i * rnd(0.06, 0.16), 2.4, 0.08)); break;
      case 'splash': this.burst(o, t, 0.8, 2600, 0.4, 'highpass'); break;
      case 'fabric': this.burst(o, t, 0.35, 700, 0.16, 'lowpass'); break;
      case 'tech': this.tone(o, on ? 440 : 660, t, 0.25, 0.12, { to: on ? 880 : 330 }); this.tone(o, on ? 660 : 440, t + 0.1, 0.3, 0.08); break;
      default: this.burst(o, t, 0.02, 2600, 0.5); this.tone(o, on ? 1300 : 900, t, 0.03, 0.12);
    }
  }
}
