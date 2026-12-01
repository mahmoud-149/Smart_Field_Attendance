import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { useGoogleMaps } from './useMaps';
import { MapsNotice } from './MapsNotice';
import type { Geofence } from '@/types/models';

interface Props { value: Partial<Geofence>; onChange: (g: { lat: number; lng: number }) => void; height?: number; onLocationLabel?: (label: string) => void }

const valid = (v: Partial<Geofence>): v is Geofence => typeof v.lat === 'number' && typeof v.lng === 'number' && Number.isFinite(v.lat) && Number.isFinite(v.lng) && Math.abs(v.lat) <= 90 && Math.abs(v.lng) <= 180;

/**
 * Click the map (or search a place, or drag the marker) to set the site centre.
 * The geofence circle always mirrors the radius held in the form, so editing the radius updates the circle live.
 */
export function GeofencePicker({ value, onChange, height = 360, onLocationLabel }: Props) {
  const status = useGoogleMaps();
  const host = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const marker = useRef<google.maps.Marker | null>(null);
  const circle = useRef<google.maps.Circle | null>(null);
  const cb = useRef({ onChange, onLocationLabel });
  cb.current = { onChange, onLocationLabel };
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    if (status.state !== 'ready' || !host.current || map.current) return;
    const start = valid(value) ? { lat: value.lat, lng: value.lng } : { lat: 28.5, lng: 30.5 };
    const m = new google.maps.Map(host.current, { center: start, zoom: valid(value) ? 15 : 5, mapTypeId: 'hybrid', streetViewControl: false, clickableIcons: false });
    map.current = m;
    marker.current = new google.maps.Marker({ map: valid(value) ? m : null, position: start, draggable: true, title: 'Drag to adjust the site centre' });
    circle.current = new google.maps.Circle({ map: valid(value) ? m : null, center: start, radius: value.radiusMeters && value.radiusMeters > 0 ? value.radiusMeters : 1, strokeColor: '#0f5c5a', strokeWeight: 2, fillColor: '#0f5c5a', fillOpacity: 0.22, clickable: false });
    const set = (p: google.maps.LatLng) => cb.current.onChange({ lat: +p.lat().toFixed(6), lng: +p.lng().toFixed(6) });
    m.addListener('click', (e: google.maps.MapMouseEvent) => e.latLng && set(e.latLng));
    marker.current.addListener('dragend', () => { const p = marker.current!.getPosition(); if (p) set(p); });
    if (input.current && google.maps.places) {
      const ac = new google.maps.places.Autocomplete(input.current, { fields: ['geometry', 'formatted_address', 'name'] });
      ac.addListener('place_changed', () => {
        const pl = ac.getPlace();
        if (!pl.geometry?.location) { setSearchError('No coordinates were found for that place. Try another search or click the map.'); return; }
        setSearchError(null);
        set(pl.geometry.location);
        if (pl.geometry.viewport) m.fitBounds(pl.geometry.viewport); else { m.setCenter(pl.geometry.location); m.setZoom(16); }
        cb.current.onLocationLabel?.(pl.formatted_address ?? pl.name ?? '');
      });
    }
  }, [status.state]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep overlays in sync with the form values (typed coordinates, radius slider, programmatic changes).
  useEffect(() => {
    if (!map.current || !marker.current || !circle.current) return;
    if (valid(value)) {
      const p = { lat: value.lat, lng: value.lng };
      marker.current.setMap(map.current); circle.current.setMap(map.current);
      marker.current.setPosition(p); circle.current.setCenter(p);
      circle.current.setRadius(value.radiusMeters && value.radiusMeters > 0 ? value.radiusMeters : 1);
      if (!map.current.getBounds()?.contains(p)) map.current.panTo(p);
    } else { marker.current.setMap(null); circle.current.setMap(null); }
  }, [value.lat, value.lng, value.radiusMeters, status.state]); // eslint-disable-line react-hooks/exhaustive-deps

  if (status.state !== 'ready') return <MapsNotice status={status} />;
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-mute" aria-hidden />
        <input ref={input} type="text" aria-label="Search for a place" placeholder="Search for a place or address, or click the map" className="input pl-9" onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
      </div>
      {searchError && <p role="alert" className="text-xs text-bad">{searchError}</p>}
      <div ref={host} role="application" aria-label="Map: click to set the site centre" className="w-full overflow-hidden rounded-lg border" style={{ height }} />
    </div>
  );
}
