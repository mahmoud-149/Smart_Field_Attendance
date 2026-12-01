import type { AccountInput, AccountRow } from '@/types/api';
import type { Account, User } from '@/types/models';
import type { DbState } from '@/types/db';
import { hashDemoPassword } from '@/utils/hash';
import { DEMO_CREDENTIALS } from '../mock/seed';
import { audit, conflict, delay, invalid, notFound, nextId, read, requireActor, write } from '../mock/db';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const row = ({ passwordHash: _p, ...a }: Account): AccountRow => a;

function checkPassword(pw: string | undefined) {
  if (!pw || pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw invalid('Password is too weak.', { password: 'Use at least 8 characters with a letter and a number.' });
}
const activeAdmins = (db: DbState, exceptId?: string) => db.accounts.filter((a) => a.role === 'ADMIN' && a.isActive && a.id !== exceptId).length;

export async function listAccounts(): Promise<AccountRow[]> {
  await delay();
  return read((db) => db.accounts.map(row).sort((a, b) => a.id.localeCompare(b.id)));
}

export async function createAccount(input: AccountInput): Promise<AccountRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const errors: Record<string, string> = {};
    if (!input.fullName?.trim() || input.fullName.trim().length < 3) errors.fullName = 'Enter the full name.';
    if (!EMAIL_RE.test(input.email ?? '')) errors.email = 'Enter a valid email address.';
    if (db.accounts.some((a) => a.email.toLowerCase() === input.email?.trim().toLowerCase())) errors.email = 'An account with this email already exists.';
    if (input.role !== 'ADMIN' && input.role !== 'SITE_LEADER') errors.role = 'Choose Admin or Site Leader.';
    try { checkPassword(input.password); } catch (e) { errors.password = (e as { details?: Record<string, string> }).details?.password ?? 'Password is too weak.'; }
    if (Object.keys(errors).length) throw invalid('The account is not valid.', errors);
    const prefix = input.role === 'ADMIN' ? 'A' : 'L';
    let n = db.users.filter((u) => u.id.startsWith(`${prefix}-`)).length + 1;
    while (db.users.some((u) => u.id === `${prefix}-${String(n).padStart(3, '0')}`)) n++;
    const userId = `${prefix}-${String(n).padStart(3, '0')}`;
    const now = new Date().toISOString();
    const user: User = {
      id: userId, fullName: input.fullName.trim(), email: input.email.trim(), employeeNumber: `EMP-${9000 + db.users.length + 1}`, phone: '', jobTitle: input.role === 'ADMIN' ? 'Administrator' : 'Site Leader',
      department: 'Management', isActive: true, registeredAt: now, lastLoginAt: null,
    };
    db.users.push(user);
    db.userRoles.push({ userId, roleId: db.roles.find((r) => r.name === input.role)!.id });
    const acc: Account = { id: nextId(db, 'ACC', 3), userId, role: input.role, fullName: user.fullName, email: user.email, isActive: true, passwordHash: hashDemoPassword(input.password!), lastLoginAt: null, createdAt: now };
    db.accounts.push(acc);
    audit(db, actor, 'ACCOUNT_CREATED', 'ACCOUNT', acc.id, null, { email: acc.email, role: acc.role }, `Account created for ${acc.fullName} (${acc.role.replace('_', ' ').toLowerCase()}).`);
    return row(acc);
  });
}

export async function updateAccount(id: string, input: Omit<AccountInput, 'password'> & { password?: string }): Promise<AccountRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const acc = db.accounts.find((a) => a.id === id);
    if (!acc) throw notFound('Account', id);
    const errors: Record<string, string> = {};
    if (!input.fullName?.trim() || input.fullName.trim().length < 3) errors.fullName = 'Enter the full name.';
    if (!EMAIL_RE.test(input.email ?? '')) errors.email = 'Enter a valid email address.';
    if (db.accounts.some((a) => a.id !== id && a.email.toLowerCase() === input.email?.trim().toLowerCase())) errors.email = 'Another account already uses this email.';
    if (input.password) { try { checkPassword(input.password); } catch (e) { errors.password = (e as { details?: Record<string, string> }).details?.password ?? 'Password is too weak.'; } }
    if (Object.keys(errors).length) throw invalid('The account is not valid.', errors);
    if (acc.role === 'ADMIN' && input.role !== 'ADMIN' && acc.isActive && activeAdmins(db, id) === 0) throw conflict('This is the last active administrator. Promote another account first.');
    const prev = { fullName: acc.fullName, email: acc.email, role: acc.role };
    acc.fullName = input.fullName.trim();
    acc.email = input.email.trim();
    acc.role = input.role;
    if (input.password) acc.passwordHash = hashDemoPassword(input.password);
    const u = db.users.find((x) => x.id === acc.userId);
    if (u) { u.fullName = acc.fullName; u.email = acc.email; }
    const ur = db.userRoles.find((r) => r.userId === acc.userId);
    if (ur) ur.roleId = db.roles.find((r) => r.name === acc.role)!.id;
    audit(db, actor, 'ACCOUNT_UPDATED', 'ACCOUNT', id, prev, { fullName: acc.fullName, email: acc.email, role: acc.role, passwordChanged: !!input.password }, `Account ${acc.email} updated${input.password ? ' (password changed)' : ''}.`);
    return row(acc);
  });
}

export async function setAccountActive(id: string, isActive: boolean): Promise<AccountRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const acc = db.accounts.find((a) => a.id === id);
    if (!acc) throw notFound('Account', id);
    if (acc.isActive === isActive) return row(acc);
    if (!isActive && acc.userId === actor.id) throw conflict('You cannot deactivate the account you are signed in with.');
    if (!isActive && acc.role === 'ADMIN' && activeAdmins(db, id) === 0) throw conflict('This is the last active administrator and cannot be deactivated.');
    acc.isActive = isActive;
    audit(db, actor, isActive ? 'ACCOUNT_ACTIVATED' : 'ACCOUNT_DEACTIVATED', 'ACCOUNT', id, { isActive: !isActive }, { isActive }, `Account ${acc.email} ${isActive ? 'activated' : 'deactivated'}.`);
    return row(acc);
  });
}

/** DEMO ONLY: restore the four seeded accounts to their documented demo passwords. */
export async function resetDemoCredentials(): Promise<{ reset: number }> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    let n = 0;
    for (const c of DEMO_CREDENTIALS) {
      const acc = db.accounts.find((a) => a.email.toLowerCase() === c.email);
      if (!acc) continue;
      acc.passwordHash = hashDemoPassword(c.password);
      acc.isActive = true;
      n++;
    }
    audit(db, actor, 'DEMO_CREDENTIALS_RESET', 'ACCOUNT', 'ALL', null, { accounts: n }, `Demo credentials reset for ${n} seeded accounts.`);
    return { reset: n };
  });
}

export async function changeOwnPassword(current: string, next: string): Promise<void> {
  await delay();
  write((db) => {
    const actor = requireActor(db);
    const acc = db.accounts.find((a) => a.userId === actor.id)!;
    if (acc.passwordHash !== hashDemoPassword(current)) throw invalid('Current password is incorrect.', { current: 'Current password is incorrect.' });
    checkPassword(next);
    acc.passwordHash = hashDemoPassword(next);
    audit(db, actor, 'ACCOUNT_UPDATED', 'ACCOUNT', acc.id, null, { passwordChanged: true }, `${acc.fullName} changed their password.`);
  });
}
