import type { LiveOperations, OverviewStats } from '@/types/api';
import type { AppPreferences, AttendanceRecord } from '@/types/models';
import { endpoints } from './endpoints';
import { dual, request } from './client';
import * as repo from '@/services/repositories/dashboard.repo';

const mockOnly = (what: string) => async (): Promise<never> => { throw new Error(`${what} exists only in mock mode.`); };

export const dashboardApi = {
  overview: dual(repo.getOverview, () => request<OverviewStats>({ method: 'GET', url: endpoints.dashboard.overview })),
  live: dual(repo.getLiveOperations, (siteId?: string) => request<LiveOperations>({ method: 'GET', url: endpoints.dashboard.live, params: { siteId } })),
  /** Simulation endpoints are mock-only and are no-ops in api mode. */
  simulationTick: dual(repo.simulationTick, async () => ({ moved: 0 })),
  simulateCheckIn: dual(repo.simulateCheckIn, mockOnly('Check-in simulation') as (siteId: string) => Promise<AttendanceRecord>),
  simulateCheckOut: dual(repo.simulateCheckOut, mockOnly('Check-out simulation') as (id: string) => Promise<AttendanceRecord>),
  getPreferences: dual(repo.getPreferences, async (): Promise<AppPreferences> => ({ pageSize: 10, simulation: { enabled: false, intervalSec: 6 } })),
  updatePreferences: dual(repo.updatePreferences, async (p: Partial<AppPreferences>) => ({ pageSize: 10, simulation: { enabled: false, intervalSec: 6 }, ...p } as AppPreferences)),
  resetDemoData: dual(repo.resetDemoData, mockOnly('Demo data reset') as () => Promise<{ seededAt: string }>),
};
