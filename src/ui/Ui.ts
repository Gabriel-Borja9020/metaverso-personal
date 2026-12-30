import '@fontsource-variable/figtree';
import './style.css';
import type { CameraError } from '../tracking/HandCamera.ts';
import type { CalStep } from '../tracking/calibration.ts';
import type { Controls, HandState } from '../tracking/gestures.ts';
import type { HandCursor } from '../player/Interaction.ts';

const ERRORS: Record<CameraError, string> = {
  denied: 'The browser blocked the camera. Allow it from the camera icon in the address bar, then try again.',
  missing: 'No camera was found. Connect one, then try again.',
  busy: 'Another app is using the camera. Close it, then try again.',
  insecure: 'Browsers only share the camera with secure pages. Open Nexus on localhost or over https.',
  model: 'The hand tracking files did not load. Check that public/models and public/wasm exist, then try again.',
  ended: 'The camera disconnected. Reconnect it, then start again.',
};
const STEPS: Record<CalStep, [string, string]> = {
  open: ['Hold up both hands, open', 'Palms to the camera, about an arm’s length away.'],
  fist: ['Now close both fists', 'This is how you walk.'],
  pinch: ['Pinch thumb and index finger', 'Both hands. This is how you pick things up.'],
};
const LINKS = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 13, 17], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20]];

export class Ui {
  onStart: () => void = () => {};
  onRecalibrate: () => void = () => {};
  onSkipCalibration: () => void = () => {};
  onHub: () => void = () => {};
  onMute: () => boolean = () => false;
  private root = document.querySelector<HTMLElement>('#ui')!;
  private $ = <T extends HTMLElement = HTMLElement>(s: string) => this.root.querySelector<T>(s)!;
  private cursors: HTMLElement[];
  private toastTimer = 0;
  private aimed: HTMLElement | null = null;
  private lastDraw = 0;

  constructor() {
    this.root.innerHTML = `
      <div class="hud" hidden>
        <div class="place"></div>
        <div class="tools"><button data-pinch class="t-hub">Hub</button><button data-pinch class="t-cal">Recalibrate</button><button data-pinch class="t-mute">Sound on</button></div>
        <div class="status" data-mode="lost" role="status"><canvas width="264" height="198" aria-hidden="true"></canvas><div><b></b><span></span></div></div>
        <div class="steer"><i></i></div>
        <div class="cursor" hidden><em></em></div><div class="cursor" hidden><em></em></div>
      </div>
      <div class="toast" role="status"></div>
      <div class="stats" hidden></div>
      <div class="cal" hidden><div><canvas width="640" height="480" aria-hidden="true"></canvas><div class="bar"><i></i></div><div class="row"><h2></h2><span class="steps"></span></div><p></p><button class="link">Use standard settings</button></div></div>
      <div class="welcome" hidden><h1>Nexus</h1><p class="lead">Six places to walk through with your bare hands. Your webcam is the only controller.</p><p class="error" role="alert" hidden></p><button class="primary">Turn on camera</button><p class="note">Video is processed on this computer and never recorded or sent anywhere. Sit where the camera can see both hands.</p></div>
      <div class="fade"><div><p>Nexus</p><i></i></div></div>`;
    this.cursors = [...this.root.querySelectorAll<HTMLElement>('.cursor')];
    this.$('.primary').onclick = () => this.onStart();
    this.$('.t-cal').onclick = () => this.onRecalibrate();
    this.$('.t-hub').onclick = () => this.onHub();
    this.$('.t-mute').onclick = (e) => { (e.currentTarget as HTMLElement).textContent = this.onMute() ? 'Sound off' : 'Sound on'; };
    this.$('.cal .link').onclick = () => this.onSkipCalibration();
  }

