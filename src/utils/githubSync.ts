import type {
  AersMetadata,
  AersRecord,
  CompactContractSnapshot,
  FbIncentiveReportDataset,
  FileUploadHistoryEntry,
  HistoricalMonthDataset,
  MonthlySnapshot,
  MrpEnrichment,
  OpeningOfficerBaseline,
  StaffAssignedContract,
  TrackedContract,
} from '../types/recovery';

export const GITHUB_OWNER = 'Sihnalahiru';
export const GITHUB_REPO = 'WG-NPL-Pulse';
export const LIVE_SYNC_REPO_LABEL = `${GITHUB_OWNER}/${GITHUB_REPO}`;
const LIVE_DATA_PATH = 'public/data/live-pulse-data.json';
const GH_TOKEN_STORAGE_KEY = 'wg_v2_admin_gh_pat';
const GH_TOKEN_BACKUP_KEY = 'wg_permanent_gh_pat_vault';
const GH_TOKEN_LOCK_KEY = 'wg_v2_gh_pat_locked';
const IDB_DB_NAME = 'wg_pulse_permanent_vault';
const IDB_DB_VERSION = 2;
const IDB_STORE_NAME = 'permanent_config';
const IDB_CACHE_STORE = 'portfolio_cache';
const IDB_TOKEN_KEY = 'github_live_pat';
const IDB_COMPACT_LOOKUP_KEY = 'compact_contract_lookup_v1';
const IDB_ACTIVE_PORTFOLIO_KEY = 'active_portfolio_v1';
const CACHE_API_VAULT_NAME = 'wg_pulse_perm_vault_v1';
const CACHE_API_TOKEN_URL = '/__wg_pulse_gh_vault__';
const LIVE_SYNC_CHANNEL_NAME = 'wg_pulse_live_sync_v2';

// In-memory permanent mirror + session admin Bearer token (kept only in memory)
let inMemoryPermanentToken = '';
let inMemorySessionAdminToken = '';
let hydrationPromise: Promise<string> | null = null;
let publishChain: Promise<void> = Promise.resolve();
const tokenListeners = new Set<() => void>();

export function setSessionAdminToken(token: string | null): void {
  inMemorySessionAdminToken = typeof token === 'string' ? token.trim() : '';
}

export function getSessionAdminToken(): string {
  return inMemorySessionAdminToken;
}

function notifyTokenListeners(): void {
  tokenListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore listener errors
    }
  });
}

export function subscribeGithubTokenChange(listener: () => void): () => void {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
}

function isStaticGithubPagesHost(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.hostname.toLowerCase().endsWith('.github.io');
}

function openPermanentVaultDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_DB_NAME, IDB_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
        if (!db.objectStoreNames.contains(IDB_CACHE_STORE)) {
          db.createObjectStore(IDB_CACHE_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readTokenFromIndexedDB(): Promise<string> {
  const db = await openPermanentVaultDB();
  if (!db) return '';
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.get(IDB_TOKEN_KEY);
      req.onsuccess = () => {
        const val = req.result;
        if (typeof val === 'string') {
          resolve(val.trim());
        } else if (val && typeof val === 'object' && typeof val.token === 'string') {
          resolve(val.token.trim());
        } else {
          resolve('');
        }
      };
      req.onerror = () => resolve('');
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {
          // Ignore
        }
      };
    } catch {
      resolve('');
    }
  });
}

async function writeTokenToIndexedDB(token: string): Promise<void> {
  const db = await openPermanentVaultDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.put(
        {
          token,
          permanent: true,
          locked: true,
          neverExpires: true,
          savedAt: new Date().toISOString(),
        },
        IDB_TOKEN_KEY,
      );
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {
          // Ignore
        }
        resolve();
      };
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function readTokenFromCacheApi(): Promise<string> {
  if (typeof window === 'undefined' || !('caches' in window)) return '';
  try {
    const cache = await window.caches.open(CACHE_API_VAULT_NAME);
    const match = await cache.match(CACHE_API_TOKEN_URL);
    if (!match) return '';
    const json = (await match.json()) as { token?: string } | null;
    return typeof json?.token === 'string' ? json.token.trim() : '';
  } catch {
    return '';
  }
}

