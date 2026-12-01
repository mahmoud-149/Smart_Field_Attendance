import { config } from '@/config';

export type MapsStatus = { state: 'missing-key' } | { state: 'loading' } | { state: 'ready' } | { state: 'error'; message: string };

let promise: Promise<void> | null = null;
let authFailed: string | null = null;

declare global {
  interface Window { gm_authFailure?: () => void }
}

/** Loads the Google Maps JavaScript API once. The key comes from VITE_GOOGLE_MAPS_API_KEY and is never hardcoded. */
export function loadGoogleMaps(): Promise<void> {
  if (!config.googleMapsApiKey) return Promise.reject(new Error('MISSING_KEY'));
  if (typeof google !== 'undefined' && google.maps) return Promise.resolve();
  if (promise) return promise;
  window.gm_authFailure = () => {
    authFailed = 'Google rejected the API key (invalid key, billing disabled, or this URL is not allowed for the key).';
    window.dispatchEvent(new CustomEvent('sfa:maps-auth-failure'));
  };
  promise = new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(config.googleMapsApiKey)}&libraries=places&v=weekly&loading=async&callback=__sfaMapsReady`;
    s.async = true;
    (window as unknown as Record<string, unknown>).__sfaMapsReady = () => resolve();
    s.onerror = () => { promise = null; reject(new Error('The Google Maps script could not be loaded. Check your network connection.')); };
    document.head.appendChild(s);
  });
  return promise;
}

export const getMapsAuthFailure = () => authFailed;
