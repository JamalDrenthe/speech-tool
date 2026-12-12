import { studioAccess, accessErrors } from './services/verifySession.ts';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { runPaidSpeech, speechUsage } from './services/usageQuota.ts';
import { speechRoutes } from './services/speechApi.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load local .env files if present (Node 22 built-in)
for (const envFile of ['.env', '.env.local']) {
  const fullPath = path.join(__dirname, envFile);
  if (fs.existsSync(fullPath) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(fullPath);
    } catch {
      // Ignore malformed or unreadable env files
    }
  }
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

async function startServer() {
  const app = express();

  const usage = process.env.SPEECHOS_USAGE_SQLITE_PATH
    ? (await import('./services/usageSqlite.ts')).sqliteUsage(process.env.SPEECHOS_USAGE_SQLITE_PATH) : undefined;
  app.use(express.json({ limit: '50mb' }));

  app.post('/api/usage', async (req, res) => {
    const access = await studioAccess(req.get('authorization'));
    if (access.status !== 200) { res.status(access.status).json({ error: accessErrors[access.status] }); return; }
    const result = access.admin ? Response.json({ admin: true }) : await speechUsage(usage, access.uid);
    res.set('Cache-Control', 'no-store').status(result.status).json(await result.json());
  });

  for (const [route, handle] of Object.entries(speechRoutes)) {
    app.post(route, async (req, res) => {
      const access = await studioAccess(req.get('authorization'));
      if (access.status !== 200) {
        res.status(access.status).json({ error: accessErrors[access.status] });
        return;
      }
      const run = () => handle(req.body ?? {}, (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim());
      const result = access.admin ? await run() : await runPaidSpeech({
        db: usage, uid: access.uid, requestId: req.get('idempotency-key'), path: route, body: req.body, run,
      });
      res.status(result.status).json(await result.json());
    });
  }

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Speech Tool server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
