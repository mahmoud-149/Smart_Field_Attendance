import type { AuthUser, LoginInput, LoginResult } from '@/types/api';
import { endpoints } from './endpoints';
import { dual, request } from './client';
import * as repo from '@/services/repositories/auth.repo';
import { writeSession } from '@/services/mock/db';

export const authApi = {
  login: dual(repo.login, async (input: LoginInput) => {
    const res = await request<LoginResult>({ method: 'POST', url: endpoints.auth.login, data: input });
    writeSession({ token: res.token, accountId: res.user.accountId, userId: res.user.id, role: res.user.role, expiresAt: res.expiresAt });
    return res;
  }),
  logout: dual(repo.logout, async () => {
    try { await request<void>({ method: 'POST', url: endpoints.auth.logout }); } finally { writeSession(null); }
  }),
  me: dual(repo.me, () => request<AuthUser>({ method: 'GET', url: endpoints.auth.me })),
  hasStoredSession: repo.hasStoredSession,
};
