import { Worker } from 'node:worker_threads';
import type { SkyDef, Vec3 } from '../../shared/manifest.ts';
import type { Part } from './builder.ts';

export interface BakeLight { p: Vec3; color: Vec3; intensity: number; r: number; range: number }

export interface BakeShared {
  /** Baked vertices (the first `count` of the occluder set). */
  pos: Float32Array; nrm: Float32Array;
  /** Where light is sampled: vertices on a face's border are pulled slightly inwards, out of corner seams. */
  at: Float32Array;
  /** 1 where a vertex is buried in or pressed against other geometry. */
  buried: Uint8Array;
  occPos: Float32Array; occIdx: Uint32Array; occAlb: Float32Array; occEmis: Float32Array; porous: Uint8Array;
  direct: Float32Array; sunHit: Float32Array; light: Float32Array; next: Float32Array;
  probePos: Float32Array; probe: Float32Array;
  lights: BakeLight[]; rays: number;
}

const f32 = (n: number) => new Float32Array(new SharedArrayBuffer(n * 4));

export async function bake(parts: Part[], occluders: Part[], sky: SkyDef, lights: BakeLight[], probePos: number[], opt: { rays: number; bounces: number; threads: number }) {
  const all = [...parts, ...occluders];
  let vn = 0, inN = 0, count = 0;
  for (const p of all) { vn += p.pos.length / 3; if (!p.def.noOcclude) inN += p.idx.length; }
  for (const p of parts) count += p.pos.length / 3;
  const s: BakeShared = {
    pos: f32(vn * 3), nrm: f32(vn * 3), at: f32(vn * 3), buried: new Uint8Array(new SharedArrayBuffer(vn)), occPos: new Float32Array(0), occIdx: new Uint32Array(new SharedArrayBuffer(inN * 4)),
    occAlb: f32(vn * 3), occEmis: f32(vn * 3), porous: new Uint8Array(new SharedArrayBuffer(vn)),
    direct: f32(vn * 3), sunHit: f32(vn * 3), light: f32(vn * 3), next: f32(vn * 3),
    probePos: f32(probePos.length), probe: f32(probePos.length), lights, rays: opt.rays,
  };
  s.occPos = s.pos; s.probePos.set(probePos);
  let v = 0, i = 0;
  for (const p of all) {
    s.pos.set(p.pos, v * 3); s.nrm.set(p.nrm, v * 3);
    const n = p.pos.length / 3;
    for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) {
      s.occAlb[(v + k) * 3 + c] = Math.min(0.9, p.mean[c] * p.tint[k * 3 + c]);
      s.occEmis[(v + k) * 3 + c] = p.def.emissive?.[c] ?? 0;
    }
    s.porous.fill(p.def.card ? 1 : 0, v, v + n);
    if (!p.def.noOcclude) for (const q of p.idx) s.occIdx[i++] = q + v;
    v += n;
  }
  pullInwards(s, all);
  const workers = Array.from({ length: opt.threads }, () => new Worker(new URL('./bake-worker.ts', import.meta.url), { workerData: { ...s, sky } }));
  const run = (job: string, total: number) => {
    let at = 0; const step = Math.max(64, Math.ceil(total / (opt.threads * 24)));
    return Promise.all(workers.map((w) => new Promise<void>((ok, bad) => {
      const next = () => { if (at >= total) { w.off('message', next); w.off('error', bad); ok(); return; } const from = at; at = Math.min(total, at + step); w.postMessage({ job, from, to: at }); };
      w.on('message', next); w.on('error', bad); next();
    })));
  };
  await run('direct', vn);
  for (let k = 0; k < vn * 3; k++) s.light[k] = s.direct[k] + s.sunHit[k];
  for (let b = 0; b < opt.bounces; b++) {
    await run('indirect', vn);
    for (let k = 0; k < vn * 3; k++) s.light[k] = s.direct[k] + s.sunHit[k] + s.next[k];
  }
  await run('probes', probePos.length / 3);
  await Promise.all(workers.map((w) => w.terminate()));
  unbury(s, parts);
  // The sun itself stays a runtime light so it keeps crisp shadows and highlights.
  const out = new Float32Array(count * 3);
  for (let k = 0; k < count * 3; k++) out[k] = s.direct[k] + s.next[k];
  return { baked: out, probes: Array.from(s.probe, (x) => +x.toFixed(3)), vertices: vn };
}

function pullInwards(s: BakeShared, parts: Part[]) {
  s.at.set(s.pos); let base = 0;
  for (const p of parts) {
    const n = p.pos.length / 3, sum = new Float32Array(n * 3), cnt = new Uint16Array(n);
    if (!p.def.card) for (let t = 0; t < p.idx.length; t += 3) for (let c = 0; c < 3; c++) {
      const m = (p.pos[p.idx[t] * 3 + c] + p.pos[p.idx[t + 1] * 3 + c] + p.pos[p.idx[t + 2] * 3 + c]) / 3;
      for (let j = 0; j < 3; j++) { sum[p.idx[t + j] * 3 + c] += m; if (!c) cnt[p.idx[t + j]]++; }
    }
    for (let v = 0; v < n; v++) if (cnt[v]) {
      const d = [0, 1, 2].map((c) => sum[v * 3 + c] / cnt[v] - p.pos[v * 3 + c]), l = Math.hypot(...d), k = l > 0 ? Math.min(0.3, 0.05 / l) : 0;
      for (let c = 0; c < 3; c++) s.at[(base + v) * 3 + c] += d[c] * k;
    }
    base += n;
  }
}

/** Buried vertices would smear black over the visible part of their triangles, so they borrow light from their neighbours. */
function unbury(s: BakeShared, parts: Part[]) {
  let base = 0;
  for (const p of parts) {
    const n = p.pos.length / 3; let bad = Uint8Array.from(s.buried.subarray(base, base + n));
    if (!p.def.card) for (let it = 0; it < 6 && bad.includes(1); it++) {
      const sd = new Float32Array(n * 3), sn = new Float32Array(n * 3), w = new Uint16Array(n), after = bad.slice();
      for (let t = 0; t < p.idx.length; t += 3) for (let j = 0; j < 3; j++) for (const a of [p.idx[t + ((j + 1) % 3)], p.idx[t + ((j + 2) % 3)]]) {
        const v = p.idx[t + j]; if (!bad[v] || bad[a]) continue;
        w[v]++; for (let c = 0; c < 3; c++) { sd[v * 3 + c] += s.direct[(base + a) * 3 + c]; sn[v * 3 + c] += s.next[(base + a) * 3 + c]; }
      }
      for (let v = 0; v < n; v++) if (w[v]) { after[v] = 0; for (let c = 0; c < 3; c++) { s.direct[(base + v) * 3 + c] = sd[v * 3 + c] / w[v]; s.next[(base + v) * 3 + c] = sn[v * 3 + c] / w[v]; } }
      bad = after;
    }
    base += n;
  }
}
