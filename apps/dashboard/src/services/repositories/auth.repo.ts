import type { AuthUser, LoginInput, LoginResult } from '@/types/api';
import { ApiError } from '@/types/models';
import { config } from '@/config';
import { hashDemoPassword } from '@/utils/hash';
import { MS_HOUR } from '@/utils/time';
import { audit, delay, loadDb, persist, readSession, write, writeSession } from '../mock/db';

/**
 * DEMO-ONLY authentication. Passwords are compared as salted SHA-256 hashes in the browser.
 * This is a simulation for the mock backend and is NOT production-grade; in api mode the Node.js
 * backend must issue tokens (e.g. JWT/session cookie) and enforce authorization on every route.
 */
export async function login(input: LoginInput): Promise<LoginResult> {
  await delay();
  const db = loadDb();
  const email = input.email.trim().toLowerCase();
  const account = db.accounts.find((a) => a.email.toLowerCase() === email);
  // Same message for unknown account and wrong password: do not reveal which accounts exist.
  if (!account || account.passwordHash !== hashDemoPassword(input.password)) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  if (!account.isActive) throw new ApiError(403, 'ACCOUNT_DISABLED', 'This account is deactivated. Ask an administrator to reactivate it.');
  const expiresAt = new Date(Date.now() + config.sessionHours * MS_HOUR).toISOString();
  const token = `demo.${account.id}.${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  account.lastLoginAt = new Date().toISOString();
  const user = db.users.find((u) => u.id === account.userId);
  if (user) user.lastLoginAt = account.lastLoginAt;
  persist();
  writeSession({ token, accountId: account.id, userId: account.userId, role: account.role, expiresAt });
  return { token, expiresAt, user: { id: account.userId, accountId: account.id, fullName: account.fullName, email: account.email, role: account.role } };
}

export async function logout(): Promise<void> {
  await delay(0);
  writeSession(null);
}

export async function me(): Promise<AuthUser> {
  await delay(0);
  const s = readSession();
  if (!s) throw new ApiError(401, 'UNAUTHENTICATED', 'Not signed in.');
  const db = loadDb();
  const a = db.accounts.find((x) => x.id === s.accountId);
  if (!a || !a.isActive) {
    writeSession(null);
    throw new ApiError(401, 'ACCOUNT_DISABLED', 'This account is no longer active.');
  }
  return { id: a.userId, accountId: a.id, fullName: a.fullName, email: a.email, role: a.role };
}

export function hasStoredSession(): boolean {
  return readSession() !== null;
}

export { write, audit };
