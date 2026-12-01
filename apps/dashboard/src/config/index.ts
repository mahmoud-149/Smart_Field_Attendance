/** Centralized configuration. All values come from Vite env vars with safe defaults. */
const env = import.meta.env;

export type DataMode = 'mock' | 'api';

export const config = {
  appName: 'Smart Field Attendance & Workforce Verification System',
  appShortName: 'Smart Field Attendance',
  version: '1.0.0',
  dataMode: ((env.VITE_DATA_MODE as string) === 'api' ? 'api' : 'mock') as DataMode,
  apiBaseUrl: (env.VITE_API_BASE_URL as string) || 'http://localhost:5000/api',
  googleMapsApiKey: ((env.VITE_GOOGLE_MAPS_API_KEY as string) || '').trim(),
  /** Simulated network latency for the mock repositories (ms). Set to 0 in tests. */
  mockLatencyMs: env.MODE === 'test' ? 0 : 120,
  /** Site-local time zone used for shift schedules (Egypt, UTC+2, fixed offset for predictable demos). */
  siteTzOffsetMinutes: 120,
  sessionHours: 8,
  storageKeys: {
    db: 'sfa.db.v1',
    session: 'sfa.session.v1',
    theme: 'sfa.theme',
    prefs: 'sfa.prefs.v1',
  },
} as const;

export const isMockMode = () => config.dataMode === 'mock';
export const hasMapsKey = () => config.googleMapsApiKey.length > 0;
