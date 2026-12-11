import { studioAccess, accessErrors } from './services/verifySession.ts';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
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

  app.use(express.json({ limit: '50mb' }));

  for (const [route, handle] of Object.entries(speechRoutes)) {
    app.post(route, async (req, res) => {
      const access = await studioAccess(req.get('authorization'));
      if (access !== 200) {
        res.status(access).json({ error: accessErrors[access] });
        return;
      }
      const result = await handle(req.body ?? {}, (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim());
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