async function writeTokenToCacheApi(token: string): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const cache = await window.caches.open(CACHE_API_VAULT_NAME);
    const body = JSON.stringify({ token, locked: true, permanent: true });
    await cache.put(
      CACHE_API_TOKEN_URL,
      new Response(body, { headers: { 'Content-Type': 'application/json' } }),
    );
  } catch {
    // Ignore Cache API restrictions
  }
}

function readTokenFromLocalStorage(): string {
  try {
    const primary = (localStorage.getItem(GH_TOKEN_STORAGE_KEY) || '').trim();
    if (primary) {
      localStorage.setItem(GH_TOKEN_LOCK_KEY, '1');
      return primary;
    }
    const backup = (localStorage.getItem(GH_TOKEN_BACKUP_KEY) || '').trim();
    if (backup) {
      localStorage.setItem(GH_TOKEN_STORAGE_KEY, backup);
      localStorage.setItem(GH_TOKEN_LOCK_KEY, '1');
      return backup;
    }
  } catch {
    // Ignore storage restriction
  }
  return '';
}

function writeTokenToLocalStorage(token: string): void {
  try {
    localStorage.setItem(GH_TOKEN_STORAGE_KEY, token);
    localStorage.setItem(GH_TOKEN_BACKUP_KEY, token);
    localStorage.setItem(GH_TOKEN_LOCK_KEY, '1');
  } catch {
    // Ignore storage restriction
  }
}

export async function readCompactLookupFromIDB(): Promise<Record<string, CompactContractSnapshot>> {
  const db = await openPermanentVaultDB();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      if (!db.objectStoreNames.contains(IDB_CACHE_STORE)) {
        db.close();
        resolve({});
        return;
      }
      const tx = db.transaction(IDB_CACHE_STORE, 'readonly');
      const store = tx.objectStore(IDB_CACHE_STORE);
      const req = store.get(IDB_COMPACT_LOOKUP_KEY);
      req.onsuccess = () => {
        const val = req.result;
        if (val && typeof val === 'object' && !Array.isArray(val)) {
          resolve(val as Record<string, CompactContractSnapshot>);
        } else {
          resolve({});
        }
      };
      req.onerror = () => resolve({});
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {
          // Ignore
        }
      };
    } catch {
      resolve({});
    }
  });
}

export async function writeCompactLookupToIDB(
  lookup: Record<string, CompactContractSnapshot>,
): Promise<void> {
  const db = await openPermanentVaultDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      if (!db.objectStoreNames.contains(IDB_CACHE_STORE)) {
        db.close();
        resolve();
        return;
      }
      const tx = db.transaction(IDB_CACHE_STORE, 'readwrite');
      const store = tx.objectStore(IDB_CACHE_STORE);
      store.put(lookup, IDB_COMPACT_LOOKUP_KEY);
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {
          // Ignore
        }
        resolve();
      };
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export interface ActivePortfolioIDBCache {
  aersRecords: AersRecord[];
  aersMeta: AersMetadata | null;
  mrpMap: Record<string, MrpEnrichment>;
  compactLookup: Record<string, CompactContractSnapshot>;
  openingBaseline: OpeningOfficerBaseline | null;
  updatedAt: string;
  updatedBy?: string;
  source?: 'local_upload' | 'cloud_sync' | 'backup_restore';
  monthlySnapshots?: MonthlySnapshot[];
  staffAssignments?: StaffAssignedContract[];
  uploadHistory?: FileUploadHistoryEntry[];
  historicalMonths?: HistoricalMonthDataset[];
  fbIncentiveReport?: FbIncentiveReportDataset | null;
}

