import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';

function devPrefabWritebackPlugin(): Plugin {
  const prefabsDir = fileURLToPath(new URL('./src/data/prefabs', import.meta.url));
  const customConfigFile = fileURLToPath(new URL('./src/config/customConfig.json', import.meta.url));
  const isSafeId = (id: unknown): id is string =>
    typeof id === 'string' && /^[a-zA-Z0-9_-]{2,80}$/.test(id);

  return {
    name: 'dev-prefab-writeback',
    configureServer(server) {
      server.middlewares.use('/__dev/save-prefab', (req, res, next) => {
        if (req.method !== 'POST') return next();
        let raw = '';
        req.on('data', (chunk) => {
          raw += chunk;
        });
        req.on('end', () => {
          try {
            const doc = JSON.parse(raw) as { id?: unknown };
            if (!isSafeId(doc?.id)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Invalid prefab id' }));
              return;
            }
            fs.mkdirSync(prefabsDir, { recursive: true });
            const filePath = path.join(prefabsDir, `${doc.id}.json`);
            fs.writeFileSync(filePath, `${JSON.stringify(doc, null, 2)}\n`, 'utf8');
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, file: `src/data/prefabs/${doc.id}.json` }));
          } catch (err) {
            res.statusCode = 500;
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          }
        });
      });

      server.middlewares.use('/__dev/delete-prefab', (req, res, next) => {
        if (req.method !== 'POST') return next();
        let raw = '';
        req.on('data', (chunk) => {
          raw += chunk;
        });
        req.on('end', () => {
          try {
            const body = JSON.parse(raw) as { id?: unknown };
            if (!isSafeId(body?.id)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Invalid prefab id' }));
              return;
            }
            const filePath = path.join(prefabsDir, `${body.id}.json`);
            if (fs.existsSync(filePath)) {
              fs.unlinkSync(filePath);
            }
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true }));
          } catch (err) {
            res.statusCode = 500;
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          }
        });
      });

      server.middlewares.use('/__dev/save-config', (req, res, next) => {
        if (req.method !== 'POST') return next();
        let raw = '';
        req.on('data', (chunk) => {
          raw += chunk;
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(raw) as unknown;
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Invalid config bundle' }));
              return;
            }
            fs.mkdirSync(path.dirname(customConfigFile), { recursive: true });
            fs.writeFileSync(customConfigFile, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, file: 'src/config/customConfig.json' }));
          } catch (err) {
            res.statusCode = 500;
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          }
        });
      });

      server.middlewares.use('/__dev/reset-config', (req, res, next) => {
        if (req.method !== 'POST') return next();
        try {
          fs.mkdirSync(path.dirname(customConfigFile), { recursive: true });
          fs.writeFileSync(customConfigFile, '{}\n', 'utf8');
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true }));
        } catch (err) {
          res.statusCode = 500;
          res.end(JSON.stringify({ ok: false, error: String(err) }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [vue(), devPrefabWritebackPlugin()],
  server: {
    host: true,
    port: 5178,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:3001',
        ws: true,
        changeOrigin: true,
      },
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          phaser: ['phaser'],
          vue: ['vue', 'pinia'],
        },
      },
    },
  },
});
