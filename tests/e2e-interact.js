// Exercises grabbing, carrying, throwing and switching in the current world (`?sim&world=...`).
const n = window.nexus, w = n.world, s = n.sim, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = [];
const { Vector3 } = await import('three');
/** Teleports the player to look straight at a point, then returns the hand position that aims at it. */
const face = async (p, back = 3.2) => {
  const b = n.player; let best = null;
  const c = new Vector3(...p), d = Math.hypot(b.position.x - c.x, b.position.z - c.z) || 1, x = c.x + ((b.position.x - c.x) / d) * back, z = c.z + ((b.position.z - c.z) / d) * back;
  b.body.setTranslation({ x, y: Math.max(b.position.y, p[1] - 1) + 0.95, z }, true); b.yaw = Math.atan2(-(c.x - x), -(c.z - z)); await sleep(700); best = 1; return best;
};
const aim = (p) => {
  const v = new Vector3(...p).project(n.camera), sx = (v.x + 1) / 2, sy = (1 - v.y) / 2;
  // Solve for the palm position that puts the pinch point there, by measuring the current offset.
  s.right.x += (sx - n.controls.right.x) * 0.76; s.right.y += (sy - n.controls.right.y) * 0.68;
};
const aimAt = async (get) => { for (let i = 0; i < 12; i++) { aim(get()); await sleep(120); } };
const hands = (l, r = l) => { s.left ??= { x: 0.2, y: 0.8 }; s.right ??= { x: 0.6, y: 0.5 }; s.left.pose = l; s.right.pose = r; };
s.left = { pose: 'open', x: 0.12, y: 0.85 }; s.right = { pose: 'open', x: 0.6, y: 0.5 }; await sleep(500);

const start = n.player.position.clone();
const near = w.props.filter((p) => p.def.model !== 'chair').sort((a, b) => a.object.position.distanceTo(start) - b.object.position.distanceTo(start)).slice(0, 2);
for (const p of near) {
  const com = () => { const c = p.body.worldCom(); return [c.x, c.y, c.z]; };
  await face(com()); await aimAt(com);
  const label = n.interaction.cursors.right.label; hands('open', 'pinch'); await sleep(450);
  const held = p.held, y0 = com()[1]; s.right.y -= 0.16; await sleep(700); const lifted = com()[1] - y0;
  hands('fist'); await sleep(1100); const q = n.player.position.clone(); await sleep(600);
  const carried = p.held && n.controls.walking, moved = q.distanceTo(n.player.position);
  hands('open'); await sleep(250); const dropped = !p.held; await sleep(1200);
  log.push(`${p.def.model}: aimed at "${label}", held=${held}, lifted ${lifted.toFixed(2)} m, carried while walking=${carried} (${moved.toFixed(2)} m), dropped=${dropped}, rests at y=${com()[1].toFixed(2)}`);
}
for (const a of w.acts.slice(0, 4)) {
  const at = () => [a.center.x, a.center.y, a.center.z];
  await face(at(), Math.max(1.7, a.radius + 0.9)); await aimAt(at); const on = a.on, v = a.vel, label = n.interaction.cursors.right.label;
  hands('open', 'pinch'); await sleep(200); hands('open'); await sleep(500);
  log.push(`${a.def.id}: aimed at "${label}", on ${on} -> ${a.on}, moving=${Math.abs(a.vel - v) > 0.01 || a.k > 0}`);
}
export default log;
