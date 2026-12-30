import { writeFileSync, mkdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Development helper: stores portal preview images rendered by the app itself. */
const previews = (): Plugin => ({
  name: 'nexus-previews', apply: 'serve',
  configureServer(s) {
    s.middlewares.use('/__preview', (req, res) => {
      const id = /^\/([a-z]+)$/.exec(req.url ?? '')?.[1];
      if (req.method !== 'POST' || !id) { res.statusCode = 400; res.end(); return; }
      const chunks: Buffer[] = []; req.on('data', (c) => chunks.push(c));
      req.on('end', () => { mkdirSync('public/previews', { recursive: true }); writeFileSync(`public/previews/${id}.webp`, Buffer.concat(chunks)); res.end('ok'); });
    });
  },
});
export default defineConfig({
  base: './', appType: 'mpa', plugins: [previews()],
  server: { host: '127.0.0.1', port: 5183, strictPort: true, watch: { ignored: ['**/assets-src/**'] } },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 3500 },
});
