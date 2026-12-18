import { useQuery } from '@tanstack/react-query';
import {
  Users,
  UserCheck,
  UserX,
  Clock,
  CalendarClock,
  Wallet,
  Briefcase,
  ClipboardCheck,
  Cake,
  FileCheck2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { Link } from 'react-router-dom';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { ErrorState, LoadingState, PageHeader, StatCard, StatusBadge } from '../../components/ui/index.js';
import { formatDateTime, formatPaise } from '../../utils/formatters.js';

const CHART_COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];

export function DashboardPage() {
  const { user, activeOrgId } = useAuth();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard-overview', activeOrgId, user?.roleSlug],
    queryFn: async () => (await api.get('/dashboard')).data.data,
  });

  if (isLoading) return <LoadingState message="Loading live dashboard metrics..." />;
  if (error) return <ErrorState message={error.response?.data?.message || error.message} onRetry={refetch} />;

  const summary = data?.summary || {};
  const personal = data?.personal;

  // Employee-focused view
  if (data?.role === 'employee' || !summary.totalEmployees) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={`Welcome back, ${user?.fullName}`}
          subtitle="Your personal workspace summary, attendance status, leave balances, and updates"
          breadcrumbs={['Home', 'Dashboard']}
          actions={
            <Link to="/workspace" className="btn-primary">
              Open My Workspace
            </Link>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Today's Attendance"
            value={personal?.todayAttendance?.status?.replace(/_/g, ' ').toUpperCase() || 'NOT CHECKED IN'}
            subtitle={personal?.todayAttendance?.checkInUtc ? 'Shift active / logged' : 'Ready to check in'}
            icon={Clock}
            accent="brand"
          />
          <StatCard
            title="Days Present (Month)"
            value={personal?.monthlyAttendanceCount ?? 0}
            subtitle="Tracked working days"
            icon={UserCheck}
            accent="emerald"
          />
          <StatCard
            title="Pending Leaves"
            value={personal?.pendingLeaves ?? 0}
            subtitle="Awaiting review"
            icon={CalendarClock}
            accent="amber"
          />
          <StatCard
            title="Latest Payslip"
            value={personal?.latestPayslip ? formatPaise(personal.latestPayslip.snapshot?.netPayPaise) : '—'}
            subtitle={personal?.latestPayslip?.periodLabel || 'No payslip generated yet'}
            icon={Wallet}
            accent="sky"
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card-surface p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Leave Balances</h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {(personal?.leaveBalances || []).map((lb, idx) => (
                <div key={idx} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <p className="text-xs font-medium text-slate-500">{lb.name} ({lb.code})</p>
                  <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">{lb.available} days</p>
                </div>
              ))}
            </div>
          </div>

          <div className="card-surface p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Company Announcements</h3>
            <div className="mt-4 space-y-3">
              {(data?.announcements || []).length === 0 ? (
                <p className="text-xs text-slate-500">No announcements at this time.</p>
              ) : (
                data.announcements.map((a) => (
                  <div key={a._id} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">{a.title}</p>
                      <StatusBadge status={a.priority === 'urgent' ? 'rejected' : 'active'} label={a.priority} />
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{a.content}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Admin / HR / Payroll / Manager Executive Dashboard
  return (
    <div className="space-y-6">
      <PageHeader
        title={`${user?.roleName || 'Executive'} Dashboard`}
        subtitle="Live workforce, attendance, payroll, and hiring intelligence from MongoDB"
        breadcrumbs={['Home', 'Dashboard']}
        actions={
          <>
            <Link to="/employees" className="btn-secondary">
              Directory
            </Link>
            <Link to="/payroll" className="btn-primary">
              Payroll Center
            </Link>
          </>
        }
      />

      {/* Primary KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Active Workforce"
          value={summary.activeEmployees}
          subtitle={`${summary.totalEmployees} total • ${summary.newJoiners} joined in 30d`}
          icon={Users}
          accent="brand"
        />
        <StatCard
          title="Present Today"
          value={summary.presentToday}
          subtitle={`${summary.lateToday} late • ${summary.onLeaveToday} on leave • ${summary.absentToday} absent`}
          icon={UserCheck}
          accent="emerald"
        />
        <StatCard
          title="Pending Approvals"
          value={summary.pendingApprovals}
          subtitle={`${summary.pendingLeavesCount} leaves • ${summary.pendingExpensesCount} expenses`}
          icon={Clock}
          accent="amber"
        />
        <StatCard
          title="Latest Payroll Net"
          value={data.latestPayroll ? formatPaise(data.latestPayroll.totals?.netPayPaise) : 'No Run'}
          subtitle={data.latestPayroll ? `${data.latestPayroll.periodLabel} (${data.latestPayroll.status})` : 'Initialize a payroll run'}
          icon={Wallet}
          accent="sky"
        />
      </div>

      {/* Secondary Operations Row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Open Positions"
          value={summary.openJobsCount}
          subtitle="Active job requisitions"
          icon={Briefcase}
          accent="brand"
        />
        <StatCard
          title="Pending Onboarding Tasks"
          value={summary.pendingOnboardingCount}
          subtitle="Across new joiners"
          icon={ClipboardCheck}
          accent="amber"
        />
        <StatCard
          title="Unread Alerts"
          value={data.unreadNotifications ?? 0}
          subtitle="In-app notification queue"
          icon={UserX}
          accent="rose"
        />
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">7-Day Attendance Trend</h3>
          <div className="mt-4 h-64">
            {data.attendanceTrend?.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.attendanceTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Area type="monotone" dataKey="present" stroke="#4f46e5" fill="#c7d2fe" name="Present" />
                  <Area type="monotone" dataKey="leave" stroke="#f59e0b" fill="#fde68a" name="Leave" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                No attendance records in the last 7 days
              </div>
            )}
          </div>
        </div>

        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Department Headcount</h3>
          <div className="mt-4 h-64">
            {data.departmentDistribution?.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.departmentDistribution}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={88}
                    label={({ name, count }) => `${name} (${count})`}
                  >
                    {data.departmentDistribution.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                No department assignments found
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Payroll Trend & Recruitment Pipeline */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Payroll History (INR)</h3>
          <div className="mt-4 h-64">
            {data.payrollHistory?.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.payrollHistory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="grossRupees" fill="#4f46e5" name="Gross Salary" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="netRupees" fill="#10b981" name="Net Pay" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                No calculated payroll runs yet
              </div>
            )}
          </div>
        </div>

        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recruitment Pipeline</h3>
          <div className="mt-4 h-64">
            {data.recruitmentPipeline?.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.recruitmentPipeline} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="stage" width={110} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#0ea5e9" radius={[0, 4, 4, 0]} name="Candidates" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                No active candidates in pipeline
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Events & Audit Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card-surface p-5">
          <div className="flex items-center gap-2">
            <Cake className="h-4 w-4 text-brand-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Upcoming Birthdays & Anniversaries</h3>
          </div>
          <div className="mt-4 space-y-2.5">
            {data.upcomingEvents?.length === 0 ? (
              <p className="text-xs text-slate-500">No upcoming celebrations this month.</p>
            ) : (
              data.upcomingEvents.map((ev, idx) => (
                <div key={idx} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/60">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{ev.employeeName}</span>
                  <span className="text-slate-500">
                    {ev.type} {ev.years ? `(${ev.years} yr)` : ''} • {ev.date}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card-surface p-5">
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-brand-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent System Activity</h3>
          </div>
          <div className="mt-4 space-y-2.5">
            {data.recentAuditLogs?.length === 0 ? (
              <p className="text-xs text-slate-500">No recent audit events recorded.</p>
            ) : (
              data.recentAuditLogs.map((log) => (
                <div key={log._id} className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/60">
                  <div>
                    <p className="font-medium text-slate-800 dark:text-slate-200">{log.summary || `${log.action} on ${log.module}`}</p>
                    <p className="text-[11px] text-slate-500">By {log.actorName}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">{formatDateTime(log.createdAt)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
