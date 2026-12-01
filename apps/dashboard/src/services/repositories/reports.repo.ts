import type { Page2, ReportDraft, ReportOverview, ReportQuery, ReportRow, ReportSubmitInput, WindowQuery, WindowRow } from '@/types/api';
import type { ReportAttachment, ShiftReport } from '@/types/models';
import type { DbState } from '@/types/db';
import { deriveManpower } from '@/utils/calc';
import { MS_DAY, MS_MIN, siteDateKey } from '@/utils/time';
import { audit, conflict, delay, invalid, matches, nextId, notFound, paginate, read, requireActor, write } from '../mock/db';
import { closeExpiredWindows, ensureWindows, markWindowMissed, nameOf, toWindowRow, windowState } from './shared';

function toRow(db: DbState, r: ShiftReport): ReportRow {
  return {
    ...r, siteName: db.sites.find((s) => s.id === r.siteId)?.name ?? r.siteId, submittedByName: r.submittedBy ? nameOf(db, r.submittedBy) : null,
    hasIncident: r.incidents.length > 0, hasEquipmentFailure: r.equipment.some((e) => e.condition === 'FAILED'),
  };
}

/** Keeps reporting windows current and turns expired windows into missed-report alerts (real-time rule). */
function maintainWindows(): void {
  const needs = read((db) => {
    const now = Date.now();
    for (const w of db.windows) {
      if (w.reportId || w.missedAt) continue;
      const site = db.sites.find((s) => s.id === w.siteId);
      if (site && new Date(w.windowEnd).getTime() + site.shift.reportGraceMinutes * MS_MIN <= now) return true;
    }
    return db.sites.some((s) => {
      if (s.status !== 'ACTIVE') return false;
      return !db.windows.some((w) => w.siteId === s.id && new Date(w.windowStart).getTime() <= now && new Date(w.windowEnd).getTime() > now);
    });
  });
  if (needs) write((db) => { ensureWindows(db); closeExpiredWindows(db); });
}

export async function listWindows(q: WindowQuery = {}): Promise<WindowRow[]> {
  await delay();
  maintainWindows();
  return read((db) =>
    db.windows
      .filter((w) => !q.siteId || w.siteId === q.siteId)
      .map((w) => toWindowRow(db, w))
      .filter((w) => !q.state || w.state === q.state)
      .sort((a, b) => b.windowStart.localeCompare(a.windowStart)),
  );
}

export async function listReports(q: ReportQuery = {}): Promise<Page2<ReportRow>> {
  await delay();
  maintainWindows();
  return read((db) => {
    const from = q.from ? new Date(q.from).getTime() : -Infinity;
    const to = q.to ? new Date(q.to).getTime() + MS_DAY : Infinity;
    let rows = db.reports.map((r) => toRow(db, r));
    rows = rows.filter((r) => (!q.siteId || r.siteId === q.siteId) && (!q.status || r.status === q.status));
    if (q.incidentsOnly) rows = rows.filter((r) => r.hasIncident || r.hseEvents.length > 0);
    if (q.equipmentFailuresOnly) rows = rows.filter((r) => r.hasEquipmentFailure);
    rows = rows.filter((r) => { const t = new Date(r.windowStart).getTime(); return t >= from && t < to; });
    rows = rows.filter((r) => matches([r.id, r.shiftIdentifier, r.siteName, r.workCompleted, r.submittedByName, ...r.incidents, ...r.delayCauses], q.search));
    rows.sort((a, b) => b.windowStart.localeCompare(a.windowStart) || a.siteId.localeCompare(b.siteId));
    return paginate(rows, q.page, q.pageSize);
  });
}

export async function getReport(id: string): Promise<ReportRow> {
  await delay();
  return read((db) => {
    const r = db.reports.find((x) => x.id === id);
    if (!r) throw notFound('Shift report', id);
    return toRow(db, r);
  });
}

export async function getReportDraft(windowId: string): Promise<ReportDraft> {
  await delay();
  maintainWindows();
  return read((db) => {
    const w = db.windows.find((x) => x.id === windowId);
    if (!w) throw notFound('Reporting window', windowId);
    const row = toWindowRow(db, w);
    const prior = db.reports.filter((r) => r.siteId === w.siteId).sort((a, b) => b.windowEnd.localeCompare(a.windowEnd))[0];
    return {
      window: row, manpowerWorkerIds: row.derivedManpowerIds, manpowerOnSite: row.derivedManpower, lastDepth: prior?.progressMetric.value ?? null,
      suggestedEquipment: (prior?.equipment ?? [{ name: 'Mud Pump #1', condition: 'OPERATIONAL', note: '' }, { name: 'Top Drive', condition: 'OPERATIONAL', note: '' }, { name: 'Main Generator', condition: 'OPERATIONAL', note: '' }]).map((e) => ({ name: e.name, condition: 'OPERATIONAL' as const, note: '' })),
    };
  });
}

