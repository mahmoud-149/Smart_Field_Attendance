/**
 * PROPOSED REST contracts. These are interface contracts for the backend team, not existing routes.
 * Paths marked (extra) go beyond the original list and are documented in API_INTEGRATION_GUIDE.md.
 */
export const endpoints = {
  auth: { login: '/auth/login', logout: '/auth/logout', me: '/auth/me' },
  workers: { list: '/workers', one: (id: string) => `/workers/${id}`, status: (id: string) => `/workers/${id}/status`, assignments: (id: string) => `/workers/${id}/assignments` /* (extra) */ },
  sites: { list: '/sites', one: (id: string) => `/sites/${id}`, status: (id: string) => `/sites/${id}/status`, assignments: (id: string) => `/sites/${id}/assignments`, history: (id: string) => `/sites/${id}/history` /* (extra) */ },
  attendance: { list: '/attendance', one: (id: string) => `/attendance/${id}`, summary: '/attendance/summary', worker: (id: string) => `/attendance/workers/${id}` },
  reports: { list: '/reports', one: (id: string) => `/reports/${id}`, site: (id: string) => `/reports/sites/${id}`, windows: '/reports/windows', review: (id: string) => `/reports/${id}/review` /* (extra) */, draft: (windowId: string) => `/reports/windows/${windowId}/draft` /* (extra) */ },
  vehicles: { list: '/vehicles', one: (id: string) => `/vehicles/${id}`, status: (id: string) => `/vehicles/${id}/status`, active: (id: string) => `/vehicles/${id}/active` /* (extra) */ },
  sessions: { list: '/vehicle-sessions', one: (id: string) => `/vehicle-sessions/${id}`, inspections: (id: string) => `/vehicle-sessions/${id}/inspections`, trips: (id: string) => `/vehicle-sessions/${id}/trips`, start: '/vehicle-sessions' /* (extra) */, end: (id: string) => `/vehicle-sessions/${id}/release` /* (extra) */ },
  maintenance: { list: '/maintenance-alerts', status: (id: string) => `/maintenance-alerts/${id}/status` },
  events: { list: '/flagged-events', review: (id: string) => `/flagged-events/${id}/review` },
  audit: { list: '/audit-logs' },
  accounts: { list: '/accounts' /* (extra) */, one: (id: string) => `/accounts/${id}`, status: (id: string) => `/accounts/${id}/status` },
  dashboard: { overview: '/dashboard/overview' /* (extra) */, live: '/dashboard/live' /* (extra) */ },
} as const;
