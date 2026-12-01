import type { EndSessionInput, EndSessionResult, Page2, SessionQuery, StartSessionInput, VehicleSessionRow } from '@/types/api';
import type { Inspection, TripPoint } from '@/types/models';
import { endpoints } from './endpoints';
import { dual, request } from './client';
import * as repo from '@/services/repositories/fleet.repo';

type InspectionRow = Inspection & { plateNumber: string; driverName: string };

export const sessionsApi = {
  list: dual(repo.listSessions, (q: SessionQuery = {}) => request<Page2<VehicleSessionRow>>({ method: 'GET', url: endpoints.sessions.list, params: q })),
  get: dual(repo.getSession, (id: string) => request<VehicleSessionRow>({ method: 'GET', url: endpoints.sessions.one(id) })),
  inspections: dual(repo.getSessionInspections, (id: string) => request<Inspection[]>({ method: 'GET', url: endpoints.sessions.inspections(id) })),
  trips: dual(repo.getSessionTrips, (id: string) => request<TripPoint[]>({ method: 'GET', url: endpoints.sessions.trips(id) })),
  listInspections: dual(repo.listInspections, (q: { vehicleId?: string; type?: 'PRE_TRIP' | 'POST_TRIP'; withIssues?: boolean } = {}) => request<InspectionRow[]>({ method: 'GET', url: '/inspections', params: q })),
  start: dual(repo.startSession, (d: StartSessionInput) => request<VehicleSessionRow>({ method: 'POST', url: endpoints.sessions.start, data: d })),
  end: dual(repo.endSession, (d: EndSessionInput) => request<EndSessionResult>({ method: 'POST', url: endpoints.sessions.end(d.sessionId), data: d })),
};
export type { InspectionRow };
