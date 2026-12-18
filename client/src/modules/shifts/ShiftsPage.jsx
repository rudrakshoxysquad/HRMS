import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw, UserPlus } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { DataTable, Modal, PageHeader, StatusBadge } from '../../components/ui/index.js';
import { formatDate } from '../../utils/formatters.js';

export function ShiftsPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canManage = hasPermission('shifts.manage');

  const [shiftModal, setShiftModal] = useState(false);
  const [assignModal, setAssignModal] = useState(false);
  const [swapModal, setSwapModal] = useState(false);

  const [shiftForm, setShiftForm] = useState({
    name: '',
    code: '',
    startTime: '09:30',
    endTime: '18:30',
    isOvernight: false,
    breakDurationMinutes: 60,
    gracePeriodMinutes: 15,
  });

  const [assignForm, setAssignForm] = useState({ shiftId: '', employeeId: '', departmentId: '', effectiveFrom: new Date().toISOString().slice(0, 10) });
  const [swapForm, setSwapForm] = useState({ requestedShiftId: '', swapDate: new Date().toISOString().slice(0, 10), reason: '' });

  const { data: shifts, isLoading } = useQuery({
    queryKey: ['shifts'],
    queryFn: async () => (await api.get('/shifts')).data.data,
  });
  const { data: assignments } = useQuery({
    queryKey: ['shift-assignments'],
    queryFn: async () => (await api.get('/shifts/assignments')).data.data,
  });
  const { data: swaps } = useQuery({
    queryKey: ['shift-swaps'],
    queryFn: async () => (await api.get('/shifts/swaps')).data.data,
  });
  const { data: employees } = useQuery({
    queryKey: ['employees-lookup'],
    queryFn: async () => (await api.get('/employees?limit=100')).data.data,
    enabled: canManage,
  });
  const { data: departments } = useQuery({
    queryKey: ['departments-lookup'],
    queryFn: async () => (await api.get('/org/departments?limit=100')).data.data,
    enabled: canManage,
  });

  const createShiftMutation = useMutation({
    mutationFn: (payload) => api.post('/shifts', payload),
    onSuccess: () => {
      toast.success('Shift created');
      setShiftModal(false);
      queryClient.invalidateQueries({ queryKey: ['shifts'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed'),
  });

  const assignMutation = useMutation({
    mutationFn: (payload) => api.post('/shifts/assignments', payload),
    onSuccess: () => {
      toast.success('Shift assigned');
      setAssignModal(false);
      queryClient.invalidateQueries({ queryKey: ['shift-assignments'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed'),
  });

  const swapMutation = useMutation({
    mutationFn: (payload) => api.post('/shifts/swaps', payload),
    onSuccess: () => {
      toast.success('Shift swap request submitted');
      setSwapModal(false);
      queryClient.invalidateQueries({ queryKey: ['shift-swaps'] });
    },
  });

  const reviewSwapMutation = useMutation({
    mutationFn: ({ id, action }) => api.patch(`/shifts/swaps/${id}/${action}`, {}),
    onSuccess: () => {
      toast.success('Shift swap updated');
      queryClient.invalidateQueries({ queryKey: ['shift-swaps'] });
      queryClient.invalidateQueries({ queryKey: ['shift-assignments'] });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shift & Roster Management"
        subtitle="Configure day/night shifts, department rosters, and shift swap approvals"
        breadcrumbs={['Home', 'Shifts']}
        actions={
          <>
            <button type="button" onClick={() => setSwapModal(true)} className="btn-secondary">
              <RefreshCw className="h-4 w-4" /> Request Shift Swap
            </button>
            {canManage && (
              <>
                <button type="button" onClick={() => setAssignModal(true)} className="btn-secondary">
                  <UserPlus className="h-4 w-4" /> Assign Roster
                </button>
                <button type="button" onClick={() => setShiftModal(true)} className="btn-primary">
                  <Plus className="h-4 w-4" /> New Shift
                </button>
              </>
            )}
          </>
        }
      />

      <DataTable
        loading={isLoading}
        data={shifts || []}
        columns={[
          { key: 'code', label: 'Code' },
          { key: 'name', label: 'Shift Name' },
          { key: 'timings', label: 'Timings', render: (r) => `${r.startTime} – ${r.endTime}` },
          { key: 'isOvernight', label: 'Type', render: (r) => <StatusBadge status={r.isOvernight ? 'reviewed' : 'active'} label={r.isOvernight ? 'Overnight' : 'Day'} /> },
          { key: 'gracePeriodMinutes', label: 'Grace (mins)' },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Active Shift Assignments</h3>
          <DataTable
            data={assignments || []}
            columns={[
              { key: 'emp', label: 'Employee', render: (r) => r.employeeId?.fullName || '—' },
              { key: 'shift', label: 'Shift', render: (r) => `${r.shiftId?.name || ''} (${r.shiftId?.startTime || ''})` },
              { key: 'effectiveFrom', label: 'Effective From', render: (r) => formatDate(r.effectiveFrom) },
            ]}
          />
        </div>
        <div>
          <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Shift Swap Requests</h3>
          <DataTable
            data={swaps || []}
            columns={[
              { key: 'req', label: 'Requester', render: (r) => r.requesterEmployeeId?.fullName || '—' },
              { key: 'shift', label: 'Requested Shift', render: (r) => r.requestedShiftId?.name || '—' },
              { key: 'swapDate', label: 'Date', render: (r) => formatDate(r.swapDate) },
              { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
              ...(canManage
                ? [
                    {
                      key: 'action',
                      label: 'Action',
                      render: (r) =>
                        r.status === 'pending' ? (
                          <div className="flex gap-1.5 text-xs">
                            <button type="button" onClick={() => reviewSwapMutation.mutate({ id: r._id, action: 'approve' })} className="text-emerald-600 font-semibold">Approve</button>
                            <button type="button" onClick={() => reviewSwapMutation.mutate({ id: r._id, action: 'reject' })} className="text-rose-600 font-semibold">Reject</button>
                          </div>
                        ) : '—',
                    },
                  ]
                : []),
            ]}
          />
        </div>
      </div>

      <Modal open={shiftModal} onClose={() => setShiftModal(false)} title="Create Work Shift">
        <form onSubmit={(e) => { e.preventDefault(); createShiftMutation.mutate(shiftForm); }} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <input required placeholder="Shift Name" className="input-field" value={shiftForm.name} onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })} />
            <input required placeholder="Code (e.g. NIGHT)" className="input-field" value={shiftForm.code} onChange={(e) => setShiftForm({ ...shiftForm, code: e.target.value })} />
            <input type="time" required className="input-field" value={shiftForm.startTime} onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })} />
            <input type="time" required className="input-field" value={shiftForm.endTime} onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-xs font-medium">
            <input type="checkbox" checked={shiftForm.isOvernight} onChange={(e) => setShiftForm({ ...shiftForm, isOvernight: e.target.checked })} />
            Overnight shift (crosses midnight)
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShiftModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Save Shift</button>
          </div>
        </form>
      </Modal>

      <Modal open={assignModal} onClose={() => setAssignModal(false)} title="Assign Shift to Employee or Department">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            assignMutation.mutate({
              shiftId: assignForm.shiftId,
              employeeIds: assignForm.employeeId ? [assignForm.employeeId] : [],
              departmentId: assignForm.departmentId || undefined,
              effectiveFrom: assignForm.effectiveFrom,
            });
          }}
          className="space-y-4"
        >
          <select required className="input-field" value={assignForm.shiftId} onChange={(e) => setAssignForm({ ...assignForm, shiftId: e.target.value })}>
            <option value="">Select Shift</option>
            {(shifts || []).map((s) => <option key={s._id} value={s._id}>{s.name} ({s.startTime}-{s.endTime})</option>)}
          </select>
          <select className="input-field" value={assignForm.employeeId} onChange={(e) => setAssignForm({ ...assignForm, employeeId: e.target.value })}>
            <option value="">Individual Employee (optional if assigning department)</option>
            {(employees || []).map((e) => <option key={e._id} value={e._id}>{e.fullName} ({e.employeeCode})</option>)}
          </select>
          <select className="input-field" value={assignForm.departmentId} onChange={(e) => setAssignForm({ ...assignForm, departmentId: e.target.value })}>
            <option value="">Or Bulk Assign Entire Department</option>
            {(departments || []).map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
          </select>
          <input type="date" className="input-field" value={assignForm.effectiveFrom} onChange={(e) => setAssignForm({ ...assignForm, effectiveFrom: e.target.value })} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAssignModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Assign Shift</button>
          </div>
        </form>
      </Modal>

      <Modal open={swapModal} onClose={() => setSwapModal(false)} title="Request Shift Swap">
        <form onSubmit={(e) => { e.preventDefault(); swapMutation.mutate(swapForm); }} className="space-y-4">
          <select required className="input-field" value={swapForm.requestedShiftId} onChange={(e) => setSwapForm({ ...swapForm, requestedShiftId: e.target.value })}>
            <option value="">Requested Shift</option>
            {(shifts || []).map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
          </select>
          <input type="date" required className="input-field" value={swapForm.swapDate} onChange={(e) => setSwapForm({ ...swapForm, swapDate: e.target.value })} />
          <textarea required placeholder="Reason for swap" className="input-field" value={swapForm.reason} onChange={(e) => setSwapForm({ ...swapForm, reason: e.target.value })} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSwapModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Submit Swap</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
