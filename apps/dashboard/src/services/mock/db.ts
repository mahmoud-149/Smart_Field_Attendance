import { config } from '@/config';
import type { AuditEntityType, AuditLog } from '@/types/models';
import { ApiError } from '@/types/models';
import { SCHEMA_VERSION, type DbState } from '@/types/db';
import { buildSeed } from './seed';

/**
 * Central mock database. State lives in memory and is persisted to localStorage after every mutation.
 * UI code never imports this file: it only talks to the api/ layer, which delegates to repositories.
 */
let state: DbState | null = null;

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadDb(): DbState {
  if (state) return state;
  const ls = safeStorage();
  const raw = ls?.getItem(config.storageKeys.db);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as DbState;
      if (parsed?.meta?.schemaVersion === SCHEMA_VERSION) {
        state = parsed;
        return state;
      }
    } catch {
      /* corrupted storage: fall through and reseed */
    }
  }
  state = buildSeed();
  persist();
  return state;
}

export function persist(): void {
  const ls = safeStorage();
  if (!ls || !state) return;
  try {
    ls.setItem(config.storageKeys.db, JSON.stringify(state));
  } catch (e) {
    throw new ApiError(507, 'STORAGE_FULL', 'The browser could not save demo data (storage full). Reset the demo data in Settings.', e);
  }
}

/** Replace all data with a fresh seed anchored at "now". Audit history is rebuilt from the seed as well. */
export function resetDb(anchorMs: number = Date.now()): DbState {
  state = buildSeed(anchorMs);
  persist();
  return state;
}

/** Forget the in-memory copy so the next call re-reads localStorage (used by tests and cross-tab refresh). */
export function dropMemoryCache(): void {
  state = null;
}

/** Run a read-only query against the database. */
export function read<T>(fn: (db: DbState) => T): T {
  return fn(loadDb());
}

/**
 * Run a write against the database. If fn throws, in-memory changes are rolled back so partial
 * writes never reach localStorage (all-or-nothing, like a DB transaction).
 */
export function write<T>(fn: (db: DbState) => T): T {
  const db = loadDb();
  const snapshot = JSON.stringify(db);
  try {
    const result = fn(db);
    persist();
    return result;
  } catch (e) {
    state = JSON.parse(snapshot) as DbState;
    throw e;
  }
}

export function nextId(db: DbState, prefix: string, width = 4): string {
  db.meta.counters[prefix] = (db.meta.counters[prefix] ?? 0) + 1;
  return `${prefix}-${String(db.meta.counters[prefix]).padStart(width, '0')}`;
}

/* ---------- session / actor ---------- */
export interface StoredSession {
  token: string;
  accountId: string;
  userId: string;
  role: 'ADMIN' | 'SITE_LEADER';
  expiresAt: string;
}

export function readSession(): StoredSession | null {
  const ls = safeStorage();
  const raw = ls?.getItem(config.storageKeys.session);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as StoredSession;
    if (new Date(s.expiresAt).getTime() <= Date.now()) {
      ls?.removeItem(config.storageKeys.session);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function writeSession(s: StoredSession | null): void {
  const ls = safeStorage();
  if (!ls) return;
  if (s) ls.setItem(config.storageKeys.session, JSON.stringify(s));
  else ls.removeItem(config.storageKeys.session);
}

/** The signed-in user. Every mock repository write requires one (mirrors a 401 from the real API). */
export function requireActor(db: DbState): { id: string; name: string } {
  const s = readSession();
  if (!s) throw new ApiError(401, 'UNAUTHENTICATED', 'Your session has expired. Sign in again.');
  const acc = db.accounts.find((a) => a.id === s.accountId);
  if (!acc || !acc.isActive) throw new ApiError(401, 'ACCOUNT_DISABLED', 'This account is no longer active.');
  return { id: acc.userId, name: acc.fullName };
}

/* ---------- audit (append-only) ---------- */
export function audit(
  db: DbState,
  actor: { id: string; name: string },
  action: string,
  entityType: AuditEntityType,
  entityId: string,
  previousValue: unknown | null,
  newValue: unknown | null,
  description: string,
): AuditLog {
  const entry: AuditLog = {
    id: nextId(db, 'AUD'),
    actorId: actor.id,
    actorName: actor.name,
    action,
    entityType,
    entityId,
    previousValue: previousValue === undefined ? null : previousValue,
    newValue: newValue === undefined ? null : newValue,
    timestamp: new Date().toISOString(),
    description,
  };
  db.audit.push(entry);
  return entry;
}

/* ---------- helpers ---------- */
export const delay = (ms = config.mockLatencyMs) => (ms > 0 ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve());

export function paginate<T>(items: T[], page = 1, pageSize = 10) {
  const p = Math.max(1, Math.floor(page));
  const size = Math.max(1, Math.min(500, Math.floor(pageSize)));
  return { items: items.slice((p - 1) * size, p * size), total: items.length, page: p, pageSize: size };
}

export const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export const notFound = (what: string, id: string) => new ApiError(404, 'NOT_FOUND', `${what} "${id}" was not found.`);
export const conflict = (message: string, details?: unknown) => new ApiError(409, 'CONFLICT', message, details);
export const invalid = (message: string, details?: unknown) => new ApiError(422, 'VALIDATION_FAILED', message, details);

export function matches(haystack: (string | null | undefined)[], q?: string): boolean {
  if (!q || !q.trim()) return true;
  const needle = q.trim().toLowerCase();
  return haystack.some((h) => (h ?? '').toLowerCase().includes(needle));
}