export async function submitReport(input: ReportSubmitInput): Promise<ReportRow> {
  await delay();
  maintainWindows();
  return write((db) => {
    const actor = requireActor(db);
    const w = db.windows.find((x) => x.id === input.windowId);
    if (!w) throw notFound('Reporting window', input.windowId);
    const site = db.sites.find((s) => s.id === w.siteId)!;
    const state = windowState(w);
    if (state === 'SUBMITTED') throw conflict(`A report for ${w.shiftIdentifier} has already been submitted (${w.reportId}).`);
    if (state === 'MISSED') throw conflict(`The reporting window ${w.shiftIdentifier} has closed and was flagged as missed. Contact an administrator.`);
    if (state === 'UPCOMING') throw conflict(`The reporting window ${w.shiftIdentifier} has not opened yet.`);
    if (site.status !== 'ACTIVE') throw conflict(`${site.name} is inactive.`);

    const errors: Record<string, string> = {};
    if (!input.workCompleted?.trim() || input.workCompleted.trim().length < 10) errors.workCompleted = 'Describe the work completed (at least 10 characters).';
    if (!input.progress?.label?.trim() || !input.progress.unit?.trim()) errors.progress = 'Enter a progress label and unit, for example "Drilled depth" in m.';
    else if (!Number.isFinite(input.progress.value) || input.progress.value < 0) errors.progress = 'Progress value must be zero or more.';
    if (!input.equipment?.length) errors.equipment = 'List at least one piece of equipment and its status.';
    for (const e of input.equipment ?? []) {
      if (!e.name.trim()) errors.equipment = 'Every equipment row needs a name.';
      if (e.condition !== 'OPERATIONAL' && !e.note.trim()) errors.equipment = `Add a note for ${e.name || 'the equipment'} explaining why it is not operational.`;
    }
    if ((input.delays?.length ?? 0) > 0 && (input.delayCauses?.length ?? 0) === 0) errors.delayCauses = 'Record the cause of each delay.';
    if (Object.keys(errors).length) throw invalid('The report is incomplete.', errors);

    const now = Date.now();
    const manpower = deriveManpower(db.attendance, w.siteId, new Date(w.windowStart).getTime(), new Date(w.windowEnd).getTime(), now);
    const reportId = nextId(db, 'RPT');
    const attachments: ReportAttachment[] = (input.attachments ?? []).map((a) => ({
      id: nextId(db, 'RAT'), reportId, kind: a.kind, fileName: a.fileName, url: null, durationSec: a.durationSec ?? null, placeholder: true,
    }));
    const report: ShiftReport = {
      id: reportId, siteId: w.siteId, shiftIdentifier: w.shiftIdentifier, windowStart: w.windowStart, windowEnd: w.windowEnd, submittedAt: new Date(now).toISOString(), submittedBy: actor.id,
      workCompleted: input.workCompleted.trim(), progressMetric: { label: input.progress.label.trim(), value: input.progress.value, unit: input.progress.unit.trim() },
      manpowerOnSite: manpower.length, manpowerWorkerIds: manpower, equipment: input.equipment.map((e) => ({ ...e, name: e.name.trim(), note: e.note.trim() })),
      incidents: (input.incidents ?? []).map((x) => x.trim()).filter(Boolean), hseEvents: (input.hseEvents ?? []).map((x) => x.trim()).filter(Boolean),
      delays: (input.delays ?? []).map((x) => x.trim()).filter(Boolean), delayCauses: (input.delayCauses ?? []).map((x) => x.trim()).filter(Boolean),
      status: 'SUBMITTED', reviewNote: null, reviewedBy: null, reviewedAt: null,
      // Honest provenance: this report was typed into the dashboard demo, not sent from a real mobile device.
      origin: 'DASHBOARD_DEMO', attachments,
    };
    db.reports.push(report);
    w.reportId = reportId;
    audit(db, actor, 'REPORT_SUBMITTED', 'SHIFT_REPORT', reportId, null, { shiftIdentifier: w.shiftIdentifier, manpowerOnSite: report.manpowerOnSite, origin: report.origin }, `Shift report ${w.shiftIdentifier} submitted from the dashboard demo form.`);
    return toRow(db, report);
  });
}

export async function reviewReport(id: string, note?: string): Promise<ReportRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const r = db.reports.find((x) => x.id === id);
    if (!r) throw notFound('Shift report', id);
    if (r.status === 'REVIEWED') throw conflict('This report has already been reviewed.');
    r.status = 'REVIEWED';
    r.reviewedBy = actor.id;
    r.reviewedAt = new Date().toISOString();
    r.reviewNote = note?.trim() || null;
    audit(db, actor, 'REPORT_REVIEWED', 'SHIFT_REPORT', id, { status: 'SUBMITTED' }, { status: 'REVIEWED', note: r.reviewNote }, `Shift report ${r.shiftIdentifier} reviewed.`);
    return toRow(db, r);
  });
}

/** DEMO control: pretend the deadline passed for an open window so the missed-report path can be shown on demand. */
export async function simulateMissedWindow(windowId: string): Promise<WindowRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const w = db.windows.find((x) => x.id === windowId);
    if (!w) throw notFound('Reporting window', windowId);
    const s = windowState(w);
    if (s !== 'OPEN') throw conflict(`Only an open window can be closed early. This one is ${s.toLowerCase()}.`);
    markWindowMissed(db, w, Date.now(), 'DEMO', actor);
    return toWindowRow(db, w);
  });
}

export async function reportOverview(): Promise<ReportOverview> {
  await delay();
  maintainWindows();
  return read((db) => {
    const today = siteDateKey(Date.now());
    return {
      open: db.windows.filter((w) => windowState(w) === 'OPEN').length,
      submittedToday: db.reports.filter((r) => r.submittedAt && siteDateKey(r.submittedAt) === today).length,
      missed: db.windows.filter((w) => w.missedAt).length,
      incidents: db.reports.filter((r) => r.incidents.length > 0).length,
      equipmentFailures: db.reports.filter((r) => r.equipment.some((e) => e.condition === 'FAILED')).length,
      awaitingReview: db.reports.filter((r) => r.status === 'SUBMITTED').length,
    };
  });
}