export function getPayloadTimestampMs(
  updatedAt?: string | null,
  aersMeta?: AersMetadata | null,
): number {
  const candidates = [
    updatedAt,
    aersMeta?.uploadedAt,
    aersMeta?.printedDateTime,
    aersMeta?.excelPrintedDateTime,
  ];
  for (const raw of candidates) {
    if (!raw || typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    // Support both ISO-8601 and "YYYY-MM-DD HH:MM:SS"
    const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(trimmed)
      ? trimmed.replace(/\s+/, 'T')
      : trimmed;
    const ms = Date.parse(normalized);
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return 0;
}

export async function readActivePortfolioFromIDB(): Promise<ActivePortfolioIDBCache | null> {
  const db = await openPermanentVaultDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      if (!db.objectStoreNames.contains(IDB_CACHE_STORE)) {
        db.close();
        resolve(null);
        return;
      }
      const tx = db.transaction(IDB_CACHE_STORE, 'readonly');
      const store = tx.objectStore(IDB_CACHE_STORE);
      const req = store.get(IDB_ACTIVE_PORTFOLIO_KEY);
      req.onsuccess = () => {
        const val = req.result;
        if (val && typeof val === 'object' && !Array.isArray(val)) {
          resolve(val as ActivePortfolioIDBCache);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {
          // Ignore
        }
      };
    } catch {
      resolve(null);
    }
  });
}

export async function writeActivePortfolioToIDB(
  cacheData: ActivePortfolioIDBCache,
): Promise<void> {
  const db = await openPermanentVaultDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      if (!db.objectStoreNames.contains(IDB_CACHE_STORE)) {
        db.close();
        resolve();
        return;
      }
      const tx = db.transaction(IDB_CACHE_STORE, 'readwrite');
      const store = tx.objectStore(IDB_CACHE_STORE);
      // Delete previous cache entry cleanly before writing the replacement dataset
      store.delete(IDB_ACTIVE_PORTFOLIO_KEY);
      store.delete(IDB_COMPACT_LOOKUP_KEY);
      store.put(cacheData, IDB_ACTIVE_PORTFOLIO_KEY);
      store.put(cacheData.compactLookup || {}, IDB_COMPACT_LOOKUP_KEY);
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {
          // Ignore
        }
        resolve();
      };
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearActivePortfolioIDB(): Promise<void> {
  const db = await openPermanentVaultDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      if (!db.objectStoreNames.contains(IDB_CACHE_STORE)) {
        db.close();
        resolve();
        return;
      }
      const tx = db.transaction(IDB_CACHE_STORE, 'readwrite');
      const store = tx.objectStore(IDB_CACHE_STORE);
      store.clear();
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {
          // Ignore
        }
        resolve();
      };
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export interface LiveCloudPayload {
  updatedAt: string;
  updatedBy: string;
  aersRecords: AersRecord[];
  aersMeta: AersMetadata | null;
  mrpMap: Record<string, MrpEnrichment>;
  compactLookup?: Record<string, CompactContractSnapshot>;
  openingBaseline: OpeningOfficerBaseline | null;
  trackedContracts: TrackedContract[];
  monthlySnapshots: MonthlySnapshot[];
  staffAssignments?: StaffAssignedContract[];
  uploadHistory?: FileUploadHistoryEntry[];
  historicalMonths?: HistoricalMonthDataset[];
  fbIncentiveReport?: FbIncentiveReportDataset | null;
}

export interface ServerGithubStatus {
  configured: boolean;
  locked: boolean;
  source: 'env' | 'session' | 'none';
  masked: string;
}

export async function fetchServerGithubStatus(): Promise<ServerGithubStatus | null> {
  if (isStaticGithubPagesHost()) return null;
  try {
    const res = await fetch('/api/admin/github-status', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<ServerGithubStatus>;
    if (typeof data.configured === 'boolean') {
      return {
        configured: data.configured,
        locked: Boolean(data.locked),
        source:
          data.source === 'env' || data.source === 'session' ? data.source : 'none',
        masked: typeof data.masked === 'string' ? data.masked : '',
      };
    }
  } catch {
    // Express server unavailable
  }
  return null;
}

export async function lockServerGithubToken(
  token: string,
  adminToken?: string,
): Promise<{ ok: boolean; error?: string }> {
  if (isStaticGithubPagesHost()) return { ok: true };
  const auth = (adminToken || inMemorySessionAdminToken || '').trim();
  if (!auth) return { ok: false, error: 'Admin session token required.' };
  try {
    const res = await fetch('/api/admin/github-token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth}`,
      },
      body: JSON.stringify({ token: token.trim() }),
    });
    if (res.ok || res.status === 409) {
      return { ok: true };
    }
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    return { ok: false, error: err.error || `Server lock status ${res.status}` };
  } catch {
    return { ok: true };
  }
}

