// Dev-console helper: replaces the webcam with real photos of hands so the whole pipeline can be tested without a person.
// Usage: await import('/tests/fake-camera.js') before pressing "Turn on camera", then drive window.fakeCam.
const load = (n) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = `/tests/fixtures/${n}.jpg`; });
const [fist, hands, thumb] = await Promise.all([load('fist'), load('right_hands'), load('thumb_up')]);
const cv = document.createElement('canvas'); cv.width = 640; cv.height = 480;
const g = cv.getContext('2d');
// `dx` shifts the user's right hand, in fractions of the mirrored image; `tilt` turns it clockwise for the user, in degrees.
// Poses: open, fist, and for the left hand thumbdown (a thumbs-up photo turned upside down).
const state = (window.fakeCam = { left: 'open', right: 'open', dx: 0, tilt: 0 });
const put = (pose, cx, flip, tilt = 0) => {
  if (!pose) return;
  if (pose === 'thumbdown') { const s = 250 / thumb.width; g.save(); g.translate(cx, 240); g.scale(s, -s); g.drawImage(thumb, -thumb.width / 2, -thumb.height / 2); g.restore(); return; }
  const img = pose === 'fist' ? fist : hands, [sx, sw, dw] = pose === 'fist' ? [0, 358, 270] : [372, 300, 200], sh = pose === 'fist' ? 354 : 382, dh = (dw * sh) / sw;
  g.save(); g.translate(cx, pose === 'fist' ? 90 : 120); if (flip) g.scale(-1, 1); if (tilt) { g.translate(0, dh * 0.8); g.rotate((-tilt * Math.PI) / 180); g.translate(0, -dh * 0.8); } g.drawImage(img, sx, 0, sw, sh, -dw / 2, 0, dw, dh); g.restore();
};
let dx = 0, tilt = 0;
setInterval(() => { dx += Math.max(-0.012, Math.min(0.012, state.dx - dx)); tilt += Math.max(-3, Math.min(3, state.tilt - tilt)); // hands move, they do not teleport
  g.fillStyle = '#8d8a84'; g.fillRect(0, 0, 640, 480); put(state.left, 480, true); put(state.right, 160 - dx * 640, false, tilt); }, 33);
navigator.mediaDevices.getUserMedia = async () => cv.captureStream(30);
export {};
