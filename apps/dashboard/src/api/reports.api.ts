import type { Page2, ReportDraft, ReportOverview, ReportQuery, ReportRow, ReportSubmitInput, WindowQuery, WindowRow } from '@/types/api';
import { endpoints } from './endpoints';
import { dual, request } from './client';
import * as repo from '@/services/repositories/reports.repo';

export const reportsApi = {
  list: dual(repo.listReports, (q: ReportQuery = {}) => request<Page2<ReportRow>>({ method: 'GET', url: endpoints.reports.list, params: q })),
  get: dual(repo.getReport, (id: string) => request<ReportRow>({ method: 'GET', url: endpoints.reports.one(id) })),
  windows: dual(repo.listWindows, (q: WindowQuery = {}) => request<WindowRow[]>({ method: 'GET', url: endpoints.reports.windows, params: q })),
  draft: dual(repo.getReportDraft, (windowId: string) => request<ReportDraft>({ method: 'GET', url: endpoints.reports.draft(windowId) })),
  submit: dual(repo.submitReport, (d: ReportSubmitInput) => request<ReportRow>({ method: 'POST', url: endpoints.reports.list, data: d })),
  review: dual(repo.reviewReport, (id: string, note?: string) => request<ReportRow>({ method: 'PUT', url: endpoints.reports.review(id), data: { note } })),
  /** DEMO only. Not available in api mode: the backend closes windows itself. */
  simulateMissed: dual(repo.simulateMissedWindow, async (_id: string): Promise<WindowRow> => { throw new Error('Deadline simulation exists only in mock mode.'); }),
  overview: dual(repo.reportOverview, () => request<ReportOverview>({ method: 'GET', url: `${endpoints.reports.list}/overview` })),
};
