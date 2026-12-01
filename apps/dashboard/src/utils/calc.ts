import type { AttendanceRecord, AttendanceStatus, GeoPoint, Geofence } from '@/types/models';
import { MS_HOUR } from './time';

const round2 = (n: number) => Math.round(n * 100) / 100;

export type HoursReason = 'COUNTED' | 'MISSING_CHECKOUT' | 'UNVERIFIED';

export interface HoursResult {
  hours: number;
  overtime: number;
  counted: boolean;
  reason: HoursReason;
}

/**
 * Working Hours = Verified Check-out Time - Verified Check-in Time.
 * Incomplete (no check-out) and unverified records never yield valid hours.
 */
export function computeWorkedHours(r: AttendanceRecord, regularHoursPerShift: number): HoursResult {
  if (!r.checkOutAt) return { hours: 0, overtime: 0, counted: false, reason: 'MISSING_CHECKOUT' };
  if (r.verificationStatus !== 'VERIFIED' || !r.checkOutVerified) return { hours: 0, overtime: 0, counted: false, reason: 'UNVERIFIED' };
  const ms = new Date(r.checkOutAt).getTime() - new Date(r.checkInAt).getTime();
  if (ms <= 0) return { hours: 0, overtime: 0, counted: false, reason: 'UNVERIFIED' };
  const hours = round2(ms / MS_HOUR);
  return { hours, overtime: round2(Math.max(0, hours - regularHoursPerShift)), counted: true, reason: 'COUNTED' };
}

export function attendanceStatusOf(r: AttendanceRecord): AttendanceStatus {
  if (r.mockLocation || r.liveness === 'FAILED' || r.faceMatch === 'FAILED' || r.verificationStatus === 'REJECTED') return 'FLAGGED';
  if (!r.checkOutAt || !r.checkOutVerified) return 'INCOMPLETE';
  return 'COMPLETE';
}

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const R = 6_371_000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export const isInsideGeofence = (p: GeoPoint, g: Geofence) => haversineMeters(p, g) <= g.radiusMeters;

export function validateGeofence(g: Partial<Geofence>): string[] {
  const errs: string[] = [];
  if (typeof g.lat !== 'number' || Number.isNaN(g.lat) || g.lat < -90 || g.lat > 90) errs.push('Latitude must be between -90 and 90.');
  if (typeof g.lng !== 'number' || Number.isNaN(g.lng) || g.lng < -180 || g.lng > 180) errs.push('Longitude must be between -180 and 180.');
  if (typeof g.radiusMeters !== 'number' || Number.isNaN(g.radiusMeters) || g.radiusMeters <= 0) errs.push('Radius must be a positive number of meters.');
  else if (g.radiusMeters > 50_000) errs.push('Radius cannot exceed 50,000 meters.');
  return errs;
}

/** Distance Driven = Final Odometer - Initial Odometer. Negative distances are rejected. */
export function distanceDriven(startKm: number, endKm: number): number {
  if (!Number.isFinite(startKm) || !Number.isFinite(endKm)) throw new Error('Odometer readings must be numbers.');
  if (endKm < startKm) throw new Error(`Final odometer (${endKm} km) cannot be lower than the initial odometer (${startKm} km).`);
  return round2(endKm - startKm);
}

/**
 * Manpower is derived from VERIFIED attendance: distinct workers with a verified check-in whose
 * presence overlaps the reporting window. Never typed in by hand.
 */
export function deriveManpower(records: AttendanceRecord[], siteId: string, windowStart: number, windowEnd: number, now = Date.now()): string[] {
  const ids = new Set<string>();
  for (const r of records) {
    if (r.siteId !== siteId || r.verificationStatus !== 'VERIFIED') continue;
    const inT = new Date(r.checkInAt).getTime();
    const outT = r.checkOutAt ? new Date(r.checkOutAt).getTime() : Math.min(now, windowEnd);
    if (inT < windowEnd && outT > windowStart) ids.add(r.userId);
  }
  return [...ids].sort();
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
}
