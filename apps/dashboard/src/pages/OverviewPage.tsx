import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { dashboardApi } from '@/api';
import { Card, PageHeader, StatCard } from '@/components/ui/Layout';
import { Badge, StatusBadge, humanize } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ErrorState, Spinner } from '@/components/ui/Feedback';
import { AttendanceTrendChart, DonutChart, HoursChart, OvertimeChart, UtilizationChart, WorkforceBySiteChart } from '@/components/charts/charts';
import { formatDateTime, formatHours, relativeTime } from '@/utils/time';

export default function OverviewPage() {
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['overview'], queryFn: () => dashboardApi.overview(), refetchInterval: 30_000 });
  if (q.isLoading) return <Spinner label="Loading overview" />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data;
  const c = o.cards;
  const sevTone = { CRITICAL: 'bad', HIGH: 'warn', MEDIUM: 'info', LOW: 'neutral' } as const;
  return (
    <>
      <PageHeader title="Overview" subtitle={`Company operations at a glance. Updated ${relativeTime(o.generatedAt)}.`}
        actions={<Button size="sm" onClick={() => q.refetch()} loading={q.isFetching}><RefreshCw className="h-4 w-4" aria-hidden />Refresh</Button>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Total Workers" value={c.totalWorkers} to="/workforce" />
        <StatCard label="Active Workers" value={c.activeWorkers} to="/workforce?active=active" />
        <StatCard label="Present Today" value={c.presentToday} hint="Verified check-ins" tone="ok" to="/attendance" />
        <StatCard label="Absent Today" value={c.absentToday} hint="Rostered, not checked in" tone={c.absentToday ? 'warn' : undefined} to="/attendance" />
        <StatCard label="Active Sites" value={c.activeSites} to="/sites" />
        <StatCard label="Active Vehicles" value={c.activeVehicles} to="/fleet" />
        <StatCard label="Vehicles In Use" value={c.vehiclesInUse} to="/fleet?status=IN_USE" />
        <StatCard label="Pending Shift Reports" value={c.pendingReports} hint="Open reporting windows" tone={c.pendingReports ? 'warn' : undefined} to="/shift-reports?tab=windows" />
        <StatCard label="Open Maintenance Alerts" value={c.openMaintenance} tone={c.openMaintenance ? 'warn' : undefined} to="/maintenance" />
        <StatCard label="Flagged Events" value={c.flaggedEvents} hint="Awaiting review" tone={c.flaggedEvents ? 'bad' : undefined} to="/flagged-events" />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <Card title="Daily attendance trend (10 days)"><AttendanceTrendChart data={o.attendanceTrend} /></Card>
        <Card title="Workforce distribution by site"><WorkforceBySiteChart data={o.workforceBySite} /></Card>
        <Card title="Attendance status distribution"><DonutChart data={o.statusDistribution} label="Attendance status distribution" /></Card>
        <Card title="Working hours overview (verified only)"><HoursChart data={o.workingHours} /></Card>
        <Card title="Overtime statistics (last 14 days)"><OvertimeChart data={o.overtime} /></Card>
        <Card title="Vehicle utilization"><UtilizationChart data={o.vehicleUtilization} /></Card>
        <Card title="Maintenance alerts by status"><DonutChart data={o.maintenanceByStatus} label="Maintenance alerts by status" /></Card>
        <Card title="Vehicle status overview">
          <div className="grid grid-cols-2 gap-3">
            {o.vehicleStatus.map((v) => (
              <Link key={v.status} to={`/fleet?status=${v.status}`} className="rounded-md border p-3 hover:border-brand">
                <StatusBadge value={v.status} /><div className="num mt-2 text-2xl font-semibold">{v.count}</div>
              </Link>
            ))}
          </div>
        </Card>
      </div>

      <div className="mt-5 grid gap-4 xl:grid-cols-2">
        <Card title="Pending actions" pad={false}>
          {o.pendingActions.length === 0 ? <p className="p-4 text-sm text-ink-soft">Nothing is waiting for you.</p> : (
            <ul className="divide-y">{o.pendingActions.map((a) => (
              <li key={a.id}><Link to={a.to} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-canvas"><span className="text-sm">{a.label}</span><Badge tone={sevTone[a.severity]}>{humanize(a.severity)}</Badge></Link></li>
            ))}</ul>
          )}
        </Card>
        <Card title="Active sites" pad={false} actions={<Link to="/sites" className="text-xs text-brand hover:underline">Manage</Link>}>
          <ul className="divide-y">{o.activeSites.map((s) => (
            <li key={s.id}><Link to={`/sites/${s.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-canvas">
              <span><span className="block text-sm font-medium">{s.name}</span><span className="text-xs text-ink-mute">{s.locationLabel}</span></span>
              <span className="num text-xs text-ink-soft">{s.assignedWorkerCount} workers · {s.geofence.radiusMeters} m</span></Link></li>
          ))}</ul>
        </Card>
        <Card title="Recent attendance activity" pad={false} actions={<Link to="/attendance" className="text-xs text-brand hover:underline">All attendance</Link>}>
          <ul className="divide-y">{o.recentAttendance.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="min-w-0"><Link to={`/workforce/${r.userId}`} className="block truncate text-sm font-medium hover:underline">{r.workerName}</Link><span className="text-xs text-ink-mute">{r.siteName} · in {formatDateTime(r.checkInAt)}{r.checkOutAt ? '' : ' · no check-out'}</span></span>
              <span className="flex shrink-0 items-center gap-2">{r.hoursCounted && <span className="num text-xs text-ink-soft">{formatHours(r.hours)}</span>}<StatusBadge value={r.status} /></span>
            </li>
          ))}</ul>
        </Card>
        <Card title="Latest shift reports" pad={false} actions={<Link to="/shift-reports" className="text-xs text-brand hover:underline">Archive</Link>}>
          <ul className="divide-y">{o.latestReports.map((r) => (
            <li key={r.id}><button onClick={() => nav(`/shift-reports/${r.id}`)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-canvas">
              <span className="min-w-0"><span className="block truncate text-sm font-medium">{r.shiftIdentifier}</span><span className="text-xs text-ink-mute">{r.siteName} · {r.manpowerOnSite} on site · {r.progressMetric.value} {r.progressMetric.unit}</span></span>
              <span className="flex shrink-0 gap-1.5">{r.hasIncident && <Badge tone="bad">Incident</Badge>}{r.hasEquipmentFailure && <Badge tone="warn">Equipment</Badge>}<StatusBadge value={r.status} /></span>
            </button></li>
          ))}</ul>
        </Card>
        <Card title="Recent flagged events" pad={false} actions={<Link to="/flagged-events" className="text-xs text-brand hover:underline">All events</Link>} className="xl:col-span-2">
          <ul className="divide-y">{o.recentEvents.map((e) => (
            <li key={e.id}><Link to={`/flagged-events?event=${e.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-canvas">
              <span className="min-w-0"><span className="block truncate text-sm">{e.description}</span><span className="text-xs text-ink-mute">{humanize(e.type)} · {formatDateTime(e.occurredAt)}</span></span>
              <span className="flex shrink-0 gap-1.5"><Badge tone={sevTone[e.severity]}>{humanize(e.severity)}</Badge><StatusBadge value={e.reviewStatus} /></span>
            </Link></li>
          ))}</ul>
        </Card>
      </div>
    </>
  );
}
