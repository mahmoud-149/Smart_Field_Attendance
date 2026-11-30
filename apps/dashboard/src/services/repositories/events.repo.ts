import type { EventQuery, EventReviewInput, EventRow, Page2 } from '@/types/api';
import type { FlaggedEvent, ReviewStatus } from '@/types/models';
import type { DbState } from '@/types/db';
import { audit, conflict, delay, invalid, matches, nextId, notFound, paginate, read, requireActor, write } from '../mock/db';
import { nameOf } from './shared';

const ORDER: ReviewStatus[] = ['NEW', 'IN_REVIEW', 'REVIEWED', 'RESOLVED'];

function toRow(db: DbState, e: FlaggedEvent): EventRow {
  return {
    ...e, workerName: e.workerId ? nameOf(db, e.workerId) : null, siteName: e.siteId ? db.sites.find((s) => s.id === e.siteId)?.name ?? null : null,
    plateNumber: e.vehicleId ? db.vehicles.find((v) => v.id === e.vehicleId)?.plateNumber ?? null : null,
  };
}

export async function listEvents(q: EventQuery = {}): Promise<Page2<EventRow>> {
  await delay();
  return read((db) => {
    let rows = db.events.map((e) => toRow(db, e));
    rows = rows.filter((r) => (!q.type || r.type === q.type) && (!q.severity || r.severity === q.severity) && (!q.status || r.reviewStatus === q.status) && (!q.siteId || r.siteId === q.siteId));
    rows = rows.filter((r) => matches([r.id, r.description, r.workerName, r.siteName, r.plateNumber, r.type], q.search));
    rows.sort((a, b) => Number(a.reviewStatus === 'RESOLVED') - Number(b.reviewStatus === 'RESOLVED') || b.occurredAt.localeCompare(a.occurredAt));
    return paginate(rows, q.page, q.pageSize);
  });
}

export async function getEvent(id: string): Promise<EventRow> {
  await delay();
  return read((db) => {
    const e = db.events.find((x) => x.id === id);
    if (!e) throw notFound('Flagged event', id);
    return toRow(db, e);
  });
}

/**
 * Review workflow: NEW -> IN_REVIEW -> REVIEWED -> RESOLVED. Notes are append-only.
 * Events are never deleted, so the suspicious-event history is preserved.
 */
export async function reviewEvent(id: string, input: EventReviewInput): Promise<EventRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const e = db.events.find((x) => x.id === id);
    if (!e) throw notFound('Flagged event', id);
    if (!ORDER.includes(input.status)) throw invalid('Unknown review status.');
    const note = input.note?.trim();
    const prev = e.reviewStatus;
    if (e.reviewStatus === 'RESOLVED' && input.status !== 'RESOLVED') throw conflict('A resolved event cannot be reopened. Its history is kept for the record.');
    if (ORDER.indexOf(input.status) < ORDER.indexOf(prev)) throw conflict(`Cannot move an event back from ${prev.replace('_', ' ')} to ${input.status.replace('_', ' ')}.`);
    if (input.status === prev && !note) throw invalid('Nothing to save: add a note or choose a new status.', { note: 'Enter a review note.' });
    if ((input.status === 'REVIEWED' || input.status === 'RESOLVED') && !note && e.reviewNotes.length === 0) throw invalid('Add a review note before closing this event.', { note: 'A note is required when reviewing or resolving an event.' });
    if (note) e.reviewNotes.push({ id: nextId(db, 'RN'), at: new Date().toISOString(), by: actor.id, text: note });
    e.reviewStatus = input.status;
    if (input.status === 'REVIEWED' || input.status === 'RESOLVED') { e.reviewedBy = actor.id; e.reviewedAt = new Date().toISOString(); }
    audit(db, actor, 'EVENT_REVIEWED', 'FLAGGED_EVENT', id, { reviewStatus: prev }, { reviewStatus: e.reviewStatus, note: note ?? null }, `Flagged event ${id}: ${note ? 'note added, ' : ''}status ${prev === e.reviewStatus ? 'unchanged' : `${prev} -> ${e.reviewStatus}`}.`);
    return toRow(db, e);
  });
}
