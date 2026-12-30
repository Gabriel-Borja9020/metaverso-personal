import type { HandLandmarker } from '@mediapipe/tasks-vision';
import { createDetector, toHands } from './detector.ts';

let detector: HandLandmarker | null = null;
self.onmessage = async (e: MessageEvent<{ base: string } | { image: ImageBitmap; t: number }>) => {
  const d = e.data;
  if ('base' in d) {
    try { detector = await createDetector(d.base, true); postMessage({ ready: true }); } catch (err) { postMessage({ error: String(err) }); }
    return;
  }
  const t0 = performance.now();
  try { postMessage({ t: d.t, hands: toHands(detector!.detectForVideo(d.image, d.t)), ms: performance.now() - t0 }); } catch (err) { postMessage({ t: d.t, hands: [], ms: 0, warn: String(err) }); } finally { d.image.close(); }
};
