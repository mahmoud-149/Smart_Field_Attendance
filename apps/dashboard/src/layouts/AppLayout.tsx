import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, BarChart3, Boxes, Car, ClipboardCheck, ClipboardList, FileText, Flag, LayoutDashboard, LogOut, MapPinned, Menu, Moon, PanelLeftClose, PanelLeftOpen, Settings, Shield, Sun, Users, Wrench, X,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { config, isMockMode } from '@/config';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

export const NAV = [
  { to: '/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/live', label: 'Live Operations', icon: Activity },
  { to: '/sites', label: 'Sites & Geofences', icon: MapPinned },
  { to: '/workforce', label: 'Workforce', icon: Users },
  { to: '/attendance', label: 'Attendance', icon: ClipboardCheck },
  { to: '/shift-reports', label: 'Shift Reports', icon: FileText },
  { to: '/fleet', label: 'Fleet Management', icon: Car },
  { to: '/trips', label: 'Trips & Inspections', icon: ClipboardList },
  { to: '/maintenance', label: 'Maintenance', icon: Wrench },
  { to: '/flagged-events', label: 'Flagged Events', icon: Flag },
  { to: '/audit-logs', label: 'Audit Logs', icon: BarChart3 },
  { to: '/administration', label: 'Administration', icon: Shield },
  { to: '/settings', label: 'Settings', icon: Settings },
] as const;

const COLLAPSE_KEY = 'sfa.sidebar.collapsed';

export function AppLayout() {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const nav = useNavigate();
  const loc = useLocation();
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; } });
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => { try { localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0'); } catch { /* ignore */ } }, [collapsed]);
  useEffect(() => setMobileOpen(false), [loc.pathname]);

  const current = NAV.find((n) => loc.pathname.startsWith(n.to))?.label ?? config.appShortName;

  const links = (compact: boolean) => (
    <nav aria-label="Main navigation" className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
      {NAV.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={to} title={compact ? label : undefined}
          className={({ isActive }) => `flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium ${isActive ? 'bg-brand-soft text-brand' : 'text-ink-soft hover:bg-canvas hover:text-ink'} ${compact ? 'justify-center px-0' : ''}`}>
          <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
          <span className={compact ? 'sr-only' : ''}>{label}</span>
        </NavLink>
      ))}
    </nav>
  );

  const brand = (compact: boolean) => (
    <div className={`flex h-14 items-center gap-2.5 border-b px-4 ${compact ? 'justify-center px-0' : ''}`}>
      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand text-brand-fg"><Boxes className="h-4 w-4" aria-hidden /></div>
      {!compact && <div className="min-w-0 leading-tight"><div className="truncate text-sm font-semibold">Smart Field Attendance</div><div className="truncate text-[11px] text-ink-mute">Workforce Verification</div></div>}
    </div>
  );

  return (
    <div className="flex h-full">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[70] focus:rounded focus:bg-panel focus:px-3 focus:py-2">Skip to content</a>
      <aside className={`hidden shrink-0 flex-col border-r bg-panel transition-[width] duration-150 lg:flex ${collapsed ? 'w-16' : 'w-64'}`}>
        {brand(collapsed)}
        {links(collapsed)}
        <div className="border-t p-2">
          <button onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="flex w-full items-center justify-center gap-2 rounded-md px-3 py-2 text-xs text-ink-soft hover:bg-canvas">
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" />Collapse</>}
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-panel shadow-xl">
            <div className="flex items-center justify-between pr-2">{brand(false)}<button aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="rounded p-2 text-ink-soft"><X className="h-5 w-5" /></button></div>
            {links(false)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b bg-panel px-4">
          <button className="rounded p-2 text-ink-soft hover:bg-canvas lg:hidden" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu className="h-5 w-5" /></button>
          <div className="min-w-0 flex-1 truncate text-sm font-medium text-ink-soft">{current}</div>
          {isMockMode() && <Badge tone="ochre" title="Data comes from the browser's local demo database, not a backend.">Mock data mode</Badge>}
          <button onClick={toggle} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} className="rounded-md p-2 text-ink-soft hover:bg-canvas">
            {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
          </button>
          <div className="hidden text-right leading-tight sm:block">
            <button onClick={() => nav('/settings')} className="text-sm font-medium hover:underline">{user?.fullName}</button>
            <div className="text-[11px] text-ink-mute">{user?.role === 'ADMIN' ? 'Admin' : 'Site Leader'}</div>
          </div>
          <Button size="sm" variant="secondary" onClick={async () => { await logout(); nav('/login', { replace: true }); }}><LogOut className="h-4 w-4" aria-hidden /><span className="hidden sm:inline">Sign out</span><span className="sr-only sm:hidden">Sign out</span></Button>
        </header>
        <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto p-4 sm:p-6"><div className="mx-auto max-w-[1400px]"><Outlet /></div></main>
      </div>
    </div>
  );
}
