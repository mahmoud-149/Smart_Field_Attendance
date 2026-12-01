import type { AssignmentInput, Page2, WorkerDetail, WorkerInput, WorkerQuery, WorkerRow } from '@/types/api';
import { endpoints } from './endpoints';
import { dual, request } from './client';
import * as repo from '@/services/repositories/workers.repo';

export const workersApi = {
  list: dual(repo.listWorkers, (q: WorkerQuery = {}) => request<Page2<WorkerRow>>({ method: 'GET', url: endpoints.workers.list, params: q })),
  listAll: dual(repo.listAllWorkers, async () => (await request<Page2<WorkerRow>>({ method: 'GET', url: endpoints.workers.list, params: { pageSize: 500 } })).items),
  get: dual(repo.getWorker, (id: string) => request<WorkerDetail>({ method: 'GET', url: endpoints.workers.one(id) })),
  create: dual(repo.createWorker, (d: WorkerInput) => request<WorkerRow>({ method: 'POST', url: endpoints.workers.list, data: d })),
  update: dual(repo.updateWorker, (id: string, d: WorkerInput) => request<WorkerRow>({ method: 'PUT', url: endpoints.workers.one(id), data: d })),
  setStatus: dual(repo.setWorkerStatus, (id: string, isActive: boolean) => request<WorkerRow>({ method: 'PATCH', url: endpoints.workers.status(id), data: { isActive } })),
  setAssignments: dual(repo.setWorkerAssignments, (id: string, a: AssignmentInput[]) => request<WorkerDetail>({ method: 'PUT', url: endpoints.workers.assignments(id), data: { assignments: a } })),
};
