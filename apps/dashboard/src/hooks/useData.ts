import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { dashboardApi, sitesApi, vehiclesApi, workersApi } from '@/api';

export function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export const keys = {
  all: (k: string) => [k] as const,
};

export const useAllSites = () => useQuery({ queryKey: ['sites', 'all'], queryFn: () => sitesApi.listAll() });
export const useAllWorkers = () => useQuery({ queryKey: ['workers', 'all'], queryFn: () => workersApi.listAll() });
export const useAllVehicles = () => useQuery({ queryKey: ['vehicles', 'all'], queryFn: () => vehiclesApi.listAll() });
export const usePrefs = () => useQuery({ queryKey: ['prefs'], queryFn: () => dashboardApi.getPreferences(), staleTime: 60_000 });
export function usePageSize() { return usePrefs().data?.pageSize ?? 10; }
