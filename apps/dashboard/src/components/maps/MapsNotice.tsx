import { MapPinOff, KeyRound } from 'lucide-react';
import type { MapsStatus } from './loader';
import { Spinner } from '@/components/ui/Feedback';

/** Honest placeholder shown instead of a map: no key, still loading, or load/auth error. Never imitates a working map. */
export function MapsNotice({ status, className = '' }: { status: MapsStatus; className?: string }) {
  if (status.state === 'loading') return <div className={`map-box grid place-items-center rounded-lg border bg-canvas ${className}`}><Spinner label="Loading Google Maps" /></div>;
  if (status.state === 'ready') return null;
  const missing = status.state === 'missing-key';
  return (
    <div role="alert" data-testid="maps-notice" className={`map-box flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-canvas p-6 text-center ${className}`}>
      {missing ? <KeyRound className="h-8 w-8 text-warn" aria-hidden /> : <MapPinOff className="h-8 w-8 text-bad" aria-hidden />}
      <p className="font-medium">{missing ? 'Google Maps is not configured' : 'Google Maps could not be loaded'}</p>
      <p className="max-w-md text-sm text-ink-soft">
        {missing
          ? <>Set <code className="rounded bg-panel px-1">VITE_GOOGLE_MAPS_API_KEY</code> in your <code className="rounded bg-panel px-1">.env</code> file and restart <code className="rounded bg-panel px-1">npm run dev</code>. See README.md, section &ldquo;Google Maps setup&rdquo;. All other features keep working.</>
          : status.message}
      </p>
    </div>
  );
}
