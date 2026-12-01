import type { Page2, VehicleDetail, VehicleInput, VehicleQuery, VehicleRow } from '@/types/api';
import type { VehicleStatus } from '@/types/models';
import { endpoints } from './endpoints';
import { dual, request } from './client';
import * as repo from '@/services/repositories/fleet.repo';

export const vehiclesApi = {
  list: dual(repo.listVehicles, (q: VehicleQuery = {}) => request<Page2<VehicleRow>>({ method: 'GET', url: endpoints.vehicles.list, params: q })),
  listAll: dual(repo.listAllVehicles, async () => (await request<Page2<VehicleRow>>({ method: 'GET', url: endpoints.vehicles.list, params: { pageSize: 500 } })).items),
  get: dual(repo.getVehicle, (id: string) => request<VehicleDetail>({ method: 'GET', url: endpoints.vehicles.one(id) })),
  create: dual(repo.createVehicle, (d: VehicleInput) => request<VehicleRow>({ method: 'POST', url: endpoints.vehicles.list, data: d })),
  update: dual(repo.updateVehicle, (id: string, d: VehicleInput) => request<VehicleRow>({ method: 'PUT', url: endpoints.vehicles.one(id), data: d })),
  setStatus: dual(repo.setVehicleStatus, (id: string, status: VehicleStatus) => request<VehicleRow>({ method: 'PATCH', url: endpoints.vehicles.status(id), data: { status } })),
  setActive: dual(repo.setVehicleActive, (id: string, isActive: boolean) => request<VehicleRow>({ method: 'PATCH', url: endpoints.vehicles.active(id), data: { isActive } })),
};
