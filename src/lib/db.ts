import {
  DEFAULT_COMMERCIAL_LOGIN,
  DEFAULT_COMMERCIAL_NAME,
  DEFAULT_COMMERCIAL_PASS,
  DEFAULT_HR_LOGIN,
  DEFAULT_HR_NAME,
  DEFAULT_HR_PASS,
  MASTER_ADMIN_CPF,
  MASTER_ADMIN_DEFAULT_NAME,
  MASTER_ADMIN_DEFAULT_PASS,
  MASTER_ADMIN_LOGIN,
} from '@/src/config/constants';
import {
  getTodayISO,
  normalizeLoginKey,
  onlyDigits,
} from '@/src/lib/validators';
import type {
  AdminSyncMeta,
  PDV,
  Product,
  PromoterSyncState,
  RoutePlan,
  Supplier,
  SurveyTemplate,
  SyncQueueItem,
  SyncStatusSummary,
  UserProfile,
  VisitExecution,
} from '@/src/types/action';

const DB_NAME = 'action_trade_db';
const DB_VERSION = 2;
const LS_BACKUP_KEY = 'action_offline_backup_v2';
const SYNC_CHANNEL_NAME = 'action_sync_channel';
const SERVER_URL_STORAGE_KEY = 'action_server_url';

const STORES = {
  users: 'users',
  pdvs: 'pdvs',
  suppliers: 'suppliers',
  products: 'products',
  surveys: 'surveys',
  routes: 'routes',
  visits: 'visits',
  syncQueue: 'syncQueue',
} as const;

type StoreName = (typeof STORES)[keyof typeof STORES];

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

export function getConfiguredServerUrl(): string {
  try {
    const saved = localStorage.getItem(SERVER_URL_STORAGE_KEY);
    if (saved && saved.trim()) {
      return normalizeServerUrl(saved);
    }
  } catch {
    // Ignore storage error
  }
  const envUrl =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_API_BASE_URL === 'string'
      ? import.meta.env.VITE_API_BASE_URL
      : '';
  return normalizeServerUrl(envUrl);
}

export function setConfiguredServerUrl(url: string): string {
  const normalized = normalizeServerUrl(url);
  try {
    if (normalized) {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
  return normalized;
}

function getApiBaseUrl(): string {
  return getConfiguredServerUrl();
}

export function isNativeAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } })
    .Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  if (window.location.protocol === 'capacitor:') return true;
  return (
    window.location.hostname === 'localhost' &&
    !window.location.port &&
    typeof navigator !== 'undefined' &&
    /Android/i.test(navigator.userAgent)
  );
}

export interface ServerConnectionTestResult {
  ok: boolean;
  targetUrl: string;
  lanUrls: string[];
  localUrl?: string;
  error?: string;
}