export function getSavedGithubToken(): string {
  if (inMemoryPermanentToken) return inMemoryPermanentToken;
  const stored = readTokenFromLocalStorage();
  if (stored) {
    inMemoryPermanentToken = stored;
    writeTokenToIndexedDB(stored).catch(() => {});
    writeTokenToCacheApi(stored).catch(() => {});
    return stored;
  }
  return '';
}

/**
 * Hydrates the permanent, non-expiring GitHub token from localStorage, IndexedDB, or Cache API vault.
 * Once saved, the token is permanently locked and automatically restored across reloads & PWA launches.
 */
export async function hydratePermanentGithubToken(): Promise<string> {
  const existing = getSavedGithubToken();
  if (existing) {
    writeTokenToIndexedDB(existing).catch(() => {});
    writeTokenToCacheApi(existing).catch(() => {});
    return existing;
  }
  if (!hydrationPromise) {
    hydrationPromise = (async () => {
      const idbToken = await readTokenFromIndexedDB();
      if (idbToken) {
        inMemoryPermanentToken = idbToken;
        writeTokenToLocalStorage(idbToken);
        writeTokenToCacheApi(idbToken).catch(() => {});
        notifyTokenListeners();
        return idbToken;
      }
      const cacheToken = await readTokenFromCacheApi();
      if (cacheToken) {
        inMemoryPermanentToken = cacheToken;
        writeTokenToLocalStorage(cacheToken);
        writeTokenToIndexedDB(cacheToken).catch(() => {});
        notifyTokenListeners();
        return cacheToken;
      }
      return '';
    })().finally(() => {
      hydrationPromise = null;
    });
  }
  return hydrationPromise;
}

export function hasConfiguredGithubToken(): boolean {
  return getSavedGithubToken().trim().length > 0;
}

export function isGithubTokenPermanentlyLocked(): boolean {
  if (hasConfiguredGithubToken()) return true;
  try {
    return localStorage.getItem(GH_TOKEN_LOCK_KEY) === '1' && Boolean(readTokenFromLocalStorage());
  } catch {
    return false;
  }
}

export function getMaskedGithubTokenPreview(): string {
  const token = getSavedGithubToken();
  if (!token) return '';
  if (token.length <= 10) return '••••••••';
  return `${token.slice(0, 6)}••••••••${token.slice(-4)}`;
}

/**
 * Saves the GitHub token once and permanently locks all 3 vaults (localStorage, IndexedDB, Cache API).
 * Rule: Never overwrites or erases an already-locked token.
 */
export function saveGithubToken(token: string): boolean {
  const clean = token.trim();
  if (!clean) {
    return false;
  }
  // Permanent lock guard: if a token is already stored & locked, refuse overwriting it
  const alreadySaved = getSavedGithubToken();
  if (alreadySaved) {
    return false;
  }
  inMemoryPermanentToken = clean;
  writeTokenToLocalStorage(clean);
  writeTokenToIndexedDB(clean).catch(() => {});
  writeTokenToCacheApi(clean).catch(() => {});
  notifyTokenListeners();
  return true;
}

export function notifyLocalTabsOfUpdate(updatedAt: string): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return;
  }
  try {
    const channel = new BroadcastChannel(LIVE_SYNC_CHANNEL_NAME);
    channel.postMessage({ type: 'LIVE_DATA_UPDATED', updatedAt });
    channel.close();
  } catch {
    // Ignore if BroadcastChannel is restricted
  }
}

export function subscribeLocalTabUpdates(
  onUpdate: (updatedAt: string) => void,
): () => void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return () => {};
  }
  try {
    const channel = new BroadcastChannel(LIVE_SYNC_CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent) => {
      const msg = event.data as { type?: string; updatedAt?: string } | null;
      if (msg && msg.type === 'LIVE_DATA_UPDATED' && typeof msg.updatedAt === 'string') {
        onUpdate(msg.updatedAt);
      }
    };
    return () => {
      try {
        channel.close();
      } catch {
        // Ignore
      }
    };
  } catch {
    return () => {};
  }
}

