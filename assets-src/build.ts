/**
 * Asset pipeline: `npm run assets [-- world ...] [--fast] [--textures]`
 * Textures are rebuilt only when missing or requested.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import type { WorldSource } from './lib/builder.ts';
import { exportWorld } from './lib/export.ts';
import { buildTextures, TEXTURE_NAMES } from './textures.ts';

const MEANS = new URL('./texture-means.json', import.meta.url).pathname, TEX = new URL('../public/textures/', import.meta.url).pathname;
const args = process.argv.slice(2);

if (args[0] === '--texture-worker') {
  const log = console.log; console.log = () => {}; // the encoder is very chatty
  const means = await buildTextures(args.slice(1)); console.log = log;
  writeFileSync(3, JSON.stringify(means)); process.exit(0);
}

const threads = Number(args.find((a) => a.startsWith('--threads='))?.slice(10)) || Math.max(1, Math.min(8, availableParallelism() - 3));
const worlds = args.filter((a) => !a.startsWith('--'));
const forced = args.find((a) => a.startsWith('--textures='))?.slice(11).split(',');
const todo = forced ?? TEXTURE_NAMES.filter((n) => args.includes('--textures') || !existsSync(`${TEX}${n}_c.ktx2`) || !existsSync(MEANS));
let means = existsSync(MEANS) ? JSON.parse(readFileSync(MEANS, 'utf8')) : {};
if (todo.length) {
  const t = performance.now(), n = Math.min(threads, todo.length);
  const res = await Promise.all(Array.from({ length: n }, (_, i) => new Promise<object>((ok, bad) => {
    const p = spawn(process.execPath, [import.meta.filename, '--texture-worker', ...todo.filter((_, k) => k % n === i)], { stdio: ['ignore', 'ignore', 'inherit', 'pipe'] });
    let s = ''; p.stdio[3]!.on('data', (d) => (s += d)); p.on('close', (c) => (c ? bad(new Error('texture worker failed')) : ok(JSON.parse(s))));
  })));
  means = Object.assign(means, ...res); writeFileSync(MEANS, JSON.stringify(means));
  console.log(`${todo.length} texture sets in ${((performance.now() - t) / 1000).toFixed(1)}s`);
}
const ALL = ['hub', 'beach', 'spa', 'apartment', 'zen', 'observatory', 'mountain'].filter((w) => existsSync(new URL(`./worlds/${w}.ts`, import.meta.url)));
for (const id of worlds.length ? worlds : ALL) {
  const mod = (await import(`./worlds/${id}.ts`)) as { default: WorldSource };
  await exportWorld(mod.default, means, { fast: args.includes('--fast'), threads });
}
