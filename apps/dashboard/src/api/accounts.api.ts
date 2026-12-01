import type { AccountInput, AccountRow } from '@/types/api';
import { endpoints } from './endpoints';
import { dual, request } from './client';
import * as repo from '@/services/repositories/accounts.repo';

export const accountsApi = {
  list: dual(repo.listAccounts, () => request<AccountRow[]>({ method: 'GET', url: endpoints.accounts.list })),
  create: dual(repo.createAccount, (d: AccountInput) => request<AccountRow>({ method: 'POST', url: endpoints.accounts.list, data: d })),
  update: dual(repo.updateAccount, (id: string, d: AccountInput) => request<AccountRow>({ method: 'PUT', url: endpoints.accounts.one(id), data: d })),
  setActive: dual(repo.setAccountActive, (id: string, isActive: boolean) => request<AccountRow>({ method: 'PATCH', url: endpoints.accounts.status(id), data: { isActive } })),
  resetDemoCredentials: dual(repo.resetDemoCredentials, async (): Promise<{ reset: number }> => { throw new Error('Demo credentials exist only in mock mode.'); }),
  changeOwnPassword: dual(repo.changeOwnPassword, (current: string, next: string) => request<void>({ method: 'POST', url: `${endpoints.accounts.list}/me/password`, data: { current, next } })),
};
