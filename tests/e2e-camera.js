// Runs the complete camera flow on real hand photos and returns a log. Needs `npm run dev`; import from the console on the welcome screen.
localStorage.clear(); await import('/tests/fake-camera.js');
const n = window.nexus, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = [];
const pos = () => [n.player.position.x, n.player.position.z, n.player.yaw].map((v) => +v.toFixed(2));
const snap = (l) => log.push(`${l}: ${n.screen}/${n.controls.mode} walking=${n.controls.walking} steer=${n.controls.steer.toFixed(2)} pos=${pos()} "${document.querySelector('.status b').textContent}"`);
const until = async (f, ms = 4000) => { const t = performance.now(); while (!f() && performance.now() - t < ms) await sleep(2); return f() ? Math.round(performance.now() - t) + ' ms' : 'TIMEOUT'; };
const pose = (l, r = l) => { fakeCam.left = l; fakeCam.right = r; };
const title = () => document.querySelector('.cal h2').textContent;
document.querySelector('.primary').click();
log.push('camera and model ready: ' + await until(() => n.controls.left.present && n.controls.right.present, 12000));
log.push('calibrated open palms: ' + await until(() => title().includes('fists')));
pose('fist'); log.push('calibrated fists: ' + await until(() => title().includes('Pinch')));
document.querySelector('.cal .link').click(); pose('open'); log.push('interaction enabled: ' + await until(() => n.controls.mode === 'interact'));
pose('fist'); log.push('walk starts after: ' + await until(() => n.controls.walking)); await sleep(1500); snap('walking');
fakeCam.dx = 0.12; await sleep(1200); snap('right fist moved right'); fakeCam.dx = -0.09; await sleep(1900); snap('right fist moved left'); fakeCam.dx = 0; await sleep(400);
pose('fist', null); log.push('lost hand, stopped after: ' + await until(() => !n.controls.walking)); await sleep(150); const a = pos(); await sleep(500); log.push('drift after stop: ' + pos().map((v, i) => +(v - a[i]).toFixed(3))); snap('one hand lost');
pose('fist'); await until(() => n.controls.walking); pose('open'); log.push('open hands, stopped after: ' + await until(() => !n.controls.walking)); await sleep(250); snap('open');
log.push(`tracking ${n.cam.latency.toFixed(0)} ms (${n.cam.backend}), ${n.quality.fps.toFixed(0)} fps at ${n.quality.scale}x`);
export default log;
