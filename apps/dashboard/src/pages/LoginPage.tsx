import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Boxes, MapPin, ShieldCheck, Truck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/Button';
import { FormError, TextField } from '@/components/ui/Fields';
import { Banner } from '@/components/ui/Feedback';
import { DEMO_CREDENTIALS } from '@/services/mock/seed';
import { config, isMockMode } from '@/config';

const schema = z.object({ email: z.string().trim().min(1, 'Enter your email.').email('Enter a valid email address.'), password: z.string().min(1, 'Enter your password.') });
type Form = z.infer<typeof schema>;

export default function LoginPage() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, setValue, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });
  const from = (loc.state as { from?: string } | null)?.from ?? '/overview';
  if (user) return <Navigate to={from} replace />;

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try { await login(v); nav(from, { replace: true }); } catch (e) { setError(e instanceof Error ? e.message : 'Sign-in failed.'); }
  });

  return (
    <div className="grid min-h-full lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#0b3d3b] p-10 text-white lg:flex">
        <svg aria-hidden className="absolute inset-0 h-full w-full opacity-[0.12]" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="g" width="48" height="48" patternUnits="userSpaceOnUse"><circle cx="24" cy="24" r="18" fill="none" stroke="#fff" strokeWidth="1" /><circle cx="24" cy="24" r="2" fill="#e8b04a" /></pattern></defs><rect width="100%" height="100%" fill="url(#g)" /></svg>
        <div className="relative flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-lg bg-white/10"><Boxes className="h-5 w-5" /></div><span className="text-lg font-semibold">Smart Field Attendance</span></div>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold leading-tight">Know who is on site, what was done, and which vehicle is where.</h2>
          <ul className="mt-8 space-y-4 text-sm text-white/85">
            <li className="flex gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#e8b04a]" />Verified attendance: geofence, face match, liveness, mock-location checks.</li>
            <li className="flex gap-3"><MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#e8b04a]" />Geofences and 12-hour shift reports for every active drilling site.</li>
            <li className="flex gap-3"><Truck className="mt-0.5 h-5 w-5 shrink-0 text-[#e8b04a]" />Vehicle custody, inspections and maintenance in one audit trail.</li>
          </ul>
        </div>
        <p className="relative text-xs text-white/60">Graduation project: Administrative Dashboard (Module D)</p>
      </div>

      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold">Sign in</h1>
          <p className="mt-1 text-sm text-ink-soft">{config.appName}</p>
          <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
            <TextField label="Email" type="email" autoComplete="username" required error={errors.email?.message} {...register('email')} />
            <TextField label="Password" type="password" autoComplete="current-password" required error={errors.password?.message} {...register('password')} />
            <FormError message={error} />
            <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>Sign in</Button>
          </form>
          {isMockMode() && (
            <div className="mt-6 space-y-2">
              <Banner tone="warn" title="Demo environment">Accounts below are demo-only and checked in your browser. This is not production authentication.</Banner>
              <div className="card divide-y text-sm">
                {DEMO_CREDENTIALS.map((c) => (
                  <button key={c.email} type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-canvas" onClick={() => { setValue('email', c.email); setValue('password', c.password); }}>
                    <span><span className="block font-medium">{c.name}</span><span className="text-xs text-ink-mute">{c.email}</span></span>
                    <span className="text-xs text-brand">{c.role === 'ADMIN' ? 'Admin' : 'Site Leader'} · use</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
