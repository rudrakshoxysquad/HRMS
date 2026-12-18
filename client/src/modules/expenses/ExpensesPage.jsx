import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle, Plus, XCircle } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { DataTable, Modal, PageHeader, StatusBadge } from '../../components/ui/index.js';
import { formatDate, formatPaise } from '../../utils/formatters.js';

export function ExpensesPage() {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canApprove = hasPermission('expenses.approve');

  const [modal, setModal] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [form, setForm] = useState({ title: '', category: 'travel', expenseDate: new Date().toISOString().slice(0, 10), amountRupees: '', businessPurpose: '' });
  const [receiptFile, setReceiptFile] = useState(null);

  const { data: res, isLoading } = useQuery({
    queryKey: ['expenses', statusFilter],
    queryFn: async () => (await api.get('/expenses', { params: { status: statusFilter || undefined } })).data,
  });

  const submitMutation = useMutation({
    mutationFn: (formData) => api.post('/expenses', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
    onSuccess: () => {
      toast.success('Expense claim submitted');
      setModal(false);
      setReceiptFile(null);
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
    },
    onError: (err) => toast.error(err.response?.data?.message || 'Submission failed'),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, action }) => api.patch(`/expenses/${id}/${action}`, {}),
    onSuccess: () => {
      toast.success('Expense status updated');
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, v));
    if (receiptFile) fd.append('receipt', receiptFile);
    submitMutation.mutate(fd);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses & Reimbursements"
        subtitle="Submit business expense claims with receipts and route through manager/finance approval"
        breadcrumbs={['Home', 'Expenses']}
        actions={
          <button type="button" onClick={() => setModal(true)} className="btn-primary">
            <Plus className="h-4 w-4" /> Submit Expense
          </button>
        }
      />

      <DataTable
        loading={isLoading}
        data={res?.data || []}
        filters={
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input-field w-auto text-xs">
            <option value="">All Statuses</option>
            <option value="submitted">Submitted</option>
            <option value="manager_approved">Manager Approved</option>
            <option value="finance_approved">Finance Approved</option>
            <option value="reimbursed">Reimbursed</option>
            <option value="rejected">Rejected</option>
          </select>
        }
        columns={[
          { key: 'emp', label: 'Employee', render: (r) => r.employeeId?.fullName || '—' },
          { key: 'title', label: 'Claim Title' },
          { key: 'category', label: 'Category', render: (r) => r.category.replace(/_/g, ' ') },
          { key: 'expenseDate', label: 'Date', render: (r) => formatDate(r.expenseDate) },
          { key: 'amount', label: 'Amount', render: (r) => <strong>{formatPaise(r.amountPaise)}</strong> },
          { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
          ...(canApprove
            ? [
                {
                  key: 'actions',
                  label: 'Approval',
                  render: (r) =>
                    ['submitted', 'manager_approved'].includes(r.status) ? (
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => reviewMutation.mutate({ id: r._id, action: 'approve' })} className="text-emerald-600" title="Approve">
                          <CheckCircle className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => reviewMutation.mutate({ id: r._id, action: 'reject' })} className="text-rose-600" title="Reject">
                          <XCircle className="h-4 w-4" />
                        </button>
                      </div>
                    ) : '—',
                },
              ]
            : []),
        ]}
      />

      <Modal open={modal} onClose={() => setModal(false)} title="Submit Expense Claim">
        <form onSubmit={handleSubmit} className="space-y-4">
          <input required placeholder="Expense Title" className="input-field" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="grid gap-4 sm:grid-cols-3">
            <select className="input-field" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="travel">Travel</option>
              <option value="food">Food</option>
              <option value="accommodation">Accommodation</option>
              <option value="transport">Transport</option>
              <option value="office_purchases">Office Purchases</option>
              <option value="other">Other</option>
            </select>
            <input type="date" required className="input-field" value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} />
            <input type="number" step="0.01" required placeholder="Amount (INR)" className="input-field" value={form.amountRupees} onChange={(e) => setForm({ ...form, amountRupees: e.target.value })} />
          </div>
          <textarea required rows={3} placeholder="Business Purpose" className="input-field" value={form.businessPurpose} onChange={(e) => setForm({ ...form, businessPurpose: e.target.value })} />
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Receipt (PDF/Image)</label>
            <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => setReceiptFile(e.target.files?.[0] || null)} className="text-xs" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={submitMutation.isPending} className="btn-primary">Submit Claim</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
