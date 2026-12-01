import type { AttendanceListResult, AttendanceQuery, AttendanceRow, AttendanceSummaryQuery, AttendanceSummaryRow } from '@/types/api';
import { endpoints } from './endpoints';
import { dual, request } from './client';
import * as repo from '@/services/repositories/attendance.repo';

export const attendanceApi = {
  list: dual(repo.listAttendance, (q: AttendanceQuery = {}) => request<AttendanceListResult>({ method: 'GET', url: endpoints.attendance.list, params: q })),
  exportRows: dual(repo.exportAttendance, async (q: AttendanceQuery = {}) => (await request<AttendanceListResult>({ method: 'GET', url: endpoints.attendance.list, params: { ...q, page: 1, pageSize: 5000 } })).items),
  get: dual(repo.getAttendance, (id: string) => request<AttendanceRow>({ method: 'GET', url: endpoints.attendance.one(id) })),
  summary: dual(repo.attendanceSummary, (q: AttendanceSummaryQuery) => request<AttendanceSummaryRow[]>({ method: 'GET', url: endpoints.attendance.summary, params: q })),
  forWorker: dual(repo.workerAttendance, (id: string, q: AttendanceQuery = {}) => request<AttendanceListResult>({ method: 'GET', url: endpoints.attendance.worker(id), params: q })),
};
