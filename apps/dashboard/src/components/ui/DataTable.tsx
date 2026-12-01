import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button';
import { EmptyState, ErrorState, Spinner } from './Feedback';

export interface Column<T> { key: string; header: string; render: (row: T) => ReactNode; className?: string; hideBelow?: 'md' | 'lg' }

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-xs text-ink-soft">
      <span className="num">{from}–{to} of {total}</span>
      <div className="flex items-center gap-1">
        <Button size="sm" variant="ghost" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
        <span className="num px-2">Page {page} of {pages}</span>
        <Button size="sm" variant="ghost" aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)}><ChevronRight className="h-4 w-4" /></Button>
      </div>
    </nav>
  );
}

interface Props<T> {
  columns: Column<T>[]; rows: T[] | undefined; rowKey: (r: T) => string; loading?: boolean; error?: unknown; onRetry?: () => void; caption: string;
  empty?: { title: string; hint?: string; action?: ReactNode }; onRowClick?: (r: T) => void;
  page?: number; pageSize?: number; total?: number; onPage?: (p: number) => void; dense?: boolean;
}

export function DataTable<T>({ columns, rows, rowKey, loading, error, onRetry, caption, empty, onRowClick, page, pageSize, total, onPage }: Props<T>) {
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (loading && !rows) return <Spinner />;
  if (!rows || rows.length === 0) return <EmptyState title={empty?.title ?? 'No records'} hint={empty?.hint ?? 'Nothing matches the current filters.'} action={empty?.action} />;
  const hide = (h?: 'md' | 'lg') => (h === 'md' ? 'hidden md:table-cell' : h === 'lg' ? 'hidden lg:table-cell' : '');
  return (
    <div className={loading ? 'opacity-70 transition-opacity' : ''} aria-busy={loading}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead><tr>{columns.map((c) => <th key={c.key} scope="col" className={`th ${hide(c.hideBelow)} ${c.className ?? ''}`}>{c.header}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={rowKey(r)} className={onRowClick ? 'cursor-pointer hover:bg-canvas' : ''} onClick={onRowClick ? () => onRowClick(r) : undefined}
                  tabIndex={onRowClick ? 0 : undefined} onKeyDown={onRowClick ? (e) => { if (e.key === 'Enter') onRowClick(r); } : undefined}>
                {columns.map((c) => <td key={c.key} className={`td ${hide(c.hideBelow)} ${c.className ?? ''}`}>{c.render(r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {onPage && page !== undefined && pageSize !== undefined && total !== undefined && <Pagination page={page} pageSize={pageSize} total={total} onPage={onPage} />}
    </div>
  );
}
