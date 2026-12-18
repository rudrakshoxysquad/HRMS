import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle, Plus, XCircle } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { DataTable, Modal, PageHeader, StatusBadge } from '../../components/ui/index.js';
import { formatPaise } from '../../utils/formatters.js';

export function LoansPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canManage = hasPermission('loans.manage');

  const [modal, setModal] = useState(false);
  const [repayModal, setRepayModal] = useState(null);
  const [repayAmount, setRepayAmount] = useState('');
  const [form, setForm] = useState({ loanType: 'salary_advance', principalRupees: 25000, tenureMonths: 5, interestRateAnnualPercent: 0, purpose: '' });

  const { data: loans, isLoading } = useQuery({
    queryKey: ['loans'],
    queryFn: async () => (await api.get('/loans')).data.data,
  });

  const createMutation = useMutation({
    mutationFn: (payload) => api.post('/loans', payload),
    onSuccess: () => {
      toast.success('Loan/Advance request submitted');
      setModal(false);
      queryClient.invalidateQueries({ queryKey: ['loans'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Failed'),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, action }) => api.patch(`/loans/${id}/${action}`, {}),
    onSuccess: () => {
      toast.success('Loan status updated');
      queryClient.invalidateQueries({ queryKey: ['loans'] });
    },
  });

  const repayMutation = useMutation({
    mutationFn: ({ id, amountRupees }) => api.post(`/loans/${id}/repay`, { amountRupees: Number(amountRupees) }),
    onSuccess: () => {
      toast.success('Repayment recorded');
      setRepayModal(null);
      setRepayAmount('');
      queryClient.invalidateQueries({ queryKey: ['loans'] });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Loans & Salary Advances"
        subtitle="Manage employee advances, installment schedules, payroll deductions, and early repayments"
        breadcrumbs={['Home', 'Loans & Advances']}
        actions={
          <button type="button" onClick={() => setModal(true)} className="btn-primary">
            <Plus className="h-4 w-4" /> Request Loan / Advance
          </button>
        }
      />

      <DataTable
        loading={isLoading}
        data={loans || []}
        columns={[
          { key: 'emp', label: 'Employee', render: (r) => r.employeeId?.fullName || '—' },
          { key: 'loanType', label: 'Type', render: (r) => r.loanType.replace(/_/g, ' ') },
          { key: 'principal', label: 'Principal', render: (r) => formatPaise(r.principalPaise) },
          { key: 'emi', label: 'Monthly EMI', render: (r) => formatPaise(r.monthlyInstallmentPaise) },
          { key: 'outstanding', label: 'Outstanding', render: (r) => <strong>{formatPaise(r.outstandingBalancePaise)}</strong> },
          { key: 'tenureMonths', label: 'Tenure', render: (r) => `${r.tenureMonths} mo` },
          { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
          ...(canManage
            ? [
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (r) => (
                    <div className="flex items-center gap-1.5">
                      {r.status === 'pending' && (
                        <>
                          <button type="button" onClick={() => reviewMutation.mutate({ id: r._id, action: 'approve' })} className="text-emerald-600">
                            <CheckCircle className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => reviewMutation.mutate({ id: r._id, action: 'reject' })} className="text-rose-600">
                            <XCircle className="h-4 w-4" />
                          </button>
                        </>
                      )}
                      {r.status === 'active' && (
                        <button type="button" onClick={() => setRepayModal(r)} className="btn-secondary px-2 py-1 text-xs">
                          Early Repay
                        </button>
                      )}
                    </div>
                  ),
                },
              ]
            : []),
        ]}
      />

      <Modal open={modal} onClose={() => setModal(false)} title="Request Loan or Salary Advance">
        <form onSubmit={(e) => { e.preventDefault(); createMutation.mutate(form); }} className="space-y-4">
          <select className="input-field" value={form.loanType} onChange={(e) => setForm({ ...form, loanType: e.target.value })}>
            <option value="salary_advance">Salary Advance</option>
            <option value="personal_loan">Personal Loan</option>
            <option value="emergency_loan">Emergency Loan</option>
          </select>
          <div className="grid gap-4 sm:grid-cols-3">
            <input type="number" required placeholder="Principal (INR)" className="input-field" value={form.principalRupees} onChange={(e) => setForm({ ...form, principalRupees: Number(e.target.value) })} />
            <input type="number" min={1} max={60} required placeholder="Tenure (Months)" className="input-field" value={form.tenureMonths} onChange={(e) => setForm({ ...form, tenureMonths: Number(e.target.value) })} />
            <input type="number" min={0} step="0.1" placeholder="Interest %/yr" className="input-field" value={form.interestRateAnnualPercent} onChange={(e) => setForm({ ...form, interestRateAnnualPercent: Number(e.target.value) })} />
          </div>
          <textarea required rows={3} placeholder="Purpose" className="input-field" value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Submit Request</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(repayModal)} onClose={() => setRepayModal(null)} title="Record Early Loan Repayment" size="sm">
        <form onSubmit={(e) => { e.preventDefault(); repayMutation.mutate({ id: repayModal._id, amountRupees: repayAmount }); }} className="space-y-4">
          <p className="text-xs text-slate-500">Outstanding: {formatPaise(repayModal?.outstandingBalancePaise)}</p>
          <input type="number" required placeholder="Repayment Amount (INR)" className="input-field" value={repayAmount} onChange={(e) => setRepayAmount(e.target.value)} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRepayModal(null)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Record Payment</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
