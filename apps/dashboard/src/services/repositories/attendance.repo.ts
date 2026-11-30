import type { AttendanceListResult, AttendanceQuery, AttendanceRow, AttendanceSummaryQuery, AttendanceSummaryRow, AttendanceTotals } from '@/types/api';
import type { DbState } from '@/types/db';
import { MS_DAY, siteDateKey } from '@/utils/time';
import { delay, matches, notFound, paginate, read } from '../mock/db';
import { toAttendanceRow } from './shared';

function filtered(db: DbState, q: AttendanceQuery): AttendanceRow[] {
  const from = q.from ? new Date(q.from).getTime() : -Infinity;
  const to = q.to ? new Date(q.to).getTime() + MS_DAY : Infinity; // `to` is inclusive of the whole day
  return db.attendance
    .filter((r) => (!q.siteId || r.siteId === q.siteId) && (!q.workerId || r.userId === q.workerId) && (!q.verification || r.verificationStatus === q.verification))
    .filter((r) => { const t = new Date(r.checkInAt).getTime(); return t >= from && t < to; })
    .map((r) => toAttendanceRow(db, r))
    .filter((r) => !q.status || r.status === q.status)
    .filter((r) => matches([r.workerName, r.userId, r.siteName, r.id], q.search))
    .sort((a, b) => b.checkInAt.localeCompare(a.checkInAt));
}

export function totalsOf(rows: AttendanceRow[]): AttendanceTotals {
  const t: AttendanceTotals = { records: rows.length, countedRecords: 0, hours: 0, overtime: 0, missingCheckouts: 0, unverified: 0, flagged: 0 };
  for (const r of rows) {
    if (r.hoursCounted) { t.countedRecords++; t.hours += r.hours; t.overtime += r.overtime; }
    if (!r.checkOutAt && r.verificationStatus === 'VERIFIED') t.missingCheckouts++;
    if (r.verificationStatus !== 'VERIFIED') t.unverified++;
    if (r.status === 'FLAGGED') t.flagged++;
  }
  t.hours = Math.round(t.hours * 100) / 100;
  t.overtime = Math.round(t.overtime * 100) / 100;
  return t;
}

export async function listAttendance(q: AttendanceQuery = {}): Promise<AttendanceListResult> {
  await delay();
  return read((db) => {
    const rows = filtered(db, q);
    return { ...paginate(rows, q.page, q.pageSize), totals: totalsOf(rows) };
  });
}

/** Every matching row (no paging), for CSV export. */
export async function exportAttendance(q: AttendanceQuery = {}): Promise<AttendanceRow[]> {
  await delay(0);
  return read((db) => filtered(db, q));
}

export async function getAttendance(id: string): Promise<AttendanceRow> {
  await delay();
  return read((db) => {
    const r = db.attendance.find((x) => x.id === id);
    if (!r) throw notFound('Attendance record', id);
    return toAttendanceRow(db, r);
  });
}

function periodKey(dateKey: string, period: 'day' | 'week' | 'month'): string {
  if (period === 'day') return dateKey;
  if (period === 'month') return dateKey.slice(0, 7);
  const d = new Date(`${dateKey}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday start
  d.setUTCDate(d.getUTCDate() - dow);
  return `Week of ${d.toISOString().slice(0, 10)}`;
}

export async function attendanceSummary(q: AttendanceSummaryQuery): Promise<AttendanceSummaryRow[]> {
  await delay();
  return read((db) => {
    const rows = filtered(db, { siteId: q.siteId, workerId: q.workerId, from: q.from, to: q.to });
    const map = new Map<string, { rows: AttendanceRow[] }>();
    for (const r of rows) {
      const key = periodKey(siteDateKey(r.checkInAt), q.period);
      if (!map.has(key)) map.set(key, { rows: [] });
      map.get(key)!.rows.push(r);
    }
    return [...map.entries()]
      .map(([period, v]) => {
        const t = totalsOf(v.rows);
        return { period, records: t.records, workers: new Set(v.rows.map((r) => r.userId)).size, hours: t.hours, overtime: t.overtime, missingCheckouts: t.missingCheckouts, flagged: t.flagged };
      })
      .sort((a, b) => b.period.localeCompare(a.period));
  });
}

export async function workerAttendance(workerId: string, q: AttendanceQuery = {}): Promise<AttendanceListResult> {
  return listAttendance({ ...q, workerId });
}