export async function testServerConnection(
  candidateUrl?: string
): Promise<ServerConnectionTestResult> {
  const base =
    candidateUrl !== undefined
      ? normalizeServerUrl(candidateUrl)
      : getApiBaseUrl();
  const displayTarget =
    base || (typeof window !== 'undefined' ? window.location.origin : '');

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${base}/api/server-info`, {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      return {
        ok: false,
        targetUrl: displayTarget,
        lanUrls: [],
        error: `Servidor respondeu com status ${res.status}.`,
      };
    }

    const data = (await res.json()) as {
      ok?: boolean;
      lanUrls?: string[];
      localUrl?: string;
    };
    return {
      ok: Boolean(data.ok),
      targetUrl: displayTarget,
      lanUrls: Array.isArray(data.lanUrls) ? data.lanUrls : [],
      localUrl: data.localUrl,
    };
  } catch {
    return {
      ok: false,
      targetUrl: displayTarget,
      lanUrls: [],
      error:
        'Não foi possível conectar ao servidor local. Verifique o IP, a porta 3000 e se ambos estão na mesma rede Wi-Fi.',
    };
  }
}

function adminMetaKey(tenantId: string) {
  return `action_admin_sync_meta_${tenantId}`;
}

function promoterSyncKey(tenantId: string, promoterId: string) {
  return `action_promoter_sync_state_${tenantId}_${promoterId}`;
}

function adminLastSyncKey(tenantId: string) {
  return `action_admin_last_sync_${tenantId}`;
}

function visitsVersionKey(tenantId: string) {
  return `action_visits_sync_version_${tenantId}`;
}

function adminDirtyKey(tenantId: string) {
  return `action_admin_dirty_${tenantId}`;
}

function pendingPasswordPrefix(tenantId: string) {
  return `action_pending_pwd_${tenantId}_`;
}

interface PendingPasswordUpdate {
  userId: string;
  currentPassword?: string;
  newPassword: string;
  userSnapshot: UserProfile;
}

function isAdminDirty(tenantId: string): boolean {
  try {
    return localStorage.getItem(adminDirtyKey(tenantId)) === '1';
  } catch {
    return false;
  }
}

function setAdminDirty(tenantId: string, dirty: boolean) {
  try {
    if (dirty) {
      localStorage.setItem(adminDirtyKey(tenantId), '1');
    } else {
      localStorage.removeItem(adminDirtyKey(tenantId));
    }
  } catch {
    // Ignore
  }
}

function savePendingPasswordUpdate(
  tenantId: string,
  payload: PendingPasswordUpdate
) {
  try {
    localStorage.setItem(
      `${pendingPasswordPrefix(tenantId)}${payload.userId}`,
      JSON.stringify(payload)
    );
  } catch {
    // Ignore
  }
}

function removePendingPasswordUpdate(tenantId: string, userId: string) {
  try {
    localStorage.removeItem(`${pendingPasswordPrefix(tenantId)}${userId}`);
  } catch {
    // Ignore
  }
}

function getPendingPasswordUpdates(tenantId: string): PendingPasswordUpdate[] {
  const list: PendingPasswordUpdate[] = [];
  const prefix = pendingPasswordPrefix(tenantId);
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        const raw = localStorage.getItem(k);
        if (raw) {
          const parsed = JSON.parse(raw) as PendingPasswordUpdate;
          if (parsed?.userId && parsed?.newPassword) {
            list.push(parsed);
          }
        }
      }
    }
  } catch {
    // Ignore
  }
  return list;
}

function getLocalVisitsVersion(tenantId: string): number {
  try {
    const raw = localStorage.getItem(visitsVersionKey(tenantId));
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
}

function saveLocalVisitsVersion(tenantId: string, version: number) {
  try {
    localStorage.setItem(visitsVersionKey(tenantId), String(version));
  } catch {
    // Ignore storage error
  }
}

export function getLocalAdminMeta(tenantId: string): AdminSyncMeta {
  try {
    const raw = localStorage.getItem(adminMetaKey(tenantId));
    if (raw) return JSON.parse(raw) as AdminSyncMeta;
  } catch {
    // Ignore parse error
  }
  return {
    tenantId,
    adminVersion: 1,
    lastUpdatedAt: new Date().toISOString(),
    lastUpdatedSummary: 'Base inicial sincronizada',
  };
}

function saveLocalAdminMeta(meta: AdminSyncMeta) {
  try {
    localStorage.setItem(adminMetaKey(meta.tenantId), JSON.stringify(meta));
  } catch {
    // Ignore storage error
  }
}

function getPromoterSyncState(
  tenantId: string,
  promoterId: string
): PromoterSyncState | null {
  try {
    const raw = localStorage.getItem(promoterSyncKey(tenantId, promoterId));
    if (raw) return JSON.parse(raw) as PromoterSyncState;
  } catch {
    // Ignore
  }
  return null;
}

function savePromoterSyncState(state: PromoterSyncState) {
  try {
    localStorage.setItem(
      promoterSyncKey(state.tenantId, state.promoterId),
      JSON.stringify(state)
    );
  } catch {
    // Ignore
  }
}

function broadcastSyncUpdate(tenantId: string) {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;
  try {
    const bc = new BroadcastChannel(SYNC_CHANNEL_NAME);
    bc.postMessage({ type: 'SYNC_META_UPDATED', tenantId });
    bc.close();
  } catch {
    // Ignore
  }
}

export function subscribeSyncUpdates(
  tenantId: string,
  onChange: () => void
): () => void {
  const cleanups: Array<() => void> = [];

  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    try {
      const bc = new BroadcastChannel(SYNC_CHANNEL_NAME);
      bc.onmessage = (ev) => {
        if (ev.data?.tenantId === tenantId) {
          onChange();
        }
      };
      cleanups.push(() => bc.close());
    } catch {
      // Ignore
    }
  }

  const handleStorage = (e: StorageEvent) => {
    if (e.key === adminMetaKey(tenantId)) {
      onChange();
    }
  };
  window.addEventListener('storage', handleStorage);
  cleanups.push(() => window.removeEventListener('storage', handleStorage));

  return () => cleanups.forEach((fn) => fn());
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB indisponível neste ambiente.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      Object.values(STORES).forEach((storeName) => {
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName, { keyPath: 'id' });
        }
      });
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getAllFromStore<T>(storeName: StoreName): Promise<T[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    const raw = localStorage.getItem(`${LS_BACKUP_KEY}_${storeName}`);
    return raw ? (JSON.parse(raw) as T[]) : [];
  }
}

async function putInStore<T extends { id: string }>(
  storeName: StoreName,
  item: T
): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback to localStorage below
  }
  try {
    const all = await getAllFromStore<T>(storeName);
    const merged = [...all.filter((x) => x.id !== item.id), item];
    localStorage.setItem(`${LS_BACKUP_KEY}_${storeName}`, JSON.stringify(merged));
  } catch {
    // Ignore LocalStorage quota overflow when IndexedDB already succeeded
  }
}

async function deleteFromStore(storeName: StoreName, id: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
  try {
    const all = await getAllFromStore<{ id: string }>(storeName);
    localStorage.setItem(
      `${LS_BACKUP_KEY}_${storeName}`,
      JSON.stringify(all.filter((x) => x.id !== id))
    );
  } catch {
    // Ignore
  }
}

async function replaceTenantStoreItems<T extends { id: string; tenantId: string }>(
  storeName: StoreName,
  tenantId: string,
  incomingItems: T[]
): Promise<void> {
  const existing = await getAllFromStore<T>(storeName);
  const otherTenants = existing.filter((x) => x.tenantId !== tenantId);
  const nextAll = [...otherTenants, ...incomingItems];

  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.clear();
      for (const item of nextAll) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback to localStorage below
  }

  try {
    localStorage.setItem(`${LS_BACKUP_KEY}_${storeName}`, JSON.stringify(nextAll));
  } catch {
    // Ignore quota errors
  }
}

export async function queueSync(
  entity: SyncQueueItem['entity'],
  action: SyncQueueItem['action'],
  payloadId: string
): Promise<void> {
  const item: SyncQueueItem = {
    id: `sync_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    entity,
    action,
    payloadId,
    createdAt: new Date().toISOString(),
  };
  await putInStore(STORES.syncQueue, item);
}

let pushDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let visitPushTimer: ReturnType<typeof setTimeout> | null = null;

async function pushVisitsToServer(tenantId: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  const apiBase = getApiBaseUrl();

  try {
    const allVisits = await getAllFromStore<VisitExecution>(STORES.visits);
    const tenantVisits = allVisits.filter((v) => v.tenantId === tenantId);
    if (tenantVisits.length === 0) return true;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${apiBase}/api/sync/${tenantId}/promoter-push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ visits: tenantVisits }),
    });
    clearTimeout(timeoutId);

    if (!res.ok) return false;
    const data = (await res.json()) as {
      ok?: boolean;
      visitsVersion?: number;
    };
    if (typeof data.visitsVersion === 'number') {
      saveLocalVisitsVersion(tenantId, data.visitsVersion);
    }

    const pushedIds = new Set(tenantVisits.map((v) => v.id));
    for (const v of tenantVisits) {
      if (!v.synced) {
        await putInStore(STORES.visits, { ...v, synced: true });
      }
    }
    const queue = await getAllFromStore<SyncQueueItem>(STORES.syncQueue);
    for (const q of queue) {
      if (q.entity === 'visit' && pushedIds.has(q.payloadId)) {
        await deleteFromStore(STORES.syncQueue, q.id);
      }
    }
    broadcastSyncUpdate(tenantId);
    return true;
  } catch {
    return false;
  }
}

