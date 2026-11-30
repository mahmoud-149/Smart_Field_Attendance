import { config } from '@/config';
import type { ShiftDefinition } from '@/types/models';

export const MS_MIN = 60_000;
export const MS_HOUR = 3_600_000;
export const MS_DAY = 86_400_000;

const pad = (n: number) => String(n).padStart(2, '0');

export function parseHHmm(s: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) throw new Error(`Invalid time "${s}", expected HH:mm`);
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) throw new Error(`Invalid time "${s}"`);
  return h * 60 + mi;
}

/** Local (site) calendar date as YYYY-MM-DD for a UTC instant. */
export function siteDateKey(t: number | string | Date): string {
  const ms = new Date(t).getTime() + config.siteTzOffsetMinutes * MS_MIN;
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** UTC ms of local midnight for the site-local date containing t. */
export function siteDayStart(t: number): number {
  const off = config.siteTzOffsetMinutes * MS_MIN;
  return Math.floor((t + off) / MS_DAY) * MS_DAY - off;
}

export interface ShiftWindow {
  shiftIdentifier: string;
  start: number;
  end: number;
  letter: string;
  dateKey: string;
}

export function shiftsPerDay(def: Pick<ShiftDefinition, 'shiftLengthHours'>): number {
  return Math.max(1, Math.floor(24 / def.shiftLengthHours));
}

/** The shift window that contains instant t, for the site's shift definition. */
export function shiftWindowAt(def: ShiftDefinition, siteCode: string, t: number): ShiftWindow {
  const len = def.shiftLengthHours * MS_HOUR;
  const base = siteDayStart(t) + parseHHmm(def.firstShiftStart) * MS_MIN;
  const k = Math.floor((t - base) / len);
  const start = base + k * len;
  const n = shiftsPerDay(def);
  const idx = ((k % n) + n) % n;
  const letter = String.fromCharCode(65 + idx);
  // Shift belongs to the local date on which it starts.
  const dateKey = siteDateKey(start);
  return {
    shiftIdentifier: `${siteCode}-${dateKey.replace(/-/g, '')}-${letter}`,
    start,
    end: start + len,
    letter,
    dateKey,
  };
}

/** All consecutive windows whose start lies in [from, to). */
export function shiftWindowsBetween(def: ShiftDefinition, siteCode: string, from: number, to: number): ShiftWindow[] {
  const out: ShiftWindow[] = [];
  let w = shiftWindowAt(def, siteCode, from);
  while (w.start < to) {
    if (w.start >= from - 1) out.push(w);
    w = shiftWindowAt(def, siteCode, w.end);
  }
  return out;
}

export function formatDateTime(iso: string | null | undefined, opts: { seconds?: boolean } = {}): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit',
    ...(opts.seconds ? { second: '2-digit' } : {}),
  });
}
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: '2-digit' });
}
export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}
export function formatHours(h: number | null | undefined): string {
  if (h == null) return '—';
  const total = Math.round(h * 60);
  return `${Math.floor(total / 60)}h ${pad(total % 60)}m`;
}
export function formatDuration(ms: number): string {
  return formatHours(ms / MS_HOUR);
}
export function relativeTime(iso: string, now = Date.now()): string {
  const diff = now - new Date(iso).getTime();
  const abs = Math.abs(diff);
  const m = Math.round(abs / MS_MIN);
  const label = m < 1 ? 'just now' : m < 60 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;
  if (m < 1) return label;
  return diff >= 0 ? `${label} ago` : `in ${label}`;
}