async function tryFetchServerLiveData(): Promise<LiveCloudPayload | null> {
  if (isStaticGithubPagesHost()) return null;
  try {
    const res = await fetch(`/api/live-data?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<LiveCloudPayload> & { empty?: boolean };
    if (data && !data.empty && Array.isArray(data.aersRecords)) {
      return data as LiveCloudPayload;
    }
  } catch {
    // Express /api/live-data unavailable
  }
  return null;
}

async function tryFetchGithubApiRaw(
  ts: number,
  token?: string,
): Promise<LiveCloudPayload | null> {
  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github.v3.raw',
    };
    if (token && token.trim()) {
      headers.Authorization = `Bearer ${token.trim()}`;
    }
    const apiRes = await fetch(
      `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${LIVE_DATA_PATH}?t=${ts}`,
      {
        headers,
        cache: 'no-store',
      },
    );
    if (apiRes.ok) {
      const data = (await apiRes.json()) as LiveCloudPayload;
      if (data && Array.isArray(data.aersRecords)) {
        return data;
      }
    }
  } catch {
    // Fall through to next live endpoint
  }
  return null;
}

async function tryFetchRawGithub(ts: number): Promise<LiveCloudPayload | null> {
  try {
    const rawRes = await fetch(
      `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/main/${LIVE_DATA_PATH}?t=${ts}`,
      {
        cache: 'no-store',
      },
    );
    if (rawRes.ok) {
      const data = (await rawRes.json()) as LiveCloudPayload;
      if (data && Array.isArray(data.aersRecords)) {
        return data;
      }
    }
  } catch {
    // Fall through to static hosted path
  }
  return null;
}

async function tryFetchStaticHosted(ts: number): Promise<LiveCloudPayload | null> {
  try {
    const staticRes = await fetch(`./data/live-pulse-data.json?t=${ts}`, {
      cache: 'no-store',
    });
    if (staticRes.ok) {
      const data = (await staticRes.json()) as LiveCloudPayload;
      if (data && Array.isArray(data.aersRecords)) {
        return data;
      }
    }
  } catch {
    // No remote file yet
  }
  return null;
}

function pickFresherPayload(
  a: LiveCloudPayload | null,
  b: LiveCloudPayload | null,
): LiveCloudPayload | null {
  if (!a) return b;
  if (!b) return a;
  const aCount = Array.isArray(a.aersRecords) ? a.aersRecords.length : 0;
  const bCount = Array.isArray(b.aersRecords) ? b.aersRecords.length : 0;
  if (aCount > 0 && bCount === 0) return a;
  if (bCount > 0 && aCount === 0) return b;
  const ta = getPayloadTimestampMs(a.updatedAt, a.aersMeta);
  const tb = getPayloadTimestampMs(b.updatedAt, b.aersMeta);
  if (ta > 0 && tb > 0) {
    return ta >= tb ? a : b;
  }
  return tb > ta ? b : a;
}

// Fetch latest shared data for ALL users (Express Server, Browser URL & Installed Windows PC App)
export async function fetchLiveCloudData(options?: {
  background?: boolean;
}): Promise<LiveCloudPayload | null> {
  const ts = Date.now();
  const savedToken = await hydratePermanentGithubToken();
  const serverData = await tryFetchServerLiveData();

  // When running with Express backend & local file exists cleanly: check if GitHub has newer
  if (serverData && options?.background && !savedToken) {
    return serverData;
  }

  let remoteData: LiveCloudPayload | null = null;
  if (savedToken) {
    remoteData = await tryFetchGithubApiRaw(ts, savedToken);
  }
  if (!remoteData && options?.background) {
    remoteData =
      (await tryFetchRawGithub(ts)) ??
      (await tryFetchStaticHosted(ts)) ??
      (await tryFetchGithubApiRaw(ts));
  } else if (!remoteData) {
    remoteData =
      (await tryFetchGithubApiRaw(ts)) ??
      (await tryFetchRawGithub(ts)) ??
      (await tryFetchStaticHosted(ts));
  }

  return pickFresherPayload(serverData, remoteData);
}

async function putLivePayloadToGithubWithRetry(
  payload: LiveCloudPayload,
  token: string,
): Promise<void> {
  const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${LIVE_DATA_PATH}`;
  const jsonString = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(jsonString);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  const contentBase64 = btoa(binary);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    let sha: string | undefined;
    const getRes = await fetch(`${apiUrl}?t=${Date.now()}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
      },
      cache: 'no-store',
    });

    if (getRes.ok) {
      const existing = (await getRes.json()) as { sha?: string };
      sha = existing.sha;
    }

    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: `Live AERS & Assign User Sync (${payload.updatedAt})`,
        content: contentBase64,
        ...(sha ? { sha } : {}),
      }),
    });

    if (putRes.ok) {
      return;
    }
    if (putRes.status === 409 && attempt < 2) {
      continue;
    }
    const errBody = await putRes.text();
    throw new Error(`GitHub Sync failed (${putRes.status}): ${errBody.slice(0, 140)}`);
  }
}

export interface PublishLiveResult {
  savedToServer: boolean;
  syncedToGithub: boolean;
  serverStatus?: number;
  serverError?: string;
  githubError?: string;
}

function compactPayloadForCloud(payload: LiveCloudPayload): LiveCloudPayload {
  const hasCompact =
    payload.compactLookup && Object.keys(payload.compactLookup).length > 0;
  if (!hasCompact) return payload;

  // Strip duplicate snapshot fields from mrpMap when compactLookup already carries them
  const leanMrpMap: Record<string, MrpEnrichment> = {};
  for (const [k, v] of Object.entries(payload.mrpMap || {})) {
    if (!v) continue;
    leanMrpMap[k] = {
      nplCategory: v.nplCategory || '',
      bucketMovement: v.bucketMovement || '',
      impairmentStage: v.impairmentStage || '',
      recoveryAttention: v.recoveryAttention || '',
      notPaidSummary: v.notPaidSummary || '',
      ...(v.lastPayDate ? { lastPayDate: v.lastPayDate } : {}),
      ...(v.borderNpl ? { borderNpl: true } : {}),
      ...(v.borderNplLabel ? { borderNplLabel: v.borderNplLabel } : {}),
      paymentPattern: Array.isArray(v.paymentPattern) ? v.paymentPattern : [],
    };
  }

  return {
    ...payload,
    trackedContracts: [],
    mrpMap: leanMrpMap,
  };
}

// Push updated data to Express server AND GitHub repo (serialized to avoid 409 SHA races)
export async function publishLiveCloudData(
  payload: LiveCloudPayload,
  githubToken?: string,
  adminToken?: string,
): Promise<PublishLiveResult> {
  let result: PublishLiveResult = { savedToServer: false, syncedToGithub: false };
  const wirePayload = compactPayloadForCloud(payload);

  const task = publishChain.then(async () => {
    const authToken = (adminToken || inMemorySessionAdminToken || '').trim();
    const clientGhToken =
      (githubToken || '').trim() || (await hydratePermanentGithubToken());

    // 1. Save to Express /api/live-data if running on Express server and authenticated
    if (!isStaticGithubPagesHost() && authToken) {
      try {
        const res = await fetch('/api/live-data', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(wirePayload),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            savedToServer?: boolean;
            syncedToGithub?: boolean;
            githubError?: string;
          };
          result = {
            savedToServer: Boolean(data.savedToServer ?? true),
            syncedToGithub: Boolean(data.syncedToGithub),
            githubError: data.githubError,
          };
        } else {
          const errJson = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          result.serverStatus = res.status;
          result.serverError = errJson?.error || `Server rejected save (HTTP ${res.status})`;
        }
      } catch (err) {
        result.serverError =
          err instanceof Error ? err.message : 'Server endpoint unreachable';
      }
    }

    // 2. If server did not already push to GitHub, push via client vault token
    if (!result.syncedToGithub && clientGhToken) {
      try {
        await putLivePayloadToGithubWithRetry(wirePayload, clientGhToken);
        result.syncedToGithub = true;
        result.githubError = undefined;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'GitHub publish failed';
        result.githubError = errMsg;
        if (!result.savedToServer) {
          throw new Error(result.serverError ? `${result.serverError} · ${errMsg}` : errMsg);
        }
      }
    }

    if (!result.savedToServer && !result.syncedToGithub) {
      throw new Error(
        result.serverError ||
          'Could not save to server or GitHub Live Sync. Unlock Admin Mode or configure your GitHub token.',
      );
    }

    notifyLocalTabsOfUpdate(wirePayload.updatedAt);
  });

  publishChain = task.catch(() => {});
  await task;
  return result;
}

