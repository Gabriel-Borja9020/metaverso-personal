import { FilesetResolver, HandLandmarker, type HandLandmarkerResult } from '@mediapipe/tasks-vision';
import type { P3, RawHand } from './types.ts';

/** Creates the landmarker from files served by this app; no camera data leaves the machine. */
export async function createDetector(base: string, inWorker: boolean) {
  // MediaPipe looks for `self.import` when it needs an ES-module loader inside a module worker.
  if (inWorker) (self as unknown as { import: (u: string) => Promise<unknown> }).import = (u) => import(/* @vite-ignore */ u);
  const files = await FilesetResolver.forVisionTasks(new URL('wasm', base).href, inWorker);
  const create = (delegate: 'GPU' | 'CPU') => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: new URL('models/hand_landmarker.task', base).href, delegate },
    // In a worker the GPU path needs a canvas of its own.
    ...(delegate === 'GPU' && typeof OffscreenCanvas !== 'undefined' ? { canvas: new OffscreenCanvas(480, 360) } : {}),
    runningMode: 'VIDEO', numHands: 2,
    minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  // Measured on Intel UHD graphics: about 35 ms per frame on the GPU against 80 ms on the CPU.
  try { return await create('GPU'); } catch (e) { console.warn('GPU hand tracking unavailable, using the CPU.', e); return create('CPU'); }
}
const p3 = (a: { x: number; y: number; z: number }[]): P3[] => a.map(({ x, y, z }) => ({ x, y, z }));

export function toHands(r: HandLandmarkerResult): RawHand[] {
  return r.landmarks.map((l, i) => ({
    landmarks: p3(l), world: p3(r.worldLandmarks[i]),
    score: r.handedness[i][0].score, side: r.handedness[i][0].categoryName === 'Left' ? 'left' : 'right',
  }));
}