async function pushAdminSnapshotToServer(
  tenantId: string,
  summary: string,
  forceBump: boolean
): Promise<AdminSyncMeta | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  const apiBase = getApiBaseUrl();

  try {
    const [users, pdvs, suppliers, products, surveys, routes] =
      await Promise.all([
        getAllFromStore<UserProfile>(STORES.users),
        getAllFromStore<PDV>(STORES.pdvs),
        getAllFromStore<Supplier>(STORES.suppliers),
        getAllFromStore<Product>(STORES.products),
        getAllFromStore<SurveyTemplate>(STORES.surveys),
        getAllFromStore<RoutePlan>(STORES.routes),
      ]);

    const localMeta = getLocalAdminMeta(tenantId);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const res = await fetch(`${apiBase}/api/sync/${tenantId}/admin-push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        users: users.filter((u) => u.tenantId === tenantId),
        pdvs: pdvs.filter((p) => p.tenantId === tenantId),
        suppliers: suppliers.filter((s) => s.tenantId === tenantId),
        products: products.filter((p) => p.tenantId === tenantId),
        surveys: surveys.filter((s) => s.tenantId === tenantId),
        routes: routes.filter((r) => r.tenantId === tenantId),
        summary,
        clientAdminVersion: localMeta.adminVersion,
        forceBump,
      }),
    });
    clearTimeout(timeoutId);

    if (!res.ok) return null;
    const data = (await res.json()) as {
      adminVersion: number;
      lastUpdatedAt: string;
      lastUpdatedSummary: string;
    };
    const mergedMeta: AdminSyncMeta = {
      tenantId,
      adminVersion: Math.max(localMeta.adminVersion, data.adminVersion || 1),
      lastUpdatedAt: data.lastUpdatedAt || localMeta.lastUpdatedAt,
      lastUpdatedSummary:
        data.lastUpdatedSummary || localMeta.lastUpdatedSummary,
    };
    saveLocalAdminMeta(mergedMeta);
    setAdminDirty(tenantId, false);

    // Limpa fila local de entidades administrativas já enviadas no snapshot completo
    const queue = await getAllFromStore<SyncQueueItem>(STORES.syncQueue);
    for (const q of queue) {
      if (q.entity !== 'visit') {
        await deleteFromStore(STORES.syncQueue, q.id);
      }
    }

    broadcastSyncUpdate(tenantId);
    return mergedMeta;
  } catch {
    return null;
  }
}

async function flushPendingPasswordUpdates(tenantId: string): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const pendingList = getPendingPasswordUpdates(tenantId);
  if (pendingList.length === 0) return;
  const apiBase = getApiBaseUrl();

  for (const item of pendingList) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${apiBase}/api/sync/${tenantId}/user-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(item),
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = (await res.json()) as {
          adminVersion?: number;
          lastUpdatedAt?: string;
          lastUpdatedSummary?: string;
          pending?: boolean;
        };
        if (typeof data.adminVersion === 'number' && data.adminVersion > 0) {
          saveLocalAdminMeta({
            tenantId,
            adminVersion: data.adminVersion,
            lastUpdatedAt: data.lastUpdatedAt || new Date().toISOString(),
            lastUpdatedSummary:
              data.lastUpdatedSummary || 'Senha atualizada pelo usuário',
          });
          removePendingPasswordUpdate(tenantId, item.userId);
        } else if (!data.pending) {
          removePendingPasswordUpdate(tenantId, item.userId);
        }
      } else if (res.status === 400 || res.status === 403 || res.status === 404) {
        // Rejeitado definitivamente pelo servidor; remove para não entrar em loop
        removePendingPasswordUpdate(tenantId, item.userId);
      }
    } catch {
      // Mantém pendente até a próxima reconexão
    }
  }
}

async function recordAdminMutation(tenantId: string, summary: string) {
  const prev = getLocalAdminMeta(tenantId);
  const nextMeta: AdminSyncMeta = {
    tenantId,
    adminVersion: prev.adminVersion + 1,
    lastUpdatedAt: new Date().toISOString(),
    lastUpdatedSummary: summary,
  };
  saveLocalAdminMeta(nextMeta);
  setAdminDirty(tenantId, true);
  broadcastSyncUpdate(tenantId);

  if (pushDebounceTimer) clearTimeout(pushDebounceTimer);
  pushDebounceTimer = setTimeout(() => {
    void pushAdminSnapshotToServer(tenantId, summary, true);
  }, 250);
}

function isBackofficeRole(role: UserProfile['role']): boolean {
  return role === 'admin' || role === 'commercial' || role === 'hr';
}

async function ensureCoreAccessesExist(tenantId: string): Promise<void> {
  const existingUsers = await getAllFromStore<UserProfile>(STORES.users);
  const tenantUsers = existingUsers.filter((u) => u.tenantId === tenantId);

  const existingAdmin = tenantUsers.find((u) => u.role === 'admin');
  if (!existingAdmin) {
    const adminUser: UserProfile = {
      id: `user_admin_${tenantId}`,
      tenantId,
      role: 'admin',
      name: MASTER_ADMIN_DEFAULT_NAME,
      cpf: MASTER_ADMIN_LOGIN,
      login: MASTER_ADMIN_LOGIN,
      password: MASTER_ADMIN_DEFAULT_PASS,
      mustChangePassword: false,
      phone: '(11) 99999-0000',
      region: 'Matriz / Nacional',
      active: true,
      createdAt: new Date().toISOString(),
    };
    await putInStore(STORES.users, adminUser);
  } else {
    // Migra registros legados ('12345678909' / 'Parceirão' e senhas padrão anteriores) para ADMIN / ADMIN12345
    const currentLoginKey = normalizeLoginKey(existingAdmin.login || existingAdmin.cpf);
    const isLegacyLogin =
      existingAdmin.cpf === MASTER_ADMIN_CPF ||
      currentLoginKey === 'parceirao';
    const isLegacyPass =
      (existingAdmin.password === 'admin123' ||
        existingAdmin.password === 'parceirao2027') &&
      !existingAdmin.passwordChangedAt;
    if (isLegacyLogin || isLegacyPass || !existingAdmin.login) {
      await putInStore(STORES.users, {
        ...existingAdmin,
        cpf: isLegacyLogin ? MASTER_ADMIN_LOGIN : existingAdmin.cpf,
        login: isLegacyLogin
          ? MASTER_ADMIN_LOGIN
          : existingAdmin.login || existingAdmin.cpf,
        password: isLegacyPass
          ? MASTER_ADMIN_DEFAULT_PASS
          : existingAdmin.password,
      });
    }
  }

  const existingCommercial = tenantUsers.find(
    (u) =>
      u.role === 'commercial' ||
      normalizeLoginKey(u.login || u.cpf) ===
        normalizeLoginKey(DEFAULT_COMMERCIAL_LOGIN)
  );
  if (!existingCommercial) {
    const commercialUser: UserProfile = {
      id: `user_commercial_${tenantId}`,
      tenantId,
      role: 'commercial',
      name: DEFAULT_COMMERCIAL_NAME,
      cpf: DEFAULT_COMMERCIAL_LOGIN,
      login: DEFAULT_COMMERCIAL_LOGIN,
      password: DEFAULT_COMMERCIAL_PASS,
      mustChangePassword: false,
      phone: '',
      region: 'Comercial / Cadastros',
      active: true,
      createdAt: new Date().toISOString(),
    };
    await putInStore(STORES.users, commercialUser);
  }

  const existingHr = tenantUsers.find(
    (u) =>
      u.role === 'hr' ||
      normalizeLoginKey(u.login || u.cpf) === normalizeLoginKey(DEFAULT_HR_LOGIN)
  );
  if (!existingHr) {
    const hrUser: UserProfile = {
      id: `user_hr_${tenantId}`,
      tenantId,
      role: 'hr',
      name: DEFAULT_HR_NAME,
      cpf: DEFAULT_HR_LOGIN,
      login: DEFAULT_HR_LOGIN,
      password: DEFAULT_HR_PASS,
      mustChangePassword: false,
      phone: '',
      region: 'Recursos Humanos / Jornada',
      active: true,
      createdAt: new Date().toISOString(),
    };
    await putInStore(STORES.users, hrUser);
  }
}

export async function ensureSeedData(): Promise<void> {
  const tenantId = onlyDigits(MASTER_ADMIN_CPF);
  await ensureCoreAccessesExist(tenantId);

  // Seed Fornecedores e Produtos caso ainda não existam
  const existingSuppliers = await getAllFromStore<Supplier>(STORES.suppliers);
  if (existingSuppliers.length === 0) {
    const sup1: Supplier = {
      id: 'sup_demo_01',
      tenantId,
      name: 'Bebidas Serra Sul',
      legalName: 'Serra Sul Indústria de Bebidas Ltda',
      cnpj: '11.222.333/0001-44',
      contactName: 'Mariana Costa',
      phone: '(11) 97777-2233',
      email: 'trade@serrasul.com.br',
      category: 'Bebidas',
      active: true,
      createdAt: new Date().toISOString(),
    };
    const sup2: Supplier = {
      id: 'sup_demo_02',
      tenantId,
      name: 'Alimentos Vale Verde',
      legalName: 'Vale Verde Alimentos S.A.',
      cnpj: '22.333.444/0001-55',
      contactName: 'Roberto Almeida',
      phone: '(11) 96666-3344',
      email: 'comercial@valeverde.com.br',
      category: 'Mercearia Seca',
      active: true,
      createdAt: new Date().toISOString(),
    };
    await putInStore(STORES.suppliers, sup1);
    await putInStore(STORES.suppliers, sup2);

    const demoProducts: Product[] = [
      {
        id: 'prod_demo_01',
        tenantId,
        supplierId: sup1.id,
        sku: 'SS-AGU-500',
        erpCode: 'ERP-10045',
        ean: '7891000100101',
        name: 'Água Mineral Serra Sul Sem Gás 500ml (Fardo 12un)',
        category: 'Águas',
        unit: 'FD',
        minStock: 10,
        idealStock: 30,
        clientStockTargets: [
          { pdvId: 'pdv_demo_01', minStock: 12, idealStock: 36 },
          { pdvId: 'pdv_demo_02', minStock: 20, idealStock: 60 },
        ],
        unitPrice: 18.9,
        active: true,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'prod_demo_02',
        tenantId,
        supplierId: sup1.id,
        sku: 'SS-SUC-1L',
        erpCode: 'ERP-10046',
        ean: '7891000100202',
        name: 'Suco Integral Uva Serra Sul 1L (Cx 6un)',
        category: 'Sucos',
        unit: 'CX',
        minStock: 8,
        idealStock: 24,
        clientStockTargets: [
          { pdvId: 'pdv_demo_01', minStock: 10, idealStock: 32 },
        ],
        unitPrice: 49.5,
        active: true,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'prod_demo_03',
        tenantId,
        supplierId: sup1.id,
        sku: 'SS-ENE-473',
        erpCode: 'ERP-10047',
        ean: '7891000100303',
        name: 'Energético Serra Power Lata 473ml (Cx 12un)',
        category: 'Energéticos',
        unit: 'CX',
        minStock: 6,
        idealStock: 20,
        clientStockTargets: [
          { pdvId: 'pdv_demo_02', minStock: 10, idealStock: 35 },
        ],
        unitPrice: 74.0,
        active: true,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'prod_demo_04',
        tenantId,
        supplierId: sup2.id,
        sku: 'VV-ARR-5K',
        erpCode: 'ERP-20012',
        ean: '7892000200101',
        name: 'Arroz Tipo 1 Vale Verde 5kg (Fardo 6un)',
        category: 'Grãos',
        unit: 'FD',
        minStock: 12,
        idealStock: 36,
        clientStockTargets: [],
        unitPrice: 132.0,
        active: true,
        createdAt: new Date().toISOString(),
      },
    ];

    for (const p of demoProducts) {
      await putInStore(STORES.products, p);
    }
  }

  const existingPdvs = await getAllFromStore<PDV>(STORES.pdvs);
  if (existingPdvs.length > 0) return;

  const promoterId = 'prom_demo_01';
  const promoterUser: UserProfile = {
    id: promoterId,
    tenantId,
    role: 'promoter',
    name: 'Carlos Eduardo Silva',
    cpf: '98765432100',
    password: '123456',
    phone: '(11) 98888-1122',
    region: 'Zona Sul / Centro SP',
    active: true,
    createdAt: new Date().toISOString(),
  };
  await putInStore(STORES.users, promoterUser);

  const pdv1: PDV = {
    id: 'pdv_demo_01',
    tenantId,
    fantasyName: 'Supermercado Horizonte - Centro',
    legalName: 'Horizonte Comércio de Alimentos Ltda',
    cnpj: '12.345.678/0001-90',
    chain: 'Rede Horizonte',
    address: 'Av. Paulista, 1450',
    neighborhood: 'Bela Vista',
    city: 'São Paulo',
    state: 'SP',
    latitude: -23.561414,
    longitude: -46.655881,
    toleranceMeters: 250,
    createdAt: new Date().toISOString(),
  };

  const pdv2: PDV = {
    id: 'pdv_demo_02',
    tenantId,
    fantasyName: 'Atacadão Paulista - Marginal',
    legalName: 'Paulista Atacarejo S.A.',
    cnpj: '98.765.432/0001-10',
    chain: 'Grupo Paulista',
    address: 'Av. das Nações Unidas, 3200',
    neighborhood: 'Pinheiros',
    city: 'São Paulo',
    state: 'SP',
    latitude: -23.56789,
    longitude: -46.70123,
    toleranceMeters: 300,
    createdAt: new Date().toISOString(),
  };

  await putInStore(STORES.pdvs, pdv1);
  await putInStore(STORES.pdvs, pdv2);

  const survey1: SurveyTemplate = {
    id: 'survey_demo_01',
    tenantId,
    supplierId: 'sup_demo_01',
    supplierName: 'Bebidas Serra Sul',
    title: 'Auditoria Padrão Bebidas Serra Sul',
    description:
      'Checklist completo de estoque em gôndola/depósito, validade, precificação e evidências fotográficas.',
    linkedPdvIds: [pdv1.id, pdv2.id],
    fields: [
      {
        id: 'f_gondola_qty',
        label: 'Estoque em Gôndola (unidades)',
        type: 'number',
        required: true,
      },
      {
        id: 'f_deposito_qty',
        label: 'Estoque em Depósito (caixas)',
        type: 'number',
        required: false,
      },
      {
        id: 'f_expiry',
        label: 'Data de Validade (Lote mais próximo)',
        type: 'expiry_date',
        required: true,
      },
      {
        id: 'f_priced',
        label: 'Produto corretamente precificado?',
        type: 'boolean',
        required: true,
      },
      {
        id: 'f_extra_point',
        label: 'Ponto extra conquistado na loja?',
        type: 'multiple_choice',
        required: true,
        options: [
          'Sim - Ilha Promocional',
          'Sim - Ponta de Gôndola',
          'Não - Sem espaço disponível',
        ],
      },
      {
        id: 'f_obs',
        label: 'Observações Gerais / Rupturas',
        type: 'text',
        required: false,
      },
      {
        id: 'f_photo_fachada',
        label: 'Foto da Fachada do PDV',
        type: 'photo',
        required: true,
        photoCategory: 'Fachada do PDV',
      },
      {
        id: 'f_photo_antes',
        label: 'Foto da Seção/Gôndola (Antes)',
        type: 'photo',
        required: false,
        photoCategory: 'Gôndola Antes',
      },
      {
        id: 'f_photo_depois',
        label: 'Foto da Seção/Gôndola (Depois)',
        type: 'photo',
        required: true,
        photoCategory: 'Gôndola Depois',
      },
    ],
    createdAt: new Date().toISOString(),
  };

  await putInStore(STORES.surveys, survey1);

  const routeToday: RoutePlan = {
    id: 'route_demo_today',
    tenantId,
    promoterId,
    date: getTodayISO(),
    weekdayLabel: 'Roteiro Diário Inicial',
    stops: [
      { pdvId: pdv1.id, order: 1, surveyTemplateIds: [survey1.id] },
      { pdvId: pdv2.id, order: 2, surveyTemplateIds: [survey1.id] },
    ],
    createdAt: new Date().toISOString(),
  };

  await putInStore(STORES.routes, routeToday);

  if (!localStorage.getItem(adminMetaKey(tenantId))) {
    saveLocalAdminMeta({
      tenantId,
      adminVersion: 1,
      lastUpdatedAt: new Date().toISOString(),
      lastUpdatedSummary: 'Base inicial configurada',
    });
  }
}

async function pullSnapshotFromServer(
  tenantId: string
): Promise<AdminSyncMeta | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  const apiBase = getApiBaseUrl();

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${apiBase}/api/sync/${tenantId}/snapshot`, {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!res.ok) return null;
    const data = (await res.json()) as {
      adminVersion: number;
      visitsVersion?: number;
      lastUpdatedAt: string;
      lastUpdatedSummary: string;
      masterData: {
        users: UserProfile[];
        pdvs: PDV[];
        suppliers: Supplier[];
        products: Product[];
        surveys: SurveyTemplate[];
        routes: RoutePlan[];
      } | null;
      visits: VisitExecution[];
    };

    if (
      data.adminVersion > 0 &&
      data.masterData &&
      Array.isArray(data.masterData.users) &&
      data.masterData.users.length > 0
    ) {
      await Promise.all([
        replaceTenantStoreItems(STORES.users, tenantId, data.masterData.users),
        replaceTenantStoreItems(STORES.pdvs, tenantId, data.masterData.pdvs),
        replaceTenantStoreItems(
          STORES.suppliers,
          tenantId,
          data.masterData.suppliers
        ),
        replaceTenantStoreItems(
          STORES.products,
          tenantId,
          data.masterData.products
        ),
        replaceTenantStoreItems(
          STORES.surveys,
          tenantId,
          data.masterData.surveys
        ),
        replaceTenantStoreItems(
          STORES.routes,
          tenantId,
          data.masterData.routes
        ),
      ]);
      await ensureCoreAccessesExist(tenantId);
    }

    if (Array.isArray(data.visits) && data.visits.length > 0) {
      const localVisits = await getAllFromStore<VisitExecution>(STORES.visits);
      const mergedMap = new Map<string, VisitExecution>();
      for (const lv of localVisits) {
        if (lv.tenantId === tenantId) mergedMap.set(lv.id, lv);
      }
      for (const sv of data.visits) {
        const prev = mergedMap.get(sv.id);
        // Aceita visita do servidor se não existir localmente ou se a local já estiver sincronizada / desbloqueada
        if (!prev || (!prev.locked && sv.locked) || prev.synced) {
          mergedMap.set(sv.id, { ...sv, synced: true });
        }
      }
      await replaceTenantStoreItems(
        STORES.visits,
        tenantId,
        Array.from(mergedMap.values())
      );
    }

    if (typeof data.visitsVersion === 'number') {
      saveLocalVisitsVersion(tenantId, data.visitsVersion);
    }

    if (data.adminVersion > 0) {
      const meta: AdminSyncMeta = {
        tenantId,
        adminVersion: data.adminVersion,
        lastUpdatedAt: data.lastUpdatedAt,
        lastUpdatedSummary: data.lastUpdatedSummary,
      };
      saveLocalAdminMeta(meta);
      return meta;
    }

    return getLocalAdminMeta(tenantId);
  } catch {
    return null;
  }
}

