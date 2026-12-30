export interface P3 { x: number; y: number; z: number }
export type Side = 'left' | 'right';
/** none = visible but not a recognised pose. */
export type Gesture = 'open' | 'fist' | 'pinch' | 'none';

/** One detected hand as delivered by MediaPipe, in unmirrored camera space. */
export interface RawHand {
  landmarks: P3[];
  world: P3[];
  score: number;
  side: Side;
}
/** `aspect` is the camera image's width / height, needed to measure true angles in it. */
export interface TrackFrame { t: number; hands: RawHand[]; aspect?: number }

/** MediaPipe landmark indices used by the recogniser. */
export const LM = { wrist: 0, thumbMcp: 2, thumbTip: 4, indexMcp: 5, indexPip: 6, indexTip: 8, middleMcp: 9, pinkyMcp: 17 } as const;
export const FINGERS = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]] as const;
