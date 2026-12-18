import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { ProtectedRoute } from './routes/ProtectedRoute.jsx';
import { DashboardLayout } from './layouts/DashboardLayout.jsx';
import { LoadingState } from './components/ui/index.js';

import { LoginPage } from './pages/auth/LoginPage.jsx';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage.jsx';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage.jsx';

const DashboardPage = lazy(() => import('./modules/dashboard/DashboardPage.jsx').then((m) => ({ default: m.DashboardPage })));
const WorkspacePage = lazy(() => import('./modules/workspace/WorkspacePage.jsx').then((m) => ({ default: m.WorkspacePage })));
const EmployeesPage = lazy(() => import('./modules/employees/EmployeesPage.jsx').then((m) => ({ default: m.EmployeesPage })));
const EmployeeDetailPage = lazy(() => import('./modules/employees/EmployeeDetailPage.jsx').then((m) => ({ default: m.EmployeeDetailPage })));
const RecruitmentPage = lazy(() => import('./modules/recruitment/RecruitmentPage.jsx').then((m) => ({ default: m.RecruitmentPage })));
const OnboardingPage = lazy(() => import('./modules/onboarding/OnboardingPage.jsx').then((m) => ({ default: m.OnboardingPage })));
const AttendancePage = lazy(() => import('./modules/attendance/AttendancePage.jsx').then((m) => ({ default: m.AttendancePage })));
const ShiftsPage = lazy(() => import('./modules/shifts/ShiftsPage.jsx').then((m) => ({ default: m.ShiftsPage })));
const LeavePage = lazy(() => import('./modules/leave/LeavePage.jsx').then((m) => ({ default: m.LeavePage })));
const PayrollPage = lazy(() => import('./modules/payroll/PayrollPage.jsx').then((m) => ({ default: m.PayrollPage })));
const ExpensesPage = lazy(() => import('./modules/expenses/ExpensesPage.jsx').then((m) => ({ default: m.ExpensesPage })));
const LoansPage = lazy(() => import('./modules/loans/LoansPage.jsx').then((m) => ({ default: m.LoansPage })));
const PerformancePage = lazy(() => import('./modules/performance/PerformancePage.jsx').then((m) => ({ default: m.PerformancePage })));
const CompliancePage = lazy(() => import('./modules/compliance/CompliancePage.jsx').then((m) => ({ default: m.CompliancePage })));
const DocumentsPage = lazy(() => import('./modules/documents/DocumentsPage.jsx').then((m) => ({ default: m.DocumentsPage })));
const AssetsPage = lazy(() => import('./modules/assets/AssetsPage.jsx').then((m) => ({ default: m.AssetsPage })));
const TrainingPage = lazy(() => import('./modules/training/TrainingPage.jsx').then((m) => ({ default: m.TrainingPage })));
const ExitPage = lazy(() => import('./modules/exit/ExitPage.jsx').then((m) => ({ default: m.ExitPage })));
const ReportsPage = lazy(() => import('./modules/reports/ReportsPage.jsx').then((m) => ({ default: m.ReportsPage })));
const NotificationsPage = lazy(() => import('./modules/notifications/NotificationsPage.jsx').then((m) => ({ default: m.NotificationsPage })));
const SettingsPage = lazy(() => import('./modules/settings/SettingsPage.jsx').then((m) => ({ default: m.SettingsPage })));

function AppShell({ permissions = [], children }) {
  return (
    <ProtectedRoute requiredPermissions={permissions}>
      <DashboardLayout>
        <Suspense fallback={<LoadingState message="Loading module..." />}>{children}</Suspense>
      </DashboardLayout>
    </ProtectedRoute>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<AppShell><DashboardPage /></AppShell>} />
            <Route path="/workspace" element={<AppShell><WorkspacePage /></AppShell>} />

            <Route path="/employees" element={<AppShell permissions={['employees.read', 'employees.manage']}><EmployeesPage /></AppShell>} />
            <Route path="/employees/:id" element={<AppShell><EmployeeDetailPage /></AppShell>} />

            <Route path="/recruitment" element={<AppShell permissions={['recruitment.read', 'recruitment.manage']}><RecruitmentPage /></AppShell>} />
            <Route path="/onboarding" element={<AppShell permissions={['onboarding.read', 'onboarding.manage']}><OnboardingPage /></AppShell>} />
            <Route path="/attendance" element={<AppShell permissions={['attendance.self', 'attendance.read', 'attendance.manage']}><AttendancePage /></AppShell>} />
            <Route path="/shifts" element={<AppShell permissions={['shifts.read', 'shifts.manage']}><ShiftsPage /></AppShell>} />
            <Route path="/leave" element={<AppShell permissions={['leave.self', 'leave.read', 'leave.approve', 'leave.manage']}><LeavePage /></AppShell>} />
            <Route path="/payroll" element={<AppShell permissions={['payroll.self', 'payroll.read', 'payroll.manage']}><PayrollPage /></AppShell>} />
            <Route path="/expenses" element={<AppShell permissions={['expenses.self', 'expenses.approve']}><ExpensesPage /></AppShell>} />
            <Route path="/loans" element={<AppShell permissions={['loans.self', 'loans.manage']}><LoansPage /></AppShell>} />
            <Route path="/performance" element={<AppShell permissions={['performance.self', 'performance.manage']}><PerformancePage /></AppShell>} />
            <Route path="/compliance" element={<AppShell permissions={['compliance.read', 'compliance.manage']}><CompliancePage /></AppShell>} />
            <Route path="/documents" element={<AppShell permissions={['documents.self', 'documents.manage']}><DocumentsPage /></AppShell>} />
            <Route path="/assets" element={<AppShell permissions={['assets.read', 'assets.manage']}><AssetsPage /></AppShell>} />
            <Route path="/training" element={<AppShell permissions={['training.self', 'training.manage']}><TrainingPage /></AppShell>} />
            <Route path="/exit" element={<AppShell permissions={['exit.self', 'exit.manage']}><ExitPage /></AppShell>} />
            <Route path="/reports" element={<AppShell permissions={['reports.read']}><ReportsPage /></AppShell>} />
            <Route path="/notifications" element={<AppShell permissions={['notifications.self', 'announcements.manage']}><NotificationsPage /></AppShell>} />
            <Route path="/settings" element={<AppShell><SettingsPage /></AppShell>} />

            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
