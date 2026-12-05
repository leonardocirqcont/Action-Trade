import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';

interface TenantSyncRecord {
  adminVersion: number;
  lastUpdatedAt: string;
  lastUpdatedSummary: string;
  masterData: {
    users: unknown[];
    pdvs: unknown[];
    suppliers: unknown[];
    products: unknown[];
    surveys: unknown[];
    routes: unknown[];
  };
  visits: Array<
    { id: string; locked?: boolean; checkOutAt?: string } & Record<
      string,
      unknown
    >
  >;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'action-sync-store.json');

function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch {
    // Ignore if filesystem is read-only
  }
}

function loadStore(): Record<string, TenantSyncRecord> {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf-8');
      return JSON.parse(raw) as Record<string, TenantSyncRecord>;
    }
  } catch {
    // Ignore corrupt store file and start fresh
  }
  return {};
}

function saveStore(store: Record<string, TenantSyncRecord>) {
  try {
    ensureDataDir();
    fs.writeFileSync(STORE_FILE, JSON.stringify(store), 'utf-8');
  } catch {
    // Ignore write failure in read-only environments
  }
}

function getLanUrls(port: number): string[] {
  const interfaces = os.networkInterfaces();
  const urls: string[] = [];
  for (const ifaceList of Object.values(interfaces)) {
    if (!ifaceList) continue;
    for (const iface of ifaceList) {
      if (iface.family === 'IPv4' && !iface.internal) {
        urls.push(`http://${iface.address}:${port}`);
      }
    }
  }
  return urls;
}

const tenantStore: Record<string, TenantSyncRecord> = loadStore();

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isDev =
    process.argv.includes('--dev') || process.env.NODE_ENV === 'development';

  // CORS completo para permitir conexão do Android APK (Capacitor WebView) ao servidor local Windows
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization'
    );
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'ACTION Local Sync Server', port: PORT });
  });

  app.get('/api/server-info', (_req, res) => {
    res.json({
      ok: true,
      port: PORT,
      lanUrls: getLanUrls(PORT),
      localUrl: `http://localhost:${PORT}`,
    });
  });

  app.get('/api/sync/:tenantId/status', (req, res) => {
    const { tenantId } = req.params;
    const record = tenantStore[tenantId];
    if (!record) {
      res.json({
        adminVersion: 0,
        lastUpdatedAt: '',
        lastUpdatedSummary: '',
      });
      return;
    }
    res.json({
      adminVersion: record.adminVersion,
      lastUpdatedAt: record.lastUpdatedAt,
      lastUpdatedSummary: record.lastUpdatedSummary,
    });
  });

  app.get('/api/sync/:tenantId/snapshot', (req, res) => {
    const { tenantId } = req.params;
    const record = tenantStore[tenantId];
    if (!record) {
      res.json({
        adminVersion: 0,
        lastUpdatedAt: '',
        lastUpdatedSummary: '',
        masterData: null,
        visits: [],
      });
      return;
    }
    res.json(record);
  });

  app.post('/api/sync/:tenantId/admin-push', (req, res) => {
    const { tenantId } = req.params;
    const body = req.body as {
      users?: unknown[];
      pdvs?: unknown[];
      suppliers?: unknown[];
      products?: unknown[];
      surveys?: unknown[];
      routes?: unknown[];
      summary?: string;
      clientAdminVersion?: number;
      forceBump?: boolean;
    };

    const existing = tenantStore[tenantId];
    const currentVersion = existing?.adminVersion || 0;
    const requestedVersion = Number(body.clientAdminVersion) || 1;
    const nextVersion = body.forceBump
      ? Math.max(currentVersion + 1, requestedVersion)
      : Math.max(currentVersion, requestedVersion);

    const now = new Date().toISOString();
    const nextRecord: TenantSyncRecord = {
      adminVersion: nextVersion,
      lastUpdatedAt: now,
      lastUpdatedSummary:
        body.summary ||
        existing?.lastUpdatedSummary ||
        'Atualização de cadastros pelo Administrador',
      masterData: {
        users: Array.isArray(body.users)
          ? body.users
          : existing?.masterData.users || [],
        pdvs: Array.isArray(body.pdvs)
          ? body.pdvs
          : existing?.masterData.pdvs || [],
        suppliers: Array.isArray(body.suppliers)
          ? body.suppliers
          : existing?.masterData.suppliers || [],
        products: Array.isArray(body.products)
          ? body.products
          : existing?.masterData.products || [],
        surveys: Array.isArray(body.surveys)
          ? body.surveys
          : existing?.masterData.surveys || [],
        routes: Array.isArray(body.routes)
          ? body.routes
          : existing?.masterData.routes || [],
      },
      visits: existing?.visits || [],
    };

    tenantStore[tenantId] = nextRecord;
    saveStore(tenantStore);

    res.json({
      adminVersion: nextRecord.adminVersion,
      lastUpdatedAt: nextRecord.lastUpdatedAt,
      lastUpdatedSummary: nextRecord.lastUpdatedSummary,
    });
  });

  app.post('/api/sync/:tenantId/promoter-push', (req, res) => {
    const { tenantId } = req.params;
    const body = req.body as {
      visits?: Array<
        { id: string; locked?: boolean } & Record<string, unknown>
      >;
    };

    const incomingVisits = Array.isArray(body.visits) ? body.visits : [];
    if (!tenantStore[tenantId]) {
      tenantStore[tenantId] = {
        adminVersion: 1,
        lastUpdatedAt: new Date().toISOString(),
        lastUpdatedSummary: 'Base inicial',
        masterData: {
          users: [],
          pdvs: [],
          suppliers: [],
          products: [],
          surveys: [],
          routes: [],
        },
        visits: [],
      };
    }

    const existingMap = new Map(
      tenantStore[tenantId].visits.map((v) => [v.id, v])
    );

    for (const v of incomingVisits) {
      const prev = existingMap.get(v.id);
      if (!prev || !prev.locked || v.locked) {
        existingMap.set(v.id, { ...v, synced: true });
      }
    }

    tenantStore[tenantId].visits = Array.from(existingMap.values());
    saveStore(tenantStore);

    res.json({ ok: true, count: tenantStore[tenantId].visits.length });
  });

  const httpServer = http.createServer(app);

  if (isDev) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: '0.0.0.0',
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    const lanUrls = getLanUrls(PORT);
    console.log(`ACTION server running on http://localhost:${PORT}`);
    if (lanUrls.length > 0) {
      console.log(`LAN URLs (Android APK / rede local): ${lanUrls.join(', ')}`);
    }
  });
}

startServer();
