import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '@/hooks/useAuth';
import { ThemeProvider } from '@/hooks/useTheme';
import { ConfirmProvider, Spinner, ToastProvider } from '@/components/ui/Feedback';
import { AppLayout } from '@/layouts/AppLayout';
import { ProtectedRoute } from '@/routes/ProtectedRoute';
import LoginPage from '@/pages/LoginPage';

const page = <T extends { default: React.ComponentType }>(f: () => Promise<T>) => lazy(f);
const Overview = page(() => import('@/pages/OverviewPage'));
const Live = page(() => import('@/pages/LiveOpsPage'));
const Sites = page(() => import('@/pages/SitesPage'));
const SiteForm = page(() => import('@/pages/SiteFormPage'));
const SiteDetail = page(() => import('@/pages/SiteDetailPage'));
const Workforce = page(() => import('@/pages/WorkforcePage'));
const WorkerDetail = page(() => import('@/pages/WorkerDetailPage'));
const Attendance = page(() => import('@/pages/AttendancePage'));
const Reports = page(() => import('@/pages/ShiftReportsPage'));
const ReportDetail = page(() => import('@/pages/ReportDetailPage'));
const Fleet = page(() => import('@/pages/FleetPage'));
const VehicleDetail = page(() => import('@/pages/VehicleDetailPage'));
const Trips = page(() => import('@/pages/TripsPage'));
const Maintenance = page(() => import('@/pages/MaintenancePage'));
const Events = page(() => import('@/pages/FlaggedEventsPage'));
const Audit = page(() => import('@/pages/AuditLogsPage'));
const Admin = page(() => import('@/pages/AdministrationPage'));
const Settings = page(() => import('@/pages/SettingsPage'));

function NotFound() {
  return <div className="py-16 text-center"><h1 className="text-xl font-semibold">Page not found</h1><p className="mt-1 text-sm text-ink-soft">That address does not exist in the dashboard.</p></div>;
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>
            <Suspense fallback={<div className="grid h-full place-items-center"><Spinner /></div>}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route element={<ProtectedRoute />}>
                  <Route element={<AppLayout />}>
                    <Route index element={<Navigate to="/overview" replace />} />
                    <Route path="/overview" element={<Overview />} />
                    <Route path="/live" element={<Live />} />
                    <Route path="/sites" element={<Sites />} />
                    <Route path="/sites/new" element={<SiteForm />} />
                    <Route path="/sites/:id" element={<SiteDetail />} />
                    <Route path="/sites/:id/edit" element={<SiteForm />} />
                    <Route path="/workforce" element={<Workforce />} />
                    <Route path="/workforce/:id" element={<WorkerDetail />} />
                    <Route path="/attendance" element={<Attendance />} />
                    <Route path="/shift-reports" element={<Reports />} />
                    <Route path="/shift-reports/:id" element={<ReportDetail />} />
                    <Route path="/fleet" element={<Fleet />} />
                    <Route path="/fleet/:id" element={<VehicleDetail />} />
                    <Route path="/trips" element={<Trips />} />
                    <Route path="/maintenance" element={<Maintenance />} />
                    <Route path="/flagged-events" element={<Events />} />
                    <Route path="/audit-logs" element={<Audit />} />
                    <Route path="/administration" element={<Admin />} />
                    <Route path="/settings" element={<Settings />} />
                    <Route path="*" element={<NotFound />} />
                  </Route>
                </Route>
              </Routes>
            </Suspense>
          </AuthProvider>
        </ConfirmProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
