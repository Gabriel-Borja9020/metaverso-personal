// Walks into hub portals and pinches the way back (`?sim&bg&world=hub`). window.only = [first, last] limits the portals.
const n = window.nexus, s = n.sim, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = [];
const { Vector3 } = await import('three');
const until = async (f, ms) => { const t = performance.now(); while (performance.now() - t < ms) { if (f()) return Math.round(performance.now() - t); await sleep(30); } return null; };
const hands = (l, r = l) => { s.left = { pose: l, x: 0.15, y: 0.75 }; s.right = { pose: r, x: 0.6, y: 0.5 }; };
const place = (p, back) => { const nx = Math.sin(p.yaw), nz = Math.cos(p.yaw), b = n.player; b.body.setTranslation({ x: p.p[0] + nx * back, y: p.p[1] + 1.05, z: p.p[2] + nz * back }, true); b.yaw = p.yaw; };
const mem = () => `${n.renderer.info.memory.geometries} geo, ${n.renderer.info.memory.textures} tex, ${(performance.memory?.usedJSHeapSize / 1e6).toFixed(0)} MB js`;
const [a, z] = window.only ?? [0, 6];
for (const def of n.world.manifest.portals.slice(a, z)) {
  hands('open'); await sleep(400); place(def, 3); await sleep(500);
  hands('fist'); const walked = await until(() => n.world?.manifest.id === def.to, 9000);
  hands('open'); await sleep(1000); const at = n.player.position.clone(), m1 = mem(); await sleep(600);
  const still = at.distanceTo(n.player.position) < 0.03, grounded = Math.abs(at.y - n.player.position.y) < 0.02;
  const back = n.world.manifest.portals[0]; place(back, 2.4); await sleep(500);
  for (let i = 0; i < 10; i++) { const v = new Vector3(back.p[0], back.p[1] + 1.3, back.p[2]).project(n.camera); s.right.x += ((v.x + 1) / 2 - n.controls.right.x) * 0.76; s.right.y += ((1 - v.y) / 2 - n.controls.right.y) * 0.68; await sleep(110); }
  const label = n.interaction.cursors.right.label; s.right.pose = 'pinch'; const returned = await until(() => n.world?.manifest.id === 'hub', 7000);
  hands('open'); await sleep(500);
  log.push(`${def.to}: walked in after ${walked} ms, stands still=${still && grounded}, ${m1}; back portal "${label}" by pinch in ${returned} ms, hub ${mem()}`);
}
export default log;
