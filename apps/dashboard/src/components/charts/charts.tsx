import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Area, AreaChart } from 'recharts';
import { EmptyState } from '@/components/ui/Feedback';

const C = { brand: 'rgb(var(--c-brand))', ochre: 'rgb(var(--c-ochre))', bad: 'rgb(var(--c-bad))', ok: 'rgb(var(--c-ok))', info: 'rgb(var(--c-info))', mute: 'rgb(var(--c-ink-mute))', warn: 'rgb(var(--c-warn))' };
const axis = { stroke: 'rgb(var(--c-ink-mute))', fontSize: 11, tickLine: false, axisLine: false } as const;
const tip = { contentStyle: { background: 'rgb(var(--c-panel))', border: '1px solid rgb(var(--c-line))', borderRadius: 8, fontSize: 12, color: 'rgb(var(--c-ink))' }, labelStyle: { color: 'rgb(var(--c-ink))', fontWeight: 600 }, cursor: { fill: 'rgb(var(--c-line) / 0.35)' } };

const Frame = ({ children, label, empty }: { children: React.ReactElement; label: string; empty?: boolean }) => (
  <div role="img" aria-label={label} className="h-64 w-full">{empty ? <EmptyState title="No data yet" /> : <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>}</div>
);

export function AttendanceTrendChart({ data }: { data: { date: string; present: number; incomplete: number; flagged: number }[] }) {
  return (
    <Frame label="Daily attendance trend: complete, incomplete and flagged records per day" empty={!data.some((d) => d.present + d.incomplete + d.flagged > 0)}>
      <BarChart data={data} margin={{ left: -18, right: 4, top: 8 }}>
        <CartesianGrid vertical={false} stroke="rgb(var(--c-line))" /><XAxis dataKey="date" {...axis} /><YAxis allowDecimals={false} {...axis} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="present" name="Complete" stackId="a" fill={C.brand} /><Bar dataKey="incomplete" name="Incomplete" stackId="a" fill={C.ochre} /><Bar dataKey="flagged" name="Flagged" stackId="a" fill={C.bad} radius={[3, 3, 0, 0]} />
      </BarChart>
    </Frame>
  );
}

export function WorkforceBySiteChart({ data }: { data: { site: string; workers: number }[] }) {
  return (
    <Frame label="Workforce distribution by site" empty={!data.length}>
      <BarChart data={data} layout="vertical" margin={{ left: 20, right: 12 }}>
        <CartesianGrid horizontal={false} stroke="rgb(var(--c-line))" /><XAxis type="number" allowDecimals={false} {...axis} /><YAxis type="category" dataKey="site" width={130} {...axis} /><Tooltip {...tip} />
        <Bar dataKey="workers" name="Assigned workers" fill={C.brand} radius={[0, 3, 3, 0]} />
      </BarChart>
    </Frame>
  );
}

const PIE = [C.brand, C.ochre, C.bad, C.info, C.ok];
export function DonutChart({ data, label }: { data: { name: string; value: number }[]; label: string }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <Frame label={label} empty={total === 0}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={52} outerRadius={84} paddingAngle={2} stroke="none">{data.map((_, i) => <Cell key={i} fill={PIE[i % PIE.length]} />)}</Pie>
        <Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} />
      </PieChart>
    </Frame>
  );
}

export function HoursChart({ data }: { data: { date: string; hours: number }[] }) {
  return (
    <Frame label="Verified working hours per day" empty={!data.some((d) => d.hours > 0)}>
      <AreaChart data={data} margin={{ left: -12, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} stroke="rgb(var(--c-line))" /><XAxis dataKey="date" {...axis} /><YAxis {...axis} unit="h" /><Tooltip {...tip} formatter={(v: number) => [`${v} h`, 'Verified hours']} />
        <Area type="monotone" dataKey="hours" stroke={C.brand} fill={C.brand} fillOpacity={0.18} strokeWidth={2} />
      </AreaChart>
    </Frame>
  );
}

export function OvertimeChart({ data }: { data: { site: string; overtime: number }[] }) {
  return (
    <Frame label="Overtime hours by site, last 14 days" empty={!data.some((d) => d.overtime > 0)}>
      <BarChart data={data} margin={{ left: -12, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} stroke="rgb(var(--c-line))" /><XAxis dataKey="site" {...axis} interval={0} tickFormatter={(s: string) => (s.length > 14 ? `${s.slice(0, 13)}…` : s)} /><YAxis {...axis} unit="h" /><Tooltip {...tip} formatter={(v: number) => [`${v} h`, 'Overtime']} />
        <Bar dataKey="overtime" fill={C.ochre} radius={[3, 3, 0, 0]} />
      </BarChart>
    </Frame>
  );
}

export function UtilizationChart({ data }: { data: { vehicle: string; sessions: number; km: number }[] }) {
  return (
    <Frame label="Vehicle utilization: sessions and kilometres per vehicle" empty={!data.some((d) => d.sessions > 0)}>
      <BarChart data={data} margin={{ left: -12, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} stroke="rgb(var(--c-line))" /><XAxis dataKey="vehicle" {...axis} interval={0} angle={-25} textAnchor="end" height={52} /><YAxis yAxisId="l" allowDecimals={false} {...axis} /><YAxis yAxisId="r" orientation="right" {...axis} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar yAxisId="l" dataKey="sessions" name="Sessions" fill={C.brand} radius={[3, 3, 0, 0]} /><Bar yAxisId="r" dataKey="km" name="Distance (km)" fill={C.info} radius={[3, 3, 0, 0]} />
      </BarChart>
    </Frame>
  );
}

export function LineSpark({ data, dataKey }: { data: Record<string, number | string>[]; dataKey: string }) {
  return <Frame label="Trend"><LineChart data={data}><Line dataKey={dataKey} stroke={C.brand} dot={false} strokeWidth={2} /></LineChart></Frame>;
}
