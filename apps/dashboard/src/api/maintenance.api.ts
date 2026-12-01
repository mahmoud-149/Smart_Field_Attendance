import type { MaintenanceCreateInput, MaintenanceQuery, MaintenanceRow, MaintenanceStatusInput, MaintenanceStatusResult, Page2 } from '@/types/api';
import { endpoints } from './endpoints';
import { dual, request } from './client';
import * as repo from '@/services/repositories/maintenance.repo';

export const maintenanceApi = {
  list: dual(repo.listMaintenance, (q: MaintenanceQuery = {}) => request<Page2<MaintenanceRow>>({ method: 'GET', url: endpoints.maintenance.list, params: q })),
  get: dual(repo.getMaintenance, (id: string) => request<MaintenanceRow>({ method: 'GET', url: `${endpoints.maintenance.list}/${id}` })),
  create: dual(repo.createMaintenance, (d: MaintenanceCreateInput) => request<MaintenanceRow>({ method: 'POST', url: endpoints.maintenance.list, data: d })),
  setStatus: dual(repo.updateMaintenanceStatus, (id: string, d: MaintenanceStatusInput) => request<MaintenanceStatusResult>({ method: 'PATCH', url: endpoints.maintenance.status(id), data: d })),
};