export const dbService = {
  async getTenantSnapshot(tenantId: string) {
    const [
      users,
      pdvs,
      suppliers,
      products,
      surveys,
      routes,
      visits,
      syncQueue,
    ] = await Promise.all([
      getAllFromStore<UserProfile>(STORES.users),
      getAllFromStore<PDV>(STORES.pdvs),
      getAllFromStore<Supplier>(STORES.suppliers),
      getAllFromStore<Product>(STORES.products),
      getAllFromStore<SurveyTemplate>(STORES.surveys),
      getAllFromStore<RoutePlan>(STORES.routes),
      getAllFromStore<VisitExecution>(STORES.visits),
      getAllFromStore<SyncQueueItem>(STORES.syncQueue),
    ]);

    return {
      users: users.filter((u) => u.tenantId === tenantId),
      pdvs: pdvs.filter((p) => p.tenantId === tenantId),
      suppliers: suppliers.filter((s) => s.tenantId === tenantId),
      products: products.filter((p) => p.tenantId === tenantId),
      surveys: surveys.filter((s) => s.tenantId === tenantId),
      routes: routes.filter((r) => r.tenantId === tenantId),
      visits: visits.filter((v) => v.tenantId === tenantId),
      syncQueue,
    };
  },

  async authenticate(
    loginInput: string,
    password: string
  ): Promise<UserProfile | null> {
    await ensureSeedData();
    const masterCpf = onlyDigits(MASTER_ADMIN_CPF);
    const trimmedInput = loginInput.trim();
    if (!trimmedInput) return null;

    const normalizedLogin = normalizeLoginKey(trimmedInput);
    const cpfDigits = onlyDigits(trimmedInput);
    const hasLetters = /[a-zA-ZÀ-ÿ]/.test(trimmedInput);

    const findMatchingUser = (list: UserProfile[]): UserProfile | undefined => {
      if (hasLetters) {
        return list.find(
          (u) =>
            u.tenantId === masterCpf &&
            u.role !== 'promoter' &&
            normalizeLoginKey(u.login || u.cpf) === normalizedLogin
        );
      }
      if (cpfDigits.length === 11) {
        return (
          list.find(
            (u) =>
              u.tenantId === masterCpf &&
              u.role === 'promoter' &&
              u.cpf === cpfDigits
          ) ||
          list.find(
            (u) =>
              u.tenantId === masterCpf &&
              normalizeLoginKey(u.login || u.cpf) === normalizedLogin
          )
        );
      }
      return list.find(
        (u) =>
          u.tenantId === masterCpf &&
          u.role !== 'promoter' &&
          normalizeLoginKey(u.login || u.cpf) === normalizedLogin
      );
    };

    let users = await getAllFromStore<UserProfile>(STORES.users);
    let found = findMatchingUser(users);

    // Se o usuário ainda não existe localmente ou teve senha alterada/resetada no servidor, busca do servidor
    if (
      (!found || found.password !== password) &&
      (typeof navigator === 'undefined' || navigator.onLine)
    ) {
      await pullSnapshotFromServer(masterCpf);
      await ensureCoreAccessesExist(masterCpf);
      users = await getAllFromStore<UserProfile>(STORES.users);
      found = findMatchingUser(users);
    }

    if (!found) return null;
    if (!found.active) {
      throw new Error('Usuário inativo. Contate o Administrador.');
    }
    if (found.password !== password) return null;

    return found;
  },

  async saveUser(user: UserProfile) {
    const normalizedUser: UserProfile = {
      ...user,
      login:
        user.role === 'promoter'
          ? user.cpf
          : (user.login || user.cpf).trim(),
    };
    await putInStore(STORES.users, normalizedUser);
    await queueSync('promoter', 'upsert', normalizedUser.id);
    const roleLabel =
      normalizedUser.role === 'admin'
        ? 'Administrador'
        : normalizedUser.role === 'commercial'
        ? 'Comercial'
        : normalizedUser.role === 'hr'
        ? 'RH'
        : 'Promotor';
    await recordAdminMutation(
      normalizedUser.tenantId,
      `Acesso (${roleLabel}) atualizado: ${normalizedUser.name}`
    );
  },

  async deleteUser(id: string, tenantId?: string) {
    await deleteFromStore(STORES.users, id);
    if (tenantId) {
      await recordAdminMutation(tenantId, 'Acesso removido');
    }
  },

  async changeOwnPassword(
    userId: string,
    tenantId: string,
    currentPassword: string,
    newPassword: string,
    skipCurrentCheck = false
  ): Promise<UserProfile> {
    const users = await getAllFromStore<UserProfile>(STORES.users);
    const target = users.find((u) => u.id === userId && u.tenantId === tenantId);
    if (!target) {
      throw new Error('Usuário não encontrado na base local.');
    }
    if (!skipCurrentCheck && target.password !== currentPassword) {
      throw new Error('A senha atual informada está incorreta.');
    }
    const cleanNew = newPassword.trim();
    if (cleanNew.length < 5) {
      throw new Error('A nova senha deve ter pelo menos 5 caracteres.');
    }

    const updated: UserProfile = {
      ...target,
      password: cleanNew,
      mustChangePassword: false,
      passwordChangedAt: new Date().toISOString(),
    };
    await putInStore(STORES.users, updated);

    const pendingPayload: PendingPasswordUpdate = {
      userId: updated.id,
      currentPassword: skipCurrentCheck ? undefined : currentPassword,
      newPassword: cleanNew,
      userSnapshot: updated,
    };
    savePendingPasswordUpdate(tenantId, pendingPayload);

    if (typeof navigator === 'undefined' || navigator.onLine) {
      const apiBase = getApiBaseUrl();
      try {
        const res = await fetch(`${apiBase}/api/sync/${tenantId}/user-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(pendingPayload),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            adminVersion?: number;
            lastUpdatedAt?: string;
            lastUpdatedSummary?: string;
            pending?: boolean;
          };
          if (typeof data.adminVersion === 'number' && data.adminVersion > 0) {
            saveLocalAdminMeta({
              tenantId,
              adminVersion: data.adminVersion,
              lastUpdatedAt: data.lastUpdatedAt || new Date().toISOString(),
              lastUpdatedSummary:
                data.lastUpdatedSummary || 'Senha atualizada pelo usuário',
            });
            removePendingPasswordUpdate(tenantId, updated.id);
          } else if (!data.pending) {
            removePendingPasswordUpdate(tenantId, updated.id);
          }
        }
      } catch {
        // Mantém salvo em pendingPasswordUpdate para reenviar assim que reconectar
      }
    }

    broadcastSyncUpdate(tenantId);
    return updated;
  },

  async resetUserPassword(
    targetUserId: string,
    tenantId: string,
    temporaryPassword: string
  ): Promise<UserProfile> {
    const users = await getAllFromStore<UserProfile>(STORES.users);
    const target = users.find(
      (u) => u.id === targetUserId && u.tenantId === tenantId
    );
    if (!target) {
      throw new Error('Usuário não encontrado.');
    }
    const cleanTemp = temporaryPassword.trim();
    if (cleanTemp.length < 4) {
      throw new Error('Informe uma senha temporária com ao menos 4 caracteres.');
    }

    const updated: UserProfile = {
      ...target,
      password: cleanTemp,
      mustChangePassword: true,
      passwordChangedAt: new Date().toISOString(),
    };
    await putInStore(STORES.users, updated);
    await recordAdminMutation(
      tenantId,
      `Senha resetada para ${updated.name}`
    );
    return updated;
  },

  async savePdv(pdv: PDV) {
    await putInStore(STORES.pdvs, pdv);
    await queueSync('pdv', 'upsert', pdv.id);
    await recordAdminMutation(
      pdv.tenantId,
      `PDV atualizado: ${pdv.fantasyName}`
    );
  },

  async deletePdv(id: string, tenantId?: string) {
    await deleteFromStore(STORES.pdvs, id);
    if (tenantId) {
      await recordAdminMutation(tenantId, 'PDV removido');
    }
  },

  async saveSupplier(supplier: Supplier) {
    await putInStore(STORES.suppliers, supplier);
    await queueSync('supplier', 'upsert', supplier.id);
    await recordAdminMutation(
      supplier.tenantId,
      `Fornecedor atualizado: ${supplier.name}`
    );
  },

  async deleteSupplier(id: string, tenantId?: string) {
    await deleteFromStore(STORES.suppliers, id);
    if (tenantId) {
      await recordAdminMutation(tenantId, 'Fornecedor removido');
    }
  },

  async saveProduct(product: Product) {
    await putInStore(STORES.products, product);
    await queueSync('product', 'upsert', product.id);
    await recordAdminMutation(
      product.tenantId,
      `Produto atualizado: ${product.name}`
    );
  },

  async deleteProduct(id: string, tenantId?: string) {
    await deleteFromStore(STORES.products, id);
    if (tenantId) {
      await recordAdminMutation(tenantId, 'Produto removido');
    }
  },

  async saveSurvey(survey: SurveyTemplate) {
    await putInStore(STORES.surveys, survey);
    await queueSync('survey', 'upsert', survey.id);
    await recordAdminMutation(
      survey.tenantId,
      `Pesquisa atualizada: ${survey.title}`
    );
  },

  async deleteSurvey(id: string, tenantId?: string) {
    await deleteFromStore(STORES.surveys, id);
    if (tenantId) {
      await recordAdminMutation(tenantId, 'Pesquisa removida');
    }
  },

  async saveRoute(route: RoutePlan) {
    await putInStore(STORES.routes, route);
    await queueSync('route', 'upsert', route.id);
    await recordAdminMutation(
      route.tenantId,
      `Roteiro atualizado (${route.date})`
    );
  },

  async deleteRoute(id: string, tenantId?: string) {
    await deleteFromStore(STORES.routes, id);
    if (tenantId) {
      await recordAdminMutation(tenantId, 'Roteiro removido');
    }
  },

  async saveVisit(visit: VisitExecution) {
    await putInStore(STORES.visits, visit);
    await queueSync('visit', 'upsert', visit.id);

    // Envia automaticamente ao servidor quando online (imediato ao finalizar, leve debounce durante rascunhos)
    if (typeof navigator === 'undefined' || navigator.onLine) {
      if (visitPushTimer) clearTimeout(visitPushTimer);
      if (visit.locked) {
        await pushVisitsToServer(visit.tenantId);
      } else {
        visitPushTimer = setTimeout(() => {
          void pushVisitsToServer(visit.tenantId);
        }, 350);
      }
    }
  },

  async checkSyncStatus(
    tenantId: string,
    user: UserProfile
  ): Promise<SyncStatusSummary> {
    let localMeta = getLocalAdminMeta(tenantId);
    const localVisitsVersion = getLocalVisitsVersion(tenantId);
    let adminPulledFromServer = false;
    let visitsUpdatedFromServer = false;

    if (typeof navigator === 'undefined' || navigator.onLine) {
      // Reenvia senhas alteradas offline antes de puxar o snapshot do servidor
      await flushPendingPasswordUpdates(tenantId);

      // Se houver visitas locais ainda não sincronizadas (ex: coletadas offline no APK), envia assim que houver conexão
      if (user.role === 'promoter') {
        const allLocalVisits = await getAllFromStore<VisitExecution>(
          STORES.visits
        );
        const hasPendingVisits = allLocalVisits.some(
          (v) => v.tenantId === tenantId && !v.synced
        );
        if (hasPendingVisits) {
          await pushVisitsToServer(tenantId);
        }
      } else if (isBackofficeRole(user.role) && isAdminDirty(tenantId)) {
        // Alterações feitas offline no backoffice têm prioridade e devem subir antes do pull
        const pushedMeta = await pushAdminSnapshotToServer(
          tenantId,
          localMeta.lastUpdatedSummary,
          true
        );
        if (pushedMeta) {
          localMeta = pushedMeta;
        }
      }

      const apiBase = getApiBaseUrl();
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3500);
        const res = await fetch(`${apiBase}/api/sync/${tenantId}/status`, {
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          const serverMeta = (await res.json()) as {
            adminVersion: number;
            visitsVersion?: number;
            lastUpdatedAt: string;
            lastUpdatedSummary: string;
          };
          const serverVisitsVersion = serverMeta.visitsVersion || 0;
          const hasAdminUpdate = serverMeta.adminVersion > localMeta.adminVersion;
          const hasVisitsUpdate = serverVisitsVersion > localVisitsVersion;

          if (hasAdminUpdate || (isBackofficeRole(user.role) && hasVisitsUpdate)) {
            if (isBackofficeRole(user.role)) {
              const pulled = await pullSnapshotFromServer(tenantId);
              if (pulled) {
                localMeta = pulled;
                adminPulledFromServer = hasAdminUpdate;
                visitsUpdatedFromServer = hasVisitsUpdate;
              }
            } else if (hasAdminUpdate) {
              localMeta = {
                tenantId,
                adminVersion: serverMeta.adminVersion,
                lastUpdatedAt:
                  serverMeta.lastUpdatedAt || localMeta.lastUpdatedAt,
                lastUpdatedSummary:
                  serverMeta.lastUpdatedSummary || localMeta.lastUpdatedSummary,
              };
              saveLocalAdminMeta(localMeta);
            }
          }

          if (
            isBackofficeRole(user.role) &&
            (localMeta.adminVersion > serverMeta.adminVersion ||
              isAdminDirty(tenantId))
          ) {
            await pushAdminSnapshotToServer(
              tenantId,
              localMeta.lastUpdatedSummary,
              isAdminDirty(tenantId)
            );
          }
        }
      } catch {
        // Offline or server unreachable; rely on local revision metadata
      }
    }

    if (user.role === 'promoter') {
      let pState = getPromoterSyncState(tenantId, user.id);
      if (!pState) {
        const initialVersion = localMeta.adminVersion > 1 ? 1 : localMeta.adminVersion;
        pState = {
          promoterId: user.id,
          tenantId,
          syncedAdminVersion: initialVersion,
          lastSyncedAt:
            localMeta.adminVersion > 1 ? '' : new Date().toISOString(),
        };
        savePromoterSyncState(pState);
      }

      return {
        latestAdminVersion: localMeta.adminVersion,
        syncedAdminVersion: pState.syncedAdminVersion,
        syncRequired: localMeta.adminVersion > pState.syncedAdminVersion,
        lastUpdatedAt: localMeta.lastUpdatedAt,
        lastUpdatedSummary: localMeta.lastUpdatedSummary,
        lastSyncedAt: pState.lastSyncedAt || undefined,
      };
    }

    const adminLastSync = localStorage.getItem(adminLastSyncKey(tenantId)) || undefined;
    return {
      latestAdminVersion: localMeta.adminVersion,
      syncedAdminVersion: localMeta.adminVersion,
      syncRequired: false,
      adminPulledFromServer,
      visitsUpdatedFromServer,
      lastUpdatedAt: localMeta.lastUpdatedAt,
      lastUpdatedSummary: localMeta.lastUpdatedSummary,
      lastSyncedAt: adminLastSync,
    };
  },

  async performManualSync(
    tenantId: string,
    user: UserProfile
  ): Promise<SyncStatusSummary> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error(
        'Dispositivo offline. Conecte-se à internet para sincronizar os dados.'
      );
    }

    await flushPendingPasswordUpdates(tenantId);

    if (user.role === 'promoter') {
      // 1. Envia visitas locais pendentes do promotor para o servidor
      const pushed = await pushVisitsToServer(tenantId);
      if (!pushed) {
        throw new Error(
          'Não foi possível enviar os apontamentos ao servidor. Verifique o endereço do servidor ou a conexão.'
        );
      }

      // 2. Baixa última versão dos cadastros/roteiros/pesquisas publicados pelo Admin
      const pulled = await pullSnapshotFromServer(tenantId);
      if (!pulled) {
        throw new Error(
          'Não foi possível baixar as atualizações do servidor. Tente novamente em instantes.'
        );
      }

      // 3. Limpa fila de envio local e marca visitas como sincronizadas
      await this.flushSyncQueue();

      // 4. Atualiza versão sincronizada no aparelho do promotor
      const latestMeta = getLocalAdminMeta(tenantId);
      const now = new Date().toISOString();
      savePromoterSyncState({
        promoterId: user.id,
        tenantId,
        syncedAdminVersion: latestMeta.adminVersion,
        lastSyncedAt: now,
      });

      return {
        latestAdminVersion: latestMeta.adminVersion,
        syncedAdminVersion: latestMeta.adminVersion,
        syncRequired: false,
        lastUpdatedAt: latestMeta.lastUpdatedAt,
        lastUpdatedSummary: latestMeta.lastUpdatedSummary,
        lastSyncedAt: now,
      };
    }

    // Backoffice: envia alterações pendentes (se houver) ao servidor e puxa visitas dos promotores
    const localMeta = getLocalAdminMeta(tenantId);
    const dirty = isAdminDirty(tenantId);
    if (dirty || localMeta.adminVersion > 0) {
      await pushAdminSnapshotToServer(
        tenantId,
        localMeta.lastUpdatedSummary,
        dirty
      );
    }
    const pulled = await pullSnapshotFromServer(tenantId);
    if (!pulled) {
      throw new Error(
        'Servidor inacessível no momento. Verifique se o servidor está ativo na rede.'
      );
    }
    await this.flushSyncQueue();

    const now = new Date().toISOString();
    localStorage.setItem(adminLastSyncKey(tenantId), now);
    const updatedMeta = getLocalAdminMeta(tenantId);

    return {
      latestAdminVersion: updatedMeta.adminVersion,
      syncedAdminVersion: updatedMeta.adminVersion,
      syncRequired: false,
      lastUpdatedAt: updatedMeta.lastUpdatedAt,
      lastUpdatedSummary: updatedMeta.lastUpdatedSummary,
      lastSyncedAt: now,
    };
  },

  async flushSyncQueue(): Promise<number> {
    const queue = await getAllFromStore<SyncQueueItem>(STORES.syncQueue);
    const visits = await getAllFromStore<VisitExecution>(STORES.visits);

    for (const v of visits) {
      if (!v.synced) {
        await putInStore(STORES.visits, { ...v, synced: true });
      }
    }
    for (const item of queue) {
      await deleteFromStore(STORES.syncQueue, item.id);
    }
    return queue.length;
  },
};