  screen(s: 'welcome' | 'calibrate' | 'play') { this.$('.welcome').hidden = s !== 'welcome'; this.$('.cal').hidden = s !== 'calibrate'; this.$('.hud').hidden = s !== 'play'; if (s !== 'play') this.$('.toast').classList.remove('on'); }
  busy(text: string | null) { const b = this.$<HTMLButtonElement>('.primary'); b.disabled = text !== null; b.textContent = text ?? 'Turn on camera'; }
  error(e: CameraError | null) { const p = this.$('.error'); p.hidden = !e; p.textContent = e ? ERRORS[e] : ''; }
  place(name: string, inHub: boolean) { this.$('.place').textContent = name; this.$('.t-hub').hidden = inHub; }
  fade(on: boolean, text = '') { const f = this.$('.fade'); f.classList.toggle('clear', !on); if (on) { f.querySelector('p')!.textContent = text; this.progress(0); } }
  progress(p: number) { this.$('.fade').style.setProperty('--p', String(p)); }
  toast(text: string, ms = 4200) { const t = this.$('.toast'); t.textContent = text; t.classList.add('on'); clearTimeout(this.toastTimer); this.toastTimer = window.setTimeout(() => t.classList.remove('on'), ms); }
  stats(text: string) { const s = this.$('.stats'); s.hidden = false; s.textContent = text; }

  calibration(step: CalStep, index: number, progress: number, hint: string) {
    const [h, p] = STEPS[step];
    this.$('.cal h2').textContent = h; this.$('.cal p').textContent = hint || p; this.$('.cal .steps').textContent = `${index + 1} of 3`; this.$('.cal .bar i').style.transform = `scaleX(${progress})`;
  }

  status(c: Controls) {
    const s = this.$('.status'), [title, sub] = this.describe(c);
    if (s.dataset.mode !== c.mode) s.dataset.mode = c.mode;
    const b = s.querySelector('b')!, t = s.querySelector('span')!; if (b.textContent !== title) b.textContent = title; if (t.textContent !== sub) t.textContent = sub;
    this.$('.steer').classList.toggle('on', c.walking); this.$('.steer i').style.transform = `translateX(${c.steer * 84}px)`;
  }
  private describe(c: Controls): [string, string] {
    if (c.mode === 'lost') return ['Hands not visible', 'Raise both hands to continue'];
    if (c.walking) return ['Walking', 'Move your right fist to turn'];
    if (!c.left.present || !c.right.present) return [`${c.left.present ? 'Right' : 'Left'} hand not visible`, 'Movement is paused'];
    if (c.left.gripping || c.right.gripping) return ['Holding', 'Part your fingers to let go'];
    if (c.mode === 'interact') return ['Ready', 'Pinch to pick up, fists to walk'];
    return ['Open both hands', 'or close both fists to walk'];
  }
  cursor(i: 0 | 1, c: HandCursor) {
    const e = this.cursors[i]; e.hidden = !c.visible; if (!c.visible) return;
    e.style.transform = `translate(${c.x * innerWidth}px, ${c.y * innerHeight}px)`; e.classList.toggle('hot', c.hot || !!c.ui); e.classList.toggle('grip', c.gripping);
    const l = e.firstElementChild!; if (l.textContent !== c.label) l.textContent = c.label;
  }
  aim(el: HTMLElement | null) { if (el === this.aimed) return; this.aimed?.classList.remove('aim'); el?.classList.add('aim'); this.aimed = el; }

  /** Mirrored camera view with the detected skeletons on top. */
  preview(video: HTMLVideoElement, hands: HandState[], now: number, big: boolean) {
    if (now - this.lastDraw < (big ? 32 : 66)) return; this.lastDraw = now;
    const cv = this.$<HTMLCanvasElement>(big ? '.cal canvas' : '.status canvas'), g = cv.getContext('2d')!, { width: w, height: h } = cv;
    g.globalAlpha = 1; g.fillStyle = '#0d1518'; g.fillRect(0, 0, w, h);
    if (video.videoWidth) { g.save(); g.globalAlpha = big ? 0.6 : 0.4; g.translate(w, 0); g.scale(-1, 1); g.drawImage(video, 0, 0, w, h); g.restore(); }
    g.lineCap = g.lineJoin = 'round'; g.lineWidth = w / 110;
    for (const s of hands) {
      if (!s.present) continue; g.strokeStyle = s.gesture === 'none' ? '#f3f1ea' : '#9fe3e6'; g.beginPath();
      for (const chain of LINKS) chain.forEach((k, i) => { const p = s.landmarks[k]; if (i) g.lineTo(p.x * w, p.y * h); else g.moveTo(p.x * w, p.y * h); });
      g.stroke();
    }
  }
}
