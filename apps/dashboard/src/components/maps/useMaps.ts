import { useEffect, useState } from 'react';
import { hasMapsKey } from '@/config';
import { getMapsAuthFailure, loadGoogleMaps, type MapsStatus } from './loader';

export function useGoogleMaps(): MapsStatus {
  const [status, setStatus] = useState<MapsStatus>(() => (!hasMapsKey() ? { state: 'missing-key' } : typeof google !== 'undefined' && google.maps ? { state: 'ready' } : { state: 'loading' }));
  useEffect(() => {
    if (!hasMapsKey()) { setStatus({ state: 'missing-key' }); return; }
    let alive = true;
    loadGoogleMaps().then(() => alive && setStatus(getMapsAuthFailure() ? { state: 'error', message: getMapsAuthFailure()! } : { state: 'ready' })).catch((e: Error) => alive && setStatus({ state: 'error', message: e.message }));
    const onFail = () => alive && setStatus({ state: 'error', message: getMapsAuthFailure() ?? 'Google Maps authentication failed.' });
    window.addEventListener('sfa:maps-auth-failure', onFail);
    return () => { alive = false; window.removeEventListener('sfa:maps-auth-failure', onFail); };
  }, []);
  return status;
}
