// Checks every movement control and the diagnostics panel with simulated hands (`?sim&bg&world=hub`).
const n = window.nexus, s = n.sim, c = n.controls, p = n.player, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = [];
const ok = (name, pass, info) => log.push(`${pass ? 'PASS' : 'FAIL'} ${name}: ${info}`);
const set = (l, r = l, x = 0.6, tilt = 0) => { s.left = { pose: l, x: 0.25, y: 0.6 }; s.right = { pose: r, x, y: 0.6, tilt }; };
const fresh = async () => { set('open'); await sleep(350); p.body.setTranslation({ x: 0, y: 0.95, z: 5 }, true); p.yaw = 0; await sleep(250); set('fist'); await sleep(700); };
const run = async (ms) => { const a = p.position.clone(), y = p.yaw; await sleep(ms); return { x: p.position.x - a.x, z: p.position.z - a.z, yaw: ((p.yaw - y) * 57.3) / (ms / 1000) }; };
await fresh(); let r = await run(500); ok('forward', r.z < -0.6 && Math.abs(r.x) < 0.05, `dz ${r.z.toFixed(2)} m, camera ${r.yaw.toFixed(1)} deg/s`);
for (const t of [8, -8, 20]) { await fresh(); set('fist', 'fist', 0.6, t); await sleep(300); r = await run(400); ok(`wrist tilt ${t}`, Math.sign(-r.yaw) === Math.sign(t) && Math.abs(r.yaw) > 12 && Math.abs(c.steer) < 0.05, `camera ${(-r.yaw).toFixed(0)} deg/s to the ${t > 0 ? 'right' : 'left'}, steer ${c.steer.toFixed(2)}`); }
for (const d of [0.12, -0.12]) { await fresh(); set('fist', 'fist', 0.6 + d); await sleep(350); r = await run(450); ok(`steer ${d}`, Math.sign(r.x) === Math.sign(d) && Math.abs(r.x) > 0.2 && Math.abs(r.yaw) < 0.5, `sideways ${r.x.toFixed(2)} m, camera ${r.yaw.toFixed(1)} deg/s`); }
await fresh(); set('thumbdown', 'fist'); await sleep(900); r = await run(500); ok('left thumb down', c.direction === -1 && r.z > 0.3, `dz ${r.z.toFixed(2)} m, "${document.querySelector('.status b').textContent}"`);
await fresh(); s.right = null; await sleep(120); r = await run(400); ok('lost hand stops', !c.walking && Math.hypot(r.x, r.z) < 0.001, `moved ${Math.hypot(r.x, r.z).toFixed(4)} m`);
await fresh(); set('open'); await sleep(250); r = await run(300); ok('open hands stop', c.mode === 'interact' && Math.hypot(r.x, r.z) < 0.001, c.mode);
const pinch = async (el) => { const b = el.getBoundingClientRect(), x = (b.x + b.width / 2) / innerWidth, y = (b.y + b.height / 2) / innerHeight; for (let i = 0; i < 14; i++) { s.right.x += (x - c.right.x) * 0.7; s.right.y += (y - c.right.y) * 0.65; await sleep(90); } s.right.pose = 'pinch'; await sleep(250); s.right.pose = 'open'; await sleep(250); };
const q = (k) => document.querySelector(k); if (q('.debug').hidden) await pinch(q('.t-debug')); ok('panel opens by pinch', !q('.debug').hidden, q('.t-debug').getAttribute('aria-pressed'));
const was = n.engine.settings.sensitivity; await pinch(q('[data-set=sensitivity][data-by="1"]')); ok('sensitivity by pinch', n.engine.settings.sensitivity === was + 0.25 && JSON.parse(localStorage['nexus.motion.v1']).sensitivity === was + 0.25, `${was} -> ${q('.debug output').textContent}, saved`);
await pinch(q('[data-set=sensitivity][data-by="-1"]')); ok('and back', n.engine.settings.sensitivity === was, q('.debug output').textContent);
export default log;
