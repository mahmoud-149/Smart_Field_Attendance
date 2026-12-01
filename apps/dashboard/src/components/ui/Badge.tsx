import type { ReactNode } from 'react';

export type Tone = 'neutral' | 'ok' | 'warn' | 'bad' | 'info' | 'brand' | 'ochre';
const tones: Record<Tone, string> = {
  neutral: 'bg-canvas text-ink-soft border',
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad',
  info: 'bg-info-soft text-info',
  brand: 'bg-brand-soft text-brand',
  ochre: 'bg-ochre-soft text-ochre',
};

export function Badge({ tone = 'neutral', children, dot, title }: { tone?: Tone; children: ReactNode; dot?: boolean; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

export const humanize = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

const map: Record<string, Tone> = {
  ACTIVE: 'ok', INACTIVE: 'neutral', AVAILABLE: 'ok', IN_USE: 'info', UNDER_MAINTENANCE: 'warn', OUT_OF_SERVICE: 'bad',
  COMPLETE: 'ok', INCOMPLETE: 'warn', FLAGGED: 'bad', VERIFIED: 'ok', REJECTED: 'bad', PENDING_REVIEW: 'warn',
  PASSED: 'ok', FAILED: 'bad', NOT_CHECKED: 'neutral',
  SUBMITTED: 'info', REVIEWED: 'ok', MISSED: 'bad', OPEN: 'warn', UPCOMING: 'neutral',
  UNDER_REVIEW: 'info', IN_PROGRESS: 'ochre', RESOLVED: 'ok',
  NEW: 'bad', IN_REVIEW: 'warn',
  LOW: 'neutral', MEDIUM: 'info', HIGH: 'warn', CRITICAL: 'bad',
  ENROLLED: 'ok', PENDING: 'warn', RE_ENROLL_REQUIRED: 'warn', NOT_ENROLLED: 'neutral',
  ON_SITE: 'ok', OFF_SITE: 'neutral', COMPLETED: 'ok', CANCELLED: 'neutral',
  OPERATIONAL: 'ok', DEGRADED: 'warn', ADMIN: 'brand', SITE_LEADER: 'ochre',
};
export function StatusBadge({ value, label }: { value: string; label?: string }) {
  return <Badge tone={map[value] ?? 'neutral'} dot>{label ?? humanize(value)}</Badge>;
}

export function OriginBadge({ origin }: { origin: string }) {
  if (origin === 'MOBILE_APP') return <Badge tone="ok">Mobile app</Badge>;
  return <Badge tone="ochre" title="Demo data: not submitted by a real mobile device">{origin === 'DASHBOARD_DEMO' ? 'Demo (dashboard)' : 'Demo seed'}</Badge>;
}
