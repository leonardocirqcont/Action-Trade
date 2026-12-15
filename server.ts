import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';

interface TenantSyncRecord {
  adminVersion: number;
  visitsVersion: number;
  lastUpdatedAt: string;
  lastVisitsUpdatedAt: string;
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
      const parsed = JSON.parse(raw) as Record<string, TenantSyncRecord>;
      for (const rec of Object.values(parsed)) {
        if (typeof rec.visitsVersion !== 'number') {
          rec.visitsVersion = Array.isArray(rec.visits) ? rec.visits.length : 0;
        }
        if (typeof rec.lastVisitsUpdatedAt !== 'string') {
          rec.lastVisitsUpdatedAt = rec.lastUpdatedAt || '';
        }
      }
      return parsed;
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
const pendingPasswordOverrides: Record<
  string,
  Record<
    string,
    {
      password: string;
      passwordChangedAt: string;
      userSnapshot?: Record<string, unknown>;
    }
  >
> = {};

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isDev =
    process.argv.includes('--dev') || process.env.NODE_ENV === 'development';

  // CORS completo (incluindo Private Network Access) para Android APK e Browser na rede local
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization'
    );
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.use(express.json({ limit: '50mb' }));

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
        visitsVersion: 0,
        lastUpdatedAt: '',
        lastVisitsUpdatedAt: '',
        lastUpdatedSummary: '',
      });
      return;
    }
    res.json({
      adminVersion: record.adminVersion,
      visitsVersion: record.visitsVersion || 0,
      lastUpdatedAt: record.lastUpdatedAt,
      lastVisitsUpdatedAt: record.lastVisitsUpdatedAt || '',
      lastUpdatedSummary: record.lastUpdatedSummary,
    });
  });

  app.get('/api/sync/:tenantId/snapshot', (req, res) => {
    const { tenantId } = req.params;
    const record = tenantStore[tenantId];
    if (!record) {
      res.json({
        adminVersion: 0,
        visitsVersion: 0,
        lastUpdatedAt: '',
        lastVisitsUpdatedAt: '',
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
    const mergedUsers = Array.isArray(body.users)
      ? [...(body.users as Array<Record<string, unknown>>)]
      : [...((existing?.masterData.users as Array<Record<string, unknown>>) || [])];

    const pendingForTenant = pendingPasswordOverrides[tenantId];
    if (pendingForTenant) {
      for (const [uid, override] of Object.entries(pendingForTenant)) {
        const uIdx = mergedUsers.findIndex((u) => u.id === uid);
        if (uIdx >= 0) {
          const prevChanged = String(mergedUsers[uIdx].passwordChangedAt || '');
          if (!prevChanged || override.passwordChangedAt >= prevChanged) {
            mergedUsers[uIdx] = {
              ...mergedUsers[uIdx],
              password: override.password,
              mustChangePassword: false,
              passwordChangedAt: override.passwordChangedAt,
            };
          }
        }
      }
      delete pendingPasswordOverrides[tenantId];
    }

    const nextRecord: TenantSyncRecord = {
      adminVersion: nextVersion,
      visitsVersion: existing?.visitsVersion || 0,
      lastUpdatedAt: now,
      lastVisitsUpdatedAt: existing?.lastVisitsUpdatedAt || '',
      lastUpdatedSummary:
        body.summary ||
        existing?.lastUpdatedSummary ||
        'Atualização de cadastros pelo Administrador',
      masterData: {
        users: mergedUsers,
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
      visitsVersion: nextRecord.visitsVersion,
      lastUpdatedAt: nextRecord.lastUpdatedAt,
      lastUpdatedSummary: nextRecord.lastUpdatedSummary,
    });
  });

  app.post('/api/sync/:tenantId/user-password', (req, res) => {
    const { tenantId } = req.params;
    const body = req.body as {
      userId?: string;
      currentPassword?: string;
      newPassword?: string;
      userSnapshot?: Record<string, unknown>;
    };

    const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
    const newPassword =
      typeof body.newPassword === 'string' ? body.newPassword : '';
    if (!userId || newPassword.length < 4) {
      res
        .status(400)
        .json({ ok: false, error: 'Dados inválidos para alteração de senha.' });
      return;
    }

    const now = new Date().toISOString();
    const record = tenantStore[tenantId];
    if (!record) {
      const snap = body.userSnapshot;
      if (snap && snap.id === userId) {
        const mustChange = Boolean(snap.mustChangePassword);
        if (
          !mustChange &&
          typeof snap.password === 'string' &&
          typeof body.currentPassword === 'string' &&
          snap.password !== body.currentPassword
        ) {
          // Only reject if caller sent a mismatched currentPassword vs snapshot
          res.status(403).json({ ok: false, error: 'Senha atual incorreta.' });
          return;
        }
      }
      pendingPasswordOverrides[tenantId] =
        pendingPasswordOverrides[tenantId] || {};
      pendingPasswordOverrides[tenantId][userId] = {
        password: newPassword,
        passwordChangedAt: now,
        userSnapshot: body.userSnapshot,
      };
      res.json({ ok: true, adminVersion: 0, pending: true });
      return;
    }

    const users = Array.isArray(record.masterData?.users)
      ? (record.masterData.users as Array<Record<string, unknown>>)
      : [];
    const idx = users.findIndex((u) => u.id === userId);

    if (idx >= 0) {
      const target = users[idx];
      const mustChange = Boolean(target.mustChangePassword);
      if (!mustChange) {
        if (
          typeof body.currentPassword !== 'string' ||
          target.password !== body.currentPassword
        ) {
          res.status(403).json({ ok: false, error: 'Senha atual incorreta.' });
          return;
        }
      }
      users[idx] = {
        ...target,
        password: newPassword,
        mustChangePassword: false,
        passwordChangedAt: now,
      };
    } else if (body.userSnapshot && body.userSnapshot.id === userId) {
      const mustChange = Boolean(body.userSnapshot.mustChangePassword);
      if (!mustChange && typeof body.currentPassword !== 'string') {
        res.status(403).json({ ok: false, error: 'Senha atual obrigatória.' });
        return;
      }
      users.push({
        ...body.userSnapshot,
        password: newPassword,
        mustChangePassword: false,
        passwordChangedAt: now,
      });
    } else {
      res
        .status(404)
        .json({ ok: false, error: 'Usuário não encontrado no servidor.' });
      return;
    }

    record.masterData.users = users;
    record.adminVersion = (record.adminVersion || 0) + 1;
    record.lastUpdatedAt = now;
    record.lastUpdatedSummary = 'Senha de acesso atualizada pelo usuário';
    saveStore(tenantStore);

    res.json({
      ok: true,
      adminVersion: record.adminVersion,
      lastUpdatedAt: record.lastUpdatedAt,
      lastUpdatedSummary: record.lastUpdatedSummary,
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
        adminVersion: 0,
        visitsVersion: 0,
        lastUpdatedAt: new Date().toISOString(),
        lastVisitsUpdatedAt: '',
        lastUpdatedSummary: 'Aguardando publicação inicial do Administrador',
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

    let changed = false;
    for (const v of incomingVisits) {
      const prev = existingMap.get(v.id);
      const nextVisit = { ...v, synced: true };
      // Visita já bloqueada no servidor permanece imutável; rascunhos e finalizações atualizam em tempo real
      if (!prev || !prev.locked) {
        if (JSON.stringify(prev) !== JSON.stringify(nextVisit)) {
          existingMap.set(v.id, nextVisit);
          changed = true;
        }
      }
    }

    if (changed) {
      tenantStore[tenantId].visits = Array.from(existingMap.values());
      tenantStore[tenantId].visitsVersion =
        (tenantStore[tenantId].visitsVersion || 0) + 1;
      tenantStore[tenantId].lastVisitsUpdatedAt = new Date().toISOString();
      saveStore(tenantStore);
    }

    res.json({
      ok: true,
      count: tenantStore[tenantId].visits.length,
      visitsVersion: tenantStore[tenantId].visitsVersion,
      lastVisitsUpdatedAt: tenantStore[tenantId].lastVisitsUpdatedAt,
    });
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
