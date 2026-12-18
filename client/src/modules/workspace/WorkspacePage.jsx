import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Coffee, Download, FileText, LifeBuoy, LogIn, LogOut, Send } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { LoadingState, Modal, PageHeader, StatusBadge } from '../../components/ui/index.js';
import { formatDate, formatDateTime, formatMinutesAsHours, formatPaise } from '../../utils/formatters.js';

export function WorkspacePage() {
  const { user, employee } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [ticketModal, setTicketModal] = useState(false);
  const [ticketForm, setTicketForm] = useState({ category: 'general', priority: 'medium', subject: '', description: '' });

  const { data: todayData, isLoading } = useQuery({
    queryKey: ['attendance-today'],
    queryFn: async () => (await api.get('/attendance/today')).data.data,
  });

  const { data: balances } = useQuery({
    queryKey: ['my-leave-balances'],
    queryFn: async () => (await api.get('/leaves/balances?mine=true')).data.data,
  });

  const { data: payslips } = useQuery({
    queryKey: ['my-payslips'],
    queryFn: async () => (await api.get('/payroll/payslips?mine=true')).data.data,
  });

  const { data: policies } = useQuery({
    queryKey: ['hr-policies'],
    queryFn: async () => (await api.get('/org/policies')).data.data,
  });

  const { data: holidays } = useQuery({
    queryKey: ['org-holidays'],
    queryFn: async () => (await api.get('/org/holidays')).data.data,
  });

  const { data: tickets } = useQuery({
    queryKey: ['my-tickets'],
    queryFn: async () => (await api.get('/helpdesk?mine=true')).data.data,
  });

  const attendanceMutation = useMutation({
    mutationFn: (endpoint) => api.post(`/attendance/${endpoint}`, { source: 'web' }),
    onSuccess: (res) => {
      toast.success(res.data.message);
      queryClient.invalidateQueries({ queryKey: ['attendance-today'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Action failed'),
  });

  const ackPolicyMutation = useMutation({
    mutationFn: (id) => api.post(`/org/policies/${id}/acknowledge`),
    onSuccess: () => {
      toast.success('Policy acknowledged');
      queryClient.invalidateQueries({ queryKey: ['hr-policies'] });
    },
  });

  const createTicketMutation = useMutation({
    mutationFn: (payload) => api.post('/helpdesk', payload),
    onSuccess: () => {
      toast.success('Helpdesk ticket submitted');
      setTicketModal(false);
      setTicketForm({ category: 'general', priority: 'medium', subject: '', description: '' });
      queryClient.invalidateQueries({ queryKey: ['my-tickets'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed to submit ticket'),
  });

  const downloadPayslip = async (ps) => {
    try {
      const res = await api.get(`/payroll/payslips/${ps._id}/pdf`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${ps.payslipNumber}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      toast.error('Failed to download payslip PDF');
    }
  };

  if (isLoading) return <LoadingState message="Loading workspace..." />;

  const record = todayData?.record;
  const isCheckedIn = Boolean(record?.checkInUtc && !record?.checkOutUtc);
  const isCompletedToday = Boolean(record?.checkInUtc && record?.checkOutUtc);
  const onBreak = Boolean(record?.breaks?.some((b) => !b.endUtc));

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Workspace (ESS Portal)"
        subtitle={`${user?.fullName} • ${employee?.employeeCode || 'Platform Account'} • ${employee?.departmentId?.name || ''}`}
        breadcrumbs={['Home', 'My Workspace']}
        actions={
          <button type="button" onClick={() => setTicketModal(true)} className="btn-primary">
            <LifeBuoy className="h-4 w-4" /> Raise Helpdesk Ticket
          </button>
        }
      />

      {/* Attendance Quick Punch Card */}
      <div className="card-surface p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-brand-600" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Today&apos;s Attendance ({todayData?.attendanceDate})
              </h2>
              {record?.status && <StatusBadge status={record.status} />}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Assigned Shift: {todayData?.shift ? `${todayData.shift.name} (${todayData.shift.startTime} - ${todayData.shift.endTime})` : 'Default Shift'}
            </p>
            {record?.checkInUtc && (
              <p className="mt-2 text-xs text-slate-700 dark:text-slate-300">
                Check-in: <strong>{formatDateTime(record.checkInUtc)}</strong>
                {record.checkOutUtc && (
                  <> • Check-out: <strong>{formatDateTime(record.checkOutUtc)}</strong> • Effective: <strong>{formatMinutesAsHours(record.effectiveWorkingMinutes)}</strong></>
                )}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2.5">
            {!isCheckedIn && !isCompletedToday && (
              <button
                type="button"
                disabled={attendanceMutation.isPending}
                onClick={() => attendanceMutation.mutate('check-in')}
                className="btn-primary"
              >
                <LogIn className="h-4 w-4" /> Check In
              </button>
            )}
            {isCheckedIn && !onBreak && (
              <button
                type="button"
                disabled={attendanceMutation.isPending}
                onClick={() => attendanceMutation.mutate('break/start')}
                className="btn-secondary"
              >
                <Coffee className="h-4 w-4" /> Start Break
              </button>
            )}
            {isCheckedIn && onBreak && (
              <button
                type="button"
                disabled={attendanceMutation.isPending}
                onClick={() => attendanceMutation.mutate('break/end')}
                className="btn-secondary"
              >
                <Coffee className="h-4 w-4" /> End Break
              </button>
            )}
            {isCheckedIn && (
              <button
                type="button"
                disabled={attendanceMutation.isPending}
                onClick={() => attendanceMutation.mutate('check-out')}
                className="btn-danger"
              >
                <LogOut className="h-4 w-4" /> Check Out
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Leave Balances & Payslips */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">My Leave Balances</h3>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(balances || []).map((b) => (
              <div key={b._id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{b.leaveTypeId?.name}</span>
                  <span className="text-xs text-slate-400">{b.leaveTypeId?.code}</span>
                </div>
                <p className="mt-1.5 text-xl font-bold text-brand-600">{b.available} days</p>
                <p className="text-[11px] text-slate-500">Used: {b.used} • Pending: {b.pending}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Payslips</h3>
          <div className="mt-4 space-y-2.5">
            {(payslips || []).length === 0 ? (
              <p className="text-xs text-slate-500">No payslips generated yet.</p>
            ) : (
              payslips.slice(0, 5).map((ps) => (
                <div key={ps._id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">{ps.periodLabel}</p>
                    <p className="text-[11px] text-slate-500">Net Pay: {formatPaise(ps.snapshot?.netPayPaise)}</p>
                  </div>
                  <button type="button" onClick={() => downloadPayslip(ps)} className="btn-secondary px-2.5 py-1.5 text-xs">
                    <Download className="h-3.5 w-3.5" /> PDF
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Policies, Holidays & Helpdesk */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">HR Policies</h3>
          <div className="mt-3 space-y-3">
            {(policies || []).map((pol) => {
              const acked = employee && pol.acknowledgedBy?.includes(employee._id);
              return (
                <div key={pol._id} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">{pol.title}</p>
                      <p className="mt-1 text-xs text-slate-500">{pol.content}</p>
                    </div>
                    <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                  </div>
                  {pol.requiresAcknowledgement && (
                    <div className="mt-2">
                      {acked ? (
                        <StatusBadge status="verified" label="Acknowledged" />
                      ) : (
                        <button
                          type="button"
                          onClick={() => ackPolicyMutation.mutate(pol._id)}
                          className="text-xs font-semibold text-brand-600 hover:underline"
                        >
                          Acknowledge Policy
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Holiday Calendar</h3>
          <div className="mt-3 space-y-2">
            {(holidays || []).slice(0, 8).map((h) => (
              <div key={h._id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/60">
                <span className="font-medium text-slate-800 dark:text-slate-200">{h.name}</span>
                <span className="text-slate-500">{formatDate(h.date)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">My Helpdesk Tickets</h3>
          <div className="mt-3 space-y-2.5">
            {(tickets || []).length === 0 ? (
              <p className="text-xs text-slate-500">No helpdesk tickets raised.</p>
            ) : (
              tickets.map((t) => (
                <div key={t._id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-white">{t.subject}</span>
                    <StatusBadge status={t.status === 'resolved' ? 'completed' : 'pending'} label={t.status} />
                  </div>
                  <p className="mt-1 text-slate-500">{t.ticketNumber} • {t.category}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <Modal open={ticketModal} onClose={() => setTicketModal(false)} title="Raise HR / IT Helpdesk Ticket">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createTicketMutation.mutate(ticketForm);
          }}
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Category</label>
              <select
                value={ticketForm.category}
                onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}
                className="input-field"
              >
                <option value="general">General HR</option>
                <option value="payroll">Payroll & Payslip</option>
                <option value="leave">Leave</option>
                <option value="attendance">Attendance</option>
                <option value="it">IT & Assets</option>
                <option value="documents">Documents</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Priority</label>
              <select
                value={ticketForm.priority}
                onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value })}
                className="input-field"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Subject</label>
            <input
              required
              value={ticketForm.subject}
              onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
              className="input-field"
              placeholder="Brief summary of your request"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Description</label>
            <textarea
              required
              rows={4}
              value={ticketForm.description}
              onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })}
              className="input-field"
              placeholder="Provide details so the team can assist quickly"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTicketModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={createTicketMutation.isPending} className="btn-primary">
              <Send className="h-4 w-4" /> Submit Ticket
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
