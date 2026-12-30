import type { WorldId } from '../../shared/manifest.ts';

/** Viewpoints for the pictures shown inside portals: x, z, yaw, pitch. */
const VIEWS: Record<WorldId, [number, number, number, number]> = {
  hub: [0, 5.4, 0, 0], beach: [-1, 7.5, -0.42, 0], spa: [0.4, 3.6, 0.55, -0.12], apartment: [-1.9, 1, 0.12, -0.03],
  zen: [0.4, 8.6, 0.02, 0], observatory: [0, 6.6, 0.24, 0.12], mountain: [0.6, 9, 0.2, 0],
};
/** Development only: renders every world's portal picture and has the dev server save it to `public/previews`. */
export async function shoot(ids = Object.keys(VIEWS) as WorldId[]) {
  const n = (window as never as { nexus: any }).nexus, done: string[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  for (const id of ids) {
    if (n.world?.manifest.id !== id) await n.travel(id);
    await new Promise((r) => setTimeout(r, 1500));
    const [x, z, yaw, pitch] = VIEWS[id], c = n.camera.clone(), r = n.renderer, w = innerWidth, h = innerHeight, ratio = r.getPixelRatio();
    c.position.set(x, n.player.position.y + 1.62, z); c.rotation.set(pitch, yaw, 0, 'YXZ'); c.aspect = 1.5; c.fov = 58; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
    r.setPixelRatio(1); r.setSize(768, 512, false); r.render(n.world.scene, c);
    const blob = await new Promise<Blob>((ok) => { r.domElement.toBlob((b: Blob) => ok(b), 'image/webp', 0.86); });
    r.setPixelRatio(ratio); r.setSize(w, h, false);
    const res = await fetch(`/__preview/${id}`, { method: 'POST', body: blob }); done.push(`${id} ${(blob.size / 1024).toFixed(0)} KB ${res.status}`);
  }
  return done;
}
