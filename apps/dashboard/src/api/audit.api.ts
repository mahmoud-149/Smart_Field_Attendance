import type { AuditQuery, Page2 } from '@/types/api';
import type { AuditLog } from '@/types/models';
import { endpoints } from './endpoints';
import { dual, request } from './client';
import * as repo from '@/services/repositories/audit.repo';

/** Read-only. There is intentionally no update or delete call for audit records. */
export const auditApi = {
  list: dual(repo.listAudit, (q: AuditQuery = {}) => request<Page2<AuditLog>>({ method: 'GET', url: endpoints.audit.list, params: q })),
  facets: dual(repo.listAuditFacets, () => request<{ actions: string[]; entityTypes: string[]; actors: { id: string; name: string }[] }>({ method: 'GET', url: `${endpoints.audit.list}/facets` })),
};
