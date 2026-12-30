import type { HandState } from '../tracking/gestures.ts';

const LINKS = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 13, 17], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20]];
const COLOR = { left: '#ffc27a', right: '#9fe3e6' };

/** Mirrored camera image with all 21 landmarks of each hand; fainter while no pose is recognised. */
export function drawHands(cv: HTMLCanvasElement, video: HTMLVideoElement, hands: HandState[], brightness: number) {
  const g = cv.getContext('2d')!, { width: w, height: h } = cv;
  g.globalAlpha = 1; g.fillStyle = '#0d1518'; g.fillRect(0, 0, w, h);
  if (video.videoWidth) { g.save(); g.globalAlpha = brightness; g.translate(w, 0); g.scale(-1, 1); g.drawImage(video, 0, 0, w, h); g.restore(); }
  g.lineCap = g.lineJoin = 'round'; g.lineWidth = w / 120;
  for (const s of hands) {
    if (!s.present) continue;
    g.strokeStyle = g.fillStyle = COLOR[s.side]; g.globalAlpha = s.gesture === 'none' ? 0.55 : 1; g.beginPath();
    for (const chain of LINKS) chain.forEach((k, i) => { const p = s.landmarks[k]; if (i) g.lineTo(p.x * w, p.y * h); else g.moveTo(p.x * w, p.y * h); });
    g.stroke();
    for (const p of s.landmarks) { g.beginPath(); g.arc(p.x * w, p.y * h, w / 90, 0, 6.3); g.fill(); }
  }
  g.globalAlpha = 1;
}
