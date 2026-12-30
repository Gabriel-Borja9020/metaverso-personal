import { syntheticHand, type Pose } from '../tracking/synthetic.ts';
import type { Side, TrackFrame } from '../tracking/types.ts';

/**
 * Development only (`?sim`): replaces the webcam with synthetic hands that go through the real recogniser.
 * Mouse: move = right hand, hold = pinch. W = both fists, then move the mouse sideways to steer.
 * With W: Q / E = tilt the right wrist, S = left thumb down. L = lose tracking.
 */
export class HandSim {
  left: { pose: Pose; x: number; y: number; size?: number; tilt?: number } | null = { pose: 'open', x: 0.25, y: 0.55 };
  right: { pose: Pose; x: number; y: number; size?: number; tilt?: number } | null = { pose: 'open', x: 0.72, y: 0.5 };
  constructor(emit: (f: TrackFrame) => void) {
    setInterval(() => emit({ t: performance.now(), hands: ([['left', this.left], ['right', this.right]] as const).filter((h) => h[1]).map(([s, h]) => syntheticHand(s as Side, h!.pose, h!.x, h!.y, h!.size ?? 0.2, 0.001, h!.tilt ?? 0)) }), 33);
    let lost = false;
    addEventListener('mousemove', (e) => { if (this.right) { this.right.x = 0.12 + (e.clientX / innerWidth) * 0.76; this.right.y = 0.16 + (e.clientY / innerHeight) * 0.68; } });
    addEventListener('mousedown', () => { if (this.right) this.right.pose = 'pinch'; });
    addEventListener('mouseup', () => { if (this.right) this.right.pose = 'open'; });
    addEventListener('keydown', (e) => { if (e.key === 'w' && !e.repeat) { if (this.left) this.left.pose = 'fist'; if (this.right) this.right.pose = 'fist'; } if (this.right && (e.key === 'q' || e.key === 'e')) this.right.tilt = e.key === 'q' ? -15 : 15; if (e.key === 's' && this.left?.pose === 'fist') this.left.pose = 'thumbdown'; if (e.key === 'l') { lost = !lost; this.left = lost ? null : { pose: 'open', x: 0.25, y: 0.55 }; this.right = lost ? null : { pose: 'open', x: 0.72, y: 0.5 }; } });
    addEventListener('keyup', (e) => { if (this.right && (e.key === 'q' || e.key === 'e')) this.right.tilt = 0; if (e.key === 's' && this.left?.pose === 'thumbdown') this.left.pose = 'fist'; if (e.key === 'w') { if (this.left) this.left.pose = 'open'; if (this.right) this.right.pose = 'open'; } });
  }
}
