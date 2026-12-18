import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckSquare, Download, LogOut } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { DataTable, Modal, PageHeader, StatusBadge } from '../../components/ui/index.js';
import { formatDate, formatPaise } from '../../utils/formatters.js';

export function ExitPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canManage = hasPermission('exit.manage');

  const [resignModal, setResignModal] = useState(false);
  const [settleModal, setSettleModal] = useState(null);
  const [form, setForm] = useState({ requestedLastWorkingDay: '', noticePeriodDays: 30, exitReason: '' });
  const [recoveriesRupees, setRecoveriesRupees] = useState(0);

  const { data: exits, isLoading } = useQuery({
    queryKey: ['exit-requests'],
    queryFn: async () => (await api.get('/exits')).data.data,
  });

  const submitMutation = useMutation({
    mutationFn: (payload) => api.post('/exits', payload),
    onSuccess: () => {
      toast.success('Resignation submitted');
      setResignModal(false);
      queryClient.invalidateQueries({ queryKey: ['exit-requests'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Submission failed'),
  });

  const approveMutation = useMutation({
    mutationFn: (id) => api.patch(`/exits/${id}/approve`, {}),
    onSuccess: () => {
      toast.success('Exit approved and clearance checklist initiated');
      queryClient.invalidateQueries({ queryKey: ['exit-requests'] });
    },
  });

  const clearanceMutation = useMutation({
    mutationFn: ({ id, payload }) => api.patch(`/exits/${id}/clearance`, payload),
    onSuccess: () => {
      toast.success('Clearance updated');
      queryClient.invalidateQueries({ queryKey: ['exit-requests'] });
    },
  });

  const settleMutation = useMutation({
    mutationFn: ({ id, recoveries }) =>
      api.post(`/exits/${id}/settle`, { recoveriesRupees: Number(recoveries), completeExit: true }),
    onSuccess: () => {
      toast.success('Final settlement processed and exit completed');
      setSettleModal(null);
      queryClient.invalidateQueries({ queryKey: ['exit-requests'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Settlement blocked'),
  });

  const downloadLetter = async (id, type) => {
    const res = await api.get(`/exits/${id}/letters/${type}`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${type}-letter.pdf`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Exit Management & Final Settlement"
        subtitle="Manage resignations, notice periods, Dept/IT/Finance clearances, full & final settlement, and relieving letters"
        breadcrumbs={['Home', 'Exit Management']}
        actions={
          <button type="button" onClick={() => setResignModal(true)} className="btn-danger">
            <LogOut className="h-4 w-4" /> Submit Resignation
          </button>
        }
      />

      <DataTable
        loading={isLoading}
        data={exits || []}
        columns={[
          { key: 'emp', label: 'Employee', render: (r) => r.employeeId?.fullName || '—' },
          { key: 'resignationDate', label: 'Resigned', render: (r) => formatDate(r.resignationDate) },
          { key: 'lwd', label: 'Last Working Day', render: (r) => formatDate(r.approvedLastWorkingDay || r.requestedLastWorkingDay) },
          {
            key: 'clearances',
            label: 'Clearances (Dept / IT / Fin)',
            render: (r) => (
              <div className="flex gap-1.5 text-[11px]">
                <span className={r.clearances?.department?.cleared ? 'text-emerald-600 font-semibold' : 'text-slate-400'}>Dept</span>
                <span>•</span>
                <span className={r.clearances?.it?.cleared ? 'text-emerald-600 font-semibold' : 'text-slate-400'}>IT</span>
                <span>•</span>
                <span className={r.clearances?.finance?.cleared ? 'text-emerald-600 font-semibold' : 'text-slate-400'}>Fin</span>
              </div>
            ),
          },
          { key: 'fnf', label: 'Net F&F', render: (r) => (r.finalSettlement?.settledAt ? formatPaise(r.finalSettlement.netSettlementPaise) : 'Pending') },
          { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
          {
            key: 'actions',
            label: 'Actions',
            render: (r) => (
              <div className="flex flex-wrap gap-1.5">
                {canManage && r.status === 'submitted' && (
                  <button type="button" onClick={() => approveMutation.mutate(r._id)} className="btn-primary px-2 py-1 text-xs">
                    Approve Exit
                  </button>
                )}
                {canManage && r.status === 'clearance_in_progress' && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        clearanceMutation.mutate({
                          id: r._id,
                          payload: {
                            department: { cleared: true },
                            it: { cleared: true },
                            finance: { cleared: true },
                            assetsReturned: true,
                          },
                        })
                      }
                      className="btn-secondary px-2 py-1 text-xs"
                    >
                      <CheckSquare className="h-3 w-3" /> Clear All
                    </button>
                    <button type="button" onClick={() => setSettleModal(r)} className="btn-primary px-2 py-1 text-xs">
                      Settle F&F
                    </button>
                  </>
                )}
                {['settled', 'completed'].includes(r.status) && (
                  <>
                    <button type="button" onClick={() => downloadLetter(r._id, 'experience')} className="btn-secondary px-2 py-1 text-xs">
                      <Download className="h-3 w-3" /> Experience
                    </button>
                    <button type="button" onClick={() => downloadLetter(r._id, 'relieving')} className="btn-secondary px-2 py-1 text-xs">
                      <Download className="h-3 w-3" /> Relieving
                    </button>
                  </>
                )}
              </div>
            ),
          },
        ]}
      />

      <Modal open={resignModal} onClose={() => setResignModal(false)} title="Submit Resignation">
        <form onSubmit={(e) => { e.preventDefault(); submitMutation.mutate(form); }} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Requested Last Working Day</label>
              <input type="date" required className="input-field" value={form.requestedLastWorkingDay} onChange={(e) => setForm({ ...form, requestedLastWorkingDay: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Notice Period (Days)</label>
              <input type="number" className="input-field" value={form.noticePeriodDays} onChange={(e) => setForm({ ...form, noticePeriodDays: Number(e.target.value) })} />
            </div>
          </div>
          <textarea required rows={3} placeholder="Reason for exit" className="input-field" value={form.exitReason} onChange={(e) => setForm({ ...form, exitReason: e.target.value })} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResignModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-danger">Submit Resignation</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(settleModal)} onClose={() => setSettleModal(null)} title="Calculate & Complete Final Settlement" size="sm">
        <form onSubmit={(e) => { e.preventDefault(); settleMutation.mutate({ id: settleModal._id, recoveries: recoveriesRupees }); }} className="space-y-4">
          <p className="text-xs text-slate-500">
            Calculates pending salary, encashable leave balances, and approved expenses minus recoveries. Also deactivates employee account upon completion.
          </p>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Recoveries / Notice Shortfall (INR)</label>
            <input type="number" min={0} className="input-field" value={recoveriesRupees} onChange={(e) => setRecoveriesRupees(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSettleModal(null)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Process Final Settlement</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
