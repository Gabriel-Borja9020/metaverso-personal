// Walks fixed routes with both fists closed and reports where the player ends up (`?sim&bg&world=...`).
const n = window.nexus, s = n.sim, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = [];
const pose = (p) => { s.left = { pose: p, x: 0.15, y: 0.75 }; s.right = { pose: p, x: 0.6, y: 0.5 }; };
const f = (p) => [p.x, p.y, p.z].map((v) => +v.toFixed(2)).join(', ');
const ROUTES = {
  spa: [['into pool by the steps', -0.1, 0.95, -2.1, Math.PI / 2, 2600], ['and back out', null, null, null, -Math.PI / 2, 3800], ['closed sauna door blocks', 4.79, 0.95, 0.4, Math.PI, 2500], ['open sauna door lets through', 4.79, 0.95, 0.4, Math.PI, 2500, 'saunadoor']],
  mountain: [['cabin steps and door', 1.6, 2.5, 3.3, -Math.PI / 2, 4600], ['down the jetty and stop at its end', -1.2, 1.6, -5.4, 0, 6000]],
  zen: [['over the bridge', 0.4, 1.6, 6, 0, 8000]],
  beach: [['into the sea', -1, 3, 0, 0, 9000]],
  apartment: [['into the glass', -2, 0.95, -2.5, 0, 2500], ['bedroom door shut', 1.2, 0.95, 2, -Math.PI / 2, 2000], ['bedroom door open', 1.2, 0.95, 2, -Math.PI / 2, 2500, 'door']],
  observatory: [['into the rim', 0, 0.95, 4, 0.35, 7000]],
};
for (const [name, x, y, z, yaw, ms, open] of ROUTES[n.world.manifest.id] ?? []) {
  pose('open'); await sleep(300);
  if (open) { const a = n.world.acts.find((k) => k.def.id === open); if (!a.on) n.world.toggle(a); await sleep(900); }
  if (x !== null) n.player.body.setTranslation({ x, y, z }, true);
  n.player.yaw = yaw; await sleep(700); const from = f(n.player.position); let hi = -9, lo = 99;
  pose('fist'); for (let t = 0; t < ms; t += 50) { await sleep(50); hi = Math.max(hi, n.player.position.y); lo = Math.min(lo, n.player.position.y); }
  pose('open'); await sleep(400); log.push(`${name}: (${from}) -> (${f(n.player.position)}), height ${lo.toFixed(2)}..${hi.toFixed(2)}`);
}
export default log;
