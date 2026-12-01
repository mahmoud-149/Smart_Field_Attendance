import type { Page2, SiteCreateInput, SiteDetail, SiteInput, SiteQuery, SiteRow, SiteWorkerAssignment } from '@/types/api';
import type { AuditLog } from '@/types/models';
import { endpoints } from './endpoints';
import { dual, request } from './client';
import * as repo from '@/services/repositories/sites.repo';

/** The Flutter app reads geofences from GET /sites: each site carries geofence { lat, lng, radiusMeters } and status. */
export const sitesApi = {
  list: dual(repo.listSites, (q: SiteQuery = {}) => request<Page2<SiteRow>>({ method: 'GET', url: endpoints.sites.list, params: q })),
  listAll: dual(repo.listAllSites, async () => (await request<Page2<SiteRow>>({ method: 'GET', url: endpoints.sites.list, params: { pageSize: 500 } })).items),
  get: dual(repo.getSite, (id: string) => request<SiteDetail>({ method: 'GET', url: endpoints.sites.one(id) })),
  create: dual(repo.createSite, (d: SiteCreateInput) => request<SiteRow>({ method: 'POST', url: endpoints.sites.list, data: d })),
  update: dual(repo.updateSite, (id: string, d: SiteInput) => request<SiteRow>({ method: 'PUT', url: endpoints.sites.one(id), data: d })),
  setStatus: dual(repo.setSiteStatus, (id: string, status: 'ACTIVE' | 'INACTIVE') => request<SiteRow>({ method: 'PATCH', url: endpoints.sites.status(id), data: { status } })),
  assignments: dual(repo.getSiteAssignments, (id: string) => request<SiteDetail['assignments']>({ method: 'GET', url: endpoints.sites.assignments(id) })),
  setAssignments: dual(repo.setSiteAssignments, (id: string, w: SiteWorkerAssignment[]) => request<SiteDetail>({ method: 'POST', url: endpoints.sites.assignments(id), data: { workers: w } })),
  history: dual(repo.getSiteHistory, (id: string) => request<AuditLog[]>({ method: 'GET', url: endpoints.sites.history(id) })),
};
