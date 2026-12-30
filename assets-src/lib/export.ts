import { Document, Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { BAKE_RANGE, type WorldManifest } from '../../shared/manifest.ts';
import { skyRadiance } from '../../shared/sky.ts';
import { bake } from './bake.ts';
import { Builder, type Part, type WorldSource } from './builder.ts';

const OUT = new URL('../../public/worlds/', import.meta.url).pathname;
const CELL = 28;

interface Merged { mat: string; pos: number[]; nrm: number[]; uv: number[]; col: number[]; bake: number[]; idx: number[] }
const u8 = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 255);

function append(m: Merged, p: Part, light: Float32Array | null, off: number) {
  const base = m.pos.length / 3, n = p.pos.length / 3;
  for (let i = 0; i < n * 3; i++) { m.pos.push(p.pos[i]); m.nrm.push(p.nrm[i]); }
  for (let i = 0; i < n * 2; i++) m.uv.push(p.uv[i]);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) { m.col.push(u8(p.tint[i * 3 + c])); m.bake.push(light ? u8(Math.sqrt(light[(off + i) * 3 + c] / BAKE_RANGE)) : 0); }
    m.bake.push(u8(p.weight[i]));
  }
  for (const i of p.idx) m.idx.push(i + base);
}

export async function exportWorld(src: WorldSource, means: Record<string, [number, number, number]>, opt: { fast: boolean; threads: number }) {
  const t0 = performance.now(), b = new Builder(means);
  src.build(b);
  const { min, max, step } = src.probes, n = [0, 1, 2].map((i) => Math.max(2, Math.ceil((max[i] - min[i]) / (i === 1 ? 1.6 : step)) + 1));
  const st = [0, 1, 2].map((i) => (max[i] - min[i]) / (n[i] - 1)), pp: number[] = [];
  for (let y = 0; y < n[1]; y++) for (let z = 0; z < n[2]; z++) for (let x = 0; x < n[0]; x++) {
    const px = min[0] + x * st[0], pz = min[2] + z * st[2];
    pp.push(px, min[1] + y * st[1] + Math.max(0, b.heightAt(px, pz)), pz);
  }
  const occ = [...b.actSinks.values()].flatMap((s) => s.parts);
  const { baked, probes, vertices } = await bake(b.statics.parts, occ, src.sky, b.lights, pp, { rays: opt.fast ? 12 : 48, bounces: opt.fast ? 1 : 3, threads: opt.threads });

  const doc = new Document().setLogger(new Logger(Logger.Verbosity.ERROR)), buf = doc.createBuffer(), scene = doc.createScene(src.id);
  const mats = new Map<string, ReturnType<Document['createMaterial']>>();
  const emit = (m: Merged, extras: Record<string, unknown>) => {
    if (!mats.has(m.mat)) mats.set(m.mat, doc.createMaterial(m.mat));
    const acc = (type: 'VEC2' | 'VEC3' | 'VEC4' | 'SCALAR', a: Float32Array | Uint8Array | Uint32Array, norm = false) => doc.createAccessor().setType(type).setArray(a as never).setNormalized(norm).setBuffer(buf);
    const prim = doc.createPrimitive().setMaterial(mats.get(m.mat)!)
      .setIndices(acc('SCALAR', new Uint32Array(m.idx)))
      .setAttribute('POSITION', acc('VEC3', new Float32Array(m.pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(m.nrm)))
      .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(m.uv)));
    const rgba = new Uint8Array((m.col.length / 3) * 4).fill(255);
    for (let i = 0; i < m.col.length; i++) rgba[Math.floor(i / 3) * 4 + (i % 3)] = m.col[i];
    prim.setAttribute('COLOR_0', acc('VEC4', rgba, true)).setAttribute('_BAKE', acc('VEC4', new Uint8Array(m.bake), true));
    scene.addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)).setExtras({ ...extras, m: m.mat }));
  };
  const group = (parts: Part[], light: Float32Array | null, cells: boolean, extras: Record<string, unknown>) => {
    const by = new Map<string, Merged>(); let off = 0;
    for (const p of parts) {
      let key: string = p.mat;
      // Terrain-sized parts stay whole, everything else is split into cells for culling.
      if (cells && p.pos.length < 30000) { const k = Math.floor(p.pos.length / 6) * 3; key += `|${Math.floor(p.pos[k] / CELL)}|${Math.floor(p.pos[k + 2] / CELL)}`; }
      if (!by.has(key)) by.set(key, { mat: p.mat, pos: [], nrm: [], uv: [], col: [], bake: [], idx: [] });
      append(by.get(key)!, p, light, off); off += p.pos.length / 3;
    }
    for (const m of by.values()) emit(m, extras);
  };
  group(b.statics.parts, baked, true, { k: 'static' });
  for (const [name, s] of b.models) group(s.parts, null, false, { k: 'model', id: name });
  for (const a of b.acts) { const s = b.actSinks.get(a.id)!; for (const p of s.parts) for (let i = 0; i < p.pos.length; i++) p.pos[i] -= a.p[i % 3]; group(s.parts, null, false, { k: 'act', id: a.id }); }
  for (const [id, p] of b.waterGeo) group([p], null, false, { k: 'water', id });

  let tris = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices()!.getCount() / 3;
  await MeshoptEncoder.ready; await MeshoptDecoder.ready;
  await doc.transform(dedup(), weld(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeTexcoord: 16 }));
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  mkdirSync(OUT, { recursive: true });
  const glb = await io.writeBinary(doc); writeFileSync(OUT + src.id + '.glb', glb);

  let skyE = 0; const c: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 64; i++) { skyRadiance(src.sky, 0, Math.sqrt(1 - (i + 0.5) / 64), 0, c); skyE += ((c[0] + c[1] + c[2]) / 3) * (Math.PI / 64); }
  const man: WorldManifest = {
    id: src.id, sky: src.sky, exposure: src.exposure, envIntensity: src.envIntensity, skyE, spawn: src.spawn, shadow: src.shadow, terrain: b.terrainDef, ground: b.ground,
    colliders: b.colliders, props: b.props, acts: b.acts, lamps: b.lamps, effects: b.effects, waters: b.waters, sounds: b.sounds, portals: b.portals,
    probes: { min, step: st as never, n: n as never, data: probes },
  };
  const round = (_: string, v: unknown) => (typeof v === 'number' ? +v.toFixed(4) : v);
  writeFileSync(OUT + src.id + '.json', JSON.stringify(man, round));
  console.log(`${src.id.padEnd(12)} ${(tris / 1000).toFixed(0)}k tris, ${(vertices / 1000).toFixed(0)}k verts baked, ${doc.getRoot().listNodes().length} draws, ${(glb.length / 1024).toFixed(0)} KB glb, ${b.props.length} props, ${b.acts.length} interactive, ${((performance.now() - t0) / 1000).toFixed(1)}s`);
}
