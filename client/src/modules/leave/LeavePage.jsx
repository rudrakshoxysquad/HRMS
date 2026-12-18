import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, CheckCircle, XCircle, Ban } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { DataTable, Modal, PageHeader, StatusBadge } from '../../components/ui/index.js';
import { formatDate } from '../../utils/formatters.js';

export function LeavePage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const canApprove = hasPermission('leave.approve', 'leave.manage');
  const canManage = hasPermission('leave.manage');

  const [applyModal, setApplyModal] = useState(false);
  const [typeModal, setTypeModal] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [form, setForm] = useState({
    leaveTypeId: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    isHalfDay: false,
    reason: '',
  });
  const [typeForm, setTypeForm] = useState({ name: '', code: '', annualQuota: 12, isPaid: true, approvalLevels: 1 });

  const { data: leaveTypes } = useQuery({
    queryKey: ['leave-types'],
    queryFn: async () => (await api.get('/leaves/types')).data.data,
  });

  const { data: balances } = useQuery({
    queryKey: ['leave-balances'],
    queryFn: async () => (await api.get('/leaves/balances?mine=true')).data.data,
  });

  const { data: appsRes, isLoading, refetch } = useQuery({
    queryKey: ['leave-applications', statusFilter],
    queryFn: async () => (await api.get('/leaves', { params: { status: statusFilter || undefined } })).data,
  });

  const applyMutation = useMutation({
    mutationFn: (payload) => api.post('/leaves', payload),
    onSuccess: () => {
      toast.success('Leave application submitted');
      setApplyModal(false);
      queryClient.invalidateQueries({ queryKey: ['leave-applications'] });
      queryClient.invalidateQueries({ queryKey: ['leave-balances'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Unable to apply for leave'),
  });

  const decisionMutation = useMutation({
    mutationFn: ({ id, action }) => api.patch(`/leaves/${id}/${action}`, {}),
    onSuccess: () => {
      toast.success('Leave status updated');
      queryClient.invalidateQueries({ queryKey: ['leave-applications'] });
      queryClient.invalidateQueries({ queryKey: ['leave-balances'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Action failed'),
  });

  const createTypeMutation = useMutation({
    mutationFn: (payload) => api.post('/leaves/types', payload),
    onSuccess: () => {
      toast.success('Leave type created');
      setTypeModal(false);
      queryClient.invalidateQueries({ queryKey: ['leave-types'] });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leave Management"
        subtitle="Apply for leave, track balances, and manage multi-level approvals"
        breadcrumbs={['Home', 'Leave Management']}
        actions={
          <>
            {canManage && (
              <button type="button" onClick={() => setTypeModal(true)} className="btn-secondary">
                Configure Leave Type
              </button>
            )}
            <button type="button" onClick={() => setApplyModal(true)} className="btn-primary">
              <CalendarPlus className="h-4 w-4" /> Apply Leave
            </button>
          </>
        }
      />

      {/* Balances */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(balances || []).map((b) => (
          <div key={b._id} className="card-surface p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">{b.leaveTypeId?.name}</span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800">{b.leaveTypeId?.code}</span>
            </div>
            <p className="mt-2 text-2xl font-bold text-brand-600">{b.available} days</p>
            <p className="mt-1 text-[11px] text-slate-500">
              Allocated: {b.allocated} • Used: {b.used} • Pending: {b.pending}
            </p>
          </div>
        ))}
      </div>

      <DataTable
        loading={isLoading}
        onRetry={refetch}
        data={appsRes?.data || []}
        filters={
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input-field w-auto text-xs">
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="manager_approved">Manager Approved</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </select>
        }
        columns={[
          { key: 'employee', label: 'Employee', render: (r) => r.employeeId?.fullName || '—' },
          { key: 'leaveType', label: 'Leave Type', render: (r) => r.leaveTypeId?.name || '—' },
          { key: 'dates', label: 'Period', render: (r) => `${formatDate(r.startDate)} → ${formatDate(r.endDate)}` },
          { key: 'totalDays', label: 'Days', render: (r) => `${r.totalDays}d${r.isHalfDay ? ' (Half)' : ''}` },
          { key: 'reason', label: 'Reason' },
          { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
          {
            key: 'actions',
            label: 'Actions',
            render: (r) => (
              <div className="flex items-center gap-1.5">
                {canApprove && ['pending', 'manager_approved'].includes(r.status) && (
                  <>
                    <button
                      type="button"
                      onClick={() => decisionMutation.mutate({ id: r._id, action: 'approve' })}
                      className="rounded p-1 text-emerald-600 hover:bg-emerald-50"
                      title="Approve"
                    >
                      <CheckCircle className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => decisionMutation.mutate({ id: r._id, action: 'reject' })}
                      className="rounded p-1 text-rose-600 hover:bg-rose-50"
                      title="Reject"
                    >
                      <XCircle className="h-4 w-4" />
                    </button>
                  </>
                )}
                {['pending', 'manager_approved'].includes(r.status) && (
                  <button
                    type="button"
                    onClick={() => decisionMutation.mutate({ id: r._id, action: 'cancel' })}
                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    title="Cancel"
                  >
                    <Ban className="h-4 w-4" />
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />

      <Modal open={applyModal} onClose={() => setApplyModal(false)} title="Apply for Leave">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            applyMutation.mutate(form);
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Leave Type</label>
            <select required className="input-field" value={form.leaveTypeId} onChange={(e) => setForm({ ...form, leaveTypeId: e.target.value })}>
              <option value="">Select Leave Type</option>
              {(leaveTypes || []).map((lt) => (
                <option key={lt._id} value={lt._id}>{lt.name} ({lt.isPaid ? 'Paid' : 'Unpaid'})</option>
              ))}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">From Date</label>
              <input type="date" required className="input-field" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">To Date</label>
              <input type="date" required className="input-field" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium">
            <input type="checkbox" checked={form.isHalfDay} onChange={(e) => setForm({ ...form, isHalfDay: e.target.checked })} />
            Half-day leave
          </label>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Reason</label>
            <textarea required rows={3} className="input-field" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setApplyModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={applyMutation.isPending} className="btn-primary">Submit Application</button>
          </div>
        </form>
      </Modal>

      <Modal open={typeModal} onClose={() => setTypeModal(false)} title="Configure Leave Type">
        <form onSubmit={(e) => { e.preventDefault(); createTypeMutation.mutate(typeForm); }} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <input required placeholder="Leave Name" className="input-field" value={typeForm.name} onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })} />
            <input required placeholder="Code (e.g. ML)" className="input-field" value={typeForm.code} onChange={(e) => setTypeForm({ ...typeForm, code: e.target.value })} />
            <input type="number" placeholder="Annual Quota" className="input-field" value={typeForm.annualQuota} onChange={(e) => setTypeForm({ ...typeForm, annualQuota: Number(e.target.value) })} />
            <select className="input-field" value={typeForm.approvalLevels} onChange={(e) => setTypeForm({ ...typeForm, approvalLevels: Number(e.target.value) })}>
              <option value={1}>1-Level Approval</option>
              <option value={2}>2-Level (Manager + HR)</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={typeForm.isPaid} onChange={(e) => setTypeForm({ ...typeForm, isPaid: e.target.checked })} />
            Paid Leave
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTypeModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create Leave Type</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
