import { useEffect, useRef } from 'react';
import { useGoogleMaps } from './useMaps';
import { MapsNotice } from './MapsNotice';
import type { GeoPoint, Geofence } from '@/types/models';

export interface MapSite { id: string; name: string; geofence: Geofence; active: boolean; selected?: boolean }
export interface MapVehicle { id: string; label: string; position: GeoPoint; status: string; simulated?: boolean; trail?: GeoPoint[] }

const COLORS = { site: '#0f5c5a', siteOff: '#7a8b88', veh: '#d98f1e', vehIdle: '#4a6fa5', bad: '#b23a2c' };

/** Read-only map: site markers with geofence circles, vehicle markers and optional trails. */
export function MapView({ sites = [], vehicles = [], height = 380, onSiteClick, path }: { sites?: MapSite[]; vehicles?: MapVehicle[]; height?: number; onSiteClick?: (id: string) => void; path?: GeoPoint[] }) {
  const status = useGoogleMaps();
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const overlays = useRef<(google.maps.Marker | google.maps.Circle | google.maps.Polyline)[]>([]);
  const fitted = useRef('');

  useEffect(() => {
    if (status.state !== 'ready' || !host.current) return;
    if (!map.current) map.current = new google.maps.Map(host.current, { center: { lat: 28.5, lng: 30.5 }, zoom: 5, mapTypeId: 'hybrid', streetViewControl: false, fullscreenControl: true });
    const m = map.current;
    overlays.current.forEach((o) => o.setMap(null));
    overlays.current = [];
    const bounds = new google.maps.LatLngBounds();
    for (const s of sites) {
      const c = s.active ? COLORS.site : COLORS.siteOff;
      const circle = new google.maps.Circle({ map: m, center: s.geofence, radius: s.geofence.radiusMeters, strokeColor: c, strokeWeight: s.selected ? 3 : 2, fillColor: c, fillOpacity: s.active ? 0.2 : 0.08 });
      const marker = new google.maps.Marker({ map: m, position: s.geofence, title: `${s.name} (geofence ${s.geofence.radiusMeters} m)`, label: { text: s.name.split(' ').map((w) => w[0]).join('').slice(0, 3), color: '#fff', fontSize: '11px', fontWeight: '700' }, icon: { path: google.maps.SymbolPath.CIRCLE, scale: 14, fillColor: c, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 } });
      if (onSiteClick) marker.addListener('click', () => onSiteClick(s.id));
      overlays.current.push(circle, marker);
      bounds.union(circle.getBounds()!);
    }
    for (const v of vehicles) {
      const moving = v.status === 'IN_USE';
      overlays.current.push(new google.maps.Marker({ map: m, position: v.position, title: `${v.label} (${v.status.replace(/_/g, ' ').toLowerCase()})${v.simulated ? ' DEMO/SIMULATED position' : ''}`, icon: { path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW, scale: 5, fillColor: moving ? COLORS.veh : COLORS.vehIdle, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 1.5 } }));
      bounds.extend(v.position);
      if (v.trail && v.trail.length > 1) overlays.current.push(new google.maps.Polyline({ map: m, path: v.trail, strokeColor: COLORS.veh, strokeOpacity: 0.9, strokeWeight: 3, ...(v.simulated ? { icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, scale: 3 }, offset: '0', repeat: '14px' }], strokeOpacity: 0 } : {}) }));
    }
    if (path && path.length > 1) {
      overlays.current.push(new google.maps.Polyline({ map: m, path, strokeColor: COLORS.veh, strokeWeight: 4 }));
      overlays.current.push(new google.maps.Marker({ map: m, position: path[0], label: 'A', title: 'Start' }), new google.maps.Marker({ map: m, position: path[path.length - 1], label: 'B', title: 'End' }));
      path.forEach((p) => bounds.extend(p));
    }
    const sig = JSON.stringify([sites.map((s) => [s.id, s.geofence]), path?.length, vehicles.length]);
    if (!bounds.isEmpty() && sig !== fitted.current) { m.fitBounds(bounds, 48); fitted.current = sig; }
  }, [status.state, sites, vehicles, path, onSiteClick]);

  if (status.state !== 'ready') return <MapsNotice status={status} className="w-full" />;
  return <div ref={host} role="region" aria-label="Map" className="w-full overflow-hidden rounded-lg border" style={{ height }} />;
}
