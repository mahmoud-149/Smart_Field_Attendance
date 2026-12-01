import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from '@/api';
import type { AuthUser, LoginInput } from '@/types/api';
import { config } from '@/config';

interface AuthState {
  user: AuthUser | null;
  /** True while a stored session is being validated on first load. */
  loading: boolean;
  login: (input: LoginInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
}
const Ctx = createContext<AuthState | null>(null);

export const UNAUTHORIZED_EVENT = 'sfa:unauthorized';

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(authApi.hasStoredSession());

  useEffect(() => {
    let alive = true;
    if (!authApi.hasStoredSession()) { setLoading(false); return; }
    authApi.me().then((u) => alive && setUser(u)).catch(() => alive && setUser(null)).finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, []);

  const drop = useCallback(() => { setUser(null); qc.clear(); }, [qc]);

  useEffect(() => {
    const onUnauth = () => drop();
    // Another tab logging out (or the session expiring there) logs this tab out too.
    const onStorage = (e: StorageEvent) => { if (e.key === config.storageKeys.session && !e.newValue) drop(); };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauth);
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener(UNAUTHORIZED_EVENT, onUnauth); window.removeEventListener('storage', onStorage); };
  }, [drop]);

  const login = useCallback(async (input: LoginInput) => {
    const res = await authApi.login(input);
    qc.clear();
    setUser(res.user);
    return res.user;
  }, [qc]);

  const logout = useCallback(async () => {
    try { await authApi.logout(); } finally { drop(); }
  }, [drop]);

  const value = useMemo(() => ({ user, loading, login, logout }), [user, loading, login, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth must be used inside AuthProvider');
  return c;
}
