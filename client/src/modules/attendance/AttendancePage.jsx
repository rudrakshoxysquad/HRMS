import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle, Clock, LogIn, LogOut, Wrench, XCircle } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { DataTable, Modal, PageHeader, StatCard, StatusBadge } from '../../components/ui/index.js';
import { formatDateTime, formatMinutesAsHours } from '../../utils/formatters.js';

export function AttendancePage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const now = new Date();
  const [tab, setTab] = useState('records');
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [corrModal, setCorrModal] = useState(false);
  const [regModal, setRegModal] = useState(false);

  const [corrForm, setCorrForm] = useState({
    attendanceDate: now.toISOString().slice(0, 10),
    requestedCheckInUtc: `${now.toISOString().slice(0, 10)}T09:30`,
    requestedCheckOutUtc: `${now.toISOString().slice(0, 10)}T18:30`,
    reason: '',
  });

  const [regForm, setRegForm] = useState({
    employeeId: '',
    attendanceDate: now.toISOString().slice(0, 10),
    status: 'present',
    notes: '',
  });

  const canManage = hasPermission('attendance.manage');
  const canReadOrg = hasPermission('attendance.read', 'attendance.manage');

  const { data: todayData } = useQuery({
    queryKey: ['attendance-today'],
    queryFn: async () => (await api.get('/attendance/today')).data.data,
  });

  const { data: summary } = useQuery({
    queryKey: ['attendance-summary', month, year],
    queryFn: async () => (await api.get(`/attendance/summary?month=${month}&year=${year}`)).data.data,
  });

  const { data: recordsRes, isLoading, error, refetch } = useQuery({
    queryKey: ['attendance-records', page, statusFilter],
    queryFn: async () =>
      (
        await api.get('/attendance', {
          params: { page, limit: 15, status: statusFilter || undefined },
        })
      ).data,
  });

  const { data: correctionsRes } = useQuery({
    queryKey: ['attendance-corrections'],
    queryFn: async () => (await api.get('/attendance/corrections')).data.data,
  });

  const { data: calendarData } = useQuery({
    queryKey: ['attendance-calendar', month, year],
    queryFn: async () => (await api.get(`/attendance/calendar?month=${month}&year=${year}`)).data.data,
    enabled: tab === 'calendar',
  });

  const { data: employees } = useQuery({
    queryKey: ['employees-lookup'],
    queryFn: async () => (await api.get('/employees?limit=100')).data.data,
    enabled: canManage,
  });

  const punchMutation = useMutation({
    mutationFn: (action) => api.post(`/attendance/${action}`, { source: 'web' }),
    onSuccess: (res) => {
      toast.success(res.data.message);
      queryClient.invalidateQueries({ queryKey: ['attendance-today'] });
      queryClient.invalidateQueries({ queryKey: ['attendance-records'] });
      queryClient.invalidateQueries({ queryKey: ['attendance-summary'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Action failed'),
  });

  const corrMutation = useMutation({
    mutationFn: (payload) => api.post('/attendance/correction', payload),
    onSuccess: () => {
      toast.success('Regularization request submitted');
      setCorrModal(false);
      queryClient.invalidateQueries({ queryKey: ['attendance-corrections'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed'),
  });

  const reviewCorrMutation = useMutation({
    mutationFn: ({ id, action }) => api.patch(`/attendance/corrections/${id}/${action}`, {}),
    onSuccess: () => {
      toast.success('Correction request processed');
      queryClient.invalidateQueries({ queryKey: ['attendance-corrections'] });
      queryClient.invalidateQueries({ queryKey: ['attendance-records'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed'),
  });

  const hrRegMutation = useMutation({
    mutationFn: (payload) => api.post('/attendance/regularize', payload),
    onSuccess: () => {
      toast.success('Attendance regularized');
      setRegModal(false);
      queryClient.invalidateQueries({ queryKey: ['attendance-records'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed'),
  });

  const rec = todayData?.record;
  const isCheckedIn = Boolean(rec?.checkInUtc && !rec?.checkOutUtc);
  const isCompletedToday = Boolean(rec?.checkInUtc && rec?.checkOutUtc);

  const columns = [
    { key: 'attendanceDate', label: 'Date' },
    ...(canReadOrg
      ? [{ key: 'employee', label: 'Employee', render: (r) => r.employeeId?.fullName || '—' }]
      : []),
    { key: 'checkIn', label: 'Check In', render: (r) => formatDateTime(r.checkInUtc) },
    { key: 'checkOut', label: 'Check Out', render: (r) => formatDateTime(r.checkOutUtc) },
    { key: 'working', label: 'Effective Hours', render: (r) => formatMinutesAsHours(r.effectiveWorkingMinutes) },
    { key: 'overtime', label: 'Overtime', render: (r) => (r.overtimeMinutes ? `${r.overtimeMinutes}m` : '—') },
    { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance Management"
        subtitle="Track daily check-ins, overnight shifts, overtime, and attendance regularizations"
        breadcrumbs={['Home', 'Attendance']}
        actions={
          <>
            {!isCheckedIn && !isCompletedToday && (
              <button type="button" onClick={() => punchMutation.mutate('check-in')} className="btn-primary">
                <LogIn className="h-4 w-4" /> Check In
              </button>
            )}
            {isCheckedIn && (
              <button type="button" onClick={() => punchMutation.mutate('check-out')} className="btn-danger">
                <LogOut className="h-4 w-4" /> Check Out
              </button>
            )}
            <button type="button" onClick={() => setCorrModal(true)} className="btn-secondary">
              Request Correction
            </button>
            {canManage && (
              <button type="button" onClick={() => setRegModal(true)} className="btn-secondary">
                <Wrench className="h-4 w-4" /> HR Regularize
              </button>
            )}
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Attendance %" value={`${summary?.attendancePercentage ?? 100}%`} icon={Clock} accent="brand" />
        <StatCard title="Present Days" value={summary?.presentDays ?? 0} subtitle={`Half days: ${summary?.halfDays ?? 0}`} icon={CheckCircle} accent="emerald" />
        <StatCard title="Late Arrivals" value={summary?.lateCount ?? 0} icon={Clock} accent="amber" />
        <StatCard title="Overtime Logged" value={formatMinutesAsHours(summary?.totalOvertimeMinutes ?? 0)} icon={Clock} accent="sky" />
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
        {['records', 'calendar', 'corrections'].map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`border-b-2 px-4 py-2 text-xs font-semibold capitalize ${
              tab === t ? 'border-brand-600 text-brand-600' : 'border-transparent text-slate-500'
            }`}
          >
            {t === 'records' ? 'Attendance Logs' : t === 'calendar' ? 'Monthly Calendar' : 'Regularization Requests'}
          </button>
        ))}
      </div>

      {tab === 'records' && (
        <DataTable
          columns={columns}
          data={recordsRes?.data || []}
          loading={isLoading}
          error={error}
          onRetry={refetch}
          meta={recordsRes?.meta}
          onPageChange={setPage}
          filters={
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="input-field w-auto text-xs"
            >
              <option value="">All Statuses</option>
              <option value="present">Present</option>
              <option value="half_day">Half Day</option>
              <option value="absent">Absent</option>
              <option value="paid_leave">Paid Leave</option>
              <option value="unpaid_leave">Unpaid Leave</option>
            </select>
          }
        />
      )}

      {tab === 'calendar' && (
        <div className="card-surface p-5 space-y-4">
          <div className="flex items-center gap-3">
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="input-field w-auto text-xs">
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>Month {i + 1}</option>
              ))}
            </select>
            <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="input-field w-28 text-xs" />
          </div>
          <div className="grid gap-2.5 sm:grid-cols-4 md:grid-cols-7">
            {(calendarData?.records || []).map((r) => (
              <div key={r._id} className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800">
                <p className="font-semibold text-slate-800 dark:text-slate-200">{r.attendanceDate}</p>
                <div className="mt-1"><StatusBadge status={r.status} /></div>
                <p className="mt-1 text-[11px] text-slate-500">{formatMinutesAsHours(r.effectiveWorkingMinutes)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'corrections' && (
        <DataTable
          columns={[
            { key: 'attendanceDate', label: 'Date' },
            { key: 'employee', label: 'Employee', render: (r) => r.employeeId?.fullName || '—' },
            { key: 'reason', label: 'Reason' },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
            ...(canManage
              ? [
                  {
                    key: 'actions',
                    label: 'Review',
                    render: (r) =>
                      r.status === 'pending' ? (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => reviewCorrMutation.mutate({ id: r._id, action: 'approve' })}
                            className="rounded p-1 text-emerald-600 hover:bg-emerald-50"
                            title="Approve"
                          >
                            <CheckCircle className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => reviewCorrMutation.mutate({ id: r._id, action: 'reject' })}
                            className="rounded p-1 text-rose-600 hover:bg-rose-50"
                            title="Reject"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        'Reviewed'
                      ),
                  },
                ]
              : []),
          ]}
          data={correctionsRes || []}
        />
      )}

      <Modal open={corrModal} onClose={() => setCorrModal(false)} title="Request Attendance Regularization">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            corrMutation.mutate({
              attendanceDate: corrForm.attendanceDate,
              requestedCheckInUtc: new Date(corrForm.requestedCheckInUtc).toISOString(),
              requestedCheckOutUtc: new Date(corrForm.requestedCheckOutUtc).toISOString(),
              reason: corrForm.reason,
            });
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Date</label>
            <input type="date" required value={corrForm.attendanceDate} onChange={(e) => setCorrForm({ ...corrForm, attendanceDate: e.target.value })} className="input-field" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Check In</label>
              <input type="datetime-local" required value={corrForm.requestedCheckInUtc} onChange={(e) => setCorrForm({ ...corrForm, requestedCheckInUtc: e.target.value })} className="input-field" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Check Out</label>
              <input type="datetime-local" required value={corrForm.requestedCheckOutUtc} onChange={(e) => setCorrForm({ ...corrForm, requestedCheckOutUtc: e.target.value })} className="input-field" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Reason</label>
            <textarea required rows={3} value={corrForm.reason} onChange={(e) => setCorrForm({ ...corrForm, reason: e.target.value })} className="input-field" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCorrModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Submit Request</button>
          </div>
        </form>
      </Modal>

      <Modal open={regModal} onClose={() => setRegModal(false)} title="HR Manual Attendance Regularization">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            hrRegMutation.mutate(regForm);
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Employee</label>
            <select required value={regForm.employeeId} onChange={(e) => setRegForm({ ...regForm, employeeId: e.target.value })} className="input-field">
              <option value="">Select Employee</option>
              {(employees || []).map((emp) => (
                <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>
              ))}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Date</label>
              <input type="date" required value={regForm.attendanceDate} onChange={(e) => setRegForm({ ...regForm, attendanceDate: e.target.value })} className="input-field" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Status</label>
              <select value={regForm.status} onChange={(e) => setRegForm({ ...regForm, status: e.target.value })} className="input-field">
                <option value="present">Present</option>
                <option value="half_day">Half Day</option>
                <option value="absent">Absent</option>
                <option value="paid_leave">Paid Leave</option>
                <option value="unpaid_leave">Unpaid Leave</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Audit Notes</label>
            <input value={regForm.notes} onChange={(e) => setRegForm({ ...regForm, notes: e.target.value })} className="input-field" placeholder="Reason for manual HR override" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRegModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Save Regularization</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
