import type { HandLandmarker } from '@mediapipe/tasks-vision';
import type { RawHand, TrackFrame } from './types.ts';

export type CameraError = 'denied' | 'missing' | 'busy' | 'insecure' | 'model' | 'ended';
const MIN_INTERVAL = 1000 / 31;

/** Owns the webcam and the landmark detector; emits one TrackFrame per processed image. */
export class HandCamera {
  readonly video = document.createElement('video');
  onFrame: (f: TrackFrame) => void = () => {};
  onError: (e: CameraError) => void = () => {};
  /** Rolling inference time in ms. */
  latency = 0;
  /** Rolling time from grabbing an image to acting on it, in ms. */
  delay = 0;
  /** Processed camera images per second. */
  rate = 0;
  backend: 'worker' | 'main' | 'none' = 'none';
  private worker: Worker | null = null;
  private local: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private busy = false;
  private lastSent = 0;
  private seen = -1;
  private lastResult = 0;
  private loading: Promise<void> | null = null;

  constructor() { this.video.muted = true; this.video.playsInline = true; }

  /** Loads the model. Safe to call early so it is ready when permission is granted. */
  load() { return (this.loading ??= this.loadDetector().catch((e) => { this.loading = null; throw e; })); }

  private async loadDetector() {
    const base = new URL(import.meta.env.BASE_URL, location.href).href;
    try {
      const w = new Worker(new URL('./tracker.worker.ts', import.meta.url), { type: 'module' });
      await new Promise<void>((ok, bad) => {
        const timer = setTimeout(() => bad(new Error('worker timed out')), 30000);
        w.onmessage = (e) => { clearTimeout(timer); if (e.data.ready) ok(); else bad(new Error(e.data.error)); };
        w.onerror = (e) => { clearTimeout(timer); bad(new Error(e.message)); };
        w.postMessage({ base });
      }).catch((e) => { w.terminate(); throw e; });
      w.onmessage = (e) => this.receive(e.data.t, e.data.hands, e.data.ms);
      w.onerror = () => { this.busy = false; };
      this.worker = w; this.backend = 'worker';
    } catch (err) {
      console.warn('Hand tracking worker unavailable, using the main thread.', err);
      const { createDetector } = await import('./detector.ts');
      this.local = await createDetector(base, false); this.backend = 'main';
    }
  }

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) { this.onError('insecure'); return false; }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: 'user' } });
    } catch (e) {
      const n = (e as DOMException).name;
      this.onError(n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'missing' : 'busy');
      return false;
    }
    this.stream.getVideoTracks()[0].addEventListener('ended', () => { this.receiveNone(); this.onError('ended'); });
    this.video.srcObject = this.stream;
    await this.video.play();
    try { await this.load(); } catch (e) { console.error(e); this.stop(); this.onError('model'); return false; }
    this.poll();
    return true;
  }
  stop() { this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.video.srcObject = null; }

  /** Polls for decoded camera frames. Unlike requestVideoFrameCallback this keeps its pace when painting slows down. */
  private poll = () => {
    if (!this.stream) return;
    setTimeout(this.poll, 6);
    const n = this.video.getVideoPlaybackQuality?.().totalVideoFrames ?? performance.now();
    if (n !== this.seen && !this.busy) { this.seen = n; void this.grab(); }
  };
  private async grab() {
    const now = performance.now();
    if (this.busy || document.hidden || now - this.lastSent < MIN_INTERVAL - 4 || !this.video.videoWidth) return;
    this.busy = true; this.lastSent = now;
    try {
      if (this.worker) {
        const image = await createImageBitmap(this.video, { resizeWidth: 480, resizeHeight: Math.round((480 * this.video.videoHeight) / this.video.videoWidth), resizeQuality: 'low' });
        this.worker.postMessage({ image, t: now }, [image]);
      } else {
        const { toHands } = await import('./detector.ts');
        this.receive(now, toHands(this.local!.detectForVideo(this.video, now)), performance.now() - now);
      }
    } catch { this.busy = false; }
  }
  private receive(t: number, hands: RawHand[], ms: number) { this.busy = false; 
    const now = performance.now();
    this.latency += (ms - this.latency) * 0.1; this.delay += (now - t - this.delay) * 0.1;
    if (this.lastResult) this.rate += (1000 / Math.max(1, now - this.lastResult) - this.rate) * 0.1;
    this.lastResult = now; this.onFrame({ t, hands, aspect: this.video.videoWidth / Math.max(1, this.video.videoHeight) });
  }
  private receiveNone() { this.onFrame({ t: performance.now(), hands: [] }); }
}
