import type { AuditQuery, Page2 } from '@/types/api';
import type { AuditLog } from '@/types/models';
import { MS_DAY } from '@/utils/time';
import { delay, matches, paginate, read } from '../mock/db';

/** Read-only by design: the dashboard has no way to edit or delete an audit record. */
export async function listAudit(q: AuditQuery = {}): Promise<Page2<AuditLog>> {
  await delay();
  return read((db) => {
    const from = q.from ? new Date(q.from).getTime() : -Infinity;
    const to = q.to ? new Date(q.to).getTime() + MS_DAY : Infinity;
    let rows = db.audit.filter((l) => (!q.actorId || l.actorId === q.actorId) && (!q.entityType || l.entityType === q.entityType) && (!q.entityId || l.entityId === q.entityId) && (!q.action || l.action === q.action));
    rows = rows.filter((l) => { const t = new Date(l.timestamp).getTime(); return t >= from && t < to; });
    rows = rows.filter((l) => matches([l.id, l.actorName, l.action, l.entityId, l.description], q.search));
    rows = [...rows].sort((a, b) => b.timestamp.localeCompare(a.timestamp) || b.id.localeCompare(a.id));
    return paginate(rows, q.page, q.pageSize);
  });
}

export async function listAuditFacets(): Promise<{ actions: string[]; entityTypes: string[]; actors: { id: string; name: string }[] }> {
  await delay(0);
  return read((db) => ({
    actions: [...new Set(db.audit.map((l) => l.action))].sort(),
    entityTypes: [...new Set(db.audit.map((l) => l.entityType))].sort(),
    actors: [...new Map(db.audit.map((l) => [l.actorId, { id: l.actorId, name: l.actorName }])).values()],
  }));
}

export type { AuditLog };
